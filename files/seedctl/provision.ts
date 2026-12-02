/** First install only: prepare an offline root and UEFI entry from trusted local inputs. */
import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { access, lstat, mkdir, readdir, readlink, realpath, rename, stat, statfs } from 'node:fs/promises'
import { basename, delimiter, dirname, isAbsolute, join, resolve } from 'node:path'
import { sourceSnapshot, type Snapshot, type Subvolume } from './btrfs.ts'
import { seedCompression } from './compression.ts'
import { espCapacity, exists, inspectGeneration, manifest, stageEsp, verifyStaged, type BootArtifact, type BootFile, type Bundle } from './boot.ts'
import { below, command, guid, observeTarget, type Arch, type Target } from './devices.ts'
import { noAutomount } from './disk.ts'
import { checkReceive, executeReplication, inspectReplication, type ReplicateOptions, type ReplicationPlan } from './replicate.ts'
import { defaultRoot, equal, flush, installMountedSlot, ordinaryParents, readRecord, schemePath, seedVolume, writeRecord } from './slots.ts'
import { seedSlotName } from './prepared.ts'
import { machinePackageIds, machineSeedLeaf, observeMachineSeed, type SeedArtifact } from './machine-seed.ts'
import { configureSlot, ensureStateVolumes, healer, initialState, policyFor, preflightConfig, statePaths, stateSubvolumes, stateVolumeFacts, validateImage, verifyConfig, verifyStateVolumes, type SlotPolicy, type StateVolume } from './seed-profile.ts'
import { inspectPair, installDir, pairIntent, pairJournal, pairView, pairVolume, stableVolume, statePath, targetEpoch, withPairTarget, writePair, type PairIntent, type PairVolume } from './pair.ts'
import { integer, literal, nullable, record, text, uuid, type Schema } from './plan-schema.ts'
import { sameData } from './plan-store.ts'

export type InstallOptions = {
  disk: string; top: string; esp: string; source: string;
  generation: string; flavor: string; tag?: string; arch: Arch; machineSeed: string;
}
/** Validate arguments before doing any host inspection. */
export function validateOptions(opts: InstallOptions): void {
  seedSlotName(opts)
  for (const key of ['disk', 'source', 'top', 'esp', 'machineSeed'] as const) {
    if (!isAbsolute(opts[key])) throw new Error(`${key} must be an absolute path`)
  }
}

/** Follow only file-level publication links, checking every literal path before touching it. */
export async function installSource(path: string): Promise<string> {
  for (let i = 0; i < 8; i++) {
    await noAutomount([path], true)
    if (!(await lstat(path)).isSymbolicLink()) return path
    path = resolve(dirname(path), await readlink(path))
  }
  throw new Error('too many floating source links')
}

const replicateOptions = (top: string, source: string, slot: string): ReplicateOptions => ({ mode: 'full', top, source, into: dirname(slot), compress: seedCompression })
/** The plan's config view: the whole slot policy plus the arm-first-boot framing. */
const policy = (t: Target, slot: string) => ({ ...policyFor(t, initialState(slot)), identity: 'systemd first boot' as const, mask: `/${healer}` })
const volumeFacts = ({ name, id, uuid, parentUuid, receivedUuid, sendUuid, readOnly }: Snapshot): Subvolume =>
  ({ name, id, uuid, parentUuid, receivedUuid, sendUuid, readOnly })

async function blankTarget(top: string, esp: string) {
  if ((await readdir(top)).length) throw new Error(`${top} is not blank`)
  if (await command('btrfs', ['subvolume', 'list', '-o', top])) throw new Error(`${top} already contains subvolumes`)
  if (await defaultRoot(top) !== 5) throw new Error('initial Btrfs default must be ID 5')
  if ((await readdir(esp)).length) throw new Error(`${esp} is not an empty ESP`)
}

