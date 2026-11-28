/** Delivery, preparation and rehearsal; only pair.ts changes selectors. */
import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { open, readdir, realpath } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { sourceSnapshot } from './btrfs.ts'
import { checkArtifact, exists, inspectBundle, inspectPreparedBoot, manifest, stagingNames } from './boot.ts'
import { command, type Mount } from './devices.ts'
import { observeDisk, seedParts } from './disk.ts'
import { bridgeBinding, bridgePolicy, bridgeReceipt, bridgeVerdict, currentEndpoint, diskEpoch, firstEndpoint, inspectBridgeClosure, inspectCurrent, inspectEndpoint, inspectSwitch,
  pairJournal, pairVolume, previousEndpoint, readyDigest, selectedEndpoint, stableVolume, statePath, storedUpdateReady, targetEpoch, updateReady, verifyBridgeVerdict,
  withPairTarget, writePair, type BridgeReceipt, type BridgeVerdict, type Endpoint, type EndpointReadback, type Epoch, type Handles, type PairJournal, type PairReadback,
  type PairVolume, type Session, type SwitchReadback, type SwitchResult, type UpdateReady } from './pair.ts'
import { uuid } from './plan-schema.ts'
import { sameData } from './plan-store.ts'
import { executeReplication, inspectReplication, type ReplicationReceipt } from './replicate.ts'
import { configureSlot, existingPolicy, verifyConfig } from './seed-profile.ts'
import { preflightMachine, preserveMachine, sameMachine, verifySameMachine } from './same-machine.ts'
import { canonical, defaultRoot, flush, imagePath, installMountedSlot, ordinaryParents, readRecord, seedVolume, slotName, writeRecord } from './slots.ts'
import { planUpdateEsp, stageUpdateEsp, switchBudget, type EspBudget } from './update-esp.ts'

const updates = ['.seedctl', 'update'], transport = ['.seedctl', 'transport']
type Mutation = Handles & { confirm: string }
export async function withUpdate<T>(o: Mutation, fn: (s: Session) => Promise<T>): Promise<T> {
  return withPairTarget(o, seedParts(await observeDisk(o.disk)).arch, o.confirm, fn)
}
const load = async <T>(top: Mount, path: string, parse: (x: unknown) => T) => parse(await readRecord(path, top.id))

export async function generationNames(top: string, slot: string): Promise<string[]> {
  imagePath(slot)
  const family = dirname(slot)
  await ordinaryParents(top, family.split('/'))
  return (await readdir(join(top, family))).filter(n => n.endsWith('-ro')).map(n => {
    const path = `${family}/${n}`
    imagePath(path, true)
    return path
  }).sort((a, b) => {
    const x = imagePath(a, true).version, y = imagePath(b, true).version
    return x < y ? -1 : x > y ? 1 : 0
  })
}

type ReceivedGeneration = { path: string; parent: PairVolume; generation: string }
async function newestGeneration(top: Mount, slot: string): Promise<ReceivedGeneration> {
  const path = (await generationNames(top.path, slot)).at(-1)
  if (!path) throw new Error('expected at least one named RO generation')
  const vol = await seedVolume(top.path, join(top.path, path))
  if (!vol.readOnly || !vol.generation) throw new Error(`expected an immutable generation: ${path}`)
  return { path, parent: pairVolume(stableVolume(vol)), generation: vol.generation }
}

export async function receiveUpdate(o: Mutation & { source: string; parent?: string }): Promise<{ attempt: string; received: ReceivedGeneration; receipt: ReplicationReceipt; selectors: 'unchanged' }> {
  return withUpdate(o, async s => {
    const top = s.target.rootMount
    const { selected } = await selectedEndpoint(s)
    const names = await generationNames(top.path, selected.slotPath)
    if (names.length >= 4) throw new Error('four generations already retained; retire explicitly before receiving again')
    const parent = (await newestGeneration(top, selected.slotPath)).path, into = dirname(selected.slotPath)
    const path = `${into}/${basename(await realpath(o.source))}`
    if (imagePath(path, true).version <= imagePath(parent, true).version) throw new Error('receive requires a newer generation name')
    const common = { source: o.source, top: top.path, into, compress: 'zstd:3' as const }
    const opts = o.parent ? { ...common, mode: 'incremental' as const, parent: o.parent, receivedParent: join(top.path, parent) } : { ...common, mode: 'full' as const }
    const plan = await inspectReplication(opts)
    const dir = await statePath(top.path, transport, true), attempt = randomUUID()
    const log = join(dir, `${attempt}.receive.json`)
    await s.rebind()
    await writeRecord(log, { kind: 'receive-attempt', before: parent, destination: path, plan })
    await flush(top.path)
    const receipt = await executeReplication(opts, plan, s.lock)
    await s.rebind()
    const received = await newestGeneration(top, selected.slotPath)
    if (path !== received.path || received.parent.uuid !== receipt.received.uuid) throw new Error('transport readback differs')
    await writeRecord(join(dir, `${attempt}.verified.json`), receipt)
    await flush(top.path)
    return { attempt, received, receipt, selectors: 'unchanged' as const }
  })
}

