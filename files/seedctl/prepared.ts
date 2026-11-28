/** Standalone stops: snapshot, personalize, stage. This module cannot select a pair. */
import { createHash, randomUUID } from 'node:crypto'
import { link, mkdir, open, readdir, rename, unlink, type FileHandle } from 'node:fs/promises'
import { isAbsolute, join, relative } from 'node:path'
import type { LocalVolume } from './btrfs.ts'
import { entryId, espCapacity, inspectPreparedBoot, manifest, stageEsp, stagedFiles, stagingNames, verifyStaged } from './boot.ts'
import { arches, below, guid, observeTarget, type Arch, type Target } from './devices.ts'
import { checkTopLock, dirFlags, directoryIdentity, fdPath, leafStat, withTopLock } from './offline.ts'
import { observeMachineSeed } from './machine-seed.ts'
import { configureSlot, ensureStateVolumes, healer, statePaths, policyFor, preflightConfig, profile, decodeStateVolumes, verifyConfig, verifyStateVolumes, type SlotPolicy } from './seed-profile.ts'
import { inspectPair, installDir, pairDir, pairIntent, stableVolume, targetEpoch, withPairTarget, writePair, type PairFault, type PairIntent, type PairResult } from './pair.ts'
import { observeDisk, seedParts } from './disk.ts'
import { bootManifest, slotPath as decodeSlotPath, uuid } from './plan-schema.ts'
import { sameData } from './plan-store.ts'
import { calendarDate, canonical, defaultRoot, equal, flush, imagePath, installMountedSlot, object, ordinaryParents, readRecord, recordPath,
  requireAbsolute, seedVolume, slotName, writeRecord, type SnapshotBinding } from './slots.ts'

type Install = { top: string; from: string; generation: string; flavor: string; arch: Arch; tag?: string }
export function seedSlotName(o: Pick<Install, 'generation' | 'flavor' | 'arch' | 'tag'>): string {
  calendarDate(o.generation)
  if (!Object.hasOwn(arches, o.arch)) throw new Error('--arch must be amd64 or arm64')
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(o.flavor)) throw new Error('invalid --flavor')
  if (o.tag !== undefined && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/.test(o.tag)) throw new Error('invalid --tag (use 1–63 ASCII letters, digits, dots, underscores or hyphens; start with a letter or digit)')
  return slotName(`${o.generation}${o.tag === undefined ? '' : `-${o.tag}`}`)
}

function rootOnly(): void { if (process.geteuid?.() !== 0) throw new Error('preparing a seed slot requires root') }

export async function installSlot(o: Install): Promise<SnapshotBinding & { path: string; recordPath: string }> {
  const name = seedSlotName(o)
  requireAbsolute(o.top); requireAbsolute(o.from)
  rootOnly()
  const done = await installMountedSlot({ ...o, name, method: 'snapshot', lane: 'seed' })
  return { ...done.snapshot!, path: done.path, recordPath: done.record }
}

type Mounted = { disk: string; top: string; esp: string; slot: string }
type Stage = Mounted & { boot: string; entry: string }
type Check = () => Promise<void>
const selectors = { defaultRootId: 5, pin: null, publishedEntries: [] as string[] } as const
const sha = (data: string) => createHash('sha256').update(data).digest('hex')

function epoch(t: Target) {
  const part = ({ partuuid, uuid, bytes }: Target['root']) => ({ partuuid, uuid, bytes })
  return { diskUuid: t.diskUuid, bios: part(t.bios), esp: part(t.boot), swap: part(t.swap), root: part(t.root) }
}

async function unselected(top: string, esp: string) {
  for (const dirs of [installDir, pairDir]) if (await leafStat(join(top, ...dirs))) throw new Error('conflicting install or pair state')
  if (await defaultRoot(top) !== 5) throw new Error('standalone seed preparation requires the unselected Btrfs default ID 5')
  const entries = async (dir: string, suffix: RegExp) => {
    const st = await leafStat(dir)
    if (!st) return false
    if (!st.isDirectory()) throw new Error(`unexpected ESP directory type: ${dir}`)
    return (await readdir(dir)).some(name => suffix.test(name))
  }
  if (await leafStat(join(esp, 'loader/loader.conf')) || await entries(join(esp, 'loader/entries'), /\.conf$/i) ||
      await entries(join(esp, 'EFI/Linux'), /\.efi$/i)) throw new Error('ESP already has a published loader entry or pin')
}

function stable({ generation: _generation, ...ids }: LocalVolume) { return ids }