async function ensureTool(tool: string) {
  for (const dir of (process.env.PATH ?? '/usr/bin:/bin').split(delimiter)) {
    const path = resolve(dir, tool)
    try { if ((await stat(path)).isFile()) { await access(path, constants.X_OK); return } } catch { /* try the next PATH entry */ }
  }
  throw new Error(`required executable not found in PATH: ${tool}`)
}

export type Plan = {
  mode: 'first-install'; generation: string; tag?: string; arch: Arch; target: Target; source: Subvolume & { path: string };
  stagedBoot: { path: string; id: string; kernel: string; entry: BootFile; artifacts: BootArtifact[] };
  slot: string; retained: string; statePath: string;
  machineSeed: SeedArtifact;
  space: { espAvailable: number; espMinimum: number; btrfsAvailableEstimate: number; streamBytes: null };
  selectors: { before: { defaultRootId: 5; pin: null }; desired: { slot: string; pin: string } };
  config: { fstab: string; units: SlotPolicy['units']; identity: 'systemd first boot'; mask: string };
  notVerified: string[];
}

/** Observational preflight shared by `plan` and `provision`. No mounts or generated stream. */
export async function inspectInstall(opts: InstallOptions, access: 'write' | 'observe' = 'observe', continuation = false): Promise<{ plan: Plan; bundle: Bundle; replication: ReplicationPlan }> {
  validateOptions(opts)
  // The installed machine seed may live on the running machine's already
  // mounted /var/local. It must not be sourced from the destination or OS tree.
  await noAutomount([opts.top, opts.esp, opts.machineSeed])
  const [top, esp, source] = await Promise.all([realpath(opts.top), realpath(opts.esp), installSource(opts.source)])
  if (source === '/' || [top, esp].some(t => source === t || below(source, t) || below(t, source))) {
    throw new Error('source must not overlap the target mounts or use the live root as source')
  }
  if ([top, esp, source].some(p => p === opts.machineSeed || below(opts.machineSeed, p))) throw new Error('machine seed cannot come from the target or image generation')
  const machineSeed = await observeMachineSeed(opts.machineSeed)
  const target = await observeTarget(opts.disk, top, esp, opts.arch, access === 'observe')
  if (!continuation) await blankTarget(top, esp)
  const slot = schemePath('image', opts.flavor, opts.arch, seedSlotName(opts)), retained = `${slot}-ro`
  const replication = await inspectReplication(replicateOptions(top, source, slot), !continuation, access, continuation)
  if (replication.target.fs.uuid !== target.root.uuid || replication.target.fs.dev !== target.root.dev ||
      replication.target.mount.id !== target.rootMount.id) throw new Error('replication mount differs from installed target root mount')
  const sourceInfo = volumeFacts(replication.source)
  if (sourceInfo.name !== basename(retained)) throw new Error(`immutable source must be named ${basename(retained)}`)
  await validateImage(source)
  await preflightConfig(source, false)
  const bundle = await inspectGeneration(source, basename(slot), opts.arch)
  await Promise.all(['btrfs', 'flock', 'mv', 'sync', 'tar'].map(ensureTool))
  const publicBundle = {
    id: bundle.id, kernel: bundle.kernel, entry: bundle.entry,
    artifacts: [...bundle.payloads, ...bundle.loaders],
  }
  const [{ espAvailable, espMinimum }, rootSpace] = await Promise.all([espCapacity(esp, bundle, !continuation), statfs(top)])
  if (!continuation && rootSpace.bavail <= 0) throw new Error('no available Btrfs space; stream size is unknown')
  const plan: Plan = { mode: 'first-install', generation: opts.generation, tag: opts.tag, arch: opts.arch, target, source: { path: source, ...sourceInfo },
    stagedBoot: { path: join(source, 'boot'), ...publicBundle }, slot, retained, statePath: join(top, ...installDir), machineSeed,
    space: { espAvailable, espMinimum, btrfsAvailableEstimate: rootSpace.bavail * rootSpace.bsize, streamBytes: null },
    selectors: { before: { defaultRootId: 5, pin: null }, desired: { slot, pin: bundle.id } },
    config: policy(target, slot),
    notVerified: ['source initrd is generic and matches the kernel', 'Btrfs receive fits', 'firmware/Secure Boot, actual boot and live assessment'],
  }
  return { plan, bundle, replication }
}

