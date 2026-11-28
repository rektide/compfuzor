/** Review and rebind a first-install intent, with no layout dependency. */
import { basename, join } from 'node:path'
import { entryId, manifest, type Manifest } from './boot.ts'
import type { Snapshot } from './btrfs.ts'
import { mountAt, mounts, rejectDescendants, type Arch, type Mount } from './devices.ts'
import { diskForDevice, idleDisk, observeDisk, sameAttachment, type Disk, type DiskIdentity } from './disk.ts'
import { bootManifest, diskIdentity, generationPath, integer, literal, nullable, array, record, sha256, slotPath, segment, text, u64, uuid, type Schema } from './plan-schema.ts'
import { canonicalData, exclusiveRecord, hash, sameData, planId, readPlan, savePlan, trustedBytes, trustedDirectory, type Intent, type SavedPlan } from './plan-store.ts'
import { seedSlotName } from './prepared.ts'
import { formatPlan, inspectInstall, provision, type CheckedInstall, type InstallOptions, type Plan, type Stop, type Until } from './provision.ts'
import { healer, profile, type PolicyUnit } from './seed-profile.ts'
import { schemePath } from './slots.ts'
import type { SeedArtifact } from './machine-seed.ts'

export type LiveBinding = { retained: string; slot: string; slotId: number; slotUuid: string; esp: string }
export type InstallIntent = Intent & { kind: 'first-install'; method: 'mounted' | 'live'; target: DiskIdentity; arch: Arch;
  source: Pick<Snapshot, 'name' | 'id' | 'uuid' | 'parentUuid' | 'receivedUuid' | 'sendUuid' | 'sendTransid' | 'receiveTransid'> &
    { disk: DiskIdentity; fs: string; generation: string; creationTransid: string; readOnly: true };
  live: LiveBinding | null; boot: Manifest; generation: string; flavor: string; tag: string | null; slot: string; retained: string;
  machineSeed: SeedArtifact;
  transport: { mode: 'full'; protocol: 2; encoding: 'plain'; compression: 'zstd:3' };
  config: { profile: typeof profile; fstab: string; units: PolicyUnit[]; identity: 'systemd first boot'; mask: string };
  selectors: { from: { defaultRootId: 5; pin: null }; to: { slot: string; pin: string } };
}
const decode: Schema<InstallIntent> = record({ version: literal(1), kind: literal('first-install'), policyRevision: literal(3),
  method: literal('mounted', 'live'), target: diskIdentity, arch: literal('amd64', 'arm64'),
  source: record({ disk: diskIdentity, fs: uuid, name: segment, id: integer(256), uuid, parentUuid: nullable(uuid),
    receivedUuid: nullable(uuid), sendUuid: uuid, readOnly: literal(true), generation: u64, creationTransid: u64,
    sendTransid: nullable(u64), receiveTransid: nullable(u64) }),
  live: nullable(record({ retained: generationPath, slot: slotPath, slotId: integer(256), slotUuid: uuid, esp: uuid })),
  boot: bootManifest,
  machineSeed: record({ bytes: integer(1, 1024 ** 3), sha256 }),
  generation: text(/^\d{8}$/), flavor: segment, tag: nullable(segment), slot: slotPath, retained: generationPath,
  transport: record({ mode: literal('full'), protocol: literal(2), encoding: literal('plain'), compression: literal('zstd:3') }),
  config: record({ profile: literal(profile), fstab: text(/^[\x20-\x7e\n]+$/, 4096),
    units: array(record({ name: text(/^[a-z0-9][a-z0-9.-]*\.(mount|automount)$/, 96), content: text(/^[\x20-\x7e\n]+$/, 2048),
      enable: nullable(text(/^[a-z0-9][a-z0-9.-]*\.target\.(requires|wants)$/, 96)) }), 7, 12),
    identity: literal('systemd first boot'), mask: literal(healer) }),
  selectors: record({ from: record({ defaultRootId: literal(5), pin: literal(null) }), to: record({ slot: slotPath, pin: segment }) }),
})
export function decodeInstall(value: unknown): InstallIntent {
  const p = decode(value), name = seedSlotName({ ...p, tag: p.tag ?? undefined })
  entryId(p.boot.id)
  if (!p.target.gpt || p.target.partitions.length !== 4 || p.slot !== schemePath('image', p.flavor, p.arch, name) ||
      p.retained !== `${p.slot}-ro` || basename(p.retained) !== p.source.name || p.live && (p.live.retained !== `${p.live.slot}-ro` || p.live.retained !== p.retained) ||
      p.source.sendUuid !== (p.source.receivedUuid ?? p.source.uuid) ||
      !(p.source.receivedUuid || p.source.parentUuid) || p.selectors.to.slot !== p.slot || p.selectors.to.pin !== p.boot.id ||
      p.boot.entry.path !== `loader/entries/${p.boot.id}` || (p.method === 'live') !== Boolean(p.live)) throw new Error('inconsistent first-install plan intent')
  return p
}