/** Summary of the slot policy a configure phase applies, for records that are compared later. */
const policyRecord = (policy: SlotPolicy) => {
  return { profile, revision: 3 as const, fstabSha256: sha(policy.fstab), unitsSha256: sha(JSON.stringify(policy.units)), mask: `/${healer}`, identity: 'armed' as const }
}

/** Adjacent path is constructed from the requested slot, never from recorded absolute paths. */
async function observeInstalled(o: Mounted, t: Target, untouched: boolean) {
  const path = recordPath(o.slot), slotPath = relative(o.top, o.slot), mountId = t.rootMount.id
  const slot = await seedVolume(o.top, o.slot)
  const record = object(await readRecord(path, mountId))
  if (record.version !== 1 || record.status !== 'complete' || record.method !== 'snapshot' || !record.seedSnapshot) {
    throw new Error(`not a completed standalone seed snapshot install: ${path}`)
  }
  const b = object(record.seedSnapshot)
  if (b.fsUuid !== t.root.uuid || b.slotPath !== slotPath || b.defaultBefore !== 5 || b.defaultAfter !== 5 ||
      b.sourcePath !== `${slotPath}-ro`) {
    throw new Error(`installation record does not bind a fresh slot on this filesystem: ${path}`)
  }
  const parentPath = join(o.top, b.sourcePath)
  const parent = await seedVolume(o.top, parentPath)
  const { generation, ...savedSlot } = object(b.slot)
  if (!parent.readOnly || slot.readOnly || parent.uuid === slot.uuid || slot.parentUuid !== parent.uuid ||
      !equal(b.source, parent) || !equal(savedSlot, stable(slot)) || !slot.creationTransid || !slot.generation) {
    throw new Error(`slot or local RO parent changed since snapshot installation: ${path}`)
  }
  if (untouched && generation !== slot.generation) throw new Error(`candidate generation changed since snapshot installation (${generation} → ${slot.generation}): ${path}`)
  return { parentPath, binding: { fsUuid: t.root.uuid!, sourcePath: b.sourcePath, slotPath, source: parent, slot: stable(slot) }, volume: slot,
    installDigest: sha(JSON.stringify(record)) }
}

async function withCandidate<T>(o: Mounted, use: (ctx: {
  target: Target; arch: Arch; rebind: Check; lock: FileHandle;
}) => Promise<T>): Promise<T> {
  requireAbsolute(o.disk)
  for (const p of [o.top, o.esp, o.slot]) requireAbsolute(p)
  const { arch } = imagePath(relative(o.top, o.slot))
  rootOnly()
  await Promise.all([o.top, o.esp, o.slot].map(canonical))
  const target = await observeTarget(o.disk, o.top, o.esp, arch as Arch)
  return withTopLock(o.top, async lock => {
    const espFd = await open(o.esp, dirFlags)
    const rebind = async () => {
      await checkTopLock(lock, o.top, target.rootMount.id)
      await directoryIdentity(espFd, o.esp, target.espMount.id)
      if (!equal(target, await observeTarget(o.disk, o.top, o.esp, arch as Arch))) throw new Error('reviewed disk/mount identity or options changed')
      await unselected(o.top, o.esp)
    }
    try { await rebind(); return await use({ target, arch: arch as Arch, rebind, lock }) }
    finally { await espFd.close() }
  })
}

type Phase = 'configure' | 'stage'
const stateParts = (slot: LocalVolume, phase: Phase) => ['.seedctl', 'prepared', slot.uuid, phase]
async function stateDirectory(top: string, parts: string[], create = false) {
  // Validate private ownership before descending into each existing directory.
  let path = top
  for (let i = 0; i < parts.length; i++) {
    path = join(path, parts[i])
    if (create) await mkdir(path, { mode: 0o700 }).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== 'EEXIST') throw e
      if (i === parts.length - 1) throw new Error(`phase already claimed; inspect ${path}; no retry`)
    })
    const st = await leafStat(path)
    if (!st || st.uid !== 0n || (st.mode & 0o077n) !== 0n) throw new Error(`missing or untrusted prepared state: ${path}`)
    await ordinaryParents(top, parts.slice(0, i + 1))
  }
  return path
}

async function refuseClaim(top: string, parts: string[]) {
  for (let i = 1; i < parts.length; i++) {
    if (!(await leafStat(join(top, ...parts.slice(0, i))))) return
    await stateDirectory(top, parts.slice(0, i))
  }
  const path = join(top, ...parts)
  if (await leafStat(path)) throw new Error(`phase already claimed; inspect ${path}; no retry`)
}

