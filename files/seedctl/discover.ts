/** Inventory and booted-seed resolution. Never chooses a destination. */
import { release } from 'node:os'
import { join } from 'node:path'
import { filesystem, sourceSnapshot } from './btrfs.ts'
import { entryId } from './boot.ts'
import { command, mountAt, mounts, type Arch, type Mount } from './devices.ts'
import { census, diskForDevice, isWhole, lunInstance, sameAttachment, seedParts, type Disk } from './disk.ts'
import { loaderVariable } from './live.ts'
import type { LiveBinding } from './install-plan.ts'
import { sameData } from './plan-store.ts'
import { legacyState } from './seed-profile.ts'
import { blsState, listVolumes, storedEvidence, verifyV1 } from './target-status.ts'
import { diskEpoch, inspectCurrent, inspectPair, pairJournal } from './pair.ts'

type Inventory = { live: { mount: Mount; backing: string | null; rootId: number | null; defaultRoot: string | null; entry: string | null };
  disks: { device: string; deviceNumber: string; type: string; bytes: number; table: string | null; ptuuid: string | null;
    serial: string | null; wwn: string | null; model: string | null; instance: string | null; uses: string[]; partitions: unknown[]; isLive: boolean }[]; notes: string[] }
export async function discover(): Promise<Inventory> {
  const [rows, table] = await Promise.all([census(), mounts()]), live = mountAt(table, '/'), notes: string[] = []
  const attempts = async <T>(label: string, fn: () => Promise<T>) => {
    try { return await fn() } catch (e) { notes.push(`${label}: ${(e as Error).message}`); return null }
  }
  const fs = live.fs === 'btrfs' && await attempts('running Btrfs device', () => filesystem(live))
  const part = (fs && rows.find(b => b['maj:min'] === fs.dev)) || rows.find(b => b['maj:min'] === live.dev || b.name === live.source)
  const backing = part && (isWhole(part) ? part.name : part.pkname) || null
  const entry = await attempts('selected loader entry', () => loaderVariable('LoaderEntrySelected'))
  const rootId = live.fs === 'btrfs' ? await attempts('running root ID', async () => Number(await command('btrfs', ['inspect-internal', 'rootid', '/']))) : null
  const next = live.fs === 'btrfs' ? await attempts('Btrfs next default', () => command('btrfs', ['subvolume', 'get-default', '/'])) : null
  return { live: { mount: live, backing, rootId, defaultRoot: next, entry }, notes, disks: rows.filter(isWhole).map(b => {
    const parts = rows.filter(p => p.pkname === b.name)
    return { device: b.name, deviceNumber: b['maj:min'], type: b.type, bytes: b.size, table: b.pttype, ptuuid: b.ptuuid,
      serial: b.serial, wwn: b.wwn, model: b.model, instance: lunInstance(b), uses: [b, ...parts].flatMap(p => (p.mountpoints ?? []).filter(Boolean) as string[]), isLive: b.name === backing,
      partitions: parts.map(p => ({ device: p.name, type: p.parttype, partuuid: p.partuuid, fs: p.fstype, uuid: p.uuid, bytes: p.size })) }
  }) }
}

export type RunningSeed = { disk: Disk; root: Mount; fs: string; id: number; entry: string; kernel: string; esp: string }
export async function runningSeed(): Promise<RunningSeed> {
  const root = mountAt(await mounts(), '/')
  if (root.fs !== 'btrfs' || root.root === '/') throw new Error('running / is not a selected Btrfs OS slot')
  const fs = await filesystem(root), disk = await diskForDevice(fs.dev), parts = seedParts(disk)
  if (fs.diskSeq !== disk.diskseq || parts.root['maj:min'] !== fs.dev) throw new Error('running Btrfs is not the seed GPT root partition')
  const id = Number(await command('btrfs', ['inspect-internal', 'rootid', '/']))
  if (!Number.isSafeInteger(id) || id < 256 || !root.superOptions.includes(`subvolid=${id}`)) throw new Error('cannot identify the running subvolume')
  const entry = entryId(await loaderVariable('LoaderEntrySelected'))
  const esp = parts.esp.partuuid!.toLowerCase()
  if ((await loaderVariable('LoaderDevicePartUUID')).toLowerCase() !== esp) throw new Error('bootloader reported a different source ESP from the running root disk')
  return { disk, root, fs: fs.uuid, id, entry, esp, kernel: release() }
}

