#!/usr/bin/env node

/**
 * target-sync — ongoing flip-forward delivery of the built mkosi desktop
 * tree to a target btrfs (e.g. a deployed USB stick).
 *
 * Model: every sync advances a chain of READ-ONLY snapshots that is the
 * transport baseline, and creates ONE writable
 * root/<family>/<arch>/<datestamp>-active slot that is the live system:
 *
 *   host  var/replication/<name>/<datestamp>          (RO, retained, send chain)
 *   target replication/<datestamp>                    (RO, received, retained)
 *   target root/<family>/<arch>/<datestamp>-active    (RW snapshot of the
 *                                received subvol, device config applied,
 *                                fresh identity, DEFAULT SUBVOL flipped to it)
 *
 * Incremental send always uses the previous chain tip as parent, so each
 * sync transports exactly the tree's delta; targets keep the full RO chain
 * so any future delta applies. Old -active slots are rollback points and
 * are never pruned automatically. Device-specific config (fstab, hostname,
 * hosts, locale.conf, systemd-network dropins) rides from the CURRENT
 * default subvol into each new active; seedctl identity arm re-freshes
 * machine identity. The ESP is untouched by this tool (the paired
 * boot-artifact flip is a separate, designed extension — see
 * design/mkosi-kernel-sync/draft0.glm53m.md).
 *
 * Transport (2026-11-18 rulings): plain protocol 2 by default —
 * `btrfs send --proto 2` WITHOUT `--compressed-data`, so the receiver
 * writes ordinary (logical) data and the TARGET re-encodes every extent at
 * its own receive-time mount policy. The target must therefore be mounted
 * with a compress= policy when receiving (checked; --compress overrides
 * the check: `any` requires some policy, a spec like `zstd:3` must match
 * exactly, `none` explicitly opts out). `--transport encoded` switches to
 * `--proto 2 --compressed-data`, which preserves the sender's stored
 * frames byte-for-byte instead — a future remote-bandwidth mode.
 *
 * Receive hardening: sender and receiver exits are BOTH checked (a dead
 * sender behind a healthy receiver exit is not a good sync), and the
 * received subvol must be read-only with a matching received UUID before
 * the active slot is created. Stream bytes are counted and recorded in the
 * sync receipt.
 *
 * Usage (root):
 *   target-sync.ts --name LABEL --target MOUNT [--source DIR] [--date YYYYMMDD]
 *                  [--config-from PATH] [--no-flip] [--transport plain|encoded]
 *                  [--compress any|none|zstd:N[,...]]
 *   target-sync.ts --name LABEL --target MOUNT --seed SNAPSHOT
 *
 *   --name      per-target label under var/replication/ (host-side marker home)
 *   --target    mounted btrfs TOP LEVEL (subvolid=5) of the target fs
 *   --source    built tree (default: <kit>/var/output/mkosi-desktop-tree)
 *   --seed      adopt an existing same-named RO pair (host
 *               var/replication/<name>/<snapshot> + target
 *               replication/<snapshot>, received_uuid must match) as the
 *               chain tip; writes the marker only.
 *
 * Local mounted targets only (ssh transport is future work). Refuses
 * existing names/dates — no overwrite, no prune; pick a new --date.
 */

/** @typedef {"plain" | "encoded"} Transport */

/** @typedef {{name: string, target: string, source: string, date: string, seed: string, configFrom: string, noFlip: boolean, transport: Transport, compress: string}} Args */

const { parseArgs } = require("node:util")
const { spawn, spawnSync } = require("node:child_process")
const { existsSync, mkdirSync, copyFileSync, readdirSync } = require("node:fs")
const { join, dirname, resolve } = require("node:path")

const NOTE_PREFIX = "target-sync"

/**
 * Print a progress note and exit non-zero.
 * @param {string} msg
 * @returns {never}
 */