export function formatPlan(p: Plan): string {
  const { target: t, stagedBoot: b } = p
  return [
    `First install preflight passed (observational; no writes)`,
    `Disk: ${t.disk}  GPT UUID: ${t.diskUuid}`,
    `Root: ${t.root.path} at ${t.rootMount.path}  PARTUUID=${t.root.partuuid}  FS UUID=${t.root.uuid}`,
    `ESP: ${t.boot.path} at ${t.espMount.path}  PARTUUID=${t.boot.partuuid}  ${p.space.espMinimum}/${p.space.espAvailable} bytes needed/available (estimate)`,
    `Swap: ${t.swap.path}  PARTUUID=${t.swap.partuuid}`,
    `Source: ${p.source.path} (RO; stream UUID ${p.source.sendUuid})`,
    `Full proto-2 receive to ${p.retained}; mount options ${t.rootMount.superOptions.join(',')}`,
    `Btrfs available estimate: ${p.space.btrfsAvailableEstimate} bytes; receive size unknown`,
    `Writable slot: ${p.slot}; lay out the state sub-volumes, write the fstab and mount units, arm first boot in that slot only`,
    `Boot: from ${b.path}; publish ${b.entry.path} (${b.kernel}); ${b.artifacts.length} payload/loader files`,
    `Selectors: root ID 5 / no pin -> ${p.slot} / ${b.id}`,
    `Not verified: ${p.notVerified.join('; ')}`,
    `To apply, use provision with --confirm ${t.diskUuid}`,
  ].join('\n')
}

export type CheckedInstall = Awaited<ReturnType<typeof inspectInstall>>
export type Until = 'received' | 'ready' | 'selected'
export type InstallGate = { planId: string; until: Until; validate: (checked: CheckedInstall) => Promise<void>; rebind: () => Promise<void>;
  acknowledged: (stop: Stop) => Promise<void> }
const checkpointName = 'checkpoint.json'
const transportFacts = record({ protocol: literal(2), bytes: integer(1) })
export type Stop = { version: 1; phase: 'received' | 'ready'; planId: string; attempt: string; received: PairVolume;
  transport: { protocol: 2; bytes: number }; pair: PairIntent | null }
export const decodeStop: Schema<Stop> = record({ version: literal(1), phase: literal('received', 'ready'), planId: text(/^install-v1-[a-f0-9]{64}$/), attempt: uuid,
  received: pairVolume, transport: transportFacts, pair: nullable(pairIntent) })
export async function checkContinuation(opts: InstallOptions, t: Target, planId: string, until: Until, acknowledged: InstallGate['acknowledged']): Promise<Stop | null> {
  if (!await exists(join(opts.top, ...installDir))) return null
  const path = await statePath(opts.top, installDir)
  const journal = await pairJournal(t.rootMount)
  if (journal.claimed) throw new Error('pair state already exists; inspect status, do not retry provision')
  if (await exists(join(path, 'failure.json'))) throw new Error('failed first install; inspect status, no automatic retry')
  const checkpoint = await readRecord(join(path, checkpointName), t.rootMount.id)
  const stop = (() => { try { return decodeStop(checkpoint) } catch (cause) {
    throw new Error('install was not deliberately stopped at a resumable boundary; inspect status, no automatic retry', { cause })
  } })()
  if (stop.planId !== planId || until === 'received' || (stop.phase === 'ready' && until !== 'selected') ||
      (stop.phase === 'ready') !== Boolean(stop.pair)) throw new Error('only the same saved plan may advance a deliberate stop to a later boundary')
  await acknowledged(stop)
  return stop
}

