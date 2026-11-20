/** Sole writer of the seed profile's persistent root/ESP pair. No EFI variable writes. */
import { randomUUID } from 'node:crypto'
import { open, readdir, unlink, type FileHandle } from 'node:fs/promises'
import { join } from 'node:path'
import { checkArtifact, entryId, exists, inspectPreparedBoot, manifest, publishNew, stagedFiles, stagingNames, type Manifest } from './boot.ts'
import type { LocalVolume } from './btrfs.ts'
import { observeTarget, type Arch, type Mount, type Target } from './devices.ts'
import { noAutomount, observeDisk, seedParts, type Disk } from './disk.ts'
import { checkTopLock, dirFlags, directoryIdentity, heldCommand, withTopLock } from './offline.ts'
import { bootManifest, integer, literal, nullable, record, relativePath, text, u64, uuid, type Schema } from './plan-schema.ts'
import { rootRequired, sameData } from './plan-store.ts'
import { fstabFor, legacyState, pinPath, verifyConfig } from './seed-profile.ts'
import { canonical, defaultRoot, equal, flush, ordinaryParents, readRecord, schemePath, seedVolume, writeRecord } from './slots.ts'

export const pairDir: string[] = ['.seedctl', 'pair']
export const currentRelative = '.seedctl/pair/current.json'
export const installDir: string[] = ['.seedctl', 'install']
type Partition = { partuuid: string; uuid: string | null; bytes: number }
type Epoch = { diskUuid: string; bios: Partition; esp: Partition; swap: Partition; root: Partition }
const partition: Schema<Partition> = record({ partuuid: uuid, uuid: nullable(text(/^[a-z0-9-]+$/)), bytes: integer(1) })
const media: Schema<Epoch> = record({ diskUuid: uuid, bios: partition, esp: partition, swap: partition, root: partition })
// The on-media epoch intentionally excludes QEMU/USB model, devnum, mount and diskseq.
// Saved plans and each open writer invocation additionally pin attachment identity.
export function targetEpoch(t: Target): Epoch {
  const part = ({ partuuid, uuid, bytes }: Target['root']) => ({ partuuid, uuid, bytes })
  return media({ diskUuid: t.diskUuid, bios: part(t.bios), esp: part(t.boot), swap: part(t.swap), root: part(t.root) })
}
export function diskEpoch(d: Disk): Epoch {
  const p = seedParts(d)
  const part = (b: typeof p.root) => ({ partuuid: b.partuuid?.toLowerCase(), uuid: b.uuid?.toLowerCase() ?? null, bytes: b.size })
  return media({ diskUuid: d.identity.gpt, bios: part(p.bios), esp: part(p.esp), swap: part(p.swap), root: part(p.root) })
}

export const stableVolume = <T extends { generation: unknown }>({ generation: _generation, ...ids }: T): Omit<T, 'generation'> => ids
export type PairVolume = Omit<LocalVolume, 'generation' | 'creationTransid'> & { creationTransid: string }
export const pairVolume: Schema<PairVolume> = record({ id: integer(256), name: text(/^[^/\r\n\0]+$/), uuid, parentUuid: nullable(uuid), receivedUuid: nullable(uuid),
  sendUuid: uuid, creationTransid: u64, readOnly: literal(true, false) })
type Origin = { kind: 'provision' | 'prepared'; id: string | null }
const origin: Schema<Origin> = record({ kind: literal('provision', 'prepared'), id: nullable(text(/^(install|ready)-v1-[a-f0-9]{64}$/)) })
export type PairIntent = { version: 1; kind: 'seed-first-pair'; attempt: string; stageAttempt: string; target: Epoch; arch: Arch;
  origin: Origin; from: { rootId: 5; pin: null }; slotPath: string; parentPath: string; slot: PairVolume; parent: PairVolume; boot: Manifest }
export const pairIntent: Schema<PairIntent> = record({ version: literal(1), kind: literal('seed-first-pair'), attempt: uuid, stageAttempt: uuid,
  target: media, arch: literal('amd64', 'arm64'), origin,
  from: record({ rootId: literal(5), pin: literal(null) }), slotPath: relativePath, parentPath: relativePath,
  slot: pairVolume, parent: pairVolume, boot: bootManifest })
