/** Durable block identity and transient handles are deliberately distinct. */
import { spawn } from 'node:child_process'
import { constants, lstat, open, readFile, readdir, readlink, realpath, stat } from 'node:fs/promises'
import { basename, isAbsolute, join, resolve } from 'node:path'
import { arches, below, command, commandEnv, guid, mounts, parseMounts, types, type Arch, type Mount } from './devices.ts'

export type Block = {
  name: string; type: string; pkname: string | null; pttype: string | null; ptuuid: string | null;
  parttype: string | null; partuuid: string | null; fstype: string | null; uuid: string | null;
  'maj:min': string; ro: boolean; size: number; start: number | null; 'log-sec': number; 'phy-sec': number;
  wwn: string | null; serial: string | null; model: string | null; tran: string | null; hctl: string | null;
  mountpoints: (string | null)[];
}
export type Medium = { kind: 'loop'; backingDevice: string; inode: string; birthNs: string } |
  { kind: 'hardware'; wwn: string | null; serial: string | null; model: string | null; transport: string | null;
    instance: string | null }
export type Partition = { type: string; partuuid: string; fs: string | null; uuid: string | null; bytes: number; start: number }
export type DiskIdentity = { medium: Medium; bytes: number; logicalSector: number; physicalSector: number;
  gpt: string | null; partitions: Partition[] }
export type Disk = { whole: Block; children: Block[]; diskseq: string; identity: DiskIdentity; backingPath: string | null }

const columns = 'NAME,TYPE,PKNAME,PTTYPE,PTUUID,PARTTYPE,PARTUUID,FSTYPE,UUID,MAJ:MIN,RO,SIZE,START,LOG-SEC,PHY-SEC,WWN,SERIAL,MODEL,TRAN,HCTL,MOUNTPOINTS'
export async function census(): Promise<Block[]> {
  return JSON.parse(await command('lsblk', ['--json', '--list', '--bytes', '--paths', '--output', columns])).blockdevices
}
export const isWhole = (b: Block): boolean => ['disk', 'loop'].includes(b.type)
const normalized = (v: string | null | undefined) => v?.trim().toLowerCase() || null
function identifier(v: string | null) {
  const s = normalized(v)
  return s && /^[\x21-\x7e]{3,160}$/.test(s) && !/^(?:0x)?(?:0+|f+)$|^(?:unknown|none|default|1234567890|0123456789)$/i.test(s) ? s : null
}
/** The LUN a USB bridge reports for itself. `HCTL` is host:channel:target:LUN, and the host number is new at every attach, so only the rest is durable. */
export function lunInstance(b: Pick<Block, 'tran' | 'hctl'>): string | null {
  return normalized(b.tran) === 'usb' && /^\d+:\d+:\d+:\d+$/.test(b.hctl ?? '') ? b.hctl!.split(':').slice(1).join(':') : null
}
export function hardware(b: Block): Medium {
  return { kind: 'hardware', wwn: identifier(b.wwn), serial: identifier(b.serial), model: normalized(b.model), transport: normalized(b.tran), instance: lunInstance(b) }
}
const sameFamily = (a: Medium, b: Medium): boolean => a.kind === 'hardware' && b.kind === 'hardware' &&
  ((a.wwn !== null && a.wwn === b.wwn) || (a.serial !== null && a.serial === b.serial && a.model === b.model))
/** One durable selector: the same WWN or model/serial, and the same LUN instance whenever both carry one. */
export function sameHardware(a: Medium, b: Medium): boolean {
  return a.kind === 'hardware' && b.kind === 'hardware' && sameFamily(a, b) &&
    (a.instance === null || b.instance === null || a.instance === b.instance)
}
/** Whole disks that a saved selector could not tell from this one. */
export const hardwareTwins = (medium: Medium, whole: Block, blocks: Block[]): Block[] =>
  medium.kind === 'hardware' ? blocks.filter(b => b !== whole && b.type === 'disk' && sameHardware(medium, hardware(b))) : []
