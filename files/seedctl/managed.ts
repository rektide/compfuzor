/** Typed managed deployment operations. CLI always uses the kernel/EFI source observer. */
import { acquireTarget, managedIdle, rebindDisk, withAccess, withDiskLock, type Access, type ManagedRequest } from './access.ts'
import { mounts, observeTarget } from './devices.ts'
import { findDisk, observeDisk, sameAttachment, seedParts, type Disk } from './disk.ts'
import { rebindRunning, resolveRetained, runningSeed, type RunningSeed } from './discover.ts'
import { acknowledgeStop, assertInstall, decodeInstall, executeInstall, installIntent, installOptions, requireStopAcknowledgment, type InstallIntent } from './install-plan.ts'
import { currentRelative } from './pair.ts'
import { machineSeedLeaf } from './machine-seed.ts'
import { readPlan, sameData, savePlan, type SavedPlan } from './plan-store.ts'
import { checkContinuation, inspectInstall, verifyStop, type InstallOptions, type Plan, type Until } from './provision.ts'
import { statePaths } from './seed-profile.ts'

type SourceObserver = () => Promise<RunningSeed>

async function sourceViews(a: Access, live: RunningSeed, target: Disk, observe: SourceObserver) {
  if (sameAttachment(live.disk, target)) throw new Error('destination overlaps the running seed disk')
  const part = seedParts(live.disk)
  await rebindRunning(live, observe)
  // Per-mount RO flags, no source remount or receive-time filesystem options.
  const top = await a.acquire(part.root, 'btrfs', 'ro,subvolid=5,noatime,nodev,nosuid,noexec')
  const use = (await mounts()).filter(m => m.dev === part.esp['maj:min'] && m.fs === 'vfat' && m.root === '/')
  if (use.length > 1) throw new Error('multiple source ESP views; use explicit mounts')
  const esp = await a.acquire(part.esp, 'vfat', 'ro,umask=0077,noatime,nodev,nosuid,noexec', use[0])
  const resolve = async () => {
    a.check()
    await rebindRunning(live, observe)
    return resolveRetained(live, top.mount, esp.mount)
  }
  const checked = await resolve()
  return { esp: esp.path, top: top.path, machine: (await statePaths(top.path, checked.binding.slot)).machine, resolve, checked }
}

type Preview = Extract<ManagedRequest, { action: 'inspect' }>
export async function previewManaged(ns: string, req: Preview, observe: SourceObserver = runningSeed): Promise<{
  plan: Plan; saved: SavedPlan<InstallIntent> | null; mountsReleased: true;
}> {
  const target = await observeDisk(req.disk)
  const result = await withDiskLock(target, () => withAccess(ns, async a => {
    await managedIdle(target)
    const view = await sourceViews(a, await observe(), target, observe)
    const s = view.checked, t = await acquireTarget(a, target, s.arch, false)
    const opts: InstallOptions = { disk: target.whole.name, top: t.top.path, esp: t.esp.path, source: s.source, boot: view.esp, entry: s.entry,
      generation: s.binding.slot.split('/')[3].slice(0, 8), flavor: s.flavor, arch: s.arch, tag: s.binding.slot.split('/')[3].slice(9) || undefined,
      machineSeed: `${view.top}/${view.machine}/${machineSeedLeaf}` }
    const checked = await inspectInstall(opts)
    const bound = await installIntent(opts, checked, (await view.resolve()).binding)
    a.check()
    return { plan: checked.plan, intent: bound.intent }
  }))
  // Publish the ID only after teardown has been verified.
  const saved = req.store ? await savePlan(req.store, result.intent, decodeInstall) : null
  return { plan: result.plan, saved, mountsReleased: true }
}

type ManagedInstall = Awaited<ReturnType<typeof executeInstall>>
export async function provisionManaged(ns: string, req: { id: string; confirm: string; store: string; until?: Until }, observe: SourceObserver = runningSeed):
    Promise<(Extract<ManagedInstall, { phase: 'selected' }> & { receiptRelativePath: string; mountsReleased: true }) |
      (Exclude<ManagedInstall, { phase: 'selected' }> & { checkpointRelativePath: string; mountsReleased: true })> {
  const { intent } = await readPlan(req.store, req.id, 'first-install', decodeInstall)
  if (intent.method !== 'live' || req.confirm.toLowerCase() !== intent.target.gpt) throw new Error('saved live plan and its reviewed GPT confirmation are required')
  const target = await findDisk(intent.target)
  if (!sameData(target.identity, intent.target)) throw new Error('saved plan target binding changed; review a new plan')
  const result = await withDiskLock(target, () => withAccess(ns, async a => {
    await managedIdle(target)
    const live = await observe()
    if (!sameData(live.disk.identity, intent.source.disk)) throw new Error('running seed disk is not the reviewed source')
    const view = await sourceViews(a, live, target, observe), s = view.checked
    const ro = await acquireTarget(a, target, intent.arch, false)
    const handles = { disk: target.whole.name, top: ro.top.path, esp: ro.esp.path, source: s.source, boot: view.esp, machineSeed: `${view.top}/${view.machine}/${machineSeedLeaf}` }
    let opts = installOptions(intent, handles)
    const mounted = await observeTarget(opts.disk, opts.top, opts.esp, opts.arch, true)
    const stop = await checkContinuation(opts, mounted, req.id, req.until ?? 'selected', s => requireStopAcknowledgment(req.store, s))
    const checked = await inspectInstall(opts, 'observe', Boolean(stop))
    assertInstall(intent, (await installIntent(opts, checked, s.binding)).intent)
    if (stop) await verifyStop(checked, stop)
    // No writable mount until the reviewed blank target or intentional boundary has matched.
    await ro.esp.release(); await ro.top.release()
    a.check()
    const rw = await acquireTarget(a, target, intent.arch, true)
    opts = installOptions(intent, { ...handles, top: rw.top.path, esp: rw.esp.path })
    return executeInstall(intent, opts, req.confirm, req.store, async () => { a.check(); await rebindDisk(target); return (await view.resolve()).binding }, a.check, req.until)
  }))
  if (result.phase === 'selected') return { ...result, receiptRelativePath: currentRelative, mountsReleased: true as const }
  await acknowledgeStop(req.store, result)
  return { ...result, checkpointRelativePath: '.seedctl/install/checkpoint.json', mountsReleased: true as const }
}
