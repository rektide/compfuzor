import { createHash, randomUUID } from 'node:crypto'
import { constants, type BigIntStats } from 'node:fs'
import { link, lstat, mkdir, open, readdir, realpath, rename, unlink } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { fragmentOptions, fstabChange, optionPlan, parseChange, parseSpec, planFstab } from './options.ts'

const usage = `usage: mount-options <plan|edit|status> --fstab FILE --mount POINT OPTIONS [--json]
       mount-options <plan|edit|status> --fstab FILE --spec FILE [--json]
       mount-options <plan|edit|status> --unit FILE --unit-path DIR [--unit-path DIR ...] OPTIONS [--json]

OPTIONS: --assert TOKEN and/or --remove KEY, each repeatable.
The fstab spec is a mountpoint-to-change JSON object: {"/":{"assert":["noatime"],"remove":["relatime"]}}.
For a unit, list every lookup directory in the intended scope, including the unit's parent.
Competing fragments and drop-ins are refused. Edits use an adjacent managed drop-in, not the base unit.
Plan and status never write. Status checks only the named files, not the running system.
Exit: 0 success/in-sync, 1 status drift, 2 invalid input, unsupported scope or I/O error.`

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
async function leaf(path: string) {
  return lstat(path, { bigint: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null
    throw error
  })
}

function same(a: BigIntStats, b: BigIntStats): boolean {
  return a.dev === b.dev && a.ino === b.ino && a.ctimeNs === b.ctimeNs && a.mtimeNs === b.mtimeNs
}

async function read(path: string) {
  const expected = await leaf(path)
  if (!expected?.isFile() || expected.nlink !== 1n) throw new Error(`not a single-link regular file: ${path}`)
  const fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = await fd.stat({ bigint: true })
    if (!same(expected, stat)) throw new Error(`file changed while opening: ${path}`)
    const text = decoder.decode(await fd.readFile())
    if (text.startsWith('\uFEFF') || text.includes('\0')) throw new Error(`unsupported BOM or NUL in ${path}`)
    if (!same(stat, await fd.stat({ bigint: true }))) throw new Error(`file changed while reading: ${path}`)
    return { text, stat }
  } finally { await fd.close() }
}

async function recheck(path: string, expected: BigIntStats | null) {
  const now = await leaf(path)
  if (expected ? !now || !same(expected, now) : now) throw new Error(`file changed after planning: ${path}`)
}

/** Publish a fully written and synced sibling; never overwrite an unexpected new file. */
async function write(path: string, text: string, previous: BigIntStats | null, base: BigIntStats, check: () => Promise<void>) {
  const tmp = join(dirname(path), `.mount-options-${randomUUID()}.tmp`)
  const fd = await open(tmp, 'wx', 0o600)
  try {
    try {
      await fd.writeFile(text)
      const st = await fd.stat({ bigint: true }), owner = previous ?? base
      if (st.uid !== owner.uid || st.gid !== owner.gid) await fd.chown(Number(owner.uid), Number(owner.gid))
      await fd.chmod(Number(previous ? previous.mode & 0o7777n : 0o600n | (base.mode & 0o044n)))
      await fd.sync()
    } finally { await fd.close() }
    await check()
    if (previous) await rename(tmp, path)
    else await link(tmp, path)
  } finally { await unlink(tmp).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error }) }
}

const dropInName = '50-mount-options.conf'
const digest = (options: string) => createHash('sha256').update(options).digest('hex')
const managedText = (base: string, options: string) =>
  `# mount-options: base-options-sha256=${digest(base)}\n[Mount]\nOptions=${options}\n`

