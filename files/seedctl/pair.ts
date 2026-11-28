/** Sole writer of the seed profile's persistent root/ESP pair. No EFI variable writes. */
import { createHash, randomUUID } from 'node:crypto'
import { open, readdir, rename, unlink, type FileHandle } from 'node:fs/promises'
import { join } from 'node:path'
import { checkArtifact, confined, entryId, exists, inspectBundle, inspectPreparedBoot, manifest, publishNew, stagedFiles, stagingNames, writeNew, type Manifest } from './boot.ts'
import type { LocalVolume } from './btrfs.ts'
import { observeTarget, type Arch, type Mount, type Target } from './devices.ts'
import { noAutomount, observeDisk, seedParts, type Disk } from './disk.ts'
import { checkTopLock, dirFlags, directoryIdentity, heldCommand, withTopLock } from './offline.ts'
import { array, bootManifest, generationPath, integer, literal, nullable, record, slotPath, sha256, text, u64, uuid, type Schema } from './plan-schema.ts'
import { rootRequired, sameData } from './plan-store.ts'
import { existingPolicy, pinPath, verifyConfig } from './seed-profile.ts'
import { sameMachine, verifySameMachine } from './same-machine.ts'
import { canonical, defaultRoot, equal, flush, imagePath, ordinaryParents, readRecord, seedVolume, writeRecord } from './slots.ts'
import { switchBudget } from './update-esp.ts'

export const pairDir: string[] = ['.seedctl', 'pair']
export const currentRelative = '.seedctl/pair/current.json'
export const installDir: string[] = ['.seedctl', 'install']
type Partition = { partuuid: string; uuid: string | null; bytes: number }
export type Epoch = { diskUuid: string; bios: Partition; esp: Partition; swap: Partition; root: Partition }
const partition: Schema<Partition> = record({ partuuid: uuid, uuid: nullable(text(/^[a-z0-9-]+$/)), bytes: integer(1) })
export const media: Schema<Epoch> = record({ diskUuid: uuid, bios: partition, esp: partition, swap: partition, root: partition })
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
  from: record({ rootId: literal(5), pin: literal(null) }), slotPath, parentPath: generationPath,
  slot: pairVolume, parent: pairVolume, boot: bootManifest })
type Outcome = { version: 1; disposition: 'selected' | 'restored'; intent: PairIntent; at: string; bootTest: 'not run' }
const dateText = text(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/)
const outcome = record({ version: literal(1), disposition: literal('selected', 'restored'), intent: pairIntent,
  at: dateText, bootTest: literal('not run') })
type PairView = { slot: string; rootId: number; slotUuid: string; pin: string; entry: string; kernel: string }
export const pairView = (p: Pick<PairIntent, 'slotPath' | 'slot' | 'boot'>): PairView => ({ slot: p.slotPath, rootId: p.slot.id, slotUuid: p.slot.uuid, pin: p.boot.id,
  entry: p.boot.entry.path, kernel: p.boot.kernel })

export type Endpoint = Pick<PairIntent, 'slotPath' | 'parentPath' | 'slot' | 'parent' | 'boot'> & { pinStyle: 'first' | 'update' }
export const endpoint: Schema<Endpoint> = record({ slotPath, parentPath: generationPath, slot: pairVolume, parent: pairVolume,
  boot: bootManifest, pinStyle: literal('first', 'update') })
export const firstEndpoint = (p: PairIntent): Endpoint => ({ slotPath: p.slotPath, parentPath: p.parentPath, slot: p.slot, parent: p.parent, boot: p.boot, pinStyle: 'first' })
export const bridgePolicy = 'ovmf-rehearsed-v2' as const
type BridgeInputs = { profile: typeof sameMachine; target: Epoch; arch: Arch; candidate: string; old: Endpoint; next: Endpoint; nextParentGeneration: string }
export type BridgeBinding = BridgeInputs & { policy: typeof bridgePolicy }
type LegacyBinding = BridgeInputs & { policy: 'ovmf-rehearsed-v1'; projection: string }
const bindingFields = { profile: literal(sameMachine), target: media, arch: literal('amd64', 'arm64'),
  candidate: uuid, old: endpoint, next: endpoint, nextParentGeneration: u64 }
export const bridgeBinding: Schema<BridgeBinding> = record({ policy: literal(bridgePolicy), ...bindingFields })
const legacyBinding: Schema<LegacyBinding> = record({ policy: literal('ovmf-rehearsed-v1'), ...bindingFields, projection: sha256 })
type ObservedBoot = { kernel: string; entry: string; rootId: number; slotUuid: string; deviceConfig: 'matched'; boot: 'pass' }
const observation = { kernel: text(/^[A-Za-z0-9._+-]+$/), entry: text(/^[A-Za-z0-9._+-]+$/), rootId: integer(256), slotUuid: uuid,
  deviceConfig: literal('matched'), boot: literal('pass') }