type BoundInstall = { intent: InstallIntent; target: Disk; sourceDisk: Disk; bootMount: Mount; sourceMount: Mount; sourceDevice: string; targetMounts: Mount[] }
export async function installIntent(opts: InstallOptions, checked: CheckedInstall, live: LiveBinding | null = null): Promise<BoundInstall> {
  const { plan: p, bundle, replication } = checked
  const s = replication.source
  const [target, sourceDisk, table] = await Promise.all([observeDisk(opts.disk), diskForDevice(s.fs.dev), mounts()])
  if (target.diskseq !== p.target.diskSeq || target.whole['maj:min'] !== p.target.diskDev || target.identity.gpt !== p.target.diskUuid ||
      [p.target.root, p.target.boot, p.target.bios, p.target.swap].some(part => !target.identity.partitions.some(d =>
        d.partuuid === part.partuuid && d.uuid === part.uuid && d.bytes === part.bytes)) ||
      sourceDisk.diskseq !== s.fs.diskSeq || sameAttachment(sourceDisk, target)) throw new Error('disk or filesystem binding changed, or source is on the destination')
  const bootMount = mountAt(table, p.stagedBoot.path)
  if (bootMount.fs === 'autofs') throw new Error('boot bundle is not mounted')
  rejectDescendants(table, p.stagedBoot.path)
  await idleDisk(target, [p.target.rootMount, p.target.espMount], true)
  const intent = decodeInstall({ version: 1, kind: 'first-install', policyRevision: 3,
    method: live ? 'live' : 'mounted', target: target.identity, arch: p.arch,
    source: { disk: sourceDisk.identity, fs: s.fs.uuid, name: s.name, id: s.id, uuid: s.uuid, parentUuid: s.parentUuid,
      receivedUuid: s.receivedUuid, sendUuid: s.sendUuid, readOnly: s.readOnly, generation: s.generation, creationTransid: s.creationTransid,
      sendTransid: s.sendTransid, receiveTransid: s.receiveTransid }, live, boot: manifest(bundle), generation: p.generation,
    flavor: opts.flavor, tag: p.tag ?? null, slot: p.slot, retained: p.retained, machineSeed: p.machineSeed,
    transport: { mode: 'full', protocol: 2, encoding: 'plain', compression: 'zstd:3' },
    config: { profile, fstab: p.config.fstab, units: p.config.units, identity: p.config.identity, mask: p.config.mask.slice(1) },
    selectors: { from: p.selectors.before, to: p.selectors.desired } })
  return { intent, target, sourceDisk, bootMount, sourceMount: s.mount, sourceDevice: s.fs.dev, targetMounts: [p.target.rootMount, p.target.espMount] }
}

export async function previewInstall(opts: InstallOptions, store?: string, live: LiveBinding | null = null): Promise<{ plan: Plan; saved: SavedPlan<InstallIntent> | null }> {
  const checked = await inspectInstall(opts)
  if (!store && !live) return { plan: checked.plan, saved: null }
  const { intent } = await installIntent(opts, checked, live)
  const t = checked.plan.target
  const saved = store ? await savePlan(store, intent, decodeInstall, [t.rootMount.dev, t.espMount.dev]) : null
  return { plan: checked.plan, saved }
}

type MountInputs = Pick<InstallOptions, 'disk' | 'top' | 'esp' | 'source' | 'boot' | 'machineSeed'>
export const installOptions = (p: InstallIntent, mounts: MountInputs): InstallOptions => ({ ...mounts,
  entry: p.boot.id, arch: p.arch, generation: p.generation, flavor: p.flavor, tag: p.tag ?? undefined })

