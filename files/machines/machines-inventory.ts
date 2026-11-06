#!/usr/bin/env node

/**
 * machines-inventory — petname-keyed ansible inventory for machined machines.
 *
 * Enumerates machine images and running machines from systemd-machined
 * (`machinectl list-images` / `machinectl list`), assigns each a STABLE
 * petname (adjective-noun, e.g. bright-kudu), and renders an ansible
 * inventory plus a human-readable petname table. The ticket is
 * compfuzor-mkosi-inventory; mkosi's machine tools are expected to consume
 * this system rather than grow their own.
 *
 * Machine records are DROP-INS on the Zim config pattern (inputs + drop-ins +
 * assembly), one file per machine, filename = machine name, `key=value`
 * lines, assembled from two inputs (user values win per key):
 *   seed  DIR/etc/machines.d/      playbook-rendered; regenerated —
 *                                  seeds only, never hand-edit
 *   user  ~/.config/machines/machines.d/   survives playbook re-renders;
 *                                  render writes newly assigned petnames
 *                                  here, individually readable/editable
 * Keys: petname=<adjective-noun> (required for inventory presence);
 * packages= is RESERVED (per-machine package/playbook combine case) —
 * parsed by nothing today, documented in the file headers and README.
 *
 * Verbs:
 *   render   refresh the inventory + table (assigns first-seen machines;
 *            writes files; idempotent)
 *   list     print the petname table to stdout; writes nothing
 *   gc       stub: report stale (removed) machines whose records would be
 *            reclaimed; changes nothing — nothing is auto-pruned, a future
 *            gc retires entries deliberately
 *
 * Petname stability contract: a machine keeps its petname for its whole
 * life; a removed machine's record (and its petname reservation) persists
 * until an explicit gc retires it.
 *
 * Migration: the former var/petnames.json single map is imported into
 * user drop-ins once (guarded by var/petnames.json.imported marker); the
 * json is then left in place (deliberate cleanup later) and never read
 * again.
 *
 * Inventory shape (default ~/.ansible/hosts):
 *   [machines]         <petname> ansible_host=<machine> ansible_user=root
 *                      — the machined name resolves via nss-mymachines
 *                      (nsswitch `mymachines`) WHILE THE MACHINE RUNS.
 *   [machines_chroot]  <petname>-chroot ansible_connection=chroot
 *                      ansible_host=/var/lib/machines/<machine>
 *                      — separate inventory names (a host in two groups
 *                      with different transports would merge vars and make
 *                      `ansible <petname>` ambiguous); chroot into the
 *                      machine's tree works while it is powered off.
 *                      (Named `machines_chroot`, not `machines:chroot`:
 *                      ansible's INI parser rejects unknown section
 *                      modifiers — verified against core 2.22.)
 *   [systems]          verbatim lines from DIR/etc/systems.conf, the
 *                      hand-maintained escape hatch for non-machined
 *                      systems.
 *
 * If the default inventory path is used and ~/.ansible.cfg does not exist,
 * render writes a minimal one pointing ansible at the inventory. An
 * existing ansible.cfg is never touched — a note is printed instead.
 *
 * SSH key gotcha: this host has no default-identity key (a naive
 * ~/.ssh/*.pub glob once grabbed an agent-guarded key), so pass the key
 * explicitly, e.g.
 *   ansible <petname> -m ping -e ansible_ssh_private_key_file=~/.ssh/dynabook
 * See DIR/etc/transports.md for the full how-we-run-ansible story.
 *
 * Conventions (files/mkosi/depsolve.ts is the model):
 *   - stdout is data only (the `list` table); narration goes to stderr
 *   - durable state lives under DIR/var and the user config dir, never /tmp
 *   - every flag has a MACHINES_* env fallback; flags always win
 */

/** @typedef {Record<string, string>} Keys */

/**
 * One assembled machine record. `keys` merges seed + user drop-in values
 * (user wins); `sources` names every input that contributed.
 *
 * @typedef {{machine: string, path: string, scope: string, keys: Keys, petname: (string | undefined)}} Record
 */

/** @typedef {{name: string, addresses: string[]}} RunningMachine */