type Outcome = { version: 1; disposition: 'selected' | 'restored'; intent: PairIntent; at: string; bootTest: 'not run' }
const outcome = record({ version: literal(1), disposition: literal('selected', 'restored'), intent: pairIntent,
  at: text(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/), bootTest: literal('not run') })
type PairView = { slot: string; rootId: number; slotUuid: string; pin: string; entry: string; kernel: string }
export const pairView = (p: PairIntent): PairView => ({ slot: p.slotPath, rootId: p.slot.id, slotUuid: p.slot.uuid, pin: p.boot.id,
  entry: p.boot.entry.path, kernel: p.boot.kernel })

export async function statePath(top: string, parts: string[], create = false): Promise<string> {
  await ordinaryParents(top, parts, create, 0o700)
  for (let i = 1; i <= parts.length; i++) {
    const path = join(top, ...parts.slice(0, i)), st = await exists(path)
    if (!st && !create) break
    if (!st?.isDirectory() || st.uid !== 0 || (st.mode & 0o077) !== 0) throw new Error(`untrusted seed state directory: ${path}`)
  }
  return join(top, ...parts)
}

export type PairJournal = { claimed: boolean; pending: PairIntent | null; current: Outcome | null; restored: Outcome | null }
export async function pairJournal(top: Mount): Promise<PairJournal> {
  const dir = await statePath(top.path, pairDir)
  const claimed = Boolean(await exists(dir))
  const read = async <T>(name: string, parse: (v: unknown) => T) => {
    const path = join(dir, `${name}.json`)
    return await exists(path) ? parse(await readRecord(path, top.id)) : null
  }
  const [pending, current, restored] = await Promise.all([read('pending', pairIntent), read('current', outcome), read('restored', outcome)])
  if ((current && current.disposition !== 'selected') || (restored && restored.disposition !== 'restored') || (current && restored) ||
      (pending && [current, restored].some(r => r && !sameData(r.intent, pending)))) throw new Error('conflicting pair journal records')
  if (claimed && await exists(join(top.path, legacyState))) throw new Error('competing legacy and current pair owners')
  return { claimed, pending, current, restored }
}

/** Exact reachable prefix of root, entry and pin publication; anything else is a third state. */
export async function pairPosition(top: string, esp: string, p: PairIntent): Promise<0 | 1 | 2 | 3> {
  const staged = stagingNames(p.boot.id, p.stageAttempt)
  const [root, inertEntry, entry, inertPin, pin, entries, uki] = await Promise.all([defaultRoot(top), exists(join(esp, staged.entry)),
    exists(join(esp, p.boot.entry.path)), exists(join(esp, staged.pin)), exists(join(esp, pinPath)), readdir(join(esp, 'loader/entries')),
    exists(join(esp, 'EFI/Linux')).then(st => st ? readdir(join(esp, 'EFI/Linux')) : [])])
  if (Boolean(inertEntry) === Boolean(entry) || Boolean(inertPin) === Boolean(pin) || entries.length !== 1 ||
      entries[0] !== (entry ? p.boot.id : staged.entry.split('/').at(-1)) || uki.some(n => /\.efi$/i.test(n)) ||
      (root === p.from.rootId && (entry || pin)) || (pin && !entry) || (root !== p.from.rootId && root !== p.slot.id)) {
    throw new Error(`third/unrecognized selector state: root ID ${root}, published entry ${Boolean(entry)}, pin file ${Boolean(pin)}; no writes permitted`)
  }
  return root === p.from.rootId ? 0 : pin ? 3 : entry ? 2 : 1
}

/** Verify independently of saved source mounts; no first-boot-marker check for an already committed pair. */
type PairReadback = { pair: PairView; rel: string; parent: LocalVolume; slot: LocalVolume; boot: Manifest; rootDefault: number;
  position: 0 | 1 | 2 | 3; selectorsMatch: boolean }
