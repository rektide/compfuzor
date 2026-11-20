/** A destructive layout draft is a separate kind, policy and native execution lane. */
import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { mkdtemp, open, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { acquireTarget, assertPrivateNamespace, managedIdle, rebindDisk, withAccess, withDiskLock } from './access.ts'
import { arches, command, types, type Arch } from './devices.ts'
import { observeDisk, sameAttachment, seedParts, type Disk, type DiskIdentity } from './disk.ts'
import { array, diskIdentity, integer, literal, record, sha256, uuid, type Schema } from './plan-schema.ts'
import { canonicalData, exclusiveRecord, hash, readPlan, rootRequired, sameData, savePlan, trustedDirectory, type Intent, type SavedPlan } from './plan-store.ts'
import { seedFormatArgs } from './repart-args.ts'
import { defaultRoot } from './slots.ts'

const confNames = ['00-grub.conf', '10-esp.conf', '20-swap.conf', '50-root.conf'] as const
type Proposed = { type: string; offset: number; bytes: number; partuuid: string }
export type LayoutIntent = Intent & { kind: 'layout'; profile: 'seed'; arch: Arch; target: DiskIdentity; oldFingerprint: string;
  bytesAtRisk: number; seed: string; definitionsSha256: string; argumentsSha256: string; proposed: Proposed[] }
const partition: Schema<Proposed> = record({ type: uuid, offset: integer(0), bytes: integer(1), partuuid: uuid })
const decode: Schema<LayoutIntent> = record({ version: literal(1), kind: literal('layout'), policyRevision: literal(1), profile: literal('seed'),
  arch: literal('amd64', 'arm64'), target: diskIdentity, oldFingerprint: sha256, bytesAtRisk: integer(1), seed: uuid,
  definitionsSha256: sha256, argumentsSha256: sha256, proposed: array(partition, 4, 4) })

function assertMap(p: Proposed[], bytes: number, arch: Arch) {
  const expected = [types.bios, types.esp, types.swap, arches[arch].root]
  if (!sameData(p.map(a => a.type), expected) || p[0].bytes !== 1024 ** 2 || p[1].bytes !== 640 * 1024 ** 2 || p[2].bytes !== 6 * 1024 ** 3 ||
      p[3].bytes < 8 * 1024 ** 3 || p.some((part, i) => part.offset + part.bytes > bytes || i > 0 && p[i - 1].offset + p[i - 1].bytes > part.offset) ||
      new Set(p.map(s => s.partuuid)).size !== 4) throw new Error('unsupported seed layout or unexpected native proposed map')
}
export function decodeLayout(value: unknown): LayoutIntent {
  const p = decode(value)
  if (p.bytesAtRisk !== p.target.bytes || p.argumentsSha256 !== hash(canonicalData(seedFormatArgs(p.seed, true)))) throw new Error('inconsistent layout plan')
  assertMap(p.proposed, p.target.bytes, p.arch)
  return p
}

async function definitions() {
  // The same universal + seed overlay installed for repart; neither operation
  // trusts a command, a definition directory, or an executor path from JSON.
  const roots = [new URL('../repart/defs/', import.meta.url), new URL('../../repart-main/etc/defs/', import.meta.url)]
  for (const base of roots) {
    const defs = await Promise.all(confNames.map(name => readFile(new URL(`${name === '00-grub.conf' || name === '20-swap.conf' ? 'universal' : 'seed'}.d/${name}`, base), 'utf8'))).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== 'ENOENT') throw e
      return null
    })
    if (defs) return Object.fromEntries(defs.map((v, i) => [confNames[i], v.replaceAll('@SWAP@', '6G')]))
  }
  throw new Error(`repart universal/seed definitions not installed (searched ${roots.map(root => fileURLToPath(root)).join(', ')})`)
}

async function fingerprint(d: Disk) {
  const s = JSON.parse(await command('wipefs', ['--no-act', '--json', '--output', 'OFFSET,TYPE,UUID,LABEL', '--', d.whole.name])).signatures
  if (!Array.isArray(s)) throw new Error('cannot read pre-format signatures')
  let table: unknown = null
  if (d.identity.gpt) {
    const t = JSON.parse(await command('sfdisk', ['--json', '--', d.whole.name])).partitiontable
    if (t.label !== 'gpt' || t.id?.toLowerCase() !== d.identity.gpt || !Array.isArray(t.partitions) || t.partitions.length !== d.children.length) throw new Error('pre-format GPT is inconsistent')
    const { device: _device, partitions, ...fields } = t
    table = { ...fields, partitions: partitions.map(({ node: _node, ...p }: Record<string, unknown>) => p) }
  } else if (s.some(p => ['gpt', 'dos', 'PMBR'].includes(p.type))) throw new Error('unsettled or corrupt partition table; inspect directly')
  return hash(canonicalData({ signatures: s, table }))
}