const runId = text(/^bridge-[a-f0-9-]{36}$/)
export type BridgeVerdict = { version: 2; kind: 'seed-bridge-guest'; run: string; readySha256: string; checkedAt: string;
  observed: ObservedBoot & { espPartUuid: string; rootFsUuid: string; userspace: 'multi-user.target' } }
export const bridgeVerdict: Schema<BridgeVerdict> = record({ version: literal(2), kind: literal('seed-bridge-guest'), run: runId, readySha256: sha256, checkedAt: dateText,
  observed: record({ ...observation, espPartUuid: uuid, rootFsUuid: uuid, userspace: literal('multi-user.target') }) })
export type BridgeReceipt = { version: 2; kind: 'seed-bridge-rehearsal'; binding: BridgeBinding;
  cold: { run: string; slotGeneration: string; readySha256: string }; guest: BridgeVerdict }
export const bridgeReceipt: Schema<BridgeReceipt> = record({ version: literal(2), kind: literal('seed-bridge-rehearsal'), binding: bridgeBinding,
  cold: record({ run: runId, slotGeneration: u64, readySha256: sha256 }), guest: bridgeVerdict })
// Legacy evidence is history for already journaled pairs, never authority for a new switch.
type LegacyReceipt = { version: 1; kind: 'seed-bridge-boot'; binding: LegacyBinding; run: string; checkedAt: string; observed: ObservedBoot }
const legacyReceipt: Schema<LegacyReceipt> = record({ version: literal(1), kind: literal('seed-bridge-boot'), binding: legacyBinding,
  run: text(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/, 100), checkedAt: dateText, observed: record(observation) })
const version = (v: unknown) => (v as { version?: unknown } | null)?.version
type JournalBridge = BridgeReceipt | LegacyReceipt
const journalBridge: Schema<JournalBridge> = (v, p) => version(v) === 1 ? legacyReceipt(v, p) : bridgeReceipt(v, p)
export type UpdateReady = { version: 2; kind: 'seed-update-ready'; binding: BridgeBinding; slotGeneration: string }
type LegacyReady = Omit<UpdateReady, 'version' | 'binding'> & { version: 1; binding: LegacyBinding }
export const updateReady: Schema<UpdateReady> = record({ version: literal(2), kind: literal('seed-update-ready'), binding: bridgeBinding, slotGeneration: u64 })
const legacyReady: Schema<LegacyReady> = record({ version: literal(1), kind: literal('seed-update-ready'), binding: legacyBinding, slotGeneration: u64 })
export const storedUpdateReady: Schema<UpdateReady | LegacyReady> = (v, p) => version(v) === 1 ? legacyReady(v, p) : updateReady(v, p)
export type PairCurrent = { version: 2; kind: 'seed-pair-current'; attempt: string; selected: 'old' | 'next'; bridge: JournalBridge; fallbacks: Endpoint[]; at: string; bootTest: 'not run' }
export const activeSchema: Schema<PairCurrent> = record({ version: literal(2), kind: literal('seed-pair-current'), attempt: uuid, selected: literal('old', 'next'),
  bridge: journalBridge, fallbacks: array(endpoint, 0, 2), at: dateText, bootTest: literal('not run') })
export type SwitchIntent = { version: 2; kind: 'seed-pair-switch'; direction: 'forward' | 'rollback'; before: string; after: PairCurrent; publishEntry: boolean; slotGeneration: string | null }
const switchSchema: Schema<SwitchIntent> = record({ version: literal(2), kind: literal('seed-pair-switch'), direction: literal('forward', 'rollback'),
  before: sha256, after: activeSchema, publishEntry: literal(true, false), slotGeneration: nullable(u64) })
type Resolution = { version: 2; attempt: string; disposition: 'restored'; at: string }
const resolution: Schema<Resolution> = record({ version: literal(2), attempt: uuid, disposition: literal('restored'), at: dateText })
export const pinText = (p: Endpoint): string => p.pinStyle === 'first' ? stagingNames(p.boot.id, '').pinText : `# seedctl same-machine update\ntimeout 5\ndefault ${p.boot.id}\n`
const fileText = (path: string, value: string) => ({ path, bytes: Buffer.byteLength(value), sha256: createHash('sha256').update(value).digest('hex') })
export const outcomeDigest = (value: object): string => createHash('sha256').update(JSON.stringify(value)).digest('hex')
export const readyDigest = (value: UpdateReady): string => outcomeDigest(updateReady(value))
export const currentEndpoint = (p: PairCurrent): Endpoint => p.bridge.binding[p.selected]
export const previousEndpoint = (p: PairCurrent): Endpoint => p.bridge.binding[p.selected === 'old' ? 'next' : 'old']