/** All relative pointers still have to agree with the observed running pair and closure. */
export async function resolveRetained(r: RunningSeed, top: Mount, esp: Mount): Promise<{ binding: LiveBinding; source: string;
    entry: string; arch: Arch; flavor: string }> {
  try {
    const journal = await pairJournal(top)
    if (journal.pending || journal.switching || (journal.claimed && !journal.current && !journal.active)) throw new Error('running seed has pair state without an unambiguous committed selection')
    const v = journal.active || journal.current ? {
      ...(journal.active ? await inspectCurrent(top.path, esp.path, journal.active, diskEpoch(r.disk)) :
        await inspectPair(top.path, esp.path, journal.current!.intent, diskEpoch(r.disk), true)),
      espState: await blsState(esp.path),
    } : await (async () => {
      const receipt = await storedEvidence(top, [legacyState], 'receipt.json')
      for (const name of ['pending.json', 'failure.json']) if (await storedEvidence(top, [legacyState], name)) throw new Error(`incomplete or failed v1 attempt (${name})`)
      if (!receipt) throw new Error('no committed selection receipt on the running root filesystem')
      return verifyV1(top, esp, r.disk, receipt)
    })()
    if (!v.selectorsMatch || r.root.root !== `/${v.pair.slot}` || r.id !== v.pair.rootId || r.entry !== v.pair.pin || r.kernel !== v.pair.kernel ||
        (!journal.active && v.espState.entries.length !== 1) || !v.espState.entries.includes(r.entry) || v.espState.ukis.length) {
      throw new Error(`running/default pair differs or entries compete (running ID ${r.id}, ${r.entry}; disk ID ${v.rootDefault}, pin ${v.espState.pin}; entries ${[...v.espState.entries, ...v.espState.ukis].join(', ')})`)
    }
    const source = join(top.path, v.rel), snap = await sourceSnapshot(source)
    if (snap.mount.id !== top.id || snap.fs.uuid !== r.fs || snap.fs.diskSeq !== r.disk.diskseq) throw new Error('retained parent is not on the running seed filesystem')
    const competitors = (await listVolumes(top.path)).filter(s => s.receivedUuid === snap.sendUuid || s.uuid === snap.sendUuid)
    if (competitors.length !== 1 || competitors[0].id !== snap.id || competitors[0].uuid !== snap.uuid) {
      throw new Error(`ambiguous matching retained parent: ${competitors.map(s => `${s.id} ${s.path}`).join(', ') || 'none'}`)
    }
    const arch = seedParts(r.disk).arch, [, flavor, slotArch] = v.pair.slot.split('/')
    if (slotArch !== arch) throw new Error('selected slot architecture disagrees with root GPT type')
    return { source, entry: r.entry, flavor, arch, binding: { retained: v.rel, slot: v.pair.slot, slotId: r.id, slotUuid: v.slot.uuid, esp: r.esp } }
  } catch (e) {
    const candidates = await listVolumes(top.path, true).catch(() => [])
    throw new Error(`${(e as Error).message}; RO candidates: ${candidates.map(s => `${s.id} ${s.uuid} ${s.path}`).join(', ') || 'none observed'}. Use explicit --source, --boot and --entry with caller mounts.`, { cause: e })
  }
}

export async function rebindRunning(was: RunningSeed, observe: () => Promise<RunningSeed> = runningSeed): Promise<void> {
  const now = await observe()
  if (!sameAttachment(now.disk, was.disk) || !sameData(now.root, was.root) || now.entry !== was.entry || now.esp !== was.esp ||
      now.id !== was.id || now.fs !== was.fs || now.kernel !== was.kernel) throw new Error('running seed changed during inspection')
}
