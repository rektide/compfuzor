/** Source admission for the unprivileged rehearsal. Only the procfd is used for disk I/O. */
import { constants } from 'node:fs'
import type { BigIntStats } from 'node:fs'
import { access, lstat, open, readFile, readdir, realpath, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { below, mounts } from './devices.ts'
import { diskHandle, linuxDev, loopMedium, type Block } from './disk.ts'
import type { UpdateReady } from './pair.ts'
import { sameData } from './plan-store.ts'

export type Tool = (tool: string, args: string[], cwd: string, timeout: number, signal: AbortSignal) => Promise<string>
type Target = UpdateReady['binding']['target']
type Identity = { dev: bigint; ino: bigint; rdev: bigint }
const inodeMatches = (a: Identity, b: Identity) => a.dev === b.dev && a.ino === b.ino && a.rdev === b.rdev
const times = (s: { size: bigint; mtimeNs: bigint; ctimeNs: bigint; nlink: bigint }) => [s.size, s.mtimeNs, s.ctimeNs, s.nlink].map(String)
const readFlags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
const absent = (e: unknown) => ['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '')
const known = (s: string | null) => s?.trim().toLowerCase() || null

export type BridgeSource = { pinned: string; kind: 'image' | 'disk'; bytes: number; close: () => Promise<void>; stable: (target?: Target) => Promise<void> }

export async function openBridgeSource({ image, disk, confirm, uid, wd, signal, run }: {
  image?: string; disk?: string; confirm: string; uid: number; wd: string; signal: AbortSignal; run: Tool
}): Promise<BridgeSource> {
  if (image !== undefined) {
    const acceptable = (s: BigIntStats) => s.isFile() && s.nlink === 1n && s.uid === BigInt(uid) && (s.mode & 0o077n) === 0n && s.size >= 512n && s.size <= BigInt(Number.MAX_SAFE_INTEGER)
    const invalid = '--image must be a private, singly-linked regular file you own (not a symlink or device)'
    const start = await lstat(image, { bigint: true })
    if (!acceptable(start)) throw new Error(invalid)
    const path = await realpath(image)
    const fd = await open(path, readFlags)
    try {
      const initial = await fd.stat({ bigint: true })
      if (!acceptable(initial) || !inodeMatches(start, initial)) throw new Error(invalid)
      return { kind: 'image', pinned: `/proc/${process.pid}/fd/${fd.fd}`, bytes: Number(initial.size), close: () => fd.close(), stable: async () => {
        const now = await lstat(image, { bigint: true })
        if (!acceptable(now) || await realpath(image) !== path || !inodeMatches(now, initial) || !sameData(times(now), times(initial))) throw new Error('cold source image changed during rehearsal')
        if ((await run('losetup', ['--associated', path], wd, 10, signal)).trim()) throw new Error('detach the source image from host loops before rehearsal')
      } }
    } catch (e) { await fd.close(); throw e }
  }
  if (!disk) throw new Error('specify exactly one of --image or --disk')

  // Use udev only for the host inventory (including possible aliases); all on-media
  // IDs for the selected source are independently read in the pinned appliance.
  const census = async () => (JSON.parse(await run('lsblk', ['--json', '--list', '--paths', '--bytes', '--properties-by', 'udev',
    '--output', 'NAME,TYPE,PKNAME,MAJ:MIN,SIZE,RO,LOG-SEC,PTUUID,PARTUUID,UUID,MOUNTPOINTS'], wd, 10, signal)) as { blockdevices: Block[] }).blockdevices
  const first = await diskHandle(disk, await census())
  const path = first.name
  const initial = await lstat(path, { bigint: true })
  const sys = await realpath(`/sys/dev/block/${first['maj:min']}`)
  const attr = async (p: string, k: string) => (await readFile(join(p, k), 'utf8')).trim()
  const seq = await attr(sys, 'diskseq')
  if (!/^[1-9]\d*$/.test(seq) || !initial.isBlockDevice() || linuxDev(initial.rdev) !== first['maj:min'] || !below(sys, '/sys/devices')) throw new Error('cannot bind whole-disk attachment epoch')

  // Linux whole-disk BLK_OPEN_EXCL claims conflict with filesystem mounts, swap
  // and stacked holders of the disk or any partition, across namespaces.
  const fd = await open(path, readFlags | constants.O_EXCL).catch(e => {
    if (e.code === 'EBUSY') throw new Error('source disk is busy (could not acquire exclusive whole-disk claim)')
    if (e.code === 'EACCES' || e.code === 'EPERM') throw new Error('source disk needs narrow read-only access for your UID; see the operator guide')
    throw e
  })
  try {
    const actual = await fd.stat({ bigint: true })
    if (!actual.isBlockDevice() || !inodeMatches(actual, initial)) throw new Error('source disk changed while taking the exclusive claim')
    let baseline: string | undefined
    const stable = async (target?: Target) => {
      const changed = () => new Error('source disk, alias or partition attachment changed during rehearsal')
      const rows = await census(), whole = await diskHandle(disk, rows)
      const children = rows.filter(b => b.pkname === path && b.type === 'part')
        .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
      const all = [whole, ...children]
      if (whole.name !== path || whole['maj:min'] !== first['maj:min'] || !inodeMatches(await lstat(path, { bigint: true }), initial) ||
          await realpath(`/sys/dev/block/${first['maj:min']}`) !== sys || await attr(sys, 'diskseq') !== seq || whole.size !== first.size) throw changed()
      if (whole.ptuuid && known(whole.ptuuid) !== confirm) throw new Error('source GPT differs from --confirm')
      if (whole['log-sec'] !== 512 || !Number.isSafeInteger(whole.size) || whole.size < 512) throw new Error('source disk must have 512-byte logical sectors and a valid size')
      if (await access(path, constants.W_OK).then(() => true, e => { if (e.code === 'EACCES' || e.code === 'EROFS') return false; throw e })) {
        throw new Error('rehearsal UID has write access to the source disk node; grant only read access')
      }
      const devices = new Set(all.map(b => b['maj:min']))
      const epoch = await Promise.all(all.map(async (b, i) => {
        const dev = b['maj:min'], p = await realpath(`/sys/dev/block/${dev}`), s = await lstat(b.name, { bigint: true })
        if (!s.isBlockDevice() || linuxDev(s.rdev) !== dev || await attr(p, 'dev') !== dev || (i ? !below(p, sys) : p !== sys)) throw changed()
        if (!b.ro || await attr(p, 'ro') !== '1') throw new Error('source disk and all its partitions must be kernel read-only')
        if (b.mountpoints?.some(Boolean) || (await readdir(join(p, 'holders'))).length) throw new Error('source disk is busy with mounts, swap or block holders')
        return [dev, p, String(s.dev), String(s.ino), await attr(p, 'size'), ...(i ? [await attr(p, 'partition'), await attr(p, 'start')] : [])]
      }))
      // Corroborate the partition census against sysfs, not partition nodes from a user alias.
      for (const entry of await readdir(sys, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        const p = join(sys, entry.name)
        const part = await attr(p, 'partition').catch(e => { if (absent(e)) return null; throw e })
        if (part !== null && !devices.has(await attr(p, 'dev'))) throw changed()
      }
      const ownDevice = async (p: string) => {
        const s = await stat(p, { bigint: true }).catch(e => { if (absent(e)) return null; throw e })
        return s?.isBlockDevice() && devices.has(linuxDev(s.rdev))
      }
      for (const m of await mounts()) {
        if (devices.has(m.dev) || (m.source.startsWith('/dev/') && await ownDevice(m.source))) throw new Error('source disk is mounted')
      }
      for (const row of (await readFile('/proc/swaps', 'utf8')).trimEnd().split('\n').slice(1)) {
        if (await ownDevice(row.split(/\s+/)[0].replace(/\\([0-7]{3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8))))) throw new Error('source disk has active swap')
      }
      const parts = target ? [target.bios, target.esp, target.swap, target.root] : []
      if (rows.some(b => !devices.has(b['maj:min']) && (known(b.ptuuid) === confirm || parts.some(p =>
        known(b.partuuid) === p.partuuid || (p.uuid && known(b.uuid) === p.uuid))))) throw new Error('another block attachment aliases the source GPT, partition or filesystem IDs')
      if (target?.root.uuid && await stat(`/sys/fs/btrfs/${target.root.uuid}`).then(() => true, e => { if (absent(e)) return false; throw e })) {
        throw new Error('source Btrfs filesystem ID is already live on the host')
      }
      const loop = whole.type === 'loop' ? await loopMedium(whole) : null
      const current = JSON.stringify({ epoch, loop, backing: loop && times(await lstat(loop.backingPath, { bigint: true })) })
      if (await attr(sys, 'diskseq') !== seq || await realpath(disk) !== path || (baseline !== undefined && baseline !== current)) throw changed()
      baseline = current
      if (target) {
        // Partition identity is tied to on-media IDs read through the pinned FD;
        // the host inventory should agree when populated by udev.
        if (children.length !== parts.length || children.some((b, i) => epoch[i + 1][5] !== String(i + 1) || b.size !== parts[i].bytes ||
          (b.partuuid && known(b.partuuid) !== parts[i].partuuid) || (b.uuid && known(b.uuid) !== parts[i].uuid))) throw changed()
      }
    }
    await stable()
    return { kind: 'disk', pinned: `/proc/${process.pid}/fd/${fd.fd}`, bytes: first.size, close: () => fd.close(), stable }
  } catch (e) { await fd.close(); throw e }
}