async function unitScope(input: string, lookup: string[]) {
  const name = basename(input), stem = name.slice(0, -'.mount'.length)
  if (!name.endsWith('.mount') || !stem || /[^A-Za-z0-9_.:\\-]/.test(stem)) {
    throw new Error('expected an explicit, non-templated .mount file')
  }
  const directory = await realpath(dirname(input)), unit = join(directory, name)
  // Resolve aliases of lookup directories (e.g. /lib and /usr/lib), but never
  // follow aliases, masks or symlinks at a fragment or a relevant drop-in directory.
  const roots = new Set(await Promise.all(lookup.map(path => realpath(resolve(path)).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return resolve(path)
    throw error
  }))))
  if (!roots.has(directory)) throw new Error('--unit-path must include the named unit’s parent directory')
  const dirs = new Set([`${name}.d`, 'mount.d'])
  for (let i = stem.indexOf('-', 1); i !== -1; i = stem.indexOf('-', i + 1)) dirs.add(`${stem.slice(0, i + 1)}.mount.d`)
  const drop = join(directory, `${name}.d`, dropInName)
  async function refuseCompeting() {
    for (const root of roots) {
      const fragment = join(root, name)
      if (fragment !== unit && await leaf(fragment)) throw new Error(`competing unit fragment or mask: ${fragment}`)
      for (const subdir of dirs) {
        const path = join(root, subdir), st = await leaf(path)
        if (!st) continue
        if (!st.isDirectory()) throw new Error(`unsupported drop-in directory: ${path}`)
        for (const entry of await readdir(path)) {
          const candidate = join(path, entry)
          if (entry.endsWith('.conf') && candidate !== drop) throw new Error(`competing drop-in: ${candidate}`)
        }
      }
    }
  }
  await refuseCompeting()
  return { unit, drop, refuseCompeting }
}

export async function main(argv: string[]) {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: {
    fstab: { type: 'string' }, mount: { type: 'string' }, spec: { type: 'string' },
    unit: { type: 'string' }, 'unit-path': { type: 'string', multiple: true, default: [] },
    assert: { type: 'string', multiple: true, default: [] }, remove: { type: 'string', multiple: true, default: [] },
    json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  } })
  if (values.help) { console.log(usage); return 0 }
  const [action] = positionals
  if (positionals.length !== 1 || !['plan', 'edit', 'status'].includes(action)) throw new Error('expected plan, edit or status (see --help)')
  const { fstab, unit, mount, spec, 'unit-path': lookup } = values
  if (Boolean(fstab) === Boolean(unit) || (fstab && lookup.length) || (unit && (mount !== undefined || spec !== undefined || !lookup.length || lookup.some(path => !path)))) {
    throw new Error('select an explicit fstab or a unit with its lookup directories (see --help)')
  }
  const direct = () => parseChange({ assert: values.assert, remove: values.remove })
  let input: string, output: string, rows: ReturnType<typeof planFstab>['rows']
  if (fstab) {
    if (Boolean(mount) === Boolean(spec) || (spec && (values.assert.length || values.remove.length))) throw new Error('use --mount with options or an fstab --spec, not both')
    input = output = resolve(fstab)
    const changes = spec ? parseSpec(JSON.parse((await read(spec)).text)) : new Map([fstabChange(mount!, direct())])
    const original = await read(input)
    const plan = planFstab(original.text, changes)
    rows = plan.rows
    if (action === 'edit' && rows.some(row => row.changed)) {
      await write(output, plan.text, original.stat, original.stat, () => recheck(input, original.stat))
    }
  } else {
    const change = direct(), scope = await unitScope(resolve(unit!), lookup)
    input = scope.unit
    output = scope.drop
    const original = await read(input), base = fragmentOptions(original.text)
    // Validate the base even if an existing managed file supplies today's scalar.
    const basePlan = optionPlan(base, change, 'unit')
    const managed = await leaf(output) ? await read(output) : null
    let plan = basePlan
    if (managed) {
      const current = fragmentOptions(managed.text)
      if (managed.text !== managedText(base, current)) throw new Error(`unrecognized drop-in or base Options= changed: ${output}`)
      plan = optionPlan(current, change, 'unit')
    }
    rows = [{ target: basename(input), ...plan }]
    if (action === 'edit' && plan.changed) {
      await mkdir(dirname(output), { mode: 0o755 }).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'EEXIST') throw error
      })
      await scope.refuseCompeting()
      await write(output, managedText(base, plan.after), managed?.stat ?? null, original.stat, async () => {
        await scope.refuseCompeting()
        await recheck(input, original.stat)
        await recheck(output, managed?.stat ?? null)
      })
    }
  }
  const changed = rows.some(row => row.changed)
  if (values.json) console.log(JSON.stringify({ action, source: fstab ? 'fstab' : 'unit', input, output, rows }))
  else for (const { target, before, after, changed } of rows) {
    const summary = action === 'plan' && changed ? `${before || '<empty>'} -> ${after || '<empty>'}`
      : action === 'status' && changed ? 'DRIFT' : action === 'edit' && changed ? 'updated' : 'OK'
    console.log(`${target}\t${summary}`)
  }
  return action === 'status' && changed ? 1 : 0
}