export async function statePath(top: string, parts: string[], create = false): Promise<string> {
  await ordinaryParents(top, parts, create, 0o700)
  for (let i = 1; i <= parts.length; i++) {
    const path = join(top, ...parts.slice(0, i)), st = await exists(path)
    if (!st && !create) break
    if (!st?.isDirectory() || st.uid !== 0 || (st.mode & 0o077) !== 0) throw new Error(`untrusted seed state directory: ${path}`)
  }
  return join(top, ...parts)
}

export type PairJournal = { claimed: boolean; pending: PairIntent | null; current: Outcome | null; restored: Outcome | null;
  switching: SwitchIntent | null; active: PairCurrent | null; switchRestored: Resolution | null; retiring: boolean }
export async function pairJournal(top: Mount): Promise<PairJournal> {
  const dir = await statePath(top.path, pairDir)
  const claimed = Boolean(await exists(dir))
  const read = async <T>(name: string, parse: (v: unknown) => T) => {
    const path = join(dir, `${name}.json`)
    return await exists(path) ? parse(await readRecord(path, top.id)) : null
  }
  const [intent, committed, restored] = await Promise.all([read('pending', v => version(v) === 2 ? switchSchema(v) : pairIntent(v)),
    read('current', v => version(v) === 2 ? activeSchema(v) : outcome(v)), read('restored', outcome)])
  const pending = intent?.version === 1 ? intent : null, switching = intent?.version === 2 ? intent : null
  const current = committed?.version === 1 ? committed : null, active = committed?.version === 2 ? committed : null
  const switchRestored = switching && await read(`restore-${switching.after.attempt}`, resolution)
  const retiring = Boolean(await exists(join(dir, 'retire.json')))
  if ((current && current.disposition !== 'selected') || (restored && restored.disposition !== 'restored') || (current && restored) ||
      (pending && [current, restored].some(r => r && !sameData(r.intent, pending))) || (active && (pending || restored)) ||
      (switching && (restored || !committed || !sameData(committed, switching.after) && outcomeDigest(committed) !== switching.before)) ||
      (switchRestored && (switchRestored.attempt !== switching?.after.attempt || sameData(committed, switching?.after)))) throw new Error('conflicting pair journal records')
  if (retiring && (!active || pending || switching)) throw new Error('retirement competes with an incomplete pair')
  return { claimed, pending, current, restored, switching, active, switchRestored, retiring }
}

export function switchPosition(direction: 'forward' | 'rollback', root: number, pin: string, entry: boolean,
  old: PairView, next: PairView, publish: boolean): number {
  // First forward goes old -> bridge (inert/discoverable) -> next. Rollback
  // inverts the selector ordering and never removes either published entry.
  const states = publish ? [[old.rootId, old.pin, false], [next.rootId, old.pin, false], [next.rootId, old.pin, true], [next.rootId, next.pin, true]] :
    [[old.rootId, old.pin, true], [next.rootId, old.pin, true], [next.rootId, next.pin, true]]
  if (direction === 'rollback') states.reverse()
  const pos = states.findIndex(([r, p, e]) => r === root && p === pin && e === entry)
  if (pos < 0) throw new Error(`third/unrecognized switch state: root ID ${root}, pin ${pin}, new entry published ${entry}; no writes permitted`)
  return pos
}