export async function inspectPair(top: string, esp: string, p: PairIntent, epoch: PairIntent['target']): Promise<PairReadback> {
  if (!sameData(p.target, epoch) || p.boot.entry.path !== `loader/entries/${entryId(p.boot.id)}` ||
      p.origin.kind === 'prepared' && !p.origin.id?.startsWith('ready-v1-') ||
      p.origin.kind === 'provision' && (p.origin.id && !p.origin.id.startsWith('install-v1-') || !/^replication\/[^/]+$/.test(p.parentPath))) {
    throw new Error('pair target epoch, origin or entry binding differs')
  }
  const [base, flavor, arch, name] = p.slotPath.split('/')
  if (base !== 'root' || arch !== p.arch || p.slotPath !== schemePath('root', flavor, arch, name)) throw new Error('pair slot path or architecture differs')
  const [slot, parent] = await Promise.all([seedVolume(top, join(top, p.slotPath)), seedVolume(top, join(top, p.parentPath))])
  if (!parent.readOnly || slot.readOnly || slot.parentUuid !== parent.uuid ||
      !sameData(stableVolume(slot), p.slot) || !sameData(stableVolume(parent), p.parent)) throw new Error('pair root or immutable local parent binding differs')
  const position = await pairPosition(top, esp, p), staged = stagingNames(p.boot.id, p.stageAttempt)
  const bundle = await inspectPreparedBoot(join(top, p.parentPath), join(top, p.slotPath), esp, p.boot.id, p.arch, position < 2 ? staged.entry : undefined)
  if (!sameData(manifest(bundle), p.boot)) throw new Error('pair boot closure differs from pending/committed evidence')
  const files = stagedFiles(bundle, staged).map(f => f.path === staged.entry && position >= 2 ? { ...f, path: p.boot.entry.path } :
    f.path === staged.pin && position === 3 ? { ...f, path: pinPath } : f)
  for (const f of files) await checkArtifact(esp, f)
  return { pair: pairView(p), rel: p.parentPath, parent, slot, boot: p.boot, rootDefault: position === 0 ? 5 : p.slot.id, position, selectorsMatch: position === 3 }
}

export type PairFault = (point: string) => void | Promise<void>
type Check = () => Promise<void>
type Session = { target: Target; arch: Arch; lock: FileHandle; rebind: Check }
type Handles = { disk: string; top: string; esp: string }
export async function withPairTarget<T>(o: Handles, arch: Arch, confirm: string, run: (s: Session) => Promise<T>): Promise<T> {
  rootRequired()
  await noAutomount([o.top, o.esp])
  await Promise.all([canonical(o.top), canonical(o.esp)])
  const target = await observeTarget(o.disk, o.top, o.esp, arch)
  if (confirm.toLowerCase() !== target.diskUuid) throw new Error(`--confirm must match GPT disk UUID ${target.diskUuid}`)
  return withTopLock(o.top, async lock => {
    const esp = await open(o.esp, dirFlags)
    try {
      const rebind = async () => {
        await checkTopLock(lock, o.top, target.rootMount.id)
        await directoryIdentity(esp, o.esp, target.espMount.id)
        if (!equal(await observeTarget(o.disk, o.top, o.esp, arch), target)) throw new Error('reviewed disk/mount binding changed')
      }
      await rebind()
      return await run({ target, arch, lock, rebind })
    } finally { await esp.close() }
  })
}