export function assertInstall(expected: InstallIntent, actual: InstallIntent): void {
  for (const key of Object.keys(expected) as (keyof InstallIntent)[]) {
    if (!sameData(expected[key], actual[key])) throw new Error(`saved plan ${key} binding changed; inspect and review a new plan`)
  }
}

const stopDir = (store: string) => join(store, 'plans')
const stopName = (s: Stop) => `${s.attempt}-${s.phase}.stop.json`
const stopText = (s: Stop) => `${canonicalData({ version: 1, digest: hash(canonicalData(s)), planId: s.planId, attempt: s.attempt, phase: s.phase })}\n`
export async function acknowledgeStop(store: string, { checkpointPath: _, ...s }: Stop & { checkpointPath: string }): Promise<string> {
  return exclusiveRecord(stopDir(store), stopName(s), stopText(s), true)
}
export async function requireStopAcknowledgment(store: string, s: Stop): Promise<void> {
  const dir = stopDir(store)
  await trustedDirectory(dir)
  const got = await trustedBytes(join(dir, stopName(s))).catch((e: NodeJS.ErrnoException) => {
    if (e.code !== 'ENOENT') throw e
    return null
  })
  if (got !== stopText(s)) throw new Error('no matching host acknowledgment of a completed intentional stop; do not retry')
}

export async function executeInstall(expected: InstallIntent, opts: InstallOptions, confirm: string, store: string,
    refreshLive?: () => Promise<LiveBinding>, checkAccess?: () => void, until: Until = 'selected'): ReturnType<typeof provision> {
  if (confirm.toLowerCase() !== expected.target.gpt) throw new Error(`--confirm must match reviewed GPT disk UUID ${expected.target.gpt}`)
  if ((expected.method === 'live') !== Boolean(refreshLive)) throw new Error(`saved plan requires ${expected.method} access`)
  let pinned: BoundInstall
  const rebind = async () => {
    checkAccess?.()
    const [disk, source, table] = await Promise.all([observeDisk(opts.disk), diskForDevice(pinned.sourceDevice), mounts()])
    for (const [now, was] of [[disk, pinned.target], [source, pinned.sourceDisk]] as [Disk, Disk][]) {
      if (!sameAttachment(now, was) || !sameData(now.identity, was.identity)) throw new Error('reviewed disk attachment or identity changed during application')
    }
    for (const [path, was] of [[opts.source, pinned.sourceMount], [opts.boot, pinned.bootMount]] as const) {
      if (!sameData(mountAt(table, path), was)) throw new Error(`input mount changed during application: ${path}`)
      rejectDescendants(table, path)
    }
    await idleDisk(disk, pinned.targetMounts, true)
    checkAccess?.()
  }
  const id = planId(expected)
  const result = await provision(opts, confirm, { planId: id, until, rebind, acknowledged: s => requireStopAcknowledgment(store, s), async validate(checked) {
    const t = checked.plan.target, table = await mounts()
    if ([store, join(store, 'plans')].some(p => [t.rootMount.dev, t.espMount.dev].includes(mountAt(table, p).dev))) throw new Error('saved plan store must not be on the destination')
    assertInstall(expected, (await readPlan(store, id, 'first-install', decodeInstall)).intent)
    pinned = await installIntent(opts, checked, refreshLive ? await refreshLive() : null)
    assertInstall(expected, pinned.intent)
  } })
  // Managed access acknowledges only after its outer private mount teardown.
  if (!refreshLive && result.phase !== 'selected') await acknowledgeStop(store, result)
  return result
}

export function formatPreview(v: Awaited<ReturnType<typeof previewInstall>>): string {
  return [formatPlan(v.plan), ...(v.saved ? [
    `Saved plan: ${v.saved.id}\nStore record: ${v.saved.path}`,
    `Reapply by ID with --confirm ${v.saved.intent.target.gpt}${v.saved.intent.method === 'mounted' ? ' and explicit disk, top, ESP, source, boot and machine seed paths' : ' (private mounts)'}.`,
  ] : [])].join('\n')
}
