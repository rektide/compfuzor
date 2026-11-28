#!/usr/bin/env node

/**
 * machine-install — multi-call bin for the machine-image pipeline.
 *
 * Dispatches on the invoked name (busybox style), so one file serves all:
 *   machine-install             compose: image + provision
 *   machine-install-image       btrfs-native install of a built tree into
 *                               /var/lib/machines (subvolume snapshot O(1),
 *                               or subvol create + reflink copy ~zero bytes)
 *   machine-install-provision   run compfuzor user-mode playbooks INSIDE a
 *                               machine (nspawn direct-exec, checkout RO)
 *   status-machined             list machined images + built raws with
 *                               sizes and dates (read-only; cleanup aid)
 * Run `machine-install --link` once to create the sibling symlinks beside
 * this file. Invoked as machine-install.ts (development), the first
 * positional names the mode: image | provision | all (default all).
 *
 * Provision mode runs the playbooks the way the host runs them, only inside
 * the machine: systemd-nspawn --machine=NAME (no boot needed), the
 * compfuzor checkout bind-mounted read-only at /opt/compfuzor, and
 * ansible-playbook in system mode so rendering lands in the machine.
 * After the playbook loop, an install-lane phase runs each rendered
 * deployment's bin/install.sh (build+install+user wiring) in the same
 * nspawn context. Default playbooks: mise.opt.pb zim.opt.pb. Composes
 * with snapshots: machinectl clone the base, provision the clone, discard.
 *
 * Cross-fs note: reflink/snapshot never cross btrfs filesystems — a GPT
 * raw holds its own btrfs behind a loop device; scopes raw-gpt/oci/tar are
 * planned and would shell out to a real copy on purpose.
 *
 * After install: machinectl list-images / start NAME; machinectl clone does
 * the O(1) snapshot on the machined side. Remove with machinectl remove NAME.
 */

/** @typedef {"subvolume" | "directory" | "raw-gpt" | "oci" | "tar"} SourceScope */

/** @typedef {"image" | "provision" | "all" | "status" | "personalize" | "tree-install" | "tree-replicate" | "check-tree"} Mode */

/** @typedef {{mode: Mode, force: boolean, link: boolean, name: string, source: string, playbooks: string[], hostname: string, into: string, from: string, to: string}} Args */

import { parseArgs } from "node:util"
import { spawn, spawnSync } from "node:child_process"
import { basename, join } from "node:path"
import * as fsp from "node:fs/promises"

const MACHINES_DIR = "/var/lib/machines"
// RETIRED (2026-10-30): the runner used to inject PNPM_HOME and a PATH
// with the pnpm bin dirs into every nspawn exec. mise-pnpm.etc.pb now
// owns that env end to end: the /usr/local/bin pnpm wrapper exports
// PNPM_HOME and puts $PNPM_HOME/bin on PATH itself, the zim module
// carries it into shells, and env.export records it. If mise ever stops
// being the tool source, restore an explicit env here -- pnpm global
// operations (add -g/link -g) demand PNPM_HOME set AND its bin dir on
// PATH (ERR_PNPM_GLOBAL_BIN_DIR_NOT_IN_PATH; pnpm >= 12 uses
// $PNPM_HOME/bin, older layouts PNPM_HOME itself).
// const PNPM_ENV = [
//   "--setenv=PNPM_HOME=/root/.local/share/pnpm",
//   "--setenv=PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/root/.local/share/pnpm/bin:/root/.local/share/pnpm",
// ]
const DEFAULT_PLAYBOOKS = ["mise.opt.pb", "zim.opt.pb"]

/**
 * Run a command to completion, failing loudly with captured output.
 * Lets errors propagate with their cause (no catch-and-print here).
 *
 * @param {string} file - executable to run
 * @param {string[]} args - argv, verbatim
 * @returns {string} stdout, trimmed
 */
function run(file, args) {
  const r = spawnSync(file, args, { encoding: "utf8" })
  if (r.status !== 0) {
    throw new Error(
      `${file} ${args.join(" ")} failed (exit ${r.status}):\n${(r.stderr || "").trim()}`,
    )
  }
  return (r.stdout || "").trim()
}

/**
 * Invoked-name dispatch: machine-install-image -> image,
 * machine-install-provision -> provision, anything else (machine-install,
 * machine-install.ts) -> first positional mode or the composition.
 *
 * @param {string} invokedPath - process.argv[1]
 * @param {string[]} positionals - remaining positionals (may be consumed)
 * @returns {{mode: Mode, rest: string[]}}
 */