/** @typedef {{petname: string, machine: string, state: string, addresses: string[]}} Row */

/** @typedef {{name: string, line: string, host: string}} SystemEntry */

/** @typedef {{verb: string, out: string, dropins: string}} Options */

const { spawnSync } = require("node:child_process")
const { mkdir, readFile, readdir, stat, writeFile } = require("node:fs/promises")
const { homedir } = require("node:os")
const { basename, dirname, isAbsolute, join } = require("node:path")
const { parseArgs } = require("node:util")

const HELP = `Usage: machines-inventory.ts VERB [options]

Maintain a petname-keyed ansible inventory for machined machines: stable
adjective-noun petnames per machine, an inventory at ~/.ansible/hosts, and
a human-readable petname table at ~/.ansible/petnames.

Machine records are drop-ins, one file per machine named for the machine
(key=value lines), assembled from two inputs, user values winning:
  seed  <DIR>/etc/machines.d/               playbook-rendered; seeds only
  user  ~/.config/machines/machines.d/      survives re-renders; render
                                            writes assigned petnames here
Keys: petname= (required); packages= reserved, parsed by nothing today.

Verbs:
  render        refresh inventory + table: first-seen machines get a new
                unused petname (written as a user drop-in), known machines
                keep theirs forever; removed machines keep their records
                (no auto-prune)
  list          print the petname table to stdout; writes nothing
  gc            stub: print stale records that would be reclaimed; changes
                nothing (a future gc retires records deliberately)

Options (flag wins over its MACHINES_* variable):
  --out PATH      inventory path [MACHINES_INVENTORY or ~/.ansible/hosts]
  --dropins PATH  user drop-in dir [MACHINES_DROPINS or
                  ~/.config/machines/machines.d]
  -h, --help      show this help

Files:
  DIR/etc/machines.d/     seed drop-ins (regenerated by the playbook)
  DIR/etc/systems.conf    hand-maintained [systems] extra hosts
  DIR/etc/transports.md   how we run ansible against machines (read me)
  <out>                   the ansible inventory
  <out dir>/petnames      petname -> machine [state] table
  ~/.ansible.cfg          written ONLY when absent and the default
                          inventory path is used; never overwritten
  DIR/var/petnames.json   LEGACY single map: imported once into user
                          drop-ins, then left alone (never read again)

Examples:
  bin/machines-inventory.ts render          # refresh inventory (idempotent)
  bin/machines-inventory.ts list            # peek without writing
  ansible <petname> -m ping -e ansible_ssh_private_key_file=~/.ssh/dynabook`

// Curated wordlists: lowercase, no spaces, memorable; combined in a
// deterministic walk order so a fresh map assigns the same petnames when
// the machine set is the same.
const ADJECTIVES = [
  "amber", "azure", "bold", "brave", "bright", "calm", "clever", "coral",
  "cozy", "crisp", "dapper", "eager", "gentle", "golden", "happy", "ivory",
  "jolly", "keen", "lively", "lucid", "mellow", "noble", "quick", "quiet",
  "rustic", "sage", "serene", "silver", "subtle", "swift", "tender",
  "urban", "velvet", "vivid", "warm", "zesty",
]
const NOUNS = [
  "axolotl", "badger", "beaver", "binturong", "bison", "capybara", "chamois",
  "civet", "cougar", "dingo", "dormouse", "duiker", "ermine", "ferret",
  "fossa", "gecko", "gibbon", "guanaco", "hedgehog", "heron", "ibex", "ibis",
  "jackal", "jerboa", "kinkajou", "koala", "kudu", "lemur", "lynx",
  "manatee", "marmot", "muntjac", "narwhal", "numbat", "ocelot", "okapi",
  "orangutan", "oryx", "otter", "puffin", "quokka", "quoll", "raccoon",
  "serow", "shrew", "sloth", "tapir", "tayra", "tuatara", "urial", "vicuna",
  "vole", "wallaby", "wolverine", "yak", "zebra",
]

class CliError extends Error {}