async function runLayout(disk: Disk, defs: Record<string, string>, seed: string, arch: Arch, dry: boolean, check: () => Promise<void>) {
  const dir = await mkdtemp('/run/seedctl-defs-')
  try {
    for (const name of confNames) await writeFile(join(dir, name), defs[name], { flag: 'wx', mode: 0o600 })
    const architecture = arch === 'amd64' ? 'x86-64' : 'arm64'
    const block = await open(disk.whole.name, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    let result: string
    try {
      const held = await block.stat({ bigint: true })
      if (!held.isBlockDevice() || held.rdev !== (await stat(disk.whole.name, { bigint: true })).rdev) throw new Error('layout block handle changed')
      await check()
      await rebindDisk(disk)
      result = await command('systemd-repart', [`--definitions=${dir}`, ...seedFormatArgs(seed, dry), `--architecture=${architecture}`, '--json=short', `/proc/${process.pid}/fd/${block.fd}`])
    } finally { await block.close() }
    if (!dry) return []
    const mapped = { esp: types.esp, swap: types.swap, [`root-${architecture}`]: arches[arch].root }
    const rows = JSON.parse(result)
    if (!Array.isArray(rows) || rows.length !== 4 || rows.some(r => r.activity !== 'create')) throw new Error('unexpected native layout preview')
    return rows.map(r => partition({ type: mapped[r.type as keyof typeof mapped] ?? r.type, offset: r.offset, bytes: r.raw_size, partuuid: r.uuid }))
  } finally { await rm(dir, { recursive: true }) }
}

export async function planLayout(input: string, arch: Arch, store?: string): Promise<{ intent: LayoutIntent; saved: SavedPlan<LayoutIntent> | null }> {
  rootRequired()
  const disk = await observeDisk(input)
  return withDiskLock(disk, async () => {
    await managedIdle(disk)
    const oldFingerprint = await fingerprint(disk), seed = randomUUID(), defs = await definitions()
    const proposed = await runLayout(disk, defs, seed, arch, true, () => managedIdle(disk))
    await rebindDisk(disk)
    if (await fingerprint(disk) !== oldFingerprint) throw new Error('target changed during layout preview')
    const intent = decodeLayout({ version: 1, kind: 'layout', policyRevision: 1, profile: 'seed', arch, target: disk.identity, bytesAtRisk: disk.identity.bytes,
      oldFingerprint, seed, definitionsSha256: hash(canonicalData(defs)), argumentsSha256: hash(canonicalData(seedFormatArgs(seed, true))), proposed })
    return { intent, saved: store ? await savePlan(store, intent, decodeLayout) : null }
  })
}

export type LayoutResult = { id: string; before: DiskIdentity; after: DiskIdentity; receipt: string; bootable: false }
export async function applyLayout(id: string, confirm: string, store: string, ns: string): Promise<LayoutResult> {
  await assertPrivateNamespace(ns)
  const p = (await readPlan(store, id, 'layout', decodeLayout)).intent, disk = await observeDisk(confirm)
  if (!sameData(disk.identity, p.target)) throw new Error('layout --confirm does not match the reviewed pre-format disk identity')
  return withDiskLock(disk, async () => {
    if (!sameData((await readPlan(store, id, 'layout', decodeLayout)).intent, p)) throw new Error('layout draft changed while locking')
    const defs = await definitions()
    if (hash(canonicalData(defs)) !== p.definitionsSha256) throw new Error('repart definitions changed after review')
    const checked = async () => {
      await managedIdle(disk)
      if (await fingerprint(disk) !== p.oldFingerprint) throw new Error('pre-format fingerprint changed since preview')
    }
    const proposed = await runLayout(disk, defs, p.seed, p.arch, true, checked)
    if (!sameData(proposed, p.proposed)) throw new Error('current native layout differs from reviewed draft')
    const dir = join(store, 'layouts')
    await trustedDirectory(dir, true)
    await checked()
    const attempt = await exclusiveRecord(dir, `${id}.attempt.json`, `${canonicalData({ id, before: p.target, oldFingerprint: p.oldFingerprint, at: new Date().toISOString() })}\n`).catch(e => {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('layout already attempted; inspect and review a new plan, not a replay')
      throw e
    })
    try {
      await runLayout(disk, defs, p.seed, p.arch, false, checked)
      await command('udevadm', ['settle', '--timeout=15'])
      const after = await observeDisk(confirm), parts = seedParts(after, p.arch)
      if (!sameAttachment(after, disk) || !sameData(after.identity.medium, disk.identity.medium) || after.identity.gpt === disk.identity.gpt ||
          !sameData(after.identity.partitions.map(({ type, start, bytes, partuuid }) => ({ type, offset: start * 512, bytes, partuuid })), p.proposed)) {
        throw new Error('kernel did not report the reviewed post-format layout')
      }
      await withAccess(ns, async a => {
        const { top, esp } = await acquireTarget(a, after, parts.arch, false)
        if (await defaultRoot(top.path) !== 5 || (await readdir(top.path)).length || (await readdir(esp.path)).length) throw new Error('new filesystem is not empty with Btrfs default ID 5')
      })
      const evidence = { id, before: p.target, after: after.identity, at: new Date().toISOString(), bootable: false as const }
      const receipt = await exclusiveRecord(dir, `${id}.complete.json`, `${canonicalData(evidence)}\n`)
      return { ...evidence, receipt }
    } catch (e) {
      throw new Error(`layout attempt failed or incomplete: ${(e as Error).message}. Inspect ${attempt} and the real disk; do not retry.`, { cause: e })
    }
  })
}