const updateEntry = (p: Endpoint, candidate: string) => stagingNames(p.boot.id, candidate).entry
const switchTemp = (p: SwitchIntent) => `loader/.seedctl-switch-${p.after.attempt}.tmp`
async function readSwitchTemp(esp: string, p: SwitchIntent): Promise<Endpoint | null> {
  const tmp = switchTemp(p)
  if (!await exists(join(esp, tmp))) return null
  for (const endpoint of [p.after.bridge.binding.old, p.after.bridge.binding.next]) {
    if (await checkArtifact(esp, fileText(tmp, pinText(endpoint))).then(() => true, () => false)) return endpoint
  }
  throw new Error('third/unrecognized staged pin bytes; no writes permitted')
}
export async function inspectEndpoint(top: string, esp: string, p: Endpoint, arch: Arch, inert?: string): Promise<EndpointReadback> {
  if (imagePath(p.slotPath).arch !== arch || p.parentPath !== `${p.slotPath}-ro` ||
      p.boot.entry.path !== `loader/entries/${entryId(p.boot.id)}`) throw new Error('endpoint path or architecture differs')
  const [slot, parent] = await Promise.all([seedVolume(top, join(top, p.slotPath)), seedVolume(top, join(top, p.parentPath))])
  if (!parent.readOnly || slot.readOnly || slot.parentUuid !== parent.uuid ||
      !sameData(stableVolume(slot), p.slot) || !sameData(stableVolume(parent), p.parent)) throw new Error('endpoint slot or immutable parent binding differs')
  const bundle = await inspectPreparedBoot(join(top, p.parentPath), join(top, p.slotPath), esp, p.boot.id, arch, inert)
  if (!sameData(manifest(bundle), p.boot)) throw new Error(`endpoint boot closure differs: ${p.boot.id}`)
  await checkArtifact(esp, fileText('loader/entries.srel', 'type1\n'))
  return { pair: pairView(p), rel: p.parentPath, parent, slot, boot: p.boot }
}

export async function inspectCurrent(top: string, esp: string, p: PairCurrent, epoch: Epoch, partialRetire?: Endpoint): Promise<PairReadback> {
  const b = p.bridge.binding, selected = currentEndpoint(p)
  if (!sameData(epoch, b.target)) throw new Error('current pair target epoch differs')
  verifyJournalBridge(p.bridge)
  const readback = await inspectEndpoint(top, esp, selected, b.arch)
  await checkArtifact(esp, fileText(pinPath, pinText(selected)))
  await inventory(esp, [b.old, b.next, ...p.fallbacks.filter(e => e.slotPath !== partialRetire?.slotPath),
    ...(partialRetire && await exists(join(esp, partialRetire.boot.entry.path)) ? [partialRetire] : [])])
  if (await defaultRoot(top) !== selected.slot.id) throw new Error('Btrfs selector differs from current record')
  return { ...readback, rootDefault: selected.slot.id, position: 3 as const, selectorsMatch: true }
}

async function inventory(esp: string, ps: Endpoint[]): Promise<void> {
  const expected = ps.map(p => p.boot.id).sort(), actual = (await readdir(await confined(esp, 'loader/entries', 'directory'))).filter(n => /\.conf$/i.test(n)).sort()
  const uki = await exists(join(esp, 'EFI/Linux')) && (await readdir(await confined(esp, 'EFI/Linux', 'directory'))).some(n => /\.efi$/i.test(n))
  if (!sameData(expected, actual) || uki) throw new Error('unrecognized discoverable entries or UKIs')
}

export type SwitchReadback = { position: number; root: number; pin: string; entry: boolean; inert: string; terminal: number }
async function observeSwitch(top: string, esp: string, p: SwitchIntent): Promise<SwitchReadback> {
  const { old, next, candidate } = p.after.bridge.binding, inert = updateEntry(next, candidate)
  const entry = Boolean(await exists(join(esp, next.boot.entry.path)))
  if (p.publishEntry && entry === Boolean(await exists(join(esp, inert)))) throw new Error('expected exactly one inert or published candidate entry')
  const root = await defaultRoot(top)
  const pin = await checkArtifact(esp, fileText(pinPath, pinText(old))).then(() => old.boot.id, () =>
    checkArtifact(esp, fileText(pinPath, pinText(next))).then(() => next.boot.id, () => { throw new Error('third/unrecognized loader pin bytes; no writes permitted') }))
  await inventory(esp, [old, ...(entry ? [next] : []), ...p.after.fallbacks])
  const position = switchPosition(p.direction, root, pin, entry, pairView(old), pairView(next), p.publishEntry)
  return { position, root, pin, entry, inert, terminal: p.publishEntry ? 3 : 2 }
}

export async function inspectSwitch(top: string, esp: string, p: SwitchIntent, epoch: Epoch): Promise<SwitchReadback> {
  const b = p.after.bridge.binding
  if (!sameData(b.target, epoch) || p.after.selected !== (p.direction === 'forward' ? 'next' : 'old') || p.publishEntry && p.direction !== 'forward') throw new Error('switch direction or media differs')
  verifyJournalBridge(p.after.bridge)
  if (p.direction === 'forward' && (!p.slotGeneration || (p.after.bridge.version === 2 && p.slotGeneration !== p.after.bridge.cold.slotGeneration)) ||
      p.direction === 'rollback' && p.slotGeneration !== null) throw new Error('pending switch has inconsistent cold evidence')
  const actual = await observeSwitch(top, esp, p)
  await Promise.all([readSwitchTemp(esp, p), inspectBridgeClosure(top, esp, b), inspectEndpoint(top, esp, b.old, b.arch), inspectEndpoint(top, esp, b.next, b.arch, actual.entry ? undefined : actual.inert),
    ...p.after.fallbacks.map(f => inspectEndpoint(top, esp, f, b.arch))])
  return actual
}