const script = __filename
const scriptDir = dirname(script)
// Installed as DIR/bin/machines-inventory.ts (raw bin, no wrapper: resolve
// the instance dir ourselves, like depsolve.ts); source-tree execution uses
// files/machines/.
const root = basename(scriptDir) === "bin" ? dirname(scriptDir) : scriptDir
const VAR_DIR = join(root, "var")
const LEGACY_MAP_FILE = join(VAR_DIR, "petnames.json")
const LEGACY_MARKER = `${LEGACY_MAP_FILE}.imported`
const SEED_DIR = join(root, "etc", "machines.d")
const SYSTEMS_CONF = join(root, "etc", "systems.conf")
const MACHINES_STORE = "/var/lib/machines"
const DEFAULT_OUT = join(homedir(), ".ansible", "hosts")

/** The default user drop-in dir (XDG-aware). */
function defaultDropins() {
  return join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "machines", "machines.d")
}

/** Abort with a user-facing error message and exit code 2. */
function fail(message) {
  throw new CliError(message)
}

/** Narrate to stderr; stdout is reserved for data. */
function note(message) {
  console.error(`machines-inventory: ${message}`)
}

/**
 * Run a command to completion, returning stdout. Captures output as
 * evidence; non-zero exit becomes a clean CLI error with stderr attached.
 *
 * @param {string} file - executable to run
 * @param {string[]} args - argv, verbatim
 * @returns {string} stdout
 */
function run(file, args) {
  const r = spawnSync(file, args, { encoding: "utf8" })
  if (r.error) {
    fail(r.error.code === "ENOENT" ? `${file} not found in PATH` : `${file}: ${r.error.message}`)
  }
  if (r.status !== 0) {
    throw new CliError(`${file} ${args.join(" ")} failed (exit ${r.status}):\n${(r.stderr || r.stdout || "").trim()}`)
  }
  return r.stdout
}

/**
 * Machine images known to machined, sorted. `machinectl list-images
 * --no-legend` columns: NAME TYPE RO USAGE CREATED MODIFIED; the name is
 * the first token (machine names never contain spaces).
 *
 * @returns {string[]}
 */
function machinectlImages() {
  return run("machinectl", ["list-images", "--no-legend"])
    .split("\n")
    .map((line) => line.trim().split(/\s+/)[0])
    .filter(Boolean)
    .sort()
}

/**
 * Running machines with their addresses, parsed defensively: the NAME
 * column is the first token; ADDRESSES sits between SERVICE and the TIME
 * column (which starts with a weekday followed by a date — the only
 * reliable anchor, since the OS column itself contains spaces). Addresses
 * may be multiple, `-`, or `…`-truncated; unusable ones are dropped.
 *
 * @returns {RunningMachine[]}
 */
function machinectlRunning() {
  const out = run("machinectl", ["list", "--no-legend"])
  const machines = []
  for (const line of out.split("\n")) {
    if (!line.trim()) continue
    const tokens = line.trim().split(/\s+/)
    const name = tokens[0]
    // TIME anchor: weekday token immediately followed by YYYY-MM-DD.
    let time = -1
    for (let i = 1; i < tokens.length - 1; i++) {
      if (/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/.test(tokens[i]) && /^\d{4}-\d{2}-\d{2}$/.test(tokens[i + 1])) {
        time = i
        break
      }
    }
    // Walk backwards from TIME while tokens look address-ish (ipv4/ipv6,
    // hex, `-` placeholder, or `…`-truncated); letters-only tokens (the
    // SERVICE column) end the walk.
    const addresses = []
    for (let i = time - 1; i >= 0; i--) {
      const token = tokens[i]
      if (!/^[-a-fA-F0-9:.…[\]%]+$/.test(token)) break
      if (token !== "-" && !token.includes("…")) addresses.unshift(token)
    }
    machines.push({ name, addresses })
  }
  return machines.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
}

/**
 * Parse one drop-in file: `key=value` lines, `#` comments, blank lines
 * skipped. Values are taken verbatim (trimmed). Malformed lines are
 * reported and skipped — a hand-edited record must never abort render.
 *
 * @param {string} path
 * @returns {Promise<Keys>}
 */