export async function verifyStop(checked: CheckedInstall, stop: Stop): Promise<void> {
  const { plan: p, bundle, replication } = checked, { rootMount, espMount } = p.target, top = rootMount.path, esp = espMount.path
  const receivedPath = join(top, p.retained), received = await seedVolume(top, receivedPath)
  const claimed = await sourceSnapshot(receivedPath)
  checkReceive(replication.source, claimed)
  if (!sameData(stableVolume(received), stop.received) || claimed.mount.id !== rootMount.id || claimed.fs.uuid !== p.target.root.uuid) throw new Error('retained receive differs from the deliberate stop')
  const expectedTop = stop.phase === 'received' ? ['.seedctl', 'image'] : [...stateSubvolumes, '.seedctl', 'image'].sort()
  if (!sameData((await readdir(top)).sort(), expectedTop) || !sameData((await readdir(join(top, '.seedctl'))).sort(), ['install'])) {
    throw new Error('unrelated target state appeared after the deliberate stop')
  }
  const exactFamily = async (path: string, leaves: string[]) => {
    const [type, flavor, arch] = path.split('/')
    for (const [dir, names] of [[type, [flavor]], [`${type}/${flavor}`, [arch]], [path, leaves]] as const) {
      if (!sameData((await readdir(join(top, dir))).sort(), [...names].sort())) throw new Error(`unrelated names in ${dir} after the deliberate stop`)
    }
  }
  await exactFamily(dirname(p.slot), stop.pair ? [p.source.name, basename(p.slot), `.${basename(p.slot)}.install.json`] : [p.source.name])
  const paths = initialState(p.slot)
  if (stop.pair) {
    if (!sameData(paths, await statePaths(top, p.slot))) throw new Error('persistent state paths differ from first install')
    for (const name of stateSubvolumes) await exactFamily(dirname(paths[name]), [basename(paths[name]), ...(name === 'machine' ? ['current'] : [])])
  }
  // Check all actual subvolumes, including otherwise-unrelated roots with the same stream UUID.
  const ids = (await command('btrfs', ['subvolume', 'list', top])).split('\n').map(line => Number(/^ID (\d+) /.exec(line)?.[1])).sort((a, b) => a - b)
  const state = stop.pair ? await stateVolumeFacts(top, paths) : null
  if (state && stateSubvolumes.some(name => !state[name])) throw new Error('persistent state sub-volumes are missing after the deliberate stop')
  const pkgIds = state ? await machinePackageIds(join(top, paths.machine)) : []
  if (state && !sameData(await observeMachineSeed(join(top, paths.machine, machineSeedLeaf)), p.machineSeed)) throw new Error('installed seed archive differs from the reviewed input')
  const expected = [received.id, ...pkgIds, ...(state ? stateSubvolumes.map(name => state[name]!.id) : []),
    ...(stop.pair ? [stop.pair.slot.id] : [])].sort((a, b) => a - b)
  if (!sameData(ids, expected)) throw new Error('unexpected subvolume(s) after the deliberate stop')
  if (stop.pair) {
    const pair = stop.pair
    if (pair.origin.kind !== 'provision' || pair.origin.id !== stop.planId || pair.attempt !== stop.attempt || pair.stageAttempt !== stop.attempt ||
        pair.parentPath !== p.retained || pair.slotPath !== p.slot || !sameData(pair.parent, stop.received) || !sameData(pair.boot, manifest(bundle)) ||
        (await inspectPair(top, esp, pair, targetEpoch(p.target))).position !== 0) throw new Error('ready stop differs from saved plan or has selector drift')
    await verifyConfig(join(top, p.slot), p.config)
  } else {
    if (await defaultRoot(top) !== 5 || (await readdir(esp)).length) throw new Error('received stop is no longer unselected with a blank ESP')
    await espCapacity(esp, bundle)
  }
}