function verifyBoot(obs: ObservedBoot, { old, next }: BridgeInputs): void {
  if (obs.kernel !== old.boot.kernel || obs.entry !== old.boot.id || obs.rootId !== next.slot.id || obs.slotUuid !== next.slot.uuid) {
    throw new Error('guest bridge verdict does not match the required kernel, EFI entry and new root')
  }
}

export function verifyBridgeVerdict(guest: BridgeVerdict, ready: UpdateReady, run: string): void {
  verifyBoot(guest.observed, ready.binding)
  if (guest.run !== run || guest.readySha256 !== readyDigest(ready) || guest.observed.espPartUuid !== ready.binding.target.esp.partuuid ||
      guest.observed.rootFsUuid !== ready.binding.target.root.uuid) throw new Error('guest bridge verdict does not bind this rehearsal run, ready record, ESP and root filesystem')
}

export function verifyBridgeReceipt(proof: BridgeReceipt, ready: UpdateReady): void {
  if (proof.version !== 2 || !sameData(proof.binding, ready.binding) || proof.cold.slotGeneration !== ready.slotGeneration ||
      proof.cold.readySha256 !== readyDigest(ready)) throw new Error('bridge rehearsal does not bind the exact cold prepared inputs')
  verifyBridgeVerdict(proof.guest, ready, proof.cold.run)
}

function verifyJournalBridge(proof: JournalBridge): void {
  if (proof.version === 1) verifyBoot(proof.observed, proof.binding)
  else verifyBridgeReceipt(proof, { version: 2, kind: 'seed-update-ready', binding: proof.binding, slotGeneration: proof.cold.slotGeneration })
}

export async function inspectBridgeClosure(top: string, esp: string, b: JournalBridge['binding']): Promise<void> {
  const { old, next } = b
  // Revalidate the bridge's actual old boot closure against the new root: not
  // just a like-named directory. The rehearsal establishes runtime support.
  const bridge = await inspectBundle(join(top, next.slotPath), esp, old.boot.id, b.arch)
  if (!sameData(manifest(bridge), old.boot)) throw new Error('old kernel/initrds/loader do not match bridge inputs on the new root')
  const parent = await seedVolume(top, join(top, next.parentPath))
  if (!parent.readOnly || parent.generation !== b.nextParentGeneration || !sameData(stableVolume(parent), next.parent)) throw new Error('bridge immutable root inputs drifted')
}

/** Exact reachable prefix of root, entry and pin publication; anything else is a third state. */
export async function pairPosition(top: string, esp: string, p: PairIntent, committed = false): Promise<0 | 1 | 2 | 3> {
  const staged = stagingNames(p.boot.id, p.stageAttempt)
  const [root, inertEntry, entry, inertPin, pin, entries, uki] = await Promise.all([defaultRoot(top), exists(join(esp, staged.entry)),
    exists(join(esp, p.boot.entry.path)), exists(join(esp, staged.pin)), exists(join(esp, pinPath)), readdir(join(esp, 'loader/entries')),
    exists(join(esp, 'EFI/Linux')).then(st => st ? readdir(join(esp, 'EFI/Linux')) : [])])
  const ownedEntries = committed ? entries.filter(n => /\.conf$/i.test(n)) : entries
  if (Boolean(inertEntry) === Boolean(entry) || Boolean(inertPin) === Boolean(pin) || ownedEntries.length !== 1 ||
      ownedEntries[0] !== (entry ? p.boot.id : staged.entry.split('/').at(-1)) || uki.some(n => /\.efi$/i.test(n)) ||
      (root === p.from.rootId && (entry || pin)) || (pin && !entry) || (root !== p.from.rootId && root !== p.slot.id)) {
    throw new Error(`third/unrecognized selector state: root ID ${root}, published entry ${Boolean(entry)}, pin file ${Boolean(pin)}; no writes permitted`)
  }
  return root === p.from.rootId ? 0 : pin ? 3 : entry ? 2 : 1
}