async function parseDropin(path) {
  let text = ""
  try {
    text = await readFile(path, "utf8")
  } catch (error) {
    note(`WARNING: cannot read drop-in ${path}: ${error.message}`)
    return {}
  }
  /** @type {Keys} */
  const keys = {}
  for (const raw of text.split("\n")) {
    const line = raw.trim()
    if (!line || line.startsWith("#")) continue
    const eq = line.indexOf("=")
    if (eq <= 0) {
      note(`WARNING: ${path}: not key=value, skipped: ${line}`)
      continue
    }
    keys[line.slice(0, eq).trim()] = line.slice(eq + 1).trim()
  }
  return keys
}

/**
 * Read every drop-in in one input dir. Machine name = filename; dotfiles
 * and subdirectories are skipped.
 *
 * @param {string} dir
 * @returns {Promise<{machine: string, path: string, keys: Keys}[]>}
 */
async function readDropinDir(dir) {
  let entries = []
  try {
    entries = await readdir(dir)
  } catch {
    return []
  }
  const records = []
  for (const name of entries.sort()) {
    if (name.startsWith(".")) continue
    const path = join(dir, name)
    const st = await stat(path).catch(() => null)
    if (!st || !st.isFile()) continue
    records.push({ machine: name, path, keys: await parseDropin(path) })
  }
  return records
}

/**
 * Assemble machine records from the two inputs (Zim config drop-in pattern):
 * seed first, then user — per-key merge with user values winning.
 *
 * @param {string} userDir - resolved user drop-in dir
 * @returns {Promise<Map<string, Record>>}
 */
async function loadRecords(userDir) {
  const seeds = await readDropinDir(SEED_DIR)
  const users = await readDropinDir(userDir)
  /** @type {Map<string, Record>} */
  const records = new Map()
  for (const entry of [...seeds, ...users]) {
    const existing = records.get(entry.machine)
    const scope = existing ? `${existing.scope}+user` : entry.path.startsWith(SEED_DIR) ? "seed" : "user"
    records.set(entry.machine, {
      machine: entry.machine,
      path: entry.path,
      scope,
      keys: { ...(existing?.keys || {}), ...entry.keys },
      petname: entry.keys.petname || existing?.petname,
    })
  }
  const byPetname = new Map()
  for (const record of records.values()) {
    if (!record.petname) continue
    const clash = byPetname.get(record.petname)
    if (clash) note(`WARNING: petname ${record.petname} claimed by both ${clash} and ${record.machine}`)
    else byPetname.set(record.petname, record.machine)
  }
  return records
}

/**
 * Mint the first unused petname in deterministic wordlist walk order.
 * Reservations include stale records: a removed machine keeps its petname
 * reserved until gc retires it, so live machines never reuse the name.
 *
 * @param {Set<string>} used - every petname already reserved in records
 * @returns {string}
 */
function mintPetname(used) {
  for (const adjective of ADJECTIVES) {
    for (const noun of NOUNS) {
      const candidate = `${adjective}-${noun}`
      if (!used.has(candidate)) return candidate
    }
  }
  fail("wordlists exhausted — extend ADJECTIVES/NOUNS")
}

/**
 * Parse DIR/etc/systems.conf: user-editable extra hosts, one ansible
 * inventory line per name, `#` comments. Missing file = no systems.
 *
 * @returns {Promise<SystemEntry[]>}
 */
async function parseSystems() {
  let text
  try {
    text = await readFile(SYSTEMS_CONF, "utf8")
  } catch {
    return []
  }
  const systems = []
  for (const raw of text.split("\n")) {
    const line = raw.trim()
    if (!line || line.startsWith("#")) continue
    const host = line.match(/ansible_host=(\S+)/)
    systems.push({ name: line.split(/\s+/)[0], line, host: host ? host[1] : "?" })
  }
  return systems
}

/**
 * Write one user drop-in record (the drop-in dir is the mutable state:
 * it survives playbook re-renders and is individually editable).
 *
 * @param {string} userDir
 * @param {string} machine
 * @param {string} petname
 * @param {string[]} originLines - provenance comment lines
 */
