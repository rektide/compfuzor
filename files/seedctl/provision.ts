/** First install only: prepare an offline root and UEFI entry from trusted local inputs. */
import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { access, lstat, mkdir, readdir, readFile, realpath, rename, stat, statfs, unlink, type FileHandle } from 'node:fs/promises'
import { basename, delimiter, isAbsolute, join, resolve } from 'node:path'
import { type Snapshot, type Subvolume } from './btrfs.ts'
import { checkArtifact, confined, entryId, espCapacity, exists, inspectBundle, inspectPreparedBoot, manifest, publishNew, stageEsp, verifyStaged, writeNew, type BootArtifact, type BootFile, type Bundle } from './boot.ts'
import { below, command, guid, observeTarget, type Arch, type Target } from './devices.ts'
import { noAutomount } from './disk.ts'
import { executeReplication, inspectReplication, type ReplicateOptions, type ReplicationPlan } from './replicate.ts'
import { checkTopLock, heldCommand, withTopLock } from './offline.ts'
import { defaultRoot, equal, flush, installMountedSlot, json, seedVolume } from './slots.ts'
import { seedSlotName } from './prepared.ts'
import { configureSlot, fstabFor, healer, legacyState as stateName, pinPath, preflightConfig, validateImage, verifyConfig } from './seed-profile.ts'

export type InstallOptions = {
  disk: string; top: string; esp: string; source: string; boot: string; entry: string;
  generation: string; flavor: string; tag?: string; arch: Arch;
}
/** Validate arguments before doing any host inspection. */
export function validateOptions(opts: InstallOptions): void {
  seedSlotName(opts)
  for (const key of ['disk', 'source', 'top', 'esp', 'boot'] as const) {
    if (!isAbsolute(opts[key])) throw new Error(`${key} must be an absolute path`)
  }
  entryId(opts.entry)
}

const replicateOptions = (top: string, source: string): ReplicateOptions => ({ mode: 'full', top, source, into: 'replication', compress: 'zstd:3' })
const volumeFacts = ({ name, id, uuid, parentUuid, receivedUuid, sendUuid, readOnly }: Snapshot): Subvolume =>
  ({ name, id, uuid, parentUuid, receivedUuid, sendUuid, readOnly })

async function blankTarget(top: string, esp: string, owned = false) {
  // The format stage may create the empty ordinary replication directory, not an active slot.
  const paths = await readdir(top)
  if (!owned && paths.includes(stateName)) throw new Error(`first-install state already exists: ${join(top, stateName)}; inspect checkpoint.json and any pending.json; no automatic retry`)
  if (paths.some(name => name !== 'replication' && !(owned && name === stateName))) throw new Error(`${top} is not blank`)
  if (paths.includes('replication') && (!(await lstat(join(top, 'replication'))).isDirectory() || (await readdir(join(top, 'replication'))).length)) {
    throw new Error('target replication path must be absent or an empty ordinary directory')
  }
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
  space: { espAvailable: number; espMinimum: number; btrfsAvailableEstimate: number; streamBytes: null };
  selectors: { before: { defaultRootId: 5; pin: null }; desired: { slot: string; pin: string } };
  config: { fstab: string; identity: 'systemd first boot'; mask: string };
  notVerified: string[];
}

