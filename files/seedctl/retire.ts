/** Explicit reclamation. Receive/select never enter this writer. */
import { randomUUID } from 'node:crypto'
import { readdir, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { checkArtifact, confined, exists, stagingNames, type BootFile } from './boot.ts'
import { command } from './devices.ts'
import { runningSeed } from './discover.ts'
import { idleDisk, observeDisk } from './disk.ts'
import { checkTopLock, withTopLock } from './offline.ts'
import { activeSchema, currentEndpoint, diskEpoch, endpoint, inspectCurrent, inspectEndpoint, outcomeDigest, pairDir, pairJournal,
  pairVolume, stableVolume, statePath, targetEpoch, type PairCurrent } from './pair.ts'
import { rootRequired, sameData } from './plan-store.ts'
import { generationPath, literal, nullable, record, sha256, uuid, type Schema } from './plan-schema.ts'
import { canonical, defaultRoot, flush, heldCommand, imagePath, readRecord, recordPath, seedTop, seedVolume, slotName, writeRecord } from './slots.ts'
import { generationNames, readyFor, withUpdate } from './update.ts'

type Booted = { version: 1; attempt: string; slotUuid: string; bootId: string }
const booted: Schema<Booted> = record({ version: literal(1), attempt: uuid, slotUuid: uuid, bootId: uuid })
const pending = record({ version: literal(1), before: sha256, after: activeSchema, path: generationPath, parent: pairVolume, victim: nullable(endpoint) })
type Pending = ReturnType<typeof pending>

/** Record only the real running selection, not the bridge's old entry on the new root. */
export async function recordBoot(top: string): Promise<Booted> {
  rootRequired()
  await canonical(top)
  return withTopLock(top, async lock => {
    const { mount, fs } = await seedTop(top)
    const verify = async () => {
      await checkTopLock(lock, top, mount.id)
      const r = await runningSeed(), j = await pairJournal(mount)
      const p = j.active, e = p && currentEndpoint(p)
      if (!p || !e || p.selected !== 'next' || j.switching || j.retiring || j.pending || !sameData(diskEpoch(r.disk), p.bridge.binding.target) ||
          r.fs !== fs.uuid || r.disk.diskseq !== fs.diskSeq || r.root.root !== `/${e.slotPath}` || r.id !== e.slot.id ||
          r.entry !== e.boot.id || r.kernel !== e.boot.kernel || await defaultRoot(top) !== e.slot.id ||
          !sameData(stableVolume(await seedVolume(top, join(top, e.slotPath))), e.slot)) throw new Error('not a normal boot of the current forward selection')
      await command('systemctl', ['--quiet', 'is-active', 'multi-user.target'])
      return booted({ version: 1, attempt: p.attempt, slotUuid: e.slot.uuid, bootId: await command('cat', ['/proc/sys/kernel/random/boot_id']) })
    }
    const receipt = await verify(), dir = await statePath(top, pairDir), tmp = join(dir, `.booted-${randomUUID()}.tmp`)
    await writeRecord(tmp, receipt)
    if (!sameData(await verify(), receipt)) throw new Error('boot observation changed before publication')
    await rename(tmp, join(dir, 'booted.json'))
    await flush(top)
    return receipt
  })
}

type Options = { disk: string; top: string; esp: string; confirm: string; version: string }
export async function retire(o: Options, fault?: (step: string) => unknown): Promise<{ retired: string; retained: string[] }> {
  const version = slotName(o.version)
  return withUpdate(o, async s => {
    const t = s.target, top = t.rootMount.path, esp = t.espMount.path, epoch = targetEpoch(t)
    const dir = await statePath(top, pairDir), marker = join(dir, 'retire.json'), current = join(dir, 'current.json')
    const disk = await observeDisk(o.disk)
    const check = async () => {
      await s.rebind()
      await idleDisk(disk, [t.rootMount, t.espMount], true)
    }
    const journal = await pairJournal(t.rootMount), active = journal.active
    if (!active || journal.pending || journal.switching || active.selected !== 'next') throw new Error('retire requires a stable forward selection')
    const selected = currentEndpoint(active)
    const proof = booted(await readRecord(join(dir, 'booted.json'), t.rootMount.id))
    if (proof.attempt !== active.attempt || proof.slotUuid !== selected.slot.uuid) throw new Error('record the new generation’s normal boot before retiring')
    const names = await generationNames(top, selected.slotPath)
    const path = `${selected.slotPath.slice(0, selected.slotPath.lastIndexOf('/') + 1)}${version}-ro`
    const finishedCurrent = (victim: Pending['victim'], before: PairCurrent) => activeSchema({ ...before, fallbacks: before.fallbacks.filter(e => e.slotPath !== victim?.slotPath) })
    let p: Pending
    if (journal.retiring) {
      p = pending(await readRecord(marker, t.rootMount.id))
      if (p.path !== path || (!sameData(active, p.after) && (outcomeDigest(active) !== p.before || !sameData(finishedCurrent(p.victim, active), p.after)))) {
        throw new Error('existing retirement is bound to a different version or pair')
      }
    } else {
      if (names.length !== 4 || names[0] !== path || names.at(-1) !== selected.parentPath || active.bridge.binding.old.parentPath === path) {
        throw new Error('retire takes only the oldest of four, after the newest has booted; the previous endpoint is protected')
      }
      const updates = await statePath(top, ['.seedctl', 'update'])
      if (await exists(updates)) for (const id of await readdir(updates)) {
        const r = await readyFor(t.rootMount, id) // A partial candidate is reason to stop, not cleanup authority.
        if (await exists(join(esp, stagingNames(r.binding.next.boot.id, id).entry))) throw new Error('a prepared update still owns an inert entry; refusing retirement')
      }
      const victim = active.fallbacks.find(e => e.parentPath === path) ?? null
      const parent = pairVolume(stableVolume(await seedVolume(top, join(top, path))))
      if (!parent.readOnly || victim && !sameData(parent, victim.parent)) throw new Error('retirement generation differs from the checked endpoint')
      if (victim) await inspectEndpoint(top, esp, victim, s.arch)
      else if (await exists(join(top, path.slice(0, -3))) || await exists(recordPath(join(top, path.slice(0, -3))))) throw new Error('unselected generation has a partial slot or install record')
      await inspectCurrent(top, esp, active, epoch)
      p = pending({ version: 1, before: outcomeDigest(active), after: finishedCurrent(victim, active), path, parent, victim })
      await check()
      await writeRecord(marker, p)
      await flush(top)
      await fault?.('pending')
    }
    const { victim } = p
    const family = imagePath(selected.slotPath), candidate = imagePath(p.path, true)
    if (family.arch !== candidate.arch || family.flavor !== candidate.flavor || candidate.version >= family.version ||
        [p.after.bridge.binding.old, p.after.bridge.binding.next, ...p.after.fallbacks].some(e => e.parentPath === path || e.parent.id === p.parent.id) ||
        victim && (victim.parentPath !== path || victim.slotPath !== path.slice(0, -3) || !sameData(victim.parent, p.parent))) {
      throw new Error('retirement intent overlaps a protected endpoint')
    }
    const remove = async (file: BootFile) => {
      if (!await exists(join(esp, file.path))) return
      await checkArtifact(esp, file)
      await check()
      await unlink(await confined(esp, file.path, 'file'))
      await flush(esp)
    }
    await inspectCurrent(top, esp, active, epoch, victim ?? undefined)
    // All remaining readers must have complete closures, including shared payloads.
    const survivors = [p.after.bridge.binding.old, p.after.bridge.binding.next, ...p.after.fallbacks]
    for (const e of survivors) await inspectEndpoint(top, esp, e, s.arch)
    const rec = victim && recordPath(join(top, victim.slotPath))
    if (rec && await exists(rec)) {
      const r = await readRecord(rec, t.rootMount.id) as { version?: unknown; status?: unknown; slot?: string; source?: string }
      if (r.version !== 1 || r.status !== 'complete' || typeof r.slot !== 'string' || !r.slot.endsWith(`/${victim.slotPath}`) ||
          r.source !== `${r.slot}-ro`) throw new Error('foreign install record at the retired slot')
    }
    if (victim) {
      await remove(victim.boot.entry)
      await fault?.('entry')
      const keep = new Set(survivors.flatMap(e => e.boot.artifacts.map(f => f.path.toLowerCase())))
      for (const f of victim.boot.artifacts) if (!keep.has(f.path.toLowerCase())) await remove(f)
    }
    if (!sameData(active, p.after)) {
      const tmp = join(dir, `.retire-${randomUUID()}.tmp`)
      await writeRecord(tmp, p.after)
      await check()
      await rename(tmp, current)
      await flush(top)
    }
    await fault?.('pair')
    const deleteVolume = async (rel: string, expected: Pending['parent']) => {
      const full = join(top, rel)
      if (!await exists(full)) return
      if (!sameData(stableVolume(await seedVolume(top, full)), expected)) throw new Error(`retirement volume changed: ${rel}`)
      await check()
      if (await defaultRoot(top) === expected.id) throw new Error('cannot retire the selected Btrfs root')
      await heldCommand(s.lock, 'btrfs', ['subvolume', 'delete', '--', full])
      await flush(top)
    }
    if (victim) {
      await deleteVolume(victim.slotPath, victim.slot)
      if (rec && await exists(rec)) {
        await check()
        await unlink(rec)
        await flush(top)
      }
    }
    await fault?.('slot')
    await deleteVolume(path, p.parent)
    await fault?.('generation')
    await inspectCurrent(top, esp, p.after, epoch)
    await check()
    await unlink(marker)
    await flush(top)
    return { retired: path, retained: await generationNames(top, selected.slotPath) }
  })
}