type Selection = { phase: 'selected'; attempt: string; planId?: string; transport: Stop['transport']; received: Stop['received'];
  current: ReturnType<typeof pairView>; reuse: { sourceRelativeToTop: string }; bootTest: 'not run'; selectedAt: string; receiptPath: string }
export type InstallResult = Selection | (Stop & { checkpointPath: string })

/** Only an acknowledged saved-plan stop can be consumed; in-flight attempts never retry. */
export async function provision(opts: InstallOptions, confirm: string, gate?: InstallGate): Promise<InstallResult> {
  validateOptions(opts)
  if (!guid.test(confirm)) throw new Error('--confirm must be the GPT disk UUID printed by plan')
  await noAutomount([opts.top, opts.esp])
  const [top, esp] = await Promise.all([opts.top, opts.esp].map(p => realpath(p)))
  return withPairTarget({ disk: opts.disk, top, esp }, opts.arch, confirm, async s => {
    const stop = gate ? await checkContinuation({ ...opts, top, esp }, s.target, gate.planId, gate.until, gate.acknowledged) : null
    const checked = await inspectInstall(opts, 'write', Boolean(stop))
    if (!equal(checked.plan.target, s.target)) throw new Error('reviewed disk/mount identity changed while locking')
    await gate?.validate(checked)
    if (stop) await verifyStop(checked, stop)
    return provisionLocked(opts, checked, s, gate, stop)
  })
}