function dispatchMode(invokedPath, positionals) {
  const name = basename(invokedPath)
  if (name === "machine-install-image") return { mode: "image", rest: positionals }
  if (name === "machine-install-provision") return { mode: "provision", rest: positionals }
  if (name === "status-machined") return { mode: "status", rest: positionals }
  if (name === "machine-install-personalize") return { mode: "personalize", rest: positionals }
  if (name === "tree-install") return { mode: "tree-install", rest: positionals }
  if (name === "tree-replicate") return { mode: "tree-replicate", rest: positionals }
  const explicit = positionals[0]
  if (explicit === "image" || explicit === "provision" || explicit === "all" || explicit === "status" || explicit === "check-tree") {
    return { mode: explicit, rest: positionals.slice(1) }
  }
  return { mode: "all", rest: positionals }
}

/**
 * Parse CLI arguments. Usage errors become clean CLI errors.
 *
 * @param {string[]} argv - process argv after the script path
 * @returns {Args}
 */
function parse(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: true,
    options: {
      force: { type: "boolean" },
      link: { type: "boolean" },
      hostname: { type: "string" },
      into: { type: "string" },
      from: { type: "string" },
      to: { type: "string" },
    },
  })
  const { mode, rest } = dispatchMode(process.argv[1], positionals)
  if (values.link) {
    return { mode: "all", force: !!values.force, link: true, name: "", source: "", playbooks: [] }
  }
  if (mode === "provision") {
    if (rest.length < 1) throw new Error(usage(mode))
    return { mode, force: !!values.force, link: !!values.link, name: rest[0], source: "", playbooks: rest.slice(1) }
  }
  if (mode === "status") {
    return { mode, force: false, link: false, name: "", source: "", playbooks: [] }
  }
  if (mode === "check-tree") {
    if (rest.length !== 1) throw new Error(usage(mode))
    return { mode, source: rest[0] }
  }
  if (mode === "personalize") {
    if (rest.length < 1) throw new Error(usage(mode))
    return { mode, force: false, link: false, name: rest[0], source: "", playbooks: [], hostname: values.hostname || rest[0], into: "", from: "", to: "" }
  }
  if (mode === "tree-install") {
    if (rest.length < 2) throw new Error(usage(mode))
    return { mode, force: !!values.force, link: false, name: rest[0], source: rest[1], playbooks: [], hostname: "", into: values.into || "", from: "", to: "" }
  }
  if (mode === "tree-replicate") {
    if (rest.length < 1) throw new Error(usage(mode))
    return { mode, force: false, link: false, name: rest[0], source: "", playbooks: [], hostname: "", into: "", from: values.from || "", to: values.to || "" }
  }
  if (rest.length < 2) throw new Error(usage(mode))
  const playbooks = mode === "all" ? rest.slice(2) : []
  return { mode, force: !!values.force, link: !!values.link, name: rest[0], source: rest[1], playbooks }
}

/**
 * @param {Mode} mode
 * @returns {string}
 */
function usage(mode) {
  const forms = {
    image: "machine-install-image [--force] NAME SOURCE_DIR",
    provision: "machine-install-provision NAME [PLAYBOOK.pb ...]",
    all: "machine-install [--force] NAME SOURCE_DIR [PLAYBOOK.pb ...]  (or: --link)",
    status: "status-machined   (list machined stores + mkosi raws; read-only)",
    personalize: "machine-install-personalize [--hostname H] NAME  (hostname + fresh machine-id + fresh ssh host keys)",
    "tree-install": "tree-install [--force] --into DIR NAME SOURCE   (subvolume install onto any btrfs)",
    "tree-replicate": "tree-replicate --from DIR --to [USER@HOST:]DIR NAME   (snapshot-chain btrfs send|receive; receive side needs only btrfs)",
    "check-tree": "machine-install check-tree SOURCE_DIR   (read-only Debian directory image metadata check)",
  }
  return `usage: ${forms[mode]}`
}

/**
 * Detect which installable scope a source path is.
 *
 * @param {string} source - path to the built tree
 * @returns {Promise<SourceScope>}
 */
async function detectScope(source) {
  const st = await fsp.stat(source)
  if (!st.isDirectory()) throw new Error(`source is not a directory: ${source}`)
  const isSubvol = spawnSync("btrfs", ["subvolume", "show", source]).status === 0
  return isSubvol ? "subvolume" : "directory"
}

/**
 * Assert the two native mechanisms' preconditions: root, and a btrfs-backed
 * machined store (resolve the containing mount; usually not its own one).
 */
function assertNativeBacking() {
  if (process.getuid() !== 0) throw new Error("must run as root (machined store is root-owned)")
  const fstype = run("findmnt", ["-n", "-o", "FSTYPE", "--target", MACHINES_DIR])
  if (fstype !== "btrfs") {
    throw new Error(`${MACHINES_DIR} is on ${fstype}, not btrfs — no native path`)
  }
}