export async function prepareUpdate(o: Mutation & { boot: string; entry: string; name: string }): Promise<UpdateReady & { budget: EspBudget; selectors: 'unchanged'; boot: string }> {
  return withUpdate(o, async s => {
    const t = s.target, top = t.rootMount, esp = t.espMount.path, epoch = targetEpoch(t)
    const { selected, retained } = await selectedEndpoint(s)
    if (retained.length >= 3) throw new Error('four selected generations are still retained; retire explicitly before preparing another')
    const newest = await newestGeneration(top, selected.slotPath)
    if ([selected, ...retained].some(p => p.parent.uuid === newest.parent.uuid)) throw new Error('receive a new immutable generation before preparing an update')
    const source = join(top.path, newest.path), oldRoot = join(top.path, selected.slotPath)
    const id = randomUUID(), inert = stagingNames(o.entry, id).entry, name = slotName(o.name)
    if (imagePath(newest.path, true).version !== name) throw new Error('--slot must name the newest received generation')
    const boot = await canonical(o.boot)
    const bundle = await inspectBundle(source, boot, o.entry, s.arch)
    if (!sameData(manifest(await inspectBundle(source, esp, selected.boot.id, s.arch)), selected.boot)) throw new Error('incoming image drops or changes required old kernel/loader bytes')
    const initial = await planUpdateEsp(esp, bundle, inert)
    const policy = await existingPolicy(t, selected.slotPath)
    await verifyConfig(oldRoot, policy, 'same-machine')
    await preflightMachine(oldRoot, source)
    const dir = await statePath(top.path, [...updates, id], true)
    const [, flavor] = selected.slotPath.split('/')
    await writeRecord(join(dir, 'intent.json'), { candidate: id, target: epoch, profile: sameMachine, source: newest.path, old: selected,
      slotPath: newest.path.slice(0, -3), boot: manifest(bundle), inert, budget: initial.budget })
    await flush(top.path)
    const installed = await installMountedSlot({ top: top.path, from: source, flavor, arch: s.arch, name, method: 'snapshot', lane: 'composite' }, s.lock)
    await preserveMachine(oldRoot, installed.path, s.rebind)
    await configureSlot(installed.path, policy, id, s.rebind, 'same-machine')
    const budget = await stageUpdateEsp(esp, bundle, inert, id, s.rebind)
    if (!sameData(manifest(await inspectPreparedBoot(source, installed.path, esp, o.entry, s.arch, inert)), manifest(bundle))) throw new Error('staged update closure differs')
    await flush(top.path)
    const slot = await seedVolume(top.path, installed.path)
    const next: Endpoint = { slotPath: installed.snapshot!.slotPath, parentPath: newest.path, slot: pairVolume(stableVolume(slot)), parent: newest.parent, boot: manifest(bundle), pinStyle: 'update' }
    const binding = bridgeBinding({ policy: bridgePolicy, profile: sameMachine, target: epoch, arch: s.arch, candidate: id, old: selected, next,
      nextParentGeneration: newest.generation })
    await inspectBridgeClosure(top.path, esp, binding)
    await verifySameMachine(oldRoot, installed.path)
    await flush(top.path)
    const ready = updateReady({ version: 2, kind: 'seed-update-ready', binding, slotGeneration: (await seedVolume(top.path, installed.path)).generation })
    await s.rebind()
    await writeRecord(join(dir, 'ready.json'), ready)
    await flush(top.path)
    return { ...ready, budget, selectors: 'unchanged', boot: 'bridge not yet rehearsed' }
  })
}

export async function readyFor(top: Mount, id: string): Promise<ReturnType<typeof storedUpdateReady>> {
  const dir = await statePath(top.path, [...updates, uuid(id)])
  const ready = await load(top, join(dir, 'ready.json'), storedUpdateReady)
  if (ready.binding.candidate !== id) throw new Error('ready candidate record is bound to a different ID')
  return ready
}