/** Verify independently of saved source mounts; no first-boot-marker check for an already committed pair. */
export type EndpointReadback = { pair: PairView; rel: string; parent: LocalVolume; slot: LocalVolume; boot: Manifest }
export type PairReadback = EndpointReadback & { rootDefault: number; position: 0 | 1 | 2 | 3; selectorsMatch: boolean }
export async function inspectPair(top: string, esp: string, p: PairIntent, epoch: PairIntent['target'], committed = false): Promise<PairReadback> {
  if (!sameData(p.target, epoch) || p.boot.entry.path !== `loader/entries/${entryId(p.boot.id)}` ||
      p.origin.kind === 'prepared' && !p.origin.id?.startsWith('ready-v1-') ||
      p.origin.kind === 'provision' && p.origin.id && !p.origin.id.startsWith('install-v1-')) {
    throw new Error('pair target epoch, origin or entry binding differs')
  }
  if (imagePath(p.slotPath).arch !== p.arch || p.parentPath !== `${p.slotPath}-ro`) throw new Error('pair slot path or architecture differs')
  const [slot, parent] = await Promise.all([seedVolume(top, join(top, p.slotPath)), seedVolume(top, join(top, p.parentPath))])
  if (!parent.readOnly || slot.readOnly || slot.parentUuid !== parent.uuid ||
      !sameData(stableVolume(slot), p.slot) || !sameData(stableVolume(parent), p.parent)) throw new Error('pair root or immutable local parent binding differs')
  const position = await pairPosition(top, esp, p, committed), staged = stagingNames(p.boot.id, p.stageAttempt)
  const bundle = await inspectPreparedBoot(join(top, p.parentPath), join(top, p.slotPath), esp, p.boot.id, p.arch, position < 2 ? staged.entry : undefined)
  if (!sameData(manifest(bundle), p.boot)) throw new Error('pair boot closure differs from pending/committed evidence')
  const files = stagedFiles(bundle, staged).map(f => f.path === staged.entry && position >= 2 ? { ...f, path: p.boot.entry.path } :
    f.path === staged.pin && position === 3 ? { ...f, path: pinPath } : f)
  for (const f of files) await checkArtifact(esp, f)
  return { pair: pairView(p), rel: p.parentPath, parent, slot, boot: p.boot, rootDefault: position === 0 ? 5 : p.slot.id, position, selectorsMatch: position === 3 }
}