/** Udev's durable names of these whole disks. For refusal messages only; never a selector. */
export async function byIdLinks(names: string[], dir = '/dev/disk/by-id'): Promise<string[]> {
  const want = new Set(names), links: string[] = []
  for (const entry of (await readdir(dir).catch(() => [] as string[])).sort()) {
    const target = await readlink(join(dir, entry)).catch(() => null)
    if (target && want.has(basename(target))) links.push(join(dir, entry))
  }
  return links
}
export function linuxDev(n: bigint): string {
  return `${((n >> 8n) & 4095n) | ((n >> 32n) & ~4095n)}:${(n & 255n) | ((n >> 12n) & ~255n)}`
}
type Loop = { name: string; 'back-file': string; 'back-ino': number | string; 'back-maj:min': string;
  offset: number; sizelimit: number; autoclear: boolean; 'maj:min': string }
export async function loopMedium(b: Block): Promise<{ medium: Medium; backingPath: string }> {
  // Parse BACK-INO from raw text, not JSON numbers that could round a u64.
  const cols = 'MAJ:MIN,BACK-MAJ:MIN,BACK-INO,OFFSET,SIZELIMIT,AUTOCLEAR,BACK-FILE'
  const lines = (await command('losetup', ['--list', '--noheadings', '--raw', '--output', cols])).split('\n')
  const loops: Loop[] = lines.filter(Boolean).map(line => {
    const m = /^(\d+:\d+)\s+(\d+:\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+([01])\s+(.*)$/.exec(line)
    if (!m) throw new Error('unrecognized kernel loop binding')
    return { name: '', 'maj:min': m[1], 'back-maj:min': m[2], 'back-ino': m[3], offset: Number(m[4]), sizelimit: Number(m[5]),
      autoclear: m[6] === '1', 'back-file': m[7].replace(/\\x([\da-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))) }
  })
  const row = loops.find(l => l['maj:min'] === b['maj:min'])
  if (!row || row.offset !== 0 || row.sizelimit !== 0 || row.autoclear || !isAbsolute(row['back-file'])) {
    throw new Error(`${b.name}: need a persistent whole-file loop attachment (no offset, limit or autoclear)`)
  }
  if (loops.filter(l => l['back-ino'] === row['back-ino'] && l['back-maj:min'] === row['back-maj:min']).length !== 1) {
    throw new Error(`${b.name}: ambiguous loop attachments to the same backing file`)
  }
  const backingPath = row['back-file'], s = await lstat(backingPath, { bigint: true })
  if (await realpath(backingPath) !== backingPath || !s.isFile() || s.nlink !== 1n || s.birthtimeNs <= 0n ||
      String(s.ino) !== row['back-ino'] || linuxDev(s.dev) !== row['back-maj:min'] || s.size !== BigInt(b.size)) {
    throw new Error(`${b.name}: cannot establish the original whole backing file (device, inode, birth time and size)`)
  }
  return { medium: { kind: 'loop', backingDevice: linuxDev(s.dev), inode: String(s.ino), birthNs: String(s.birthtimeNs) }, backingPath }
}

/** Direct signature probe; cached udev information alone does not authorize a write. */
export async function signature(path: string): Promise<Record<string, string>> {
  let out: string
  try { out = await command('blkid', ['-p', '-o', 'export', '--', path]) }
  catch (e) { if (((e as Error).cause as { code?: unknown })?.code === 2) return {}; throw e }
  return Object.fromEntries(out.split('\n').map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]))
}

export async function diskHandle(input: string, blocks: Block[]): Promise<Block> {
  if (!isAbsolute(input) || !below(input, '/dev') || /[\0-\x1f\x7f]/.test(input)) throw new Error('select an absolute /dev whole-disk node or alias')
  const path = await realpath(input)
  const whole = blocks.find(b => b.name === path && isWhole(b))
  if (!whole || !(await stat(path)).isBlockDevice()) throw new Error(`${input} is not a supported whole disk or loop device`)
  return whole
}