async function phase<T extends object>(o: Mounted, t: Target, parts: string[], attempt: string, intent: object, rebind: Check,
    use: () => Promise<T>): Promise<T & { recordPath: string }> {
  await rebind()
  const state = await stateDirectory(o.top, parts, true)
  const fd = await open(state, dirFlags)
  const rebound = async () => {
    await stateDirectory(o.top, parts)
    await directoryIdentity(fd, state, t.rootMount.id)
  }
  const output = `${fdPath(fd)}/complete.json`
  let published = false
  try {
    await rebound()
    await writeRecord(`${fdPath(fd)}/intent.json`, { version: 1, attempt, startedAt: new Date().toISOString(), ...intent })
    await flush(o.top)
    await rebind()
    const result = await use()
    await rebind()
    await rebound()
    await writeRecord(`${fdPath(fd)}/.complete.tmp`, { ...result, completedAt: new Date().toISOString() })
    // Hard-link publication is exclusive; leave the intent on every outcome.
    await link(`${fdPath(fd)}/.complete.tmp`, output)
    published = true
    await unlink(`${fdPath(fd)}/.complete.tmp`)
    await flush(o.top)
    return { ...result, recordPath: join(state, 'complete.json') }
  } catch (error) {
    let diagnostic = ''
    try {
      await checkTopIdentity(o, t)
      await rebound()
      if (published) await rename(output, `${fdPath(fd)}/.unverified-complete.json`)
      await writeRecord(`${fdPath(fd)}/failure.json`, { version: 1, attempt, error: (error as Error).message, at: new Date().toISOString() })
      await flush(o.top)
    } catch (e) { diagnostic = ` Could not record failure: ${(e as Error).message}.` }
    throw new Error(`${parts.at(-1)} failed: ${(error as Error).message}. Inspect ${state} and affected paths; no cleanup or retry performed.${diagnostic}`, { cause: error })
  } finally { await fd.close() }
}

async function checkTopIdentity(o: Mounted, t: Target) {
  // Even when the ESP/selector changed, retain diagnostics on the original pinned Btrfs only.
  const now = await observeTarget(o.disk, o.top, o.esp, (relative(o.top, o.slot).split('/')[2]) as Arch)
  if (!equal(now, t)) throw new Error('reviewed disk/mount identity changed')
}

export async function configurePrepared(o: Mounted & { profile: string; machineSeed: string }): Promise<{
  version: 1; kind: 'seed-slot-configured'; attempt: string; slotPath: string; slotUuid: string; recordPath: string;
}> {
  if (o.profile !== profile) throw new Error(`--profile must be ${profile}`)
  return withCandidate(o, async ({ target, rebind, lock }) => {
    const initial = await observeInstalled(o, target, false), parts = stateParts(initial.volume, 'configure')
    if ([o.top, o.esp].some(p => o.machineSeed === p || below(o.machineSeed, p))) throw new Error('machine seed cannot come from the target')
    const seed = { path: o.machineSeed, artifact: await observeMachineSeed(o.machineSeed) }
    await refuseClaim(o.top, parts)
    await observeInstalled(o, target, true)
    const slotPolicy = policyFor(target, await statePaths(o.top, initial.binding.slotPath, true)), attempt = randomUUID()
    await preflightConfig(o.slot)
    const policy = policyRecord(slotPolicy)
    const evidence = { target: epoch(target), binding: initial.binding, installDigest: initial.installDigest, policy, selectors }
    const check = async (untouched = false) => {
      await rebind()
      const now = await observeInstalled(o, target, untouched)
      if (!equal(now.binding, initial.binding) || now.installDigest !== initial.installDigest) throw new Error('candidate or adjacent install record changed')
      return now.volume
    }
    // The freshness check precedes offline-tree reads: even their atime
    // updates can advance a fresh slot's Btrfs generation after a flush.
    await check()
    return phase(o, target, parts, attempt, evidence, rebind, async () => {
      await check()
      // The mount units reference the state sub-volumes; lay them out before
      // the slot claims a policy a boot would depend on.
      const state = await ensureStateVolumes(o.top, o.slot, lock, async () => { await check() }, seed)
      await configureSlot(o.slot, slotPolicy, attempt, async () => { await check() })
      await flush(o.top)
      const volume = await check()
      await verifyStateVolumes(o.top, state)
      return { version: 1, kind: 'seed-slot-configured', attempt, ...evidence, state,
        configuredGeneration: volume.generation, slotPath: initial.binding.slotPath, slotUuid: volume.uuid } as const
    })
  })
}