async function provisionLocked(opts: InstallOptions, { plan, bundle, replication }: CheckedInstall,
    session: Parameters<typeof writePair>[0], gate: InstallGate | undefined, stop: Stop | null): Promise<InstallResult> {
  const { target, source, statePath } = plan
  const top = target.rootMount.path, esp = target.espMount.path
  const receivedPath = join(top, plan.retained), slotPath = join(top, plan.slot)
  const attempt = stop?.attempt ?? randomUUID(), lock = session.lock
  const until = gate?.until ?? 'selected', checkpointPath = join(statePath, checkpointName)
  let step = 'claim target', last: string = stop?.phase ?? 'preflight passed', acquired = false
  const recheck = async () => {
    await session.rebind()
    await gate?.rebind()
  }
  const checkpoint = async (phase: string, value: unknown) => {
    await recheck()
    const tmp = join(statePath, `.checkpoint-${randomUUID()}.tmp`)
    await writeRecord(tmp, value)
    await rename(tmp, checkpointPath)
    await flush(top)
    last = phase
  }
  try {
    await recheck()
    if (!stop) {
      await blankTarget(top, esp)
      await mkdir(join(top, '.seedctl'), { mode: 0o700 })
      await mkdir(statePath, { mode: 0o700 })
    }
    acquired = true
    // Consume the stop BEFORE the next effects, so stale host acknowledgments cannot replay work.
    await checkpoint('working', { version: 1, phase: 'working', attempt, planId: gate?.planId ?? null, from: stop?.phase ?? 'blank', until })
    let received: Stop['received'], transport: Stop['transport']
    if (stop) ({ received, transport } = stop)
    else {
      step = 'full Btrfs receive'
      const options = replicateOptions(top, source.path, plan.slot)
      const compare = async (allowMissing: boolean) => {
        const now = await inspectReplication(options, allowMissing)
        if (!equal({ ...now, directories: replication.directories }, replication)) throw new Error('reviewed replication input changed')
        return now
      }
      await compare(true)
      await ordinaryParents(top, dirname(plan.slot).split('/'), true)
      const ready = await compare(false)
      if (replication.directories.length && !equal(ready.directories, replication.directories)) throw new Error('reviewed replication directory changed')
      const delivery = await executeReplication(options, ready, lock)
      await recheck()
      received = pairVolume(stableVolume(await seedVolume(top, receivedPath)))
      if (received.uuid !== delivery.received.uuid) throw new Error('received object changed after delivery')
      transport = { protocol: 2, bytes: delivery.transport.bytes }
    }
    const deliberate = async (phase: Stop['phase'], pair: PairIntent | null) => {
      const value = decodeStop({ version: 1, phase, planId: gate?.planId, attempt, received, transport, pair })
      await verifyStop({ plan, bundle, replication }, value)
      await checkpoint(phase, value)
      return { ...value, checkpointPath }
    }
    if (until === 'received') return await deliberate('received', null)

    let pair = stop?.pair
    let state: Record<(typeof stateSubvolumes)[number], StateVolume> | null = null
    if (!pair) {
      step = 'install the writable slot'
      const installed = await installMountedSlot({ top, from: receivedPath, name: basename(plan.slot), flavor: opts.flavor, arch: opts.arch,
        method: 'snapshot', lane: 'composite' }, lock)
      if (installed.path !== slotPath || !installed.snapshot || !sameData(stableVolume(installed.snapshot.source), received)) throw new Error('unexpected installed slot or parent')
      await recheck()
      const slot = stableVolume(installed.snapshot.slot)
      const rebindCandidate = async () => {
        await recheck()
        if (await defaultRoot(top) !== 5) throw new Error('initial Btrfs default must remain ID 5')
        const [parent, child] = await Promise.all([seedVolume(top, receivedPath), seedVolume(top, slotPath)])
        if (!sameData(stableVolume(parent), received) || !sameData(stableVolume(child), slot)) throw new Error('reviewed received subvolume or installed slot changed')
        if (state) await verifyStateVolumes(top, state)
      }
      step = 'lay out the persistent state sub-volumes'
      state = await ensureStateVolumes(top, slotPath, lock, rebindCandidate, { path: opts.machineSeed, artifact: plan.machineSeed })
      await rebindCandidate()

      step = 'prepare target-specific fstab, mount units, mask and identity'
      await configureSlot(slotPath, plan.config, attempt, rebindCandidate)

      step = 'stage and verify ESP payloads'
      const inspectCandidateBoot = () => inspectGeneration(slotPath, basename(plan.slot), opts.arch)
      const checked = await inspectCandidateBoot()
      if (!equal(manifest(checked), manifest(bundle))) throw new Error('boot closure changed since plan')
      const staged = await stageEsp(esp, checked, attempt, rebindCandidate)
      if (!equal(manifest(await inspectCandidateBoot()), manifest(bundle))) throw new Error('boot closure changed during staging')
      await verifyConfig(slotPath, plan.config)
      await verifyStaged(esp, checked, staged)
      await rebindCandidate()
      pair = pairIntent({ version: 1, kind: 'seed-first-pair', attempt, stageAttempt: attempt, target: targetEpoch(target), arch: opts.arch,
        origin: { kind: 'provision', id: gate?.planId ?? null }, from: { rootId: 5, pin: null }, slotPath: plan.slot, parentPath: plan.retained,
        slot, parent: received, boot: manifest(bundle) })
    }
    if (until === 'ready') return await deliberate('ready', pair)
    step = 'activate the prepared pair'
    const final = await writePair({ ...session, rebind: recheck }, { activate: pair })
    return { phase: 'selected', attempt, planId: gate?.planId, received, transport, current: pairView(pair), selectedAt: final.at, receiptPath: final.receiptPath,
      reuse: { sourceRelativeToTop: plan.retained }, bootTest: 'not run' }
  } catch (error) {
    const cause = (error as Error).message
    if (acquired) {
      try {
        await recheck()
        await writeRecord(join(statePath, 'failure.json'), { attempt, last, step, error: cause, at: new Date().toISOString() })
        await flush(top)
      } catch (recordError) { console.error(`seedctl: could not record failure: ${(recordError as Error).message}`) }
    }
    throw new Error(`${step} failed (last durable phase: ${last}): ${cause}. Inspect ${statePath} and .seedctl/pair/; no cleanup or retry performed.`, { cause: error })
  }
}