async function writeUserDropin(userDir, machine, petname, originLines) {
  await mkdir(userDir, { recursive: true })
  const body = [
    `# machines.d drop-in record for ${machine}`,
    `# assembled from the seed ${SEED_DIR}/ (regenerated; seeds only) and`,
    `# user drop-ins ${userDir}/ (survive re-renders; user values win).`,
    "# One file per machine, named for the machine; key=value lines.",
    "# keys: petname=<adjective-noun> — stable for the machine's life",
    "#       packages=... — RESERVED (per-machine package/playbook",
    "#         combine case); parsed by nothing today",
    ...originLines,
    `petname=${petname}`,
    "",
  ]
  await writeFile(join(userDir, machine), body.join("\n"))
}

/**
 * One-time migration of the legacy var/petnames.json single map into user
 * drop-ins. Guarded by var/petnames.json.imported: after the marker is
 * written the json is left in place (deliberate cleanup later) and never
 * read again.
 *
 * @param {string} userDir
 * @returns {Promise<string[]>} narration lines, one per imported assignment
 */
async function migrateLegacyMap(userDir, records) {
  const markerExists = await stat(LEGACY_MARKER).then(
    () => true,
    () => false,
  )
  if (markerExists) return []
  /** @type {{assignments?: Record<string, {petname?: string, assigned?: string}>} | null} */
  let legacy = null
  try {
    legacy = JSON.parse(await readFile(LEGACY_MAP_FILE, "utf8"))
  } catch {
    legacy = null
  }
  const imported = []
  if (legacy && legacy.assignments && typeof legacy.assignments === "object") {
    for (const machine of Object.keys(legacy.assignments).sort()) {
      const petname = legacy.assignments[machine]?.petname
      if (!petname) continue
      if (records.has(machine)) {
        note(`migration: ${machine} already has a drop-in record; legacy assignment left in the json`)
        continue
      }
      await writeUserDropin(userDir, machine, petname, [`# imported from var/petnames.json (assigned ${legacy.assignments[machine]?.assigned || "?"})`])
      imported.push(`${petname} -> ${machine}`)
    }
  }
  await mkdir(VAR_DIR, { recursive: true })
  await writeFile(LEGACY_MARKER, `migrated ${new Date().toISOString()}: ${imported.length} assignment(s) imported into user drop-ins\nlegacy ${LEGACY_MAP_FILE} left in place (deliberate cleanup later); never read again\n`)
  if (imported.length) note(`migrated legacy map: ${imported.join(", ")}`)
  return imported
}

/**
 * Gather live state and assembled records; assign petnames to first-seen
 * machines when `assign` (render — written as user drop-ins); when false
 * (list) unassigned machines render with an `(unassigned)` placeholder
 * and nothing is written.
 *
 * @param {boolean} assign - assign petnames to first-seen machines
 * @param {string} userDir - user drop-in dir
 * @returns {Promise<{rows: Row[], fresh: string[], records: Map<string, Record>, live: string[]}>}
 */
async function gather(assign, userDir) {
  const images = machinectlImages()
  const running = machinectlRunning()
  const records = await loadRecords(userDir)
  const imported = await migrateLegacyMap(userDir, records)
  // Re-assemble only when migration wrote drop-ins, so the rows below
  // always reflect what is on disk.
  const assembled = imported.length ? await loadRecords(userDir) : records
  const used = new Set([...assembled.values()].map((r) => r.petname).filter(Boolean))
  const live = [...new Set([...images, ...running.map((m) => m.name)])].sort()
  const fresh = []
  for (const name of live) {
    if (assembled.get(name)?.petname) continue
    if (!assign) continue
    const petname = mintPetname(used)
    used.add(petname)
    await writeUserDropin(userDir, name, petname, [`# assigned by machines-inventory render`])
    assembled.set(name, { machine: name, path: join(userDir, name), scope: "user", keys: { petname }, petname })
    fresh.push(`${petname} -> ${name}`)
  }
  const runningSet = new Set(running.map((m) => m.name))
  /** @type {Row[]} */
  const rows = []
  for (const name of live) {
    const petname = assembled.get(name)?.petname || "(unassigned)"
    rows.push({
      petname,
      machine: name,
      state: runningSet.has(name) ? "running" : "powered-off",
      addresses: running.find((m) => m.name === name)?.addresses || [],
    })
  }
  // Stale records: removed machines persist until an explicit gc.
  for (const name of [...assembled.keys()].sort()) {
    if (!live.includes(name)) {
      rows.push({
        petname: assembled.get(name).petname || "(no petname)",
        machine: name,
        state: "stale (removed; gc would reclaim)",
        addresses: [],
      })
    }
  }
  // Hand-maintained systems ride the table for one-stop reference.
  for (const system of await parseSystems()) {
    rows.push({ petname: system.name, machine: system.host, state: "system (hand-maintained)", addresses: [] })
  }
  return { rows, fresh, records: assembled, live }
}