export async function stagePrepared(o: Stage): Promise<{
  version: 1; kind: 'seed-candidate-ready'; id: string; slotPath: string; slotUuid: string; recordPath: string;
}> {
  entryId(o.entry)
  requireAbsolute(o.boot)
  return withCandidate(o, async ({ target, arch, rebind }) => {
    await canonical(o.boot)
    if ([o.top, o.esp].some(p => p === o.boot || below(o.boot, p) || below(p, o.boot))) throw new Error('boot bundle must not overlap either target mount')
    const installed = await observeInstalled(o, target, false), parts = stateParts(installed.volume, 'stage')
    await refuseClaim(o.top, parts)
    if ((await readdir(o.esp)).length) throw new Error('ESP is not blank')
    const paths = await statePaths(o.top, installed.binding.slotPath)
    const configParts = stateParts(installed.volume, 'configure'), slotPolicy = policyFor(target, paths)
    const configDirectory = await stateDirectory(o.top, configParts)
    const configured = async () => {
      await rebind()
      const now = await observeInstalled(o, target, false)
      await stateDirectory(o.top, configParts)
      if (await leafStat(join(configDirectory, 'failure.json'))) throw new Error(`configuration attempt failed: ${configDirectory}`)
      const read = (name: string) => readRecord(join(configDirectory, name), target.rootMount.id).then(object)
      const [c, intent] = await Promise.all([read('complete.json'), read('intent.json')])
      const policy = policyRecord(slotPolicy)
      const evidence = { target: epoch(target), binding: now.binding, installDigest: now.installDigest, policy, selectors }
      if (c.version !== 1 || c.kind !== 'seed-slot-configured' || intent.version !== 1 || typeof c.attempt !== 'string' || c.attempt !== intent.attempt ||
          c.slotPath !== installed.binding.slotPath || c.slotUuid !== installed.volume.uuid ||
          typeof c.configuredGeneration !== 'string' || !/^[1-9]\d*$/.test(c.configuredGeneration) ||
          Object.entries(evidence).some(([k, v]) => !equal(v, c[k]) || !equal(v, intent[k]))) throw new Error(`configured evidence does not match the actual candidate or target: ${configDirectory}`)
      await verifyStateVolumes(o.top, decodeStateVolumes(c.state, paths))
      await verifyConfig(o.slot, slotPolicy)
      // Readback may itself advance the writable tree's generation via atime.
      // Config state and the actual boot closure, not that counter, gate stage.
      return { ...evidence, state: c.state, configDigest: sha(JSON.stringify(c)), configuredGeneration: c.configuredGeneration }
    }
    const config = await configured()
    const inspect = async () => {
      await canonical(o.boot)
      return inspectPreparedBoot(installed.parentPath, o.slot, o.boot, o.entry, arch)
    }
    const bundle = await inspect()
    if (!equal(config, await configured())) throw new Error('candidate changed during boot inspection')
    const attempt = randomUUID(), staged = stagingNames(bundle.id, attempt)
    const evidence = { ...config, boot: manifest(bundle), staged: { temporaryEntry: staged.entry, temporaryPin: staged.pin, files: stagedFiles(bundle, staged) } }
    const id = `ready-v1-${sha(JSON.stringify(evidence))}`
    const space = await espCapacity(o.esp, bundle)
    return phase(o, target, parts, attempt, { id, ...evidence }, rebind, async () => {
      if (!equal(config, await configured())) throw new Error('configured candidate changed before staging')
      await stageEsp(o.esp, bundle, attempt, rebind)
      if (!equal(evidence.boot, manifest(await inspect())) || !equal(config, await configured())) throw new Error('candidate configuration or boot closure changed during staging')
      await verifyStaged(o.esp, bundle, staged)
      return { version: 1, kind: 'seed-candidate-ready', attempt, id, ...evidence, space, slotPath: installed.binding.slotPath,
        slotUuid: installed.volume.uuid, bootTest: 'not run' } as const
    })
  })
}