function die(msg) {
  console.error(`${NOTE_PREFIX}: ${msg}`)
  process.exit(1)
}

/**
 * @param {string} msg
 */
function note(msg) {
  console.log(`${NOTE_PREFIX}: ${msg}`)
}

/**
 * Run a command capturing stdout (trimmed). Dies with context on failure
 * unless check=false.
 * @param {string} cmd
 * @param {string[]} args
 * @param {{check?: boolean, stdoutOnFailure?: boolean}} [opts]
 * @returns {{ok: boolean, out: string, err: string}}
 */
function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8" })
  const ok = r.status === 0
  if (!ok && opts.check !== false) {
    const details = (r.stderr || (opts.stdoutOnFailure && r.stdout) || "").trim()
    die(`${cmd} ${args.join(" ")} failed: ${details || `exit ${r.status}`}`)
  }
  return { ok, out: (r.stdout || "").trim(), err: (r.stderr || "").trim() }
}

/**
 * btrfs subvolume UUID of a path.
 * @param {string} path
 * @returns {string}
 */
function uuidOf(path) {
  const out = run("btrfs", ["subvolume", "show", path]).out
  const m = out.match(/^\s*UUID:\s*(\S+)/m)
  return m ? m[1] : ""
}

/**
 * Received UUID of a path ("-" when absent).
 * @param {string} path
 * @returns {string}
 */
function recvUuidOf(path) {
  const out = run("btrfs", ["subvolume", "show", path]).out
  const m = out.match(/^\s*Received UUID:\s*(\S+)/m)
  return m ? m[1] : ""
}

/**
 * Whether the received subvol is marked read-only.
 * @param {string} path
 * @returns {boolean}
 */
function isReadOnly(path) {
  const out = run("btrfs", ["property", "get", "-ts", path]).out
  return /^\s*ro=true\s*$/m.test(out)
}

/**
 * Filesystem UUID of the mount containing path.
 * @param {string} path
 * @returns {string}
 */
function fsUuid(path) {
  return run("findmnt", ["-nro", "UUID", "--target", path]).out
}

/**
 * btrfs send | btrfs receive with BOTH exits checked and stream bytes
 * counted. Returns only when both children have exited.
 * @param {string[]} sendArgs
 * @param {string} receiveDir
 * @returns {Promise<{sendCode: number, recvCode: number, bytes: number, recvErr: string}>}
 */
function sendReceive(sendArgs, receiveDir) {
  return new Promise((resolvePromise) => {
    const sender = spawn("btrfs", ["send", ...sendArgs], { stdio: ["ignore", "pipe", "inherit"] })
    const receiver = spawn("btrfs", ["receive", receiveDir], { stdio: ["pipe", "ignore", "pipe"] })
    let bytes = 0
    let recvErr = ""
    sender.stdout.on("data", (chunk) => { bytes += chunk.length })
    sender.stdout.on("error", () => {})
    receiver.stderr.on("data", (c) => { recvErr += c.toString() })
    sender.stdout.pipe(receiver.stdin)
    sender.on("error", (e) => die(`btrfs send spawn failed: ${e.message}`))
    receiver.on("error", (e) => die(`btrfs receive spawn failed: ${e.message}`))
    let sendCode = -1
    let recvCode = -1
    sender.on("close", (code) => {
      sendCode = code ?? -1
      receiver.stdin.end()
    })
    receiver.on("close", (code) => { recvCode = code ?? -1 })
    const interval = setInterval(() => {
      if (sendCode !== -1 && recvCode !== -1) {
        clearInterval(interval)
        resolvePromise({ sendCode, recvCode, bytes, recvErr })
      }
    }, 50)
  })
}