// Metadata tripwires for the configured Debian directory images. These are
// checks on an operator-trusted, quiescent build, not an authenticity or
// full-filesystem audit. Never execute files from the image to check it.
// Debian statically allocates shadow GID 42. su is part of util-linux;
// sudo and pkexec are optional, and pkexec's postinst sets its final mode.
async function assertTreeMetadata(tree) {
  const failures = []
  const reject = () => {
    throw new Error(`directory image ${tree} failed its Debian metadata check:\n` +
      failures.map((failure) => `  ${failure}`).join("\n") +
      "\nRebuild from clean inputs as native root (sudo bin/seedbuild.ts build <variant>); " +
      "recursive chown cannot restore package ownership, modes or capabilities.")
  }
  async function inspect(rel, optional = false) {
    try {
      return await fsp.lstat(join(tree, rel))
    } catch (e) {
      if (!optional || e.code !== "ENOENT") failures.push(`${rel}: ${e.code || e.message}`)
      return null
    }
  }
  for (const rel of [".", "etc", "usr", "usr/bin"]) {
    const st = await inspect(rel)
    if (st && (!st.isDirectory() || st.uid !== 0 || st.gid !== 0 || (st.mode & 0o022))) {
      failures.push(`${rel}: expected a real root:root directory not writable by group/other`)
    }
    // Do not traverse a failed parent (e.g. an image symlink into the host).
    if (failures.length) reject()
  }
  async function file(rel, mode, gid, optional = false) {
    const st = await inspect(rel, optional)
    if (!st) return false
    const permissions = st.mode & 0o7777
    if (!st.isFile() || st.uid !== 0 || st.gid !== gid || permissions !== mode) {
      failures.push(`${rel}: expected regular file 0:${gid} mode ${mode.toString(8)}, ` +
        `got ${st.isFile() ? "regular file" : "non-regular file"} ${st.uid}:${st.gid} mode ${permissions.toString(8)}`)
      return false
    }
    return true
  }
  await file("etc/shadow", 0o640, 42)
  await file("etc/gshadow", 0o640, 42)
  await file("usr/bin/su", 0o4755, 0)
  await file("usr/bin/passwd", 0o4755, 0)
  await file("usr/bin/chage", 0o2755, 42)
  await file("usr/bin/pkexec", 0o4755, 0, true)
  if (await file("usr/bin/sudo", 0o4755, 0, true)) {
    await file("etc/sudo.conf", 0o644, 0)
    await file("etc/sudoers", 0o440, 0)
  }
  if (await file("usr/bin/kwin_wayland", 0o755, 0, true)) {
    // Debian's kwin-wayland postinst installs this capability. An empty
    // getcap result is not an error exit, but still fails the metadata check.
    const kwin = join(tree, "usr/bin/kwin_wayland")
    const cap = spawnSync("getcap", ["-n", "--", kwin], { encoding: "utf8" })
    if (cap.status !== 0 || cap.stdout?.trim() !== `${kwin} cap_sys_nice=ep`) {
      failures.push("usr/bin/kwin_wayland: expected native cap_sys_nice=ep (requires host getcap)")
    }
  }
  if (failures.length) reject()
}

/**
 * @param {string} path
 * @returns {Promise<import("node:fs").Stats | null>}
 */
async function statIfPresent(path) {
  try {
    return await fsp.stat(path)
  } catch (e) {
    if (e.code === "ENOENT") return null
    throw e
  }
}

async function machineExists(name) {
  return !!(await statIfPresent(`${MACHINES_DIR}/${name}`))
}

/**
 * Install a tree into the machined store using the scope's mechanism.
 *
 * @param {SourceScope} scope
 * @param {Args} a
 * @returns {string} mechanism description
 */
function installByScope(scope, a) {
  return installTree(scope, a.source, `${MACHINES_DIR}/${a.name}`, a)
}

/**
 * Install a built tree as a subvolume at an arbitrary destination on any
 * btrfs filesystem -- the general form behind both machined installs
 * (machine-install-image) and tree-model deployment (tree-install).
 *
 * @param {string} scope - source scope from detectScope
 * @param {string} source - the built tree path
 * @param {string} dest - destination subvolume path
 * @param {Args} a - args (force)
 * @returns {string} mechanism description
 */
function installTree(scope, source, dest, a) {
  if (scope === "subvolume") {
    run("btrfs", ["subvolume", "snapshot", source, dest])
    return "btrfs subvolume snapshot (O(1))"
  }
  run("btrfs", ["subvolume", "create", dest])
  // -a alone silently ignores failures to preserve xattrs (including caps).
  run("cp", ["-a", "--preserve=xattr", "--reflink=always", `${source}/.`, `${dest}/`])
  return "subvolume + cp --reflink=always (~zero bytes)"
}

/**
 * tree-install NAME SOURCE --into DIR: install a built tree as subvolume
 * DIR/NAME on any btrfs filesystem. Explicit --into by design -- the tree
 * model is general btrfs delivery, not the machined store.
 *
 * @param {Args} a
 * @returns {Promise<string>} mechanism description
 */