/**
 * The petname -> machine [state] table, aligned to the widest cells.
 *
 * @param {Row[]} rows
 * @param {string[]} headerLines - leading comment lines
 * @returns {string}
 */
function petnameTable(rows, headerLines) {
  const pad = (value, width) => value.padEnd(width + 2)
  const petnameWidth = Math.max("petname".length, ...rows.map((r) => r.petname.length))
  const machineWidth = Math.max("machine".length, ...rows.map((r) => r.machine.length))
  const lines = [...headerLines, `${pad("petname", petnameWidth)}${pad("machine", machineWidth)}state`]
  for (const row of rows) {
    const addresses = row.addresses.length ? `  (${row.addresses.join(", ")})` : ""
    lines.push(`${pad(row.petname, petnameWidth)}${pad(row.machine, machineWidth)}${row.state}${addresses}`)
  }
  return `${lines.join("\n")}\n`
}

/**
 * The ansible inventory: [machines] over ssh (running machines resolve via
 * nss-mymachines), [machines_chroot] over chroot transport (works powered
 * off, distinct inventory names so transports never merge), [systems]
 * verbatim from etc/systems.conf. Stale records stay out of the inventory
 * (their names no longer resolve) but persist as drop-ins.
 *
 * @param {Row[]} rows - live machine rows first, then stale/system rows
 * @param {string} confPath - systems.conf path for the header comment
 * @returns {string}
 */
function renderInventory(rows, confPath) {
  const machines = rows.filter((r) => r.state === "running" || r.state === "powered-off")
  const systems = rows.filter((r) => r.state === "system (hand-maintained)")
  return [
    "# generated by machines-inventory render — do not edit",
    "# [machines]         ssh to machined machines; ansible_host is the",
    "#                    machined name, resolved by nss-mymachines while",
    "#                    the machine runs",
    "# [machines_chroot]  chroot transport into /var/lib/machines/<machine>,",
    "#                    usable while the machine is powered off; distinct",
    "#                    <petname>-chroot names keep transports unambiguous",
    `# [systems]          hand-maintained, from ${confPath} (verbatim)`,
    "# machine records: machines.d drop-ins (see DIR/etc/transports.md)",
    "",
    "[machines]",
    ...machines.map((r) => `${r.petname} ansible_host=${r.machine} ansible_user=root`),
    "",
    "[machines_chroot]",
    ...machines.map((r) => `${r.petname}-chroot ansible_connection=chroot ansible_host=${MACHINES_STORE}/${r.machine}`),
    "",
    "[systems]",
    ...systems.map((r) => r.line),
    "",
  ].join("\n")
}

/**
 * Wire ansible to the rendered inventory: write ~/.ansible.cfg ONLY when
 * it does not exist (a user's ansible.cfg is never touched — print a note
 * instead). Only applies when rendering the default inventory path.
 *
 * @param {string} out - resolved inventory path
 */
async function wireAnsibleCfg(out) {
  if (out !== DEFAULT_OUT) return
  const cfgPath = join(homedir(), ".ansible.cfg")
  let existing = null
  try {
    existing = await readFile(cfgPath, "utf8")
  } catch {}
  if (existing === null) {
    await writeFile(cfgPath, `# generated by machines-inventory render — do not edit\n[defaults]\ninventory = ${DEFAULT_OUT}\n`)
    note(`wrote ${cfgPath} (was absent) with inventory = ${DEFAULT_OUT}`)
  } else {
    note(`NOTE: ${cfgPath} exists, left untouched — ensure it sets "inventory = ${DEFAULT_OUT}" to use this inventory by default`)
  }
}