async function main() {
  /** @type {Args} */
  let args
  try {
    const parsed = parseArgs({
      allowPositionals: false,
      options: {
        name: { type: "string" },
        target: { type: "string" },
        source: { type: "string" },
        date: { type: "string" },
        seed: { type: "string" },
        "config-from": { type: "string" },
        "no-flip": { type: "boolean" },        transport: { type: "string", default: "plain" },
        compress: { type: "string", default: "any" },
      },
    })
    const v = parsed.values
    args = {
      name: v.name ?? "",
      target: v.target ?? "",
      source: v.source ?? "",
      date: v.date ?? "",
      seed: v.seed ?? "",
      configFrom: v["config-from"] ?? "",
      noFlip: v["no-flip"] === true,
      transport: (v.transport ?? "plain"),
      compress: v.compress ?? "any",
    }
  } catch (e) {
    die(`argument parse: ${e instanceof Error ? e.message : String(e)}`)
  }

  const KIT0 = resolve(__dirname, "..")
  const KIT = existsSync(join(KIT0, "var")) ? KIT0 : resolve(__dirname, "..", "..")

  if (!args.name) die("--name LABEL is required")
  if (!/^[A-Za-z0-9._-]+$/.test(args.name)) die(`bad --name '${args.name}' (want [A-Za-z0-9._-])`)
  if (args.date && !/^[0-9]+$/.test(args.date)) die(`bad --date '${args.date}' (want YYYYMMDD)`)
  if (args.seed && !/^[A-Za-z0-9._-]+$/.test(args.seed)) die("seed want [A-Za-z0-9._-]")
  if (args.transport !== "plain" && args.transport !== "encoded") {
    die(`bad --transport '${args.transport}' (want plain|encoded)`)
  }
  if (process.getuid && process.getuid() !== 0) die("run as root (btrfs send/receive/snapshot)")
  if (!args.target) die("--target MOUNT is required")

  const TARGET = resolve(args.target)
  run("mountpoint", ["-q", TARGET], { check: false }).ok || die(`${TARGET} is not a mountpoint`)
  const fstype = run("findmnt", ["-nro", "FSTYPE", "--target", TARGET]).out
  if (fstype !== "btrfs") die(`${TARGET} is not btrfs`)

  // Compression guard: with plain transport the receiver re-encodes at the
  // target's RECEIVE-TIME mount policy — an unmounted-policy target would
  // silently store raw. See the header.
  const mountOpts = run("findmnt", ["-nro", "OPTIONS", "--target", TARGET]).out.split(",")
  const compressOpts = mountOpts.filter((o) => o.startsWith("compress="))
  if (args.compress === "none") {
    note("compress guard skipped (--compress none)")
  } else if (args.compress === "any") {
    if (compressOpts.length === 0) {
      die(`${TARGET} is mounted WITHOUT compress= — a plain-transport receive would store uncompressed. Mount the target with its intended policy (e.g. compress=zstd:3), or pass --compress none to accept raw storage`)
    }
  } else if (!compressOpts.includes(args.compress)) {
    die(`target mount compression is [${compressOpts.join(",") || "none"}] but --compress ${args.compress} was required`)
  }

  const REPL = join(TARGET, "replication")
  const R = join(KIT, "var/replication", args.name)
  const MARKER = join(R, ".tree-sync.last")
  const FAMILY = process.env.FAMILY || "superbfowle"
  const ARCH = process.env.ARCH || "amd64"
  const activeDir = () => join(TARGET, "root", FAMILY, ARCH)

  // --- seed: adopt an existing chain tip (marker only)
  if (args.seed) {
    if (existsSync(MARKER)) die(`marker exists (${MARKER}); --seed is for first adoption`)
    if (!existsSync(join(R, args.seed))) die(`seed host snapshot not found: ${join(R, args.seed)}`)
    if (!existsSync(join(REPL, args.seed))) die(`seed target subvol not found: ${join(REPL, args.seed)}`)
    const h = uuidOf(join(R, args.seed))
    const t = recvUuidOf(join(REPL, args.seed))
    if (!h || h !== t) die(`seed pair uuid mismatch (host ${h}, target received ${t})`)
    require("node:fs").writeFileSync(MARKER, `snapshot=${args.seed}\nuuid=${h}\ntarget_fs=${fsUuid(TARGET)}\n`)
    note(`seeded chain tip: ${args.seed} (uuid ${h}) — next sync sends a delta against it`)
    return
  }

  // --- marker validation
  if (!existsSync(MARKER)) {
    die(`no marker for '${args.name}' (first sync on a target with history: adopt it via --seed; otherwise --seed a fresh full receive)`)
  }
  // Rendered host kits ship bin/seedctl and its complete TS payload; a checkout
  // runs the same CLI with this Node. Do not fall back to the legacy disk tool.
  const seedctl = join(KIT, "bin/seedctl")
  const seedctlSource = join(KIT, "files/seedctl/cli.ts")
  const identityCommand = existsSync(seedctl) ? [seedctl] : existsSync(seedctlSource) ? [process.execPath, seedctlSource] : []
  if (!identityCommand.length) die("seedctl not found; re-render the mkosi host kit")
  const marker = Object.fromEntries(
    require("node:fs").readFileSync(MARKER, "utf8").trim().split("\n").map((l) => l.split("=")),
  )
  const PARENT = marker.snapshot
  const PARENT_UUID = marker.uuid
  const TARGET_FS = marker.target_fs
  if (!PARENT || !PARENT_UUID || !TARGET_FS) die(`marker unreadable: ${MARKER}`)
  const nowFs = fsUuid(TARGET)
  if (nowFs !== TARGET_FS) {
    die(`target fs UUID changed (marker: ${TARGET_FS}, now ${nowFs}) — wrong disk or reformat; fix deliberately`)
  }
  if (!existsSync(join(R, PARENT))) die(`chain tip host snapshot missing: ${join(R, PARENT)}`)
  if (!existsSync(join(REPL, PARENT))) die(`chain tip target subvol missing: ${join(REPL, PARENT)} (delta receive needs the full chain present)`)
  if (recvUuidOf(join(REPL, PARENT)) !== PARENT_UUID) {
    die("chain tip uuid mismatch on target — re-verify before trusting the chain")
  }

  const SOURCE = resolve(args.source || join(KIT, "var/output/mkosi-desktop-tree"))
  if (!existsSync(SOURCE)) die(`source tree not found: ${SOURCE}`)
  run("btrfs", ["subvolume", "show", SOURCE]).ok || die(`source is not a subvolume: ${SOURCE}`)
  mkdirSync(R, { recursive: true })

  const DATE = args.date || new Date().toISOString().slice(0, 10).replace(/-/g, "")
  if (existsSync(join(R, DATE))) die(`host snapshot exists: ${join(R, DATE)} (pick a new --date)`)
  if (existsSync(join(REPL, DATE))) die(`target received subvol exists: ${join(REPL, DATE)}`)
  const ACTIVE = join(activeDir(), `${DATE}-active`)
  if (existsSync(ACTIVE)) die(`active slot exists: ${ACTIVE}`)

  // --- host RO snapshot of the source
  note(`RO snapshot ${SOURCE} -> ${join(R, DATE)}`)
  run("btrfs", ["subvolume", "snapshot", "-r", SOURCE, join(R, DATE)])
  const NEW_UUID = uuidOf(join(R, DATE))

  // --- incremental send -> receive (both exits checked, bytes counted)
  const sendArgs = ["-p", join(R, PARENT), join(R, DATE)]
  if (args.transport === "encoded") sendArgs.push("--proto", "2", "--compressed-data")
  else sendArgs.push("--proto", "2")
  note(`incremental send (${args.transport}) -p ${PARENT} ${DATE} -> ${REPL}/${DATE}`)
  const cleanupPartial = () => {
    run("btrfs", ["subvolume", "delete", join(REPL, DATE)], { check: false })
    run("btrfs", ["subvolume", "delete", join(R, DATE)], { check: false })
  }
  const pipe = await sendReceive(sendArgs, REPL)
  if (pipe.sendCode !== 0 || pipe.recvCode !== 0) {
    cleanupPartial()
    die(`send/receive failed (send exit ${pipe.sendCode}, receive exit ${pipe.recvCode}) — partial artifacts removed (host snapshot + target partial)`)
  }
  if (recvUuidOf(join(REPL, DATE)) !== NEW_UUID) {
    cleanupPartial()
    die("received uuid mismatch")
  }
  if (!isReadOnly(join(REPL, DATE))) {
    cleanupPartial()
    die("received subvol is NOT read-only (finalization incomplete) — refusing to build an active slot on it")
  }
  note(`received ${DATE} (${pipe.bytes} stream bytes, ${args.transport})`)

  // --- active slot (RW snapshot of the received subvol)
  note(`active slot: ${ACTIVE} (RW snapshot of the received subvol)`)
  mkdirSync(activeDir(), { recursive: true })
  run("btrfs", ["subvolume", "snapshot", join(REPL, DATE), ACTIVE])

  // --- device config rides from the CURRENT default subvol (the live system)
  let defPath = ""
  const defOut = run("btrfs", ["subvolume", "get-default", TARGET]).out
  const defMatch = defOut.match(/^ID \d+ gen \d+ top level \d+ path (.+)$/m)
  defPath = defMatch ? defMatch[1] : ""
  let CFG_SRC = defPath && defPath !== "<FS_TREE>" ? join(TARGET, defPath) : ""
  if (args.configFrom) CFG_SRC = resolve(args.configFrom)
  if (!CFG_SRC) {
    die("target has no default subvol and no --config-from — supply device config explicitly for a first active")
  }
  note(`device config from: ${CFG_SRC}`)
  for (const f of ["fstab", "hostname", "hosts", "locale.conf"]) {
    const src = join(CFG_SRC, "etc", f)
    if (existsSync(src)) {
      mkdirSync(join(ACTIVE, "etc"), { recursive: true })
      copyFileSync(src, join(ACTIVE, "etc", f))
    }
  }
  const netSrc = join(CFG_SRC, "etc/systemd/network")
  if (existsSync(netSrc)) {
    mkdirSync(join(ACTIVE, "etc/systemd/network"), { recursive: true })
    for (const entry of readdirSync(netSrc)) {
      copyFileSync(join(netSrc, entry), join(ACTIVE, "etc/systemd/network", entry))
    }
  }

  run(identityCommand[0], [...identityCommand.slice(1), "identity", "arm", "--root", ACTIVE], { stdoutOnFailure: true })

  if (!args.noFlip) {
    note(`flip default subvol -> ${DATE}-active`)
    run("btrfs", ["subvolume", "set-default", ACTIVE])
  } else {
    note(`--no-flip: default unchanged (${defPath}); flip later with: btrfs subvolume set-default ${ACTIVE}`)
  }

  require("node:fs").writeFileSync(MARKER, `snapshot=${DATE}\nuuid=${NEW_UUID}\ntarget_fs=${fsUuid(TARGET)}\n`)
  require("node:fs").writeFileSync(
    join(activeDir(), `.${DATE}-active.sync.json`),
    JSON.stringify(
      {
        date: DATE,
        received_uuid: NEW_UUID,
        parent: PARENT,
        config_from: CFG_SRC,
        flipped: !args.noFlip,
        transport: args.transport,
        stream_bytes: pipe.bytes,
        compress_guard: args.compress,
        synced: new Date().toISOString(),
      },
      null,
      2,
    ) + "\n",
  )
  run("sync", [])
  note(`done: ${DATE} (chain tip advanced; RO chain and prior -active slots retained)`)
}

main().catch((e) => die(e instanceof Error ? e.stack || e.message : String(e)))