export type PairFault = (point: string) => void | Promise<void>
type Check = () => Promise<void>
export type Session = { target: Target; arch: Arch; lock: FileHandle; rebind: Check }
export type Handles = { disk: string; top: string; esp: string }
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
type SwitchRequest = { forward: { ready: UpdateReady; proof: BridgeReceipt } } | { rollback: true }
export type SwitchResult = { version: 2; disposition: 'selected' | 'restored'; direction: SwitchIntent['direction']; current: PairView; receiptPath: string; bootTest: 'not run' }
export function writePair(s: Session, request: { activate: PairIntent }, fault?: PairFault): Promise<PairResult>
export function writePair(s: Session, request: SwitchRequest, fault?: PairFault): Promise<SwitchResult>
export function writePair(s: Session, request: { recover: 'finish' | 'restore' }, fault?: PairFault): Promise<PairResult | SwitchResult>
export async function writePair(s: Session, request: { activate: PairIntent } | { recover: 'finish' | 'restore' } | SwitchRequest, fault?: PairFault): Promise<PairResult | SwitchResult> {
  const { target: t, rebind, lock } = s, top = t.rootMount.path, esp = t.espMount.path
  await rebind()
  const epoch = targetEpoch(t), journal = await pairJournal(t.rootMount)
  if (journal.retiring) throw new Error('retirement in progress; run retire again before switching')
  if ('forward' in request || 'rollback' in request || 'recover' in request && journal.switching) return switchPair(s, journal, request, fault)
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
  if (!restore && !journal.current) await verifyConfig(join(top, p.slotPath), await existingPolicy(t, p.slotPath))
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
    if (!restore && !journal.current) await verifyConfig(join(top, p.slotPath), await existingPolicy(t, p.slotPath))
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

export async function selectedEndpoint(s: Session, journal?: PairJournal): Promise<{ selected: Endpoint; retained: Endpoint[]; before: Outcome | PairCurrent }> {
  const { rootMount, espMount } = s.target
  const j = journal ?? await pairJournal(rootMount)
  if (j.pending || j.switching || j.retiring || !(j.active || j.current)) throw new Error('same-machine update requires an unambiguous seedctl current pair; inspect pending first')
  const epoch = targetEpoch(s.target)
  if (j.active) {
    if (j.active.bridge.binding.arch !== s.arch) throw new Error('current pair architecture differs')
    await inspectCurrent(rootMount.path, espMount.path, j.active, epoch)
    const retained = [previousEndpoint(j.active), ...j.active.fallbacks]
    await Promise.all(retained.map(p => inspectEndpoint(rootMount.path, espMount.path, p, s.arch)))
    return { selected: currentEndpoint(j.active), retained, before: j.active }
  }
  const p = j.current!.intent
  if (p.arch !== s.arch || !(await inspectPair(rootMount.path, espMount.path, p, epoch, true)).selectorsMatch) throw new Error('first current pair selectors differ')
  return { selected: firstEndpoint(p), retained: [], before: j.current! }
}

async function switchPair(s: Session, journal: PairJournal, request: SwitchRequest | { recover: 'finish' | 'restore' }, fault?: PairFault): Promise<SwitchResult> {
  const t = s.target, top = t.rootMount.path, esp = t.espMount.path, epoch = targetEpoch(t), rebind = s.rebind
  const recovering = 'recover' in request, restoring = recovering && request.recover === 'restore'
  let p: SwitchIntent
  if (recovering) p = journal.switching!
  else {
    const { selected, retained, before } = await selectedEndpoint(s, journal)
    const attempt = randomUUID(), at = new Date().toISOString()
    if ('forward' in request) {
      const { ready, proof } = request.forward, b = ready.binding
      verifyBridgeReceipt(proof, ready)
      if (!sameData(b.old, selected) || b.arch !== s.arch || !sameData(b.target, epoch) ||
          [selected, ...retained].some(x => x.slot.uuid === b.next.slot.uuid || x.slot.id === b.next.slot.id || x.boot.id.toLowerCase() === b.next.boot.id.toLowerCase())) {
        throw new Error('ready candidate does not bind the selected pair or conflicts with a retained endpoint')
      }
      p = switchSchema({ version: 2, kind: 'seed-pair-switch', direction: 'forward', before: outcomeDigest(before), publishEntry: true,
        slotGeneration: ready.slotGeneration, after: { version: 2, kind: 'seed-pair-current', attempt, selected: 'next', bridge: proof, fallbacks: retained, at, bootTest: 'not run' } })
    } else {
      if (before.version !== 2 || before.selected !== 'next') throw new Error('no older selected/previous relationship to roll back')
      p = switchSchema({ version: 2, kind: 'seed-pair-switch', direction: 'rollback', before: outcomeDigest(before), publishEntry: false,
        slotGeneration: null, after: { ...before, attempt, selected: 'old', at } })
    }
  }
  const b = p.after.bridge.binding, { old, next } = b
  if (b.arch !== s.arch) throw new Error('switch architecture differs from target')
  let actual = await inspectSwitch(top, esp, p, epoch)
  const committed = sameData(journal.active, p.after), restored = journal.switchRestored
  if (committed && (restoring || actual.position !== actual.terminal) || restored && (!restoring || actual.position !== 0) || !recovering && actual.position !== 0) {
    throw new Error('selectors disagree with the required switch boundary or terminal decision; only its own direction may finalize')
  }
  const position = () => actual.position
  const verifyContinuity = async () => {
    const policy = await existingPolicy(t, old.slotPath)
    await Promise.all([verifyConfig(join(top, old.slotPath), policy, 'same-machine'), verifyConfig(join(top, next.slotPath), policy, 'same-machine'),
      verifySameMachine(join(top, old.slotPath), join(top, next.slotPath))])
  }
  if (p.direction === 'forward' && !committed && !restoring) {
    if (p.after.bridge.version !== 2) throw new Error('legacy pending forward switch has no cold-bound proof; recover restore, then prepare and rehearse a new candidate')
    // Retain the original refusal for interrupted, uncommitted forward finishes.
    // Restore and rollback instead validate closures/identities, not RW freshness.
    if ((await seedVolume(top, join(top, next.slotPath))).generation !== p.slotGeneration) throw new Error('ready candidate was modified after preparation')
  }
  await verifyContinuity()
  const dir = await statePath(top, pairDir), fd = await open(dir, dirFlags)
  const leaf = `restore-${p.after.attempt}`, tmp = switchTemp(p)
  try {
    const check = async () => {
      await rebind(); await statePath(top, pairDir); await directoryIdentity(fd, dir, t.rootMount.id)
      if ((await observeSwitch(top, esp, p)).position !== position()) throw new Error('switch selectors changed during operation')
    }
    const step = async (name: string, path: string, effect: () => Promise<unknown>, nextPosition = position()) => {
      await check(); await fault?.(`before-${name}`); await effect(); await fault?.(`after-${name}`); await flush(path); await fault?.(`after-${name}-flush`)
      actual = { ...actual, position: nextPosition }; await check()
    }
    const move = async (root: string, from: string, to: string) => {
      await heldCommand(s.lock, 'mv', ['-T', '--no-clobber', '--', join(root, from), join(root, to)])
      if (await exists(join(root, from))) throw new Error(`refusing to overwrite existing path: ${join(root, to)}`)
    }
    const record = async (name: string, value: unknown, replace = false) => {
      const temp = `.record-${randomUUID()}.tmp`
      await writeRecord(join(dir, temp), value)
      if (replace) await rename(join(dir, temp), join(dir, `${name}.json`))
      else await move(dir, temp, `${name}.json`)
    }
    const verifyTemp = () => readSwitchTemp(esp, p)
    const pendingPin = await verifyTemp()
    const pinChange = p.direction === 'forward' ? actual.terminal : 1
    const needsPin = restoring ? position() >= pinChange : position() < pinChange
    if (!recovering || needsPin) await switchBudget(esp)
    if (!recovering) await step('pending', top, () => record('pending', p))
    else { await check(); await flush(top); await flush(esp); await check() }
    const pin = async (endpoint: Endpoint, n: number) => {
      await step('pin', esp, async () => {
        const prior = await verifyTemp()
        if (prior && !sameData(endpoint, prior)) await unlink(join(esp, tmp))
        if (!prior || !sameData(endpoint, prior)) await writeNew(join(esp, tmp), pinText(endpoint))
        await flush(esp); await check(); await checkArtifact(esp, fileText(tmp, pinText(endpoint)))
        await fault?.('after-pin-stage-flush')
        await rename(join(esp, tmp), join(esp, pinPath))
      }, n)
    }
    const root = (ep: Endpoint, n: number) => step('root', top, () => heldCommand(s.lock, 'btrfs', ['subvolume', 'set-default', String(ep.slot.id), top]), n)
    const entry = (reverse: boolean, n: number) => step('entry', esp, () => move(esp, reverse ? next.boot.entry.path : actual.inert,
      reverse ? actual.inert : next.boot.entry.path), n)
    const last = actual.terminal
    if (p.direction === 'forward') {
      if (restoring) {
        if (position() === last) await pin(old, last - 1)
        if (p.publishEntry && position() === 2) await entry(true, 1)
        if (position() === 1) await root(old, 0)
      } else {
        if (position() === 0) await root(next, 1)
        if (p.publishEntry && position() === 1) await entry(false, 2)
        if (position() === last - 1) await pin(next, last)
      }
    } else if (restoring) {
      if (position() === 2) await root(next, 1)
      if (position() === 1) await pin(next, 0)
    } else {
      if (position() === 0) await pin(old, 1)
      if (position() === 1) await root(old, 2)
    }
    if (pendingPin && await verifyTemp()) await step('discard-staged-pin', esp, () => unlink(join(esp, tmp)))
    if ((await inspectSwitch(top, esp, p, epoch)).position !== (restoring ? 0 : last)) throw new Error('final switch readback differs')
    if (!committed && !restored) {
      await verifyContinuity()
      if (restoring) await step('receipt', top, () => record(leaf, { version: 2, attempt: p.after.attempt, disposition: 'restored', at: new Date().toISOString() }))
      else await step('receipt', top, () => record('current', p.after, true))
    }
    const saved = await pairJournal(t.rootMount)
    if (!sameData(saved.switching, p) || (restoring ? !saved.switchRestored : !sameData(saved.active, p.after))) throw new Error('switch receipt readback differs')
    await step('clear', top, () => unlink(join(dir, 'pending.json')))
    if ((await pairJournal(t.rootMount)).switching) throw new Error('pending removal not observed')
    return { version: 2, disposition: restoring ? 'restored' : 'selected', direction: p.direction, current: pairView(restoring ?
      (p.direction === 'forward' ? old : next) : currentEndpoint(p.after)), receiptPath: join(dir, `${restoring ? leaf : 'current'}.json`), bootTest: 'not run' }
  } finally { await fd.close() }
}

export async function recoverPair(o: Handles & { confirm: string; direction: 'finish' | 'restore' }, fault?: PairFault): Promise<PairResult | SwitchResult> {
  const { arch } = seedParts(await observeDisk(o.disk))
  return withPairTarget(o, arch, o.confirm, s => writePair(s, { recover: o.direction }, fault))
}