/** Activate a checked fresh candidate, or explicitly resolve an existing pending intent. */
export type PairResult = Outcome & { receiptPath: string; current: PairView | null }
export async function writePair(s: Session, request: { activate: PairIntent } | { recover: 'finish' | 'restore' }, fault?: PairFault): Promise<PairResult> {
  const { target: t, rebind, lock } = s, top = t.rootMount.path, esp = t.espMount.path
  await rebind()
  const epoch = targetEpoch(t), journal = await pairJournal(t.rootMount)
  if (await exists(join(top, legacyState))) throw new Error('legacy state is read-only; refusing competing pair ownership')
  const newAttempt = 'activate' in request, restore = 'recover' in request && request.recover === 'restore'
  if (newAttempt && journal.claimed) throw new Error('pair state already exists; inspect it, do not retry activation')
  if (!newAttempt && !journal.pending) throw new Error('no pending pair intent; no recovery authorized')
  if ((restore && journal.current) || (!restore && journal.restored)) throw new Error('terminal decision already recorded; only clear it using the same recovery direction')
  const p = newAttempt ? pairIntent(request.activate) : journal.pending!
  if (p.arch !== s.arch) throw new Error('pending architecture differs from the observed target')
  if ((p.origin.kind === 'provision') !== Boolean(await exists(join(top, ...installDir)))) throw new Error('pair origin competes with install state')
  const inspect = () => inspectPair(top, esp, p, epoch)
  let { position } = await inspect()
  if ((newAttempt && position !== 0) || (journal.current && position !== 3) || (journal.restored && position !== 0)) throw new Error('selectors differ from the required boundary')
  // An interrupted first install may have been booted. Never re-arm identity. Finish
  // (pre-commit) refuses it; restore only puts the reviewed unselected selectors back.
  if (!restore && !journal.current) await verifyConfig(join(top, p.slotPath), fstabFor(t))
  const dir = await statePath(top, pairDir, newAttempt), fd = await open(dir, dirFlags)
  try {
    const check = async () => {
      await rebind()
      await statePath(top, pairDir)
      await directoryIdentity(fd, dir, t.rootMount.id)
      if (await pairPosition(top, esp, p) !== position) throw new Error('selector combination changed during operation')
    }
    const step = async (name: string, path: string, effect: () => Promise<unknown>, next = position) => {
      await check()
      await fault?.(`before-${name}`)
      await effect()
      await fault?.(`after-${name}`)
      await flush(path)
      await fault?.(`after-${name}-flush`)
      position = next
      await check()
    }
    const publish = async (name: string, value: unknown) => {
      const tmp = `.record-${randomUUID()}.tmp`
      await writeRecord(join(dir, tmp), value)
      await publishNew(dir, tmp, `${name}.json`)
    }
    if (newAttempt) await step('pending', top, () => publish('pending', p))
    else {
      // After process death the present prefix may not yet be durable. Persist
      // it before crossing to the next filesystem, even on finalize-only runs.
      await check(); await flush(top); await flush(esp); await check()
    }
    const staged = stagingNames(p.boot.id, p.stageAttempt)
    const move = (name: string, from: string, to: string, next: typeof position) => step(name, esp, () => publishNew(esp, from, to), next)
    const setRoot = (id: number, next: typeof position) => step('root', top, () => heldCommand(lock, 'btrfs', ['subvolume', 'set-default', String(id), top]), next)
    if (restore) {
      if (position === 3) await move('pin', pinPath, staged.pin, 2)
      if (position === 2) await move('entry', p.boot.entry.path, staged.entry, 1)
      if (position === 1) await setRoot(5, 0)
    } else {
      if (position === 0) await setRoot(p.slot.id, 1)
      if (position === 1) await move('entry', staged.entry, p.boot.entry.path, 2)
      if (position === 2) await move('pin', staged.pin, pinPath, 3)
    }
    await check()
    if ((await inspect()).position !== (restore ? 0 : 3)) throw new Error('final pair readback differs')
    if (!restore && !journal.current) await verifyConfig(join(top, p.slotPath), fstabFor(t))
    const result: Outcome = (restore ? journal.restored : journal.current) ?? { version: 1, intent: p,
      disposition: restore ? 'restored' : 'selected', at: new Date().toISOString(), bootTest: 'not run' }
    const leaf = restore ? 'restored' : 'current'
    if (!(restore ? journal.restored : journal.current)) await step('receipt', top, () => publish(leaf, result))
    const committed = await pairJournal(t.rootMount)
    if (!sameData(committed[leaf], result) || !sameData(committed.pending, p)) throw new Error('terminal pair receipt or pending readback differs')
    await step('clear', top, () => unlink(join(dir, 'pending.json')))
    if ((await pairJournal(t.rootMount)).pending) throw new Error('pending removal not observed')
    return { ...result, receiptPath: join(dir, `${leaf}.json`), current: restore ? null : pairView(p) }
  } finally { await fd.close() }
}

export async function recoverPair(o: Handles & { confirm: string; direction: 'finish' | 'restore' }, fault?: PairFault): Promise<PairResult> {
  const { arch } = seedParts(await observeDisk(o.disk))
  return withPairTarget(o, arch, o.confirm, s => writePair(s, { recover: o.direction }, fault))
}