/** Check C's unchanged on-disk format, including both phase intents and the local snapshot claim. */
async function checkedPrepared(o: Omit<Mounted, 'slot'>, t: Target, arch: Arch, id: string): Promise<PairIntent> {
  if (!/^ready-v1-[a-f0-9]{64}$/.test(id)) throw new Error('--candidate must be an exact ready-v1 content ID')
  const registry = await stateDirectory(o.top, ['.seedctl', 'prepared'])
  const names = await readdir(registry)
  if (names.length > 128) throw new Error('too many prepared records; refusing candidate lookup')
  const matches = []
  const read = (path: string, leaf: string) => readRecord(join(path, leaf), t.rootMount.id).then(object)
  for (const name of names) {
    if (!guid.test(name)) throw new Error(`unknown prepared registry entry: ${name}`)
    const parts = ['.seedctl', 'prepared', name, 'stage']
    if (!await leafStat(join(o.top, ...parts))) continue
    const dir = await stateDirectory(o.top, parts)
    if (!await leafStat(join(dir, 'complete.json'))) continue
    const staged = await read(dir, 'complete.json')
    if (staged.id === id) matches.push({ name, dir, staged })
  }
  if (matches.length !== 1) throw new Error('candidate does not name exactly one completed ready record on this target')
  const [{ name, dir, staged }] = matches
  const slotPath = decodeSlotPath(staged.slotPath), slot = join(o.top, slotPath)
  const installed = await observeInstalled({ ...o, slot }, t, false)
  const configDir = await stateDirectory(o.top, ['.seedctl', 'prepared', name, 'configure'])
  for (const path of [configDir, dir]) if (await leafStat(join(path, 'failure.json'))) throw new Error(`failed prepared phase: ${path}`)
  const [c, cIntent, sIntent] = await Promise.all([read(configDir, 'complete.json'), read(configDir, 'intent.json'), read(dir, 'intent.json')])
  const paths = await statePaths(o.top, slotPath), slotPolicy = policyFor(t, paths), policy = policyRecord(slotPolicy)
  const evidence = { target: epoch(t), binding: installed.binding, installDigest: installed.installDigest, policy, selectors }
  if (c.version !== 1 || c.kind !== 'seed-slot-configured' || cIntent.version !== 1 || c.attempt !== uuid(cIntent.attempt) ||
      c.slotPath !== slotPath || c.slotUuid !== name || typeof c.configuredGeneration !== 'string' || !/^[1-9]\d*$/.test(c.configuredGeneration) ||
      Object.entries(evidence).some(([k, v]) => !sameData(v, c[k]) || !sameData(v, cIntent[k]))) throw new Error('configured record/intent differs from actual candidate')
  await verifyStateVolumes(o.top, decodeStateVolumes(c.state, paths))
  const boot = bootManifest(staged.boot), stageAttempt = uuid(staged.attempt), staging = stagingNames(boot.id, stageAttempt)
  const bundle = await inspectPreparedBoot(installed.parentPath, slot, o.esp, boot.id, arch, staging.entry)
  const ready = { ...evidence, state: c.state, configDigest: sha(JSON.stringify(c)), configuredGeneration: c.configuredGeneration,
    boot: manifest(bundle), staged: { temporaryEntry: staging.entry, temporaryPin: staging.pin, files: stagedFiles(bundle, staging) } }
  if (staged.version !== 1 || staged.kind !== 'seed-candidate-ready' || sIntent.version !== 1 || staged.slotUuid !== name || installed.volume.uuid !== name ||
      sIntent.attempt !== stageAttempt || sIntent.id !== id || `ready-v1-${sha(JSON.stringify(ready))}` !== id ||
      Object.entries(ready).some(([k, v]) => !sameData(v, staged[k]) || !sameData(v, sIntent[k]))) throw new Error('ready record/intent differs from actual candidate')
  await verifyConfig(slot, slotPolicy)
  const p = pairIntent({ version: 1, kind: 'seed-first-pair', attempt: randomUUID(), stageAttempt, target: targetEpoch(t), arch,
    origin: { kind: 'prepared', id }, from: { rootId: 5, pin: null }, slotPath, parentPath: installed.binding.sourcePath,
    slot: stableVolume(installed.volume), parent: stableVolume(installed.binding.source), boot })
  if ((await inspectPair(o.top, o.esp, p, targetEpoch(t))).position !== 0) throw new Error('candidate not at its reviewed ready boundary')
  return p
}

export async function activatePrepared(o: Omit<Mounted, 'slot'> & { candidate: string; confirm: string }, fault?: PairFault): Promise<PairResult> {
  const { arch } = seedParts(await observeDisk(o.disk))
  return withPairTarget(o, arch, o.confirm, async s => {
    await unselected(o.top, o.esp)
    const activate = await checkedPrepared(o, s.target, arch, o.candidate)
    return writePair(s, { activate }, fault)
  })
}