export async function bindDisk(whole: Block, blocks: Block[]): Promise<Disk> {
  const sys = await realpath(`/sys/dev/block/${whole['maj:min']}`)
  const diskseq = (await readFile(`${sys}/diskseq`, 'utf8')).trim()
  if (!/^[1-9]\d*$/.test(diskseq) || !(await stat(whole.name)).isBlockDevice() || !Number.isSafeInteger(whole.size) || whole.size <= 0 ||
      linuxDev((await stat(whole.name, { bigint: true })).rdev) !== whole['maj:min']) throw new Error(`weak or changed attachment: ${whole.name}`)
  const children = blocks.filter(b => b.pkname === whole.name && b.type === 'part')
  const { medium, backingPath } = whole.type === 'loop' ? await loopMedium(whole) : { medium: hardware(whole), backingPath: null }
  const twins = hardwareTwins(medium, whole, blocks)
  if (medium.kind === 'hardware' && (!medium.wwn && !(medium.serial && medium.model) || twins.length)) {
    const links = await byIdLinks([whole.name, ...twins.map(b => b.name)])
    // lsblk falls back to sysfs before udev has the serial and model, so a disk seen too early looks weak.
    const weak = !medium.wwn && !(medium.serial && medium.model)
    const shared = twins.length ? `/LUN instance; shared with ${twins.map(b => `${b.name} (${lunInstance(b) ?? 'no instance'})`).join(', ')}` : ''
    const settle = weak ? '; if lsblk -S shows a serial later, udev was still settling' : ''
    throw new Error(`${whole.name}: weak or ambiguous hardware identity (need a unique WWN or model/serial${shared})${settle}${links.length ? `: ${links.join(' ')}` : ''}`)
  }
  const discovered = await signature(whole.name)
  const gpt = normalized(discovered.PTUUID)
  if (gpt && (!guid.test(gpt) || discovered.PTTYPE !== 'gpt') || !gpt && (discovered.PTTYPE || children.length)) {
    throw new Error(`${whole.name}: unsupported or unsettled partition table (need GPT or no table)`)
  }
  if (gpt && blocks.some(b => b !== whole && b.type !== 'part' && normalized(b.ptuuid) === gpt)) throw new Error(`duplicate GPT disk UUID: ${gpt}`)
  const partitions = await Promise.all(children.map(async b => {
    const s = await signature(b.name)
    const type = normalized(s.PART_ENTRY_TYPE), partuuid = normalized(s.PART_ENTRY_UUID), fs = normalized(s.TYPE), uuid = normalized(s.UUID)
    if (!type || !guid.test(type) || !partuuid || !guid.test(partuuid) || normalized(b.parttype) !== type || normalized(b.partuuid) !== partuuid ||
        !Number.isSafeInteger(b.start) || b.start! < 0 || !Number.isSafeInteger(b.size) || b.size <= 0 ||
        !/^\d+$/.test(s.PART_ENTRY_OFFSET ?? '') || BigInt(s.PART_ENTRY_OFFSET) !== BigInt(b.start!) ||
        !/^\d+$/.test(s.PART_ENTRY_SIZE ?? '') || BigInt(s.PART_ENTRY_SIZE) * 512n !== BigInt(b.size) || s.PART_ENTRY_DISK !== whole['maj:min']) {
      throw new Error(`${b.name}: partition discovery disagrees with direct GPT probe; inspect or settle devices`)
    }
    if (blocks.some(other => other !== b && (normalized(other.partuuid) === partuuid || (uuid && normalized(other.uuid) === uuid)))) {
      throw new Error(`duplicate PARTUUID/filesystem UUID for ${b.name}`)
    }
    return { type, partuuid, fs, uuid, bytes: b.size, start: b.start! }
  }))
  if ((await readFile(`${sys}/diskseq`, 'utf8')).trim() !== diskseq) throw new Error(`attachment changed while inspecting ${whole.name}`)
  return { whole, children, diskseq, backingPath, identity: { medium, bytes: whole.size, logicalSector: whole['log-sec'],
    physicalSector: whole['phy-sec'], gpt, partitions: partitions.sort((a, b) => a.start - b.start) } }
}

export async function observeDisk(input: string): Promise<Disk> {
  const rows = await census()
  return bindDisk(await diskHandle(input, rows), rows)
}