/** Expand a leading ~ in user-supplied paths. */
function expandHome(path) {
  if (path === "~") return homedir()
  if (path.startsWith("~/")) return join(homedir(), path.slice(2))
  return path
}

/**
 * Parse CLI arguments. Usage errors become clean CLI errors.
 *
 * @param {string[]} argv - process argv after the script path
 * @returns {Options}
 */
function parse(argv) {
  let values
  let positionals
  try {
    ;({ values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: { out: { type: "string" }, dropins: { type: "string" }, help: { type: "boolean", short: "h" } },
    }))
  } catch (error) {
    fail(`${error.message} (see --help)`)
  }
  if (values.help) {
    console.log(HELP)
    process.exit(0)
  }
  const verb = positionals[0] || ""
  if (!["render", "list", "gc"].includes(verb)) {
    fail(`unknown verb: ${verb || "(none)"} (want render | list | gc)`)
  }
  const out = values.out !== undefined ? expandHome(values.out) : process.env.MACHINES_INVENTORY ? expandHome(process.env.MACHINES_INVENTORY) : DEFAULT_OUT
  if (!isAbsolute(out)) fail(`--out must be absolute: ${out}`)
  const dropins = values.dropins !== undefined ? expandHome(values.dropins) : process.env.MACHINES_DROPINS ? expandHome(process.env.MACHINES_DROPINS) : defaultDropins()
  if (!isAbsolute(dropins)) fail(`--dropins must be absolute: ${dropins}`)
  return { verb, out, dropins }
}

/** render: migrate, assign (user drop-ins), emit inventory + table (+ ansible.cfg wiring). */
async function render(out, userDir) {
  const { rows, fresh, records } = await gather(true, userDir)
  if (fresh.length) {
    note(`assigned ${fresh.length} new petname(s): ${fresh.join(", ")}`)
  } else {
    note(`no new machines; ${records.size} record(s) assembled from ${SEED_DIR} + ${userDir}`)
  }
  const outDir = dirname(out)
  await mkdir(outDir, { recursive: true })
  await writeFile(out, renderInventory(rows, SYSTEMS_CONF))
  note(`wrote inventory ${out}`)
  const tablePath = join(outDir, "petnames")
  await writeFile(tablePath, petnameTable(rows, ["# generated by machines-inventory render — do not edit", "# petname -> machine [state]; removed machines stay (stale) until a", "# deliberate gc retires them (gc is a stub today; nothing auto-prunes).", ""]))
  note(`wrote petname table ${tablePath}`)
  await wireAnsibleCfg(out)
}

/** list: print the petname table to stdout; writes nothing. */
async function list(userDir) {
  const { rows } = await gather(false, userDir)
  process.stdout.write(petnameTable(rows, ["# petname -> machine [state] (current machined state; `render` assigns", "# petnames to (unassigned) machines and refreshes the inventory).", ""]))
}

/** gc: stub — report stale records, change nothing. */
async function gc(userDir) {
  const { rows, records, live } = await gather(false, userDir)
  const stale = rows.filter((r) => r.state.startsWith("stale"))
  if (!stale.length) {
    note(`nothing stale: ${records.size} record(s), all live (${live.length} machine(s) in machined)`)
    return
  }
  console.log("stale machine records (machine removed from machined):")
  for (const row of stale) console.log(`  ${row.petname} -> ${row.machine} (record ${records.get(row.machine)?.path || "?"})`)
  note(`gc is a stub: ${stale.length} record(s) would be reclaimed; nothing changed — they persist until a deliberate gc`)
}

async function main() {
  const options = parse(process.argv.slice(2))
  if (options.verb === "render") await render(options.out, options.dropins)
  else if (options.verb === "list") await list(options.dropins)
  else await gc(options.dropins)
}

main().catch((error) => {
  if (error instanceof CliError) {
    console.error(`machines-inventory: error: ${error.message}`)
    process.exitCode = 2
  } else {
    console.error(error)
    process.exitCode = 1
  }
})
