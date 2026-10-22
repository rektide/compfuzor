#!/usr/bin/env node

/**
 * machine-install — install a built OS tree into machined's image store
 * (/var/lib/machines) using same-filesystem btrfs mechanisms, so the
 * "import" costs ~zero bytes instead of importctl's full-copy translation.
 *
 * Mechanisms, chosen by the source's detected scope:
 *   subvolume  `btrfs subvolume snapshot`     O(1): metadata-only clone
 *   directory  `subvolume create` +           ~zero bytes: per-file extent
 *              `cp -a --reflink=always`       sharing into a fresh subvolume
 *
 * Scopes are progressive — not every source shape is wired yet. Highest
 * value first: mkosi Format=directory outputs (the console tier), whether
 * mkosi materialized them as subvolumes (UseSubvolumes) or plain dirs.
 *   implemented: subvolume | directory
 *   planned:     raw-gpt (loop-mount + extract — cross-fs, NOT extent-free),
 *                oci (layer unpack), tar (stream)
 * Cross-fs note: reflink/snapshot never cross btrfs filesystems. A GPT raw
 * holds its own btrfs behind a loop device, so no native path exists there —
 * that scope shells out to a real copy (importctl import-raw) on purpose.
 *
 * After install: machinectl list-images / start NAME; machinectl clone does
 * the O(1) snapshot on the machined side. Remove with machinectl remove NAME
 * (extents shared with the build artifact persist until both sides drop).
 *
 * Usage: machine-install.ts [--force] NAME SOURCE_DIR
 */

/** @typedef {"subvolume" | "directory" | "raw-gpt" | "oci" | "tar"} SourceScope */

/** @typedef {{name: string, source: string, force: boolean}} Args */

const { parseArgs } = require("node:util")
const { spawnSync } = require("node:child_process")
const fsp = require("node:fs/promises")

const MACHINES_DIR = "/var/lib/machines"

/**
 * Run a command to completion, failing loudly with captured output.
 * Lets errors propagate with their cause (no catch-and-print here).
 *
 * @param {string} file - executable to run
 * @param {string[]} args - argv, verbatim
 * @param {object} [opts] - extra spawnSync options
 * @returns {string} stdout, trimmed
 */
function run(file, args, opts = {}) {
  const r = spawnSync(file, args, { encoding: "utf8", ...opts })
  if (r.status !== 0) {
    throw new Error(
      `${file} ${args.join(" ")} failed (exit ${r.status}):\n${(r.stderr || "").trim()}`,
    )
  }
  return (r.stdout || "").trim()
}

/**
 * Parse CLI arguments. Usage errors become clean CLI errors.
 *
 * @param {string[]} argv - process argv after the script path
 * @returns {Args} name + source dir + force flag
 */
function parse(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: true,
    options: { force: { type: "boolean" } },
  })
  if (positionals.length !== 2) {
    throw new Error("usage: machine-install.ts [--force] NAME SOURCE_DIR")
  }
  return { name: positionals[0], source: positionals[1], force: !!values.force }
}

/**
 * Detect which installable scope a source path is.
 * Only the btrfs-backed shapes are wired; anything else is named
 * explicitly so adding a scope is a deliberate extension.
 *
 * @param {string} source - path to the built tree
 * @returns {Promise<SourceScope>} scope for installByScope
 */
async function detectScope(source) {
  const st = await fsp.stat(source)
  if (!st.isDirectory()) throw new Error(`source is not a directory: ${source}`)
  const isSubvol = spawnSync("btrfs", ["subvolume", "show", source]).status === 0
  return isSubvol ? "subvolume" : "directory"
}

/**
 * Assert the two native mechanisms' preconditions: root, and a btrfs-backed
 * machined store. /var/lib/machines is usually not its own mountpoint, so
 * resolve the containing mount with findmnt --target.
 */
function assertNativeBacking() {
  if (process.getuid() !== 0) throw new Error("must run as root (machined store is root-owned)")
  const fstype = run("findmnt", ["-n", "-o", "FSTYPE", "--target", MACHINES_DIR])
  if (fstype !== "btrfs") {
    throw new Error(`${MACHINES_DIR} is on ${fstype}, not btrfs — no native path`)
  }
}

/**
 * True when a machine image of this name already occupies the store.
 *
 * @param {string} name - machine image name
 * @returns {Promise<boolean>}
 */
async function machineExists(name) {
  try {
    await fsp.stat(`${MACHINES_DIR}/${name}`)
    return true
  } catch {
    return false
  }
}

/**
 * Install a tree into the machined store using the scope's mechanism.
 *
 * @param {SourceScope} scope - from detectScope
 * @param {Args} a - parsed arguments
 * @returns {string} human description of the mechanism used
 */
function installByScope(scope, a) {
  const dest = `${MACHINES_DIR}/${a.name}`
  if (scope === "subvolume") {
    run("btrfs", ["subvolume", "snapshot", a.source, dest])
    return "btrfs subvolume snapshot (O(1))"
  }
  run("btrfs", ["subvolume", "create", dest])
  run("cp", ["-a", "--reflink=always", `${a.source}/.`, `${dest}/`])
  return "subvolume + cp --reflink=always (~zero bytes)"
}

/**
 * @param {Args} a
 * @returns {Promise<{mechanism: string, scope: SourceScope}>}
 */
async function install(a) {
  assertNativeBacking()
  const scope = await detectScope(a.source)
  if (await machineExists(a.name)) {
    if (!a.force) throw new Error(`${MACHINES_DIR}/${a.name} exists (use --force to replace)`)
    // machinectl remove handles both raw and subvolume images; fall back to
    // rm -rf for anything the daemon refuses to name.
    const r = spawnSync("machinectl", ["remove", a.name], { encoding: "utf8" })
    if (r.status !== 0) run("rm", ["-rf", `${MACHINES_DIR}/${a.name}`])
  }
  const mechanism = installByScope(scope, a)
  return { mechanism, scope }
}

main()

/**
 * Entry point: parse, install, then point at the consumers.
 */
async function main() {
  const a = parse(process.argv.slice(2))
  const { mechanism, scope } = await install(a)
  console.error(`machine-install: ${a.name} installed via ${mechanism} (scope: ${scope})`)
  console.error(`next: machinectl list-images | machinectl start ${a.name} | machinectl clone ${a.name} <new>`)
}