async function treeInstall(a) {
  assertNativeBacking()
  if (!a.into) throw new Error(usage("tree-install"))
  await assertTreeMetadata(a.source)
  const scope = await detectScope(a.source)
  const dest = `${a.into}/${a.name}`
  if (await fsp.stat(dest).then(() => true, () => false)) {
    if (!a.force) throw new Error(`${dest} exists (use --force to replace)`)
    run("btrfs", ["subvolume", "delete", dest])
  }
  return installTree(scope, a.source, dest, a)
}

/**
 * tree-replicate NAME --from DIR (--to [USER@HOST:]DIR): snapshot-chain
 * send/receive of subvolume DIR/NAME. Creates a readonly snapshot
 * DIR/NAME@<stamp>, sends it (full, or -p delta against the snapshot in
 * the DIR/.tree-replicate/NAME.last marker) piped into a local or ssh
 * `btrfs receive`, and advances the marker only on success. Receive side
 * needs no compfuzor tooling -- plain btrfs.
 *
 * @param {Args} a
 */
async function treeReplicate(a) {
  if (!a.from || !a.to) throw new Error(usage("tree-replicate"))
  const src = `${a.from}/${a.name}`
  await fsp.stat(src).then(() => true, () => {
    throw new Error(`no subvolume ${src}`)
  })
  const markerDir = `${a.from}/.tree-replicate`
  await fsp.mkdir(markerDir, { recursive: true })
  const marker = `${markerDir}/${a.name}.last`
  const prev = (await fsp.readFile(marker, "utf8").catch(() => "")).trim()
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 12)
  const snap = `${src}@${stamp}`
  if (await fsp.stat(snap).then(() => true, () => false)) throw new Error(`snapshot ${snap} exists already`)
  run("btrfs", ["subvolume", "snapshot", "-r", src, snap])
  const sendArgs = prev ? ["send", "-p", `${a.from}/${prev}`, snap] : ["send", snap]
  const [sshHost, recvDir] = a.to.includes(":") ? [a.to.slice(0, a.to.indexOf(":")), a.to.slice(a.to.indexOf(":") + 1)] : ["", a.to]
  // STREAM the send into the receive: spawnSync buffers stdout (1MB
  // default) and kills multi-GB sends; these pipes must flow.
  const send = spawn("btrfs", sendArgs, { stdio: ["ignore", "pipe", "inherit"] })
  const recv = sshHost
    ? spawn("ssh", [sshHost, "--", "btrfs", "receive", recvDir], { stdio: ["pipe", "inherit", "inherit"] })
    : spawn("btrfs", ["receive", recvDir], { stdio: ["pipe", "inherit", "inherit"] })
  const exited = (p, what) => new Promise((res, rej) => {
    p.on("exit", (c) => {
      if (c === 0) res()
      else rej(new Error(`${what} failed (exit ${c})`))
    })
  })
  const recvDone = exited(recv, "btrfs receive").catch((e) => { throw new Error(`${e.message}; marker not advanced`) })
  const sendDone = exited(send, "btrfs send")
  send.stdout.pipe(recv.stdin)
  await Promise.all([sendDone, recvDone])
  await fsp.writeFile(marker, snap.slice(a.from.length + 1) + "\n")
  console.error(`tree-replicate: ${prev ? `delta from ${prev}` : "full"} ${snap} -> ${a.to}`)
}

/**
 * @param {Args} a
 * @returns {Promise<string>} mechanism description
 */
async function installImage(a) {
  assertNativeBacking()
  await assertTreeMetadata(a.source)
  const scope = await detectScope(a.source)
  if (await machineExists(a.name)) {
    if (!a.force) throw new Error(`${MACHINES_DIR}/${a.name} exists (use --force to replace)`)
    const r = spawnSync("machinectl", ["remove", a.name], { encoding: "utf8" })
    if (r.status !== 0) run("rm", ["-rf", `${MACHINES_DIR}/${a.name}`])
  }
  return installByScope(scope, a)
}

/**
 * Resolve which playbooks provision a machine, data-driven from the config
 * tree: CLI args win, then etc/provision/<name> (one playbook per line, #
 * comments) read from the working directory (the mkosi-git dir), then the
 * historical defaults. The association lives in ETC so subimages/tiers
 * declare their own provisioning without touching this bin.
 *
 * @param {Args} a
 * @returns {Promise<{source: string, playbooks: string[]}>}
 */