export async function selectUpdate(o: Mutation & { candidate: string; proof: string; policy: string }): Promise<SwitchResult> {
  if (o.policy !== bridgePolicy) throw new Error(`explicit --policy ${bridgePolicy} required`)
  // Operator-provided bounded JSON, not executable commands or a general attestation.
  const file = await open(await canonical(o.proof), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  let proof: BridgeReceipt
  try {
    const st = await file.stat()
    if (!st.isFile() || st.size > 128 * 1024) throw new Error('invalid bridge receipt file')
    const data = Buffer.alloc(128 * 1024 + 1), { bytesRead } = await file.read(data)
    if (bytesRead !== st.size) throw new Error('bridge receipt changed while reading')
    try { proof = bridgeReceipt(JSON.parse(data.subarray(0, bytesRead).toString())) }
    catch { throw new Error('invalid or unsupported bridge receipt; use a v2 one-command rehearsal') }
  } finally { await file.close() }
  return withUpdate(o, async s => {
    const ready = await readyFor(s.target.rootMount, o.candidate)
    if (ready.version !== 2) throw new Error('legacy ready candidate; prepare and rehearse a new candidate')
    if ((await newestGeneration(s.target.rootMount, ready.binding.old.slotPath)).path !== ready.binding.next.parentPath) throw new Error('ready candidate is not the newest received generation')
    return writePair(s, { forward: { ready, proof } })
  })
}

export async function rollbackUpdate(o: Mutation): Promise<SwitchResult> { return withUpdate(o, s => writePair(s, { rollback: true })) }

/** Run inside the booted disposable clone, using exact read-only views. */
export async function probeBridge(o: Omit<Handles, 'disk'> & { candidate: string; run: string }): Promise<BridgeVerdict> {
  const { runningSeed } = await import('./discover.ts')
  const { mountedPart, blsState } = await import('./target-status.ts')
  const r = await runningSeed(), p = seedParts(r.disk)
  const [top, esp] = await Promise.all([mountedPart(o.top, p.root, 'btrfs'), mountedPart(o.esp, p.esp, 'vfat')])
  if (!top.options.includes('ro') || !esp.options.includes('ro')) throw new Error('bridge probe needs read-only ID-5 and ESP views')
  const ready = await readyFor(top, o.candidate), b = ready.binding
  if (ready.version !== 2) throw new Error('guest probe needs a v2 prepared candidate')
  await command('systemctl', ['--quiet', 'is-active', 'multi-user.target'])
  const { old, next } = b
  const j = await pairJournal(top)
  const selected = j.active ? currentEndpoint(j.active) : j.current && firstEndpoint(j.current.intent)
  if (!sameData(diskEpoch(r.disk), b.target) || p.arch !== b.arch || j.pending || j.switching || !sameData(selected, old) ||
      r.id !== next.slot.id || r.root.root !== `/${next.slotPath}` || r.entry !== old.boot.id || r.kernel !== old.boot.kernel ||
      (await blsState(esp.path)).pin !== old.boot.id || await defaultRoot(top.path) !== next.slot.id) throw new Error('guest did not boot the required old-entry/new-root bridge')
  const [, slot] = await Promise.all([inspectEndpoint(top.path, esp.path, old, p.arch),
    inspectEndpoint(top.path, esp.path, next, p.arch, stagingNames(next.boot.id, b.candidate).entry)])
  await inspectBridgeClosure(top.path, esp.path, b)
  await verifySameMachine(join(top.path, old.slotPath), join(top.path, next.slotPath), true)
  const guest = bridgeVerdict({ version: 2, kind: 'seed-bridge-guest', run: o.run, readySha256: readyDigest(ready), checkedAt: new Date().toISOString(),
    observed: { kernel: r.kernel, entry: r.entry, rootId: r.id, slotUuid: slot.slot.uuid, espPartUuid: r.esp, rootFsUuid: r.fs,
      userspace: 'multi-user.target', deviceConfig: 'matched', boot: 'pass' } })
  verifyBridgeVerdict(guest, ready, o.run)
  return guest
}

/** A non-destructive keep set; unlisted objects are never classified as deletable. */
export type UpdateStatus = { selected: PairReadback | null; previous: EndpointReadback | null; pending: SwitchReadback | null; newest: Awaited<ReturnType<typeof newestGeneration>> | null;
  candidates: { id: string; state: string; checked?: string | null; partial?: unknown }[]; keep: { reason: string; btrfs: string[]; esp: string[] }[];
  budget: EspBudget | null; notes: string[]; boot: string }
export async function updateStatus(top: Mount, esp: Mount | null, epoch: Epoch, j: PairJournal): Promise<UpdateStatus> {
  const notes: string[] = []
  const observe = async <T>(label: string, f: () => Promise<T>) => { try { return await f() } catch (e) { notes.push(`${label}: ${(e as Error).message}`); return null } }
  const keep: { reason: string; btrfs: string[]; esp: string[] }[] = []
  const add = (reason: string, ep: Endpoint, entry = ep.boot.entry.path) => keep.push({ reason, btrfs: [ep.slotPath, ep.parentPath], esp: [entry, ...ep.boot.artifacts.map(f => f.path)] })
  const active = j.active, first = j.current && firstEndpoint(j.current.intent)
  const slot = active ? currentEndpoint(active).slotPath : first?.slotPath
  const newest = slot ? await observe('newest generation', () => newestGeneration(top, slot)) : null
  if (active) {
    add('committed current', currentEndpoint(active))
    add(active.selected === 'next' ? 'older rollback endpoint' : 'newer previously selected endpoint retained after rollback', previousEndpoint(active))
    for (const p of active.fallbacks) add('retained fallback (not rollback target)', p)
  } else if (first) add('committed first pair', first)
  if (j.switching) {
    const { old, next, candidate } = j.switching.after.bridge.binding
    add('pending switch old endpoint', old); add('pending switch new endpoint (both possible entry names)', next)
    keep.at(-1)!.esp.push(stagingNames(next.boot.id, candidate).entry)
  }
  if (newest) keep.push({ reason: 'newest RO generation; keep sender counterpart for next delta', btrfs: [newest.path], esp: [] })
  const dir = await observe('update state', () => statePath(top.path, updates))
  const candidates = []
  if (dir && await exists(dir)) for (const id of await readdir(dir)) {
    const recordDir = await observe('candidate state directory', () => statePath(top.path, [...updates, uuid(id)]))
    if (!recordDir) continue
    if (await exists(join(recordDir, 'ready.json'))) {
      const ready = await observe('update candidate', () => readyFor(top, id))
      if (ready) {
        const { next, old } = ready.binding, inert = stagingNames(next.boot.id, id).entry
        if (!esp || await exists(join(esp.path, inert))) {
          add('prepared update candidate', next, inert); add('prepared candidate predecessor/bridge inputs', old)
          const checked = esp && await observe('candidate ESP bytes', async () => {
            for (const f of [{ ...next.boot.entry, path: inert }, ...next.boot.artifacts]) await checkArtifact(esp.path, f)
            return 'matched (not selected)'
          })
          candidates.push({ id, state: ready.version === 2 ? 'ready record; recheck before use' : 'legacy ready; unsupported for new selection', checked })
        }
      }
    } else {
      // No cleanup permission is inferred from a partial attempt.
      const partial = await observe('partial update candidate', () => readRecord(join(recordDir, 'intent.json'), top.id))
      candidates.push({ id, state: 'partial; preserve all outputs; no automatic retry', partial })
    }
  }
  keep.push({ reason: 'pair journal, control files, pin, canonical loaders and unclassified data are never pruned', btrfs: ['.seedctl'], esp: ['loader/loader.conf', 'loader/entries.srel', 'EFI/BOOT', 'EFI/systemd'] })
  const selected = active && esp && !j.switching ? await observe('current pair', () => inspectCurrent(top.path, esp.path, active, epoch)) : null
  const previous = active && esp && !j.switching ? await observe('previous closure', () => inspectEndpoint(top.path, esp.path, previousEndpoint(active), active.bridge.binding.arch)) : null
  const pending = j.switching && esp ? await observe('pending switch', async () => {
    const p = await inspectSwitch(top.path, esp.path, j.switching!, epoch)
    if (j.active?.attempt === j.switching!.after.attempt && p.position !== p.terminal || j.switchRestored && p.position !== 0) {
      throw new Error('durable terminal decision disagrees with observed selectors')
    }
    return p
  }) : null
  const budget = esp && await observe('ESP reserve', () => switchBudget(esp.path, [], 0, false))
  return { selected, previous, pending, newest, candidates, keep, budget, notes, boot: 'not assessed by offline status' }
}