/** Observational preflight shared by `plan` and `provision`. No mounts or generated stream. */
export async function inspectInstall(opts: InstallOptions, access: 'write' | 'observe' = 'observe'): Promise<{ plan: Plan; bundle: Bundle; replication: ReplicationPlan }> {
  validateOptions(opts)
  await noAutomount([opts.top, opts.esp, opts.source, opts.boot])
  const [top, esp, source, boot] = await Promise.all([opts.top, opts.esp, opts.source, opts.boot].map(path => realpath(path)))
  if (source === '/' || [source, boot].some(p => [top, esp].some(t => p === t || below(p, t) || below(t, p)))) {
    throw new Error('source and bundle must not overlap the target mounts or use the live root as source')
  }
  const target = await observeTarget(opts.disk, top, esp, opts.arch, access === 'observe')
  await blankTarget(top, esp)
  const replication = await inspectReplication(replicateOptions(top, source), true, access)
  if (replication.target.fs.uuid !== target.root.uuid || replication.target.fs.dev !== target.root.dev ||
      replication.target.mount.id !== target.rootMount.id) throw new Error('replication mount differs from installed target root mount')
  const sourceInfo = volumeFacts(replication.source)
  await validateImage(source)
  await preflightConfig(source, false)
  const bundle = await inspectBundle(source, boot, opts.entry, opts.arch)
  await Promise.all(['btrfs', 'flock', 'mv', 'sync'].map(ensureTool))
  const slot = `root/${opts.flavor}/${opts.arch}/${opts.generation}${opts.tag ? `-${opts.tag}` : ''}`
  const retained = `replication/${sourceInfo.name}`
  const publicBundle = {
    id: bundle.id, kernel: bundle.kernel, entry: bundle.entry,
    artifacts: [...bundle.payloads, ...bundle.loaders],
  }
  const [{ espAvailable, espMinimum }, rootSpace] = await Promise.all([espCapacity(esp, bundle), statfs(top)])
  if (rootSpace.bavail <= 0) throw new Error('no available Btrfs space; stream size is unknown')
  const plan: Plan = { mode: 'first-install', generation: opts.generation, tag: opts.tag, arch: opts.arch, target, source: { path: source, ...sourceInfo },
    stagedBoot: { path: boot, ...publicBundle }, slot, retained, statePath: join(top, stateName),
    space: { espAvailable, espMinimum, btrfsAvailableEstimate: rootSpace.bavail * rootSpace.bsize, streamBytes: null },
    selectors: { before: { defaultRootId: 5, pin: null }, desired: { slot, pin: bundle.id } },
    config: { fstab: fstabFor(target), identity: 'systemd first boot', mask: `/${healer}` },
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
    `Writable slot: ${p.slot}; arm first boot and replace fstab in that slot only`,
    `Boot: ${b.path}/${b.entry.path} (${b.kernel}); ${b.artifacts.length} payload/loader files`,
    `Selectors: root ID 5 / no pin -> ${p.slot} / ${b.id}`,
    `Not verified: ${p.notVerified.join('; ')}`,
    `To apply, use provision with --confirm ${t.diskUuid}`,
  ].join('\n')
}

type Receipt = {
  version: 1; attempt: string; generation: string; started: string; plan: Plan; received: Subvolume;
  current: { slot: string; rootId: number; slotUuid: string; pin: string; entry: string; kernel: string };
  previous: null; transport: { protocol: 2; bytes: number };
  reuse: { sourceRelativeToTop: string; bootOnEsp: '.'; entry: string }; bootTest: 'not run'; planId?: string;
}

export type CheckedInstall = Awaited<ReturnType<typeof inspectInstall>>
export type InstallGate = { planId: string; validate: (checked: CheckedInstall) => Promise<void>; rebind: () => Promise<void> }
/** One attempt, never retries, never deletes candidate state, never edits the source. */
export async function provision(opts: InstallOptions, confirm: string, gate?: InstallGate): Promise<Receipt & { selectedAt: string; receiptPath: string }> {
  if (process.geteuid?.() !== 0) throw new Error('provision requires root')
  if (!guid.test(confirm)) throw new Error('--confirm must be the GPT disk UUID printed by plan')
  const { plan: initial } = await inspectInstall(opts, 'write')
  const { target } = initial
  if (target.diskUuid !== confirm.toLowerCase()) throw new Error(`--confirm does not match observed GPT disk UUID ${target.diskUuid}`)
  return withTopLock(target.rootMount.path, async lock => {
    await checkTopLock(lock, target.rootMount.path, target.rootMount.id)
    const checked = await inspectInstall(opts, 'write')
    if (!equal(checked.plan.target, target)) throw new Error('reviewed disk/mount identity changed while locking')
    await gate?.validate(checked)
    return provisionLocked(opts, checked.plan, checked.bundle, checked.replication, lock, gate)
  })
}