/** Whole disks that satisfy a saved selector. Uniqueness is the caller's to demand. */
export function diskCandidates(identity: DiskIdentity, rows: Block[]): Block[] {
  const medium = identity.medium
  // A plan binds only the LUN it recorded; an instance that is absent on either side is not a match.
  return rows.filter(b => isWhole(b) && (medium.kind === 'hardware' ? b.type === 'disk' && sameFamily(medium, hardware(b)) && medium.instance === lunInstance(b) :
    b.type === 'loop' && (identity.gpt ? normalized(b.ptuuid) === identity.gpt : b.size === identity.bytes)))
}
/** Match only a unique durable selector; then the caller must compare the full disk epoch. */
export async function findDisk(identity: DiskIdentity): Promise<Disk> {
  const rows = await census(), medium = identity.medium
  const possible = diskCandidates(identity, rows)
  if (possible.length !== 1) {
    // The likely mistake is the sibling LUN of one bridge, so name it with the instance that set it apart.
    const kin = medium.kind === 'hardware' ? rows.filter(b => isWhole(b) && b.type === 'disk' && !possible.includes(b) && sameFamily(medium, hardware(b))) : []
    const links = await byIdLinks([...possible, ...kin].map(b => b.name))
    const other = kin.length ? `; same WWN or model/serial with another LUN instance: ${kin.map(b => `${b.name} (${lunInstance(b) ?? 'none'})`).join(', ')}` : ''
    const settle = !possible.length && !kin.length ? '; if the disk is attached, udev may still be settling' : ''
    throw new Error(`reviewed disk unavailable or ambiguous (${possible.length} possible attachments; GPT ${identity.gpt ?? 'none'})${other}${settle}${links.length ? `: ${links.join(' ')}` : ''}`)
  }
  return bindDisk(possible[0], rows)
}

export function seedParts(d: Disk, arch?: Arch): { arch: Arch; bios: Block; esp: Block; swap: Block; root: Block } {
  const order = d.identity.partitions
  const found = (type: string, fs?: string) => {
    const matches = order.filter(p => p.type === type && (!fs || p.fs === fs && p.uuid))
    if (matches.length !== 1) throw new Error(`missing/ambiguous seed partition ${type}${fs ? ` (${fs})` : ''} on ${d.whole.name}`)
    return d.children.find(p => normalized(p.partuuid) === matches[0].partuuid)!
  }
  const archFound = (Object.keys(arches) as Arch[]).filter(a => order.some(p => p.type === arches[a].root))
  if (!d.identity.gpt || order.length !== 4 || archFound.length !== 1 || arch && archFound[0] !== arch) throw new Error('unsupported seed layout: need four direct GPT partitions for one architecture')
  return { arch: archFound[0], bios: found(types.bios), esp: found(types.esp, 'vfat'), swap: found(types.swap, 'swap'), root: found(arches[archFound[0]].root, 'btrfs') }
}

export async function diskForDevice(device: string): Promise<Disk> {
  const rows = await census(), block = rows.find(b => b['maj:min'] === device)
  const whole = block && (isWhole(block) ? block : block.type === 'part' && rows.find(b => b.name === block.pkname && isWhole(b)))
  if (!whole) throw new Error(`cannot trace ${device} to a supported direct whole disk`)
  return bindDisk(whole, rows)
}

export function sameAttachment(a: Disk, b: Disk): boolean {
  return a.whole['maj:min'] === b.whole['maj:min'] && a.diskseq === b.diskseq
}

/**
 * A process in another user namespace, such as a browser's or Steam's sandbox, shows an empty
 * mount table to everyone outside it. Only a process inside can read it, so enter the namespace
 * with nsenter and read it there. The reader is our own cat, opened here and executed by its
 * descriptor: nothing from that namespace is ever executed.
 */