async function resolvePlaybooks(a) {
  if (a.playbooks.length > 0) return { source: "cli", playbooks: a.playbooks }
  const f = `etc/provision/${a.name}`
  try {
    const lines = (await fsp.readFile(f, "utf8"))
      .split("\n").map((s) => s.replace(/#.*/, "").trim()).filter(Boolean)
    if (lines.length > 0) return { source: f, playbooks: lines }
  } catch {}
  return { source: "defaults", playbooks: DEFAULT_PLAYBOOKS }
}

/**
 * Derive a playbook's in-machine deployment dir by house convention.
 * Playbooks are named TYPE[.INSTANCE].SCOPE.pb; INSTANCE defaults to `git`
 * for source checkouts (.src.pb, whose REPO lane renders under SRCS_DIR)
 * and `main` otherwise (vars/common.yaml NAME). Deployments address as
 * /opt/<TYPE>-<INSTANCE>: a real dir for opt/etc scopes, or the symlink the
 * src scope renders beside its /usr/local/src/<name> home. The result is
 * conventional — callers tolerate it not existing.
 *
 * @param {string} pb - playbook filename (e.g. "zim.opt.pb")
 * @returns {string} deployment path (e.g. "/opt/zim-main")
 */
function deploymentDir(pb) {
  const parts = pb.replace(/\.pb$/, "").split(".")
  const scope = parts[parts.length - 1]
  const instance = parts.length > 2 ? parts[1] : scope === "src" ? "git" : "main"
  // Suffix decides the base dir (house convention): .src -> /usr/local/src,
  // .etc -> /etc/opt, everything else (.opt/.pkg/.repo/.srv) -> /opt.
  const base = scope === "src" ? "/usr/local/src" : scope === "etc" ? "/etc/opt" : "/opt"
  return `${base}/${parts[0]}-${instance}`
}

/**
 * Run compfuzor user-mode playbooks inside a machine (nspawn direct-exec;
 * no boot). The host checkout is bind-mounted read-only.
 *
 * @param {Args} a
 */
async function provisionMachine(a) {
  const src = process.env.COMPFUZOR_CHECKOUT || "/home/rektide/src/compfuzor"
  const { source, playbooks } = await resolvePlaybooks(a)
  console.error(`machine-install: provisioning ${a.name} from ${source}: ${playbooks.join(" ")}`)
  await fsp.stat(src).catch(() => {
    throw new Error(`no compfuzor checkout at ${src} (set COMPFUZOR_CHECKOUT)`)
  })
  // Installed machines address by name; raw disk outputs (Format=disk, not
  // subvol-installable cross-fs) address by image path from var/output.
  const image = `var/output/${a.name}.raw`
  const tree = `var/output/${a.name}`
  const machine = `${MACHINES_DIR}/${a.name}`
  const installed = await statIfPresent(machine)
  let target
  let directory
  if (installed) {
    target = [`--machine=${a.name}`]
    if (installed.isDirectory()) directory = machine
  } else if ((await statIfPresent(tree))?.isDirectory()) {
    target = [`--directory=${tree}`]
    directory = tree
    console.error(`machine-install: ${a.name} not in ${MACHINES_DIR}; provisioning tree ${tree}`)
  } else if (await statIfPresent(image)) {
    target = [`--image=${image}`]
    console.error(`machine-install: ${a.name} not in ${MACHINES_DIR}; provisioning raw ${image}`)
    // RETIRED (2026-10-30): an offline systemd-repart grow used to run
    // here, expanding the root partition to the disk size before the
    // first exec. Dropped by operator call: the build's OutputSize margin
    // (~1G over content) is the provisioning headroom, and first boot
    // does the real sizing (shipped repart.d defs grow root -- Weight=10
    // -- and create swap). Smaller artifact, one less moving part.
  } else {
    throw new Error(`no machine ${a.name} in ${MACHINES_DIR} and no ${tree} directory or ${image} (cwd-relative)`)
  }
  if (directory) {
    await assertTreeMetadata(directory)
    const nativeIds = await Promise.all(["uid", "gid"].map((kind) => fsp.readFile(`/proc/self/${kind}_map`, "utf8")))
    if ([process.getuid(), process.geteuid(), process.getgid(), process.getegid()].some((id) => id !== 0) ||
        nativeIds.some((mapping) => mapping.trim().split(/\s+/).join(" ") !== "0 0 4294967295")) {
      throw new Error("run directory provisioning as native root (not root in a user namespace)")
    }
    // Never let a user namespace or .nspawn setting remap these IDs on disk.
    target.push("--private-users=no", "--private-users-ownership=off")
  }
  // No USERMODE: system-mode inside the machine is the house-correct shape
  // (system-scope deployment in-container + user wiring via install bins),
  // and USERMODE currently breaks compile_artifacts content templating
  // (play vars undefined at task-arg finalization) — ticketed separately.
  const script =
    'cd /opt/compfuzor && exec ansible-playbook -i "localhost," -c local' +
    " -e MODULES_BYPASS=True -e SYSTEMD_INSTALL_BYPASS=True" +
    ' -e SYSTEMD_THUNK_BYPASS=True "$@"'
  // One ansible-playbook invocation per playbook (each in its own nspawn
  // exec): multi-playbook invocations break play-var finalization in
  // compile_artifacts under the 2.19+ templating engine (ticketed), and
  // per-playbook runs match how compfuzor natively executes playbooks.
  // Bind the host node over /usr/local/bin/node: compfuzor's repo machinery
  // is TypeScript and Debian's node build cannot execute .ts (type
  // stripping removed downstream), while the host's node 26 runs it
  // natively. /usr/local/bin precedes /usr/bin in PATH, so tasks, shebangs
  // and pnpm all resolve to the capable node.
  const hostNode = process.env.COMPFUZOR_HOST_NODE || "/usr/bin/node"
  const nodeBind = []
  if (await fsp.stat(hostNode).then(() => true, () => false)) {
    nodeBind.push(`--bind-ro=${hostNode}:/usr/local/bin/node`)
  } else {
    console.error(`machine-install: warning: no host node at ${hostNode}; .ts scripts will fail`)
  }
  // Provision DNS: images shipping systemd-resolved carry a stub-symlink
  // /etc/resolv.conf (and an nsswitch `resolve` entry). In direct-exec
  // nspawn resolved never runs, /run is empty, the stub dangles, and
  // every name lookup dies -- apt survives only via the bare-IP cacher,
  // mise/pnpm/github fetches do not. Bind a working resolver config over
  // it: the host's real upstream file when the host itself runs resolved,
  // else the host's /etc/resolv.conf.
  const resolvSrc = await fsp.stat("/run/systemd/resolve/resolv.conf").then(() => true, () => false)
    ? "/run/systemd/resolve/resolv.conf"
    : "/etc/resolv.conf"
  const RESOLV_BIND = [`--bind-ro=${resolvSrc}:/etc/resolv.conf`]
  // Container PATH with mise shims APPENDED: source lanes (rust, nodejs)
  // exec cargo/rustc and other mise tools without an activated shell --
  // on the host these run from mise-activated shells, so appending the
  // shims dir is fidelity to "run the playbooks the way the host runs
  // them", not env injection redux (deployment-specific env like the
  // retired PNPM_ENV stays the bins' own job). Appended, never
  // prepended: /usr/local/bin deployment bins and the host-node bind
  // above keep precedence over shims.
  const PATH_ENV =
    "--setenv=PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/root/.local/share/mise/shims"
  // Prep (same nspawn context): corepack-enable pnpm/yarn shims into
  // /usr/local/bin. Source builds (nodejs subsystem) exec pnpm bare; the
  // host gets it from user tooling, containers need the system shim.
  // pnpm is plain JS, so Debian's node runs it; only compfuzor's .ts
  // machinery needs the host-node bind above.
  const prep = spawnSync(
    "systemd-nspawn",
    [
      "--quiet", ...target,
      `--bind-ro=${src}:/opt/compfuzor`, ...nodeBind, ...RESOLV_BIND, "--setenv=HOME=/root",
      "/bin/sh", "-c",
      "mkdir -p /root/.local/share/pnpm && command -v corepack >/dev/null 2>&1 && corepack enable --install-directory /usr/local/bin 2>/dev/null || true",
    ],
    { stdio: "inherit" },
  )
  if (prep.status !== 0) throw new Error(`provision prep failed (exit ${prep.status})`)
  for (const pb of playbooks) {
    console.error(`machine-install: ${a.name}: ${pb}`)
    const r = spawnSync(
      "systemd-nspawn",
      [
        "--quiet", ...target,
        `--bind-ro=${src}:/opt/compfuzor`, ...nodeBind, ...RESOLV_BIND, "--setenv=HOME=/root", PATH_ENV,
        "/bin/sh", "-c", script, "provision", pb,
      ],
      { stdio: "inherit" },
    )
    if (r.status !== 0) throw new Error(`provision failed for ${pb} (exit ${r.status})`)
  }
  // Install lanes: playbooks RENDER deployments; each deployment's
  // bin/install.sh composes its build+install+user-wiring lanes
  // (install-apt, build, install-*, install-user as declared). Run them
  // per deployment in the same nspawn context so apt installs, source
  // builds, and dotfile wiring land in the machine. Deployments without
  // an install.sh (mise: user wiring lives in its own bins plus zim's
  // channels) skip gracefully; a failing lane fails provisioning with the
  // same per-item semantics as the playbook loop.
  for (const pb of playbooks) {
    const dep = deploymentDir(pb)
    const install = `${dep}/bin/install.sh`
    console.error(`machine-install: ${a.name}: ${dep}: install lane`)
    const lane = spawnSync(
      "systemd-nspawn",
      [
        "--quiet", ...target,
        `--bind-ro=${src}:/opt/compfuzor`, ...nodeBind, ...RESOLV_BIND, "--setenv=HOME=/root", PATH_ENV,
        "/bin/bash", "-c",
        // pnpm env (PNPM_HOME + bin dirs on PATH) used to be injected
        // here by the runner; mise-pnpm's /usr/local/bin wrapper now
        // supplies it at exec time (see the RETIRED note above).
        'if [ ! -f "$1" ]; then echo "machine-install: no install.sh at $1 (skip)"; exit 0; fi\nexec bash "$1"',
        "lane", install,
      ],
      { stdio: "inherit" },
    )
    if (lane.status !== 0) throw new Error(`install lane failed for ${pb} (${install}, exit ${lane.status})`)
  }
  // Zim contributor imports: ZIM_MODULES materializes fragments plus a
  // register/import bridge per deployment (bin/install-zim-user.sh -> the
  // zim host's install-zim-context.sh import). Nothing else invokes that
  // bridge; without this sweep provider fragments never reach
  // ~/.config/zsh (observed: providers.d empty, no 90-atuin.conf,
  // no 12-mise-pnpm.conf while catalog modules assembled fine). Runs
  // after ALL lanes so the zim host deployment is fully assembled.
  for (const pb of playbooks) {
    const dep = deploymentDir(pb)
    const zimUser = `${dep}/bin/install-zim-user.sh`
    const z = spawnSync(
      "systemd-nspawn",
      [
        "--quiet", ...target,
        `--bind-ro=${src}:/opt/compfuzor`, ...nodeBind, ...RESOLV_BIND, "--setenv=HOME=/root", PATH_ENV,
        "--setenv=ZIM_HOST_DIR=/opt/zim-main",
        "/bin/bash", "-c",
        'if [ ! -f "$1" ] || [ ! -d "${ZIM_HOST_DIR:-}" ]; then exit 0; fi\n' +
          `echo "machine-install: ${dep}: zim user import"\n` +
          'exec bash "$1"',
        "zim", zimUser,
      ],
      { stdio: "inherit" },
    )
    if (z.status !== 0) throw new Error(`zim user import failed for ${pb} (${zimUser}, exit ${z.status})`)
  }
  // systemd-nspawn creates missing bind targets in the image, so the node
  // bind above leaves a 0-byte /usr/local/bin/node that shadows the distro
  // node on PATH after provisioning (breaking pnpm/corepack shims and any
  // `env node` shebang in the shipped machine). Remove exactly that stub —
  // empty and non-executable — in a bind-free nspawn so the final image
  // resolves a real node.
  const cleanup = spawnSync(
    "systemd-nspawn",
    [
      "--quiet", ...target, "--setenv=HOME=/root",
      "/bin/sh", "-c",
      'f=/usr/local/bin/node; if [ -f "$f" ] && [ ! -s "$f" ] && [ ! -x "$f" ]; then rm -f "$f"; echo "machine-install: removed empty node bind stub $f"; fi',
    ],
    { stdio: "inherit" },
  )
  if (cleanup.status !== 0) throw new Error(`node stub cleanup failed (exit ${cleanup.status})`)
}

/**
 * Create the sibling mode symlinks beside this file (run once after
 * installing the bin): machine-install-image, machine-install-provision.
 *
 * @param {string} invokedPath
 */
async function linkModes(invokedPath) {
  const self = await fsp.realpath(invokedPath)
  const dir = basename(self)
  const here = self.slice(0, self.length - dir.length)
  for (const mode of ["machine-install-image", "machine-install-provision", "status-machined", "machine-install-personalize", "tree-install", "tree-replicate"]) {
    await fsp.symlink(basename(self), here + mode).catch((e) => {
      if (e.code !== "EEXIST") throw e
    })
  }
  console.error(`machine-install: linked image/provision/status modes beside ${here}`)
}

main().catch((e) => {
  console.error(`machine-install: ${e.message}`)
  process.exit(1)
})

/**
 * Entry point.
 */
/**
 * status-machined: inventory our machine images and build artifacts.
 * Two pools: machined's store (imported/bootable machines) and the mkosi
 * deployment's var/output (built raws). Both accrue over iterations; this
 * lists name, apparent size, on-disk (sparse) size, and mtime so stale
 * artifacts can be deleted deliberately. Read-only -- deletion stays a
 * human decision (machinectl remove <name>; rm var/output/<file>).
 */
async function statusMachined() {
  const fmt = (n) => (n < 1024 ? `${n}M` : `${(n / 1024).toFixed(1)}G`)
  const row = (pool, name, apparent, disk, mtime) =>
    console.log(`${pool}\t${name}\t${fmt(apparent)}\t${fmt(disk)}\t${mtime.toISOString().slice(0, 16).replace("T", " ")}`)
  console.log("POOL\tNAME\tSIZE\tON-DISK\tMODIFIED")
  for (const entry of await fsp.readdir(MACHINES_DIR, { withFileTypes: true }).catch(() => [])) {
    if (entry.name === "raw") continue
    const p = join(MACHINES_DIR, entry.name)
    const st = await fsp.stat(p).catch(() => null)
    if (!st) continue
    const du = spawnSync("du", ["-sm", p], { encoding: "utf8" })
    const disk = Number(du.stdout?.split("\t")[0] || 0)
    row("machine", entry.name, Math.round(st.size / 1048576), disk, st.mtime)
  }
  const outdir = join(process.cwd(), "var", "output")
  for (const entry of await fsp.readdir(outdir, { withFileTypes: true }).catch(() => [])) {
    // mkosi's Output= leaves a symlink (mkosi-desktop -> mkosi-desktop.raw);
    // stat() follows it, double-counting the artifact. Skip same-dir links.
    if (entry.isSymbolicLink()) continue
    const p = join(outdir, entry.name)
    const st = await fsp.stat(p).catch(() => null)
    if (!st) continue
    let disk = Math.round(st.size / 1048576)
    if (entry.isDirectory()) {
      const du = spawnSync("du", ["-sm", p], { encoding: "utf8" })
      disk = Number(du.stdout?.split("\t")[0] || 0)
    }
    row("artifact", entry.name, Math.round(st.size / 1048576), disk, st.mtime)
  }
}

/**
 * machine-install-personalize: give a cloned image its own identity.
 * For spawning many hosts from one built image -- run on each copy
 * before first boot: sets the hostname (/etc/hostname + a 127.0.1.1
 * hosts entry, which also cures the sudo "unable to resolve host"
 * noise), re-forms the machine-id (empty /etc/machine-id + removed dbus
 * link -> systemd generates a fresh one on first boot), and regenerates
 * ssh host keys (old ones would be shared by every clone). Offline
 * (nspawn direct-exec, no boot), idempotent to re-run.
 *
 * @param {Args} a
 */
async function personalizeMachine(a) {
  const image = `var/output/${a.name}.raw`
  const tree = `var/output/${a.name}`
  let target
  if (await machineExists(a.name)) {
    target = [`--machine=${a.name}`]
  } else if (await fsp.stat(tree).then((s) => s.isDirectory()).catch(() => false)) {
    target = [`--directory=${tree}`]
  } else if (await fsp.stat(image).then(() => true, () => false)) {
    target = [`--image=${image}`]
  } else {
    throw new Error(`no machine ${a.name} in ${MACHINES_DIR} and no ${image} (cwd-relative)`)
  }
  console.error(`machine-install: personalizing ${a.name} (hostname=${a.hostname})`)
  const p = spawnSync(
    "systemd-nspawn",
    [
      "--quiet", ...target, `--setenv=HOSTNEW=${a.hostname}`,
      "/bin/sh", "-c",
      'set -e\n' +
        // hostname + hosts entry
        'echo "$HOSTNEW" > /etc/hostname\n' +
        "sed -i '/^127\\.0\\.1\\.1[[:space:]]/d' /etc/hosts 2>/dev/null || true\n" +
        'echo "127.0.1.1 $HOSTNEW" >> /etc/hosts\n' +
        // fresh machine-id (empty file = unformed; dbus link removed)
        ': > /etc/machine-id\n' +
        'rm -f /var/lib/dbus/machine-id\n' +
        // fresh ssh host keys (clones must not share them)
        'rm -f /etc/ssh/ssh_host_*\n' +
        'ssh-keygen -A >/dev/null\n' +
        'echo "machine-install: personalized: hostname=$HOSTNEW machine-id reformed ssh host keys regenerated"',
    ],
    { stdio: "inherit" },
  )
  if (p.status !== 0) throw new Error(`personalize failed for ${a.name} (exit ${p.status})`)
}

async function main() {
  const a = parse(process.argv.slice(2))
  if (a.link) return linkModes(process.argv[1])
  if (a.mode === "status") {
    await statusMachined()
  } else if (a.mode === "check-tree") {
    await assertTreeMetadata(a.source)
    console.error(`machine-install: ${a.source} passed Debian metadata checks`)
  } else if (a.mode === "personalize") {
    await personalizeMachine(a)
  } else if (a.mode === "tree-install") {
    console.error(`tree-install: ${a.name} -> ${a.into} via ${await treeInstall(a)}`)
  } else if (a.mode === "tree-replicate") {
    await treeReplicate(a)
  } else if (a.mode === "provision") {
    await provisionMachine(a)
    console.error(`machine-install: provisioned ${a.name}`)
  } else if (a.mode === "image") {
    console.error(`machine-install: ${a.name} installed via ${await installImage(a)}`)
  } else {
    console.error(`machine-install: ${a.name} installed via ${await installImage(a)}`)
    await provisionMachine(a)
    console.error(`machine-install: provisioned ${a.name}`)
  }
}