async function provisionLocked(opts: InstallOptions, plan: Plan, bundle: Bundle, replication: ReplicationPlan, lock: FileHandle, gate?: InstallGate): Promise<Receipt & { selectedAt: string; receiptPath: string }> {
  const { target, source, statePath } = plan
  const top = target.rootMount.path, esp = target.espMount.path
  const receivedPath = join(top, plan.retained), slotPath = join(top, plan.slot)
  const attempt = randomUUID()
  const started = new Date().toISOString()
  let step = 'claim target', last = 'preflight passed', activation = false, acquired = false
  const recheck = async () => {
    await checkTopLock(lock, top, target.rootMount.id)
    const now = await observeTarget(opts.disk, top, esp, opts.arch)
    if (JSON.stringify(now) !== JSON.stringify(target)) throw new Error('reviewed disk/mount identity or options changed')
    await gate?.rebind()
  }
  const checkpoint = async (phase: string, details: object = {}) => {
    await recheck()
    const tmp = join(statePath, `.checkpoint-${randomUUID()}.tmp`)
    await writeNew(tmp, json({ version: 1, attempt, phase, started, at: new Date().toISOString(), plan, planId: gate?.planId, ...details }), 0o600)
    await rename(tmp, join(statePath, 'checkpoint.json'))
    await flush(top)
    last = phase
  }
  try {
    await recheck()
    await blankTarget(top, esp)
    await mkdir(statePath, { mode: 0o700 }) // Exclusive claim, including across aliases visible in different mount namespaces.
    acquired = true
    await blankTarget(top, esp, true)
    await checkpoint('claimed')
    step = 'full Btrfs receive'
    const options = replicateOptions(top, source.path)
    const compare = async (allowMissing: boolean) => {
      const now = await inspectReplication(options, allowMissing)
      if (JSON.stringify({ ...now, directories: replication.directories }) !== JSON.stringify(replication)) throw new Error('reviewed replication input changed')
      return now
    }
    await compare(true)
    if (!(await exists(join(top, 'replication')))) await mkdir(join(top, 'replication'))
    const ready = await compare(false)
    if (replication.directories.length && JSON.stringify(ready.directories) !== JSON.stringify(replication.directories)) {
      throw new Error('reviewed replication directory changed')
    }
    const delivery = await executeReplication(options, ready, lock)
    await recheck()
    const received = volumeFacts(delivery.received), { bytes } = delivery.transport
    await checkpoint('received', { received, transport: { protocol: 2, bytes } })

    step = 'install the writable slot'
    const installed = await installMountedSlot({ top, from: receivedPath, name: basename(plan.slot), flavor: opts.flavor, arch: opts.arch,
      method: 'snapshot', lane: 'composite' }, lock)
    if (installed.path !== slotPath || !installed.snapshot || installed.snapshot.source.uuid !== received.uuid) throw new Error('unexpected installed slot or parent')
    await recheck()
    const { generation: _generation, creationTransid: _creationTransid, ...slot } = installed.snapshot.slot
    const rebindCandidate = async () => {
      await recheck()
      if (await defaultRoot(top) !== 5) throw new Error('initial Btrfs default must remain ID 5')
      const [parent, { generation: _gen, creationTransid, ...child }] = await Promise.all([seedVolume(top, receivedPath), seedVolume(top, slotPath)])
      if (!equal(parent, installed.snapshot!.source) || creationTransid !== installed.snapshot!.slot.creationTransid || !equal(child, slot)) {
        throw new Error('reviewed received subvolume or installed slot changed')
      }
    }
    step = 'prepare target-specific fstab, mask and identity'
    await configureSlot(slotPath, plan.config.fstab, attempt, rebindCandidate)
    await checkpoint('configured', { received, slot, transport: { protocol: 2, bytes } })

    step = 'stage and verify ESP payloads'
    const inspectCandidateBoot = () => inspectPreparedBoot(receivedPath, slotPath, plan.stagedBoot.path, opts.entry, opts.arch)
    const checked = await inspectCandidateBoot()
    if (!equal(manifest(checked), manifest(bundle))) throw new Error('boot closure changed since plan')
    const staged = await stageEsp(esp, checked, attempt, rebindCandidate)
    if (!equal(manifest(await inspectCandidateBoot()), manifest(bundle))) throw new Error('boot closure changed during staging')
    await verifyConfig(slotPath, plan.config.fstab)
    await verifyStaged(esp, checked, staged)
    await rebindCandidate()
    const pair = { slot: plan.slot, rootId: slot.id, slotUuid: slot.uuid, pin: bundle.id, entry: bundle.entry.path, kernel: bundle.kernel }
    const receipt: Receipt = { version: 1, attempt, generation: opts.generation, started, plan, received, current: pair, previous: null, planId: gate?.planId,
      transport: { protocol: 2, bytes }, reuse: { sourceRelativeToTop: plan.retained, bootOnEsp: '.', entry: bundle.id }, bootTest: 'not run' }
    await checkpoint('ready', { ...receipt, staged })

    step = 'record intent before activating selectors'
    if (await defaultRoot(top) !== 5 || await exists(join(esp, pinPath)) || await exists(join(esp, bundle.entry.path))) {
      throw new Error('selectors or entry changed before activation')
    }
    await writeNew(join(statePath, 'pending.json'), json({ ...receipt, staged, before: { rootId: 5, pin: null }, after: pair }), 0o600)
    await flush(top)
    activation = true

    step = 'select the root, publish the entry and select the loader pin'
    await recheck()
    await rebindCandidate()
    await heldCommand(lock, 'btrfs', ['subvolume', 'set-default', slotPath])
    await flush(top)
    if (await defaultRoot(top) !== slot.id) throw new Error('root default readback did not match the candidate')
    await recheck()
    await publishNew(esp, staged.entry, bundle.entry.path)
    await publishNew(esp, staged.pin, pinPath)
    await flush(esp)

    step = 'verify both selectors and publish the receipt'
    await recheck()
    if (await defaultRoot(top) !== slot.id || await readFile(await confined(esp, pinPath, 'file'), 'utf8') !== staged.pinText) {
      throw new Error('observed selectors do not match the intended pair')
    }
    for (const file of [bundle.entry, ...plan.stagedBoot.artifacts]) await checkArtifact(esp, file)
    await verifyConfig(slotPath, plan.config.fstab)
    const final = { ...receipt, selectedAt: new Date().toISOString() }
    await writeNew(join(statePath, '.receipt.tmp'), json(final), 0o600)
    await publishNew(statePath, '.receipt.tmp', 'receipt.json')
    await checkpoint('selected', final)
    await unlink(join(statePath, 'pending.json'))
    await flush(top)
    return { ...final, receiptPath: join(statePath, 'receipt.json') }
  } catch (error) {
    const cause = (error as Error).message
    if (acquired) {
      try {
        await recheck()
        await writeNew(join(statePath, 'failure.json'), json({ attempt, last, step, error: cause, at: new Date().toISOString() }), 0o600)
        await flush(top)
      } catch (recordError) { console.error(`seedctl: could not record failure: ${(recordError as Error).message}`) }
    }
    throw new Error(`${step} failed (last durable phase: ${last}): ${cause}. Inspect ${statePath}${activation ? ' including pending.json and both live selectors' : ''}; no cleanup or retry performed.`, { cause: error })
  }
}