export async function namespaceMounts(pid: string): Promise<Mount[]> {
  const outside = await readFile(`/proc/${pid}/mountinfo`, 'utf8')
  if (outside.trim()) return parseMounts(outside)
  const reader = await open('/usr/bin/cat', constants.O_RDONLY)
  try {
    // The fourth stdio entry becomes descriptor 3 in the child, whatever number it has here.
    const child = spawn('nsenter', [`--mount=/proc/${pid}/ns/mnt`, '--', '/proc/self/fd/3', '/proc/self/mountinfo'],
      { env: commandEnv, stdio: ['ignore', 'pipe', 'pipe', reader.fd] })
    let out = '', err = ''
    child.stdout!.setEncoding('utf8')
    child.stderr!.setEncoding('utf8')
    child.stdout!.on('data', chunk => { out += chunk })
    child.stderr!.on('data', chunk => { err += chunk })
    const [code, signal, error] = await new Promise<[number | null, NodeJS.Signals | null, Error | null]>(resolve => {
      child.on('error', e => resolve([null, null, e]))
      child.on('close', (code, signal) => resolve([code, signal, null]))
    })
    if (error || code !== 0) throw new Error(`nsenter exited ${error ? error.message : signal ?? code}${err.trim() ? `: ${err.trim()}` : ''}`)
    return parseMounts(out)
  } catch (e) {
    // A process that exited between the two reads holds nothing; anything else stays a refusal.
    if (!(await stat(`/proc/${pid}`).catch(() => null))) return []
    throw new Error(`cannot inspect the mounts of /proc/${pid}: ${(e as Error).message}; no other namespace may hold the disk`, { cause: e })
  } finally { await reader.close() }
}

/** No peer can adopt a mounted or stacked destination. Mount IDs only grant local exceptions. */
export async function idleDisk(d: Disk, allowed: Mount[] = [], scanPeers = false): Promise<void> {
  const blocks = [d.whole, ...d.children]
  const devices = new Set([...blocks.map(b => b['maj:min']), ...allowed.map(m => m.dev)])
  const paths = new Set(blocks.map(b => b.name))
  const allowedIds = new Set(allowed.map(m => m.id))
  const check = async (table: Mount[], own: boolean) => {
    for (const m of table) {
      if (own && allowedIds.has(m.id)) continue
      if (devices.has(m.dev) || (m.source.startsWith('/dev/') && paths.has(await realpath(m.source).catch(() => m.source)))) {
        throw new Error(`${d.whole.name} is busy: mounted at ${m.path}${own ? '' : ' in another mount namespace'}`)
      }
    }
  }
  await check(await mounts(), true)
  if (scanPeers) {
    const seen = new Set([(await stat('/proc/self/ns/mnt')).ino])
    for (const pid of await readdir('/proc')) {
      if (!/^\d+$/.test(pid)) continue
      try {
        const ns = (await stat(`/proc/${pid}/ns/mnt`)).ino
        if (seen.has(ns)) continue
        await check(await namespaceMounts(pid), false)
        seen.add(ns)
      } catch (e) {
        if (!['ENOENT', 'ESRCH'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e
      }
    }
  }
  for (const b of blocks) {
    if (b.ro || (await readdir(`/sys/dev/block/${b['maj:min']}/holders`)).length) throw new Error(`${b.name} is read-only or busy with block holders`)
  }
  const swaps = (await readFile('/proc/swaps', 'utf8')).trimEnd().split('\n').slice(1)
  for (const row of swaps) {
    const p = row.split(/\s+/)[0].replace(/\\([0-7]{3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)))
    if (paths.has(await realpath(p).catch(() => p))) throw new Error(`${p} is active swap`)
  }
  if (d.children.some(b => b.mountpoints?.includes('[SWAP]'))) throw new Error(`${d.whole.name} has active swap`)
}

/** Avoid path resolution through autofs in observational commands and exact mounted lanes. */
export async function noAutomount(paths: string[], floatingSource = false): Promise<void> {
  const table = await mounts()
  for (const p of paths) {
    if (!isAbsolute(p) || resolve(p) !== p) throw new Error(`use canonical absolute paths: ${p}`)
    const auto = table.find(m => m.fs === 'autofs' && (p === m.path || below(p, m.path)) &&
      !table.some(active => active.fs !== 'autofs' && (active.path === m.path || below(active.path, m.path)) &&
        (p === active.path || below(p, active.path))))
    if (auto) throw new Error(`required view ${p} is unavailable (would trigger autofs at ${auto.path}); mount explicitly or use scoped inspect`)
    // lstat each component without following symlinks to an automount elsewhere.
    let name = ''
    for (const part of p.slice(1).split('/')) {
      name += `/${part}`
      if ((await lstat(name)).isSymbolicLink() && !(floatingSource && name === p)) throw new Error(`symbolic link is not an explicit mounted path: ${name}`)
    }
  }
}
