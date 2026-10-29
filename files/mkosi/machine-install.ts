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
 * nspawn context. Default playbooks: mise2.opt.pb zim2.opt.pb. Composes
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

/** @typedef {"image" | "provision" | "all"} Mode */

/** @typedef {{mode: Mode, force: boolean, link: boolean, name: string, source: string, playbooks: string[]}} Args */

const { parseArgs } = require("node:util")
const { spawnSync } = require("node:child_process")
const { basename, join } = require("node:path")
const os = require("node:os")
const fsp = require("node:fs/promises")

const MACHINES_DIR = "/var/lib/machines"
// pnpm global operations (link -g, add -g) demand PNPM_HOME AND that the
// global bin dir be somewhere on PATH; pnpm >= 12 uses $PNPM_HOME/bin
// (older layout was PNPM_HOME itself). They go AFTER /usr/local/bin and
// the standard paths: pnpm add -g writes cmd-shims (npx tsx ...) that die
// in lane envs without npx, and they must not shadow compfuzor's own
// deployment bins at /usr/local/bin. Presence, not priority, satisfies
// pnpm's check.
const PNPM_ENV = [
  "--setenv=PNPM_HOME=/root/.local/share/pnpm",
  "--setenv=PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/root/.local/share/pnpm/bin:/root/.local/share/pnpm",
]
const DEFAULT_PLAYBOOKS = ["mise2.opt.pb", "zim2.opt.pb"]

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
  const explicit = positionals[0]
  if (explicit === "image" || explicit === "provision" || explicit === "all") {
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

/**
 * @param {string} name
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
 * @param {SourceScope} scope
 * @param {Args} a
 * @returns {string} mechanism description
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
 * @returns {Promise<string>} mechanism description
 */
async function installImage(a) {
  assertNativeBacking()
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
 * @param {string} pb - playbook filename (e.g. "zim2.opt.pb")
 * @returns {string} deployment path (e.g. "/opt/zim2-main")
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
  let target
  if (await machineExists(a.name)) {
    target = [`--machine=${a.name}`]
  } else if (await fsp.stat(image).then(() => true, () => false)) {
    target = [`--image=${image}`]
    console.error(`machine-install: ${a.name} not in ${MACHINES_DIR}; provisioning raw ${image}`)
    // Grow the root partition into the image's full size before anything
    // runs inside: mkosi (OutputSize=) sizes the DISK but repart sizes
    // partitions to content (observed: 11G root in a 24G disk, 353M free
    // -- provisioning's in-image builds then run on fumes). One offline
    // systemd-repart pass grows partition + ext4 in place. Def file matches
    // the existing root by type; --empty=allow leaves the other partitions
    // (ESP/swap) untouched.
    const defs = join(os.tmpdir(), "machine-install-grow.d")
    await fsp.mkdir(defs, { recursive: true })
    await fsp.writeFile(join(defs, "10-root.conf"), "[Partition]\nType=root\n")
    const { size } = await fsp.stat(image)
    const grow = spawnSync(
      "systemd-repart",
      ["--dry-run=no", `--size=${size}`, `--definitions=${defs}`, "--empty=allow", "--offline=yes", image],
      { stdio: "inherit" },
    )
    if (grow.status !== 0) throw new Error(`root grow failed for ${image} (systemd-repart exit ${grow.status})`)
  } else {
    throw new Error(`no machine ${a.name} in ${MACHINES_DIR} and no ${image} (cwd-relative)`)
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
  // Prep (same nspawn context): corepack-enable pnpm/yarn shims into
  // /usr/local/bin. Source builds (nodejs subsystem) exec pnpm bare; the
  // host gets it from user tooling, containers need the system shim.
  // pnpm is plain JS, so Debian's node runs it; only compfuzor's .ts
  // machinery needs the host-node bind above.
  const prep = spawnSync(
    "systemd-nspawn",
    [
      "--quiet", ...target,
      `--bind-ro=${src}:/opt/compfuzor`, ...nodeBind, "--setenv=HOME=/root", ...PNPM_ENV,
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
        `--bind-ro=${src}:/opt/compfuzor`, ...nodeBind, "--setenv=HOME=/root", ...PNPM_ENV,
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
  // an install.sh (mise2: user wiring lives in its own bins plus zim2's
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
        `--bind-ro=${src}:/opt/compfuzor`, ...nodeBind, "--setenv=HOME=/root", ...PNPM_ENV,
        "/bin/bash", "-c",
        // pnpm global ops (add -g/link -g) fail unless PNPM_HOME is also
        // on PATH ("global bin directory is not in PATH"); project-local
        // pnpm i does not care. PNPM_ENV supplies the variable.
        'export PATH="${PNPM_HOME:-/root/.local/share/pnpm}:$PATH"\n' +
          'if [ ! -f "$1" ]; then echo "machine-install: no install.sh at $1 (skip)"; exit 0; fi\nexec bash "$1"',
        "lane", install,
      ],
      { stdio: "inherit" },
    )
    if (lane.status !== 0) throw new Error(`install lane failed for ${pb} (${install}, exit ${lane.status})`)
  }
  // Zim contributor imports: ZIM_MODULES materializes fragments plus a
  // register/import bridge per deployment (bin/install-zim-user.sh -> the
  // zim2 host's install-zim-context.sh import). Nothing else invokes that
  // bridge; without this sweep provider fragments never reach
  // ~/.config/zsh/zim2 (observed: providers.d empty, no 90-atuin.conf,
  // no 12-mise-pnpm.conf while catalog modules assembled fine). Runs
  // after ALL lanes so the zim2 host deployment is fully assembled.
  for (const pb of playbooks) {
    const dep = deploymentDir(pb)
    const zimUser = `${dep}/bin/install-zim-user.sh`
    const z = spawnSync(
      "systemd-nspawn",
      [
        "--quiet", ...target,
        `--bind-ro=${src}:/opt/compfuzor`, ...nodeBind, "--setenv=HOME=/root", ...PNPM_ENV,
        "--setenv=ZIM_HOST_DIR=/opt/zim2-main",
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
      "--quiet", ...target, "--setenv=HOME=/root", ...PNPM_ENV,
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
  for (const mode of ["machine-install-image", "machine-install-provision"]) {
    await fsp.symlink(basename(self), here + mode).catch((e) => {
      if (e.code !== "EEXIST") throw e
    })
  }
  console.error(`machine-install: linked image/provision modes beside ${here}`)
}

main().catch((e) => {
  console.error(`machine-install: ${e.message}`)
  process.exit(1)
})

/**
 * Entry point.
 */
async function main() {
  const a = parse(process.argv.slice(2))
  if (a.link) return linkModes(process.argv[1])
  if (a.mode === "provision") {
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
