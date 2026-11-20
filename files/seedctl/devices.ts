/** Read live Linux mount and block identities; do not acquire or alter mounts. */
import { execFile } from 'node:child_process'
import { readFile, readdir, realpath, stat } from 'node:fs/promises'
import { basename, isAbsolute, relative } from 'node:path'
import { promisify } from 'node:util'

const exec = promisify(execFile)
export const commandEnv: NodeJS.ProcessEnv = { ...process.env, LC_ALL: 'C' }
export const guid: RegExp = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const arches = {
  amd64: { root: '4f68bce3-e8cd-4db1-96e7-fbcaf984b709', efi: 'x64' },
  arm64: { root: 'b921b045-1df0-41c3-af44-4c6f280d3fae', efi: 'aa64' },
} as const
export type Arch = keyof typeof arches

/** Execute a trusted local tool without shell interpretation. */
export async function command(tool: string, args: string[]): Promise<string> {
  try {
    return (await exec(tool, args, { env: commandEnv, maxBuffer: 8 * 1024 * 1024 })).stdout.trim()
  } catch (error) {
    const e = error as Error & { stderr?: string }
    throw new Error(`${tool} ${args.join(' ')}: ${e.stderr?.trim() || e.message}`, { cause: error })
  }
}

export function below(path: string, parent: string): boolean {
  const rel = relative(parent, path)
  return rel !== '' && rel !== '..' && !rel.startsWith('../') && !isAbsolute(rel)
}

export type Mount = { id: string; dev: string; root: string; path: string; options: string[]; fs: string; source: string; superOptions: string[] }

/** mountinfo keeps stacked mounts (and distinguishes bind roots from mountpoints). */
export function parseMounts(text: string): Mount[] {
  const decode = (field: string) => field.replace(/\\([0-7]{3})/g, (_, octal) => String.fromCharCode(parseInt(octal, 8)))
  return text.trimEnd().split('\n').map(line => {
    const fields = line.split(' ')
    const sep = fields.indexOf('-', 6)
    if (sep < 6 || fields.length !== sep + 4 || !/^\d+:\d+$/.test(fields[2])) throw new Error('invalid /proc/self/mountinfo record')
    return { id: fields[0], dev: fields[2], root: decode(fields[3]), path: decode(fields[4]), options: fields[5].split(','),
      fs: fields[sep + 1], source: decode(fields[sep + 2]), superOptions: fields[sep + 3].split(',') }
  })
}

export async function mounts(): Promise<Mount[]> {
  return parseMounts(await readFile('/proc/self/mountinfo', 'utf8'))
}

export function rejectDescendants(table: Mount[], path: string): void {
  const child = table.find(m => below(m.path, path))
  if (child) throw new Error(`mounted descendant under ${path}: ${child.path}`)
}

/** Find the covering mount without silently accepting a stacked ancestor. */
export function mountAt(table: Mount[], path: string): Mount {
  const ancestors = table.filter(m => m.path === path || below(path, m.path)).sort((a, b) => b.path.length - a.path.length)
  if (!ancestors.length) throw new Error(`could not establish the mount for ${path} via /proc/self/mountinfo`)
  const seen = new Set<string>()
  for (const m of ancestors) {
    if (seen.has(m.path)) throw new Error(`stacked mounts on path: ${m.path}`)
    seen.add(m.path)
  }
  return ancestors[0]
}

function exactMount(table: Mount[], path: string, fs: string, readOnlyAllowed: boolean): Mount {
  const matches = table.filter(m => m.path === path)
  const m = matches[0]
  if (matches.length !== 1 || mountAt(table, path).id !== m.id || m.root !== '/' || m.fs !== fs ||
      (!readOnlyAllowed && (!m.options.includes('rw') || !m.superOptions.includes('rw')))) {
    throw new Error(`${path} must be one exact ${readOnlyAllowed ? '' : 'writable '}${fs} filesystem-root mount (no stacked mounts or subtree binds)`)
  }
  rejectDescendants(table, path)
  return m
}

type Block = {
  name: string; type: string; pkname: string | null; pttype: string | null; ptuuid: string | null;
  parttype: string | null; partuuid: string | null; fstype: string | null; uuid: string | null;
  'maj:min': string; 'disk-seq'?: number; ro: boolean; size: number; mountpoints: (string | null)[]
}
type Part = { path: string; dev: string; partuuid: string; uuid: string | null; bytes: number }

export type Target = {
  disk: string; diskInput: string; diskUuid: string; diskDev: string; diskSeq: string | null;
  bios: Part; boot: Part; swap: Part; root: Part; rootMount: Mount; espMount: Mount;
}

export const types = {
  bios: '21686148-6449-6e6f-744e-656564454649',
  esp: 'c12a7328-f81f-11d2-ba4b-00a0c93ec93b',
  swap: '0657fd6d-a4ab-43c4-84e5-0933c84b4f4f',
}

/** Bind the two mounts to precisely the reviewed disk and its discoverable GPT types. */
export async function observeTarget(diskInput: string, top: string, esp: string, arch: Arch, readOnlyAllowed = false): Promise<Target> {
  if (top === '/' || esp === '/' || top === esp || below(top, esp) || below(esp, top)) throw new Error('target mounts must be separate and not /')
  const [disk, table, raw] = await Promise.all([
    realpath(diskInput), mounts(),
    command('lsblk', ['--json', '--list', '--bytes', '--paths', '--output',
      'NAME,TYPE,PKNAME,PTTYPE,PTUUID,PARTTYPE,PARTUUID,FSTYPE,UUID,MAJ:MIN,RO,SIZE,MOUNTPOINTS']),
  ])
  const rootMount = exactMount(table, top, 'btrfs', readOnlyAllowed)
  const espMount = exactMount(table, esp, 'vfat', readOnlyAllowed)
  if (!rootMount.superOptions.includes('subvolid=5') || await command('btrfs', ['inspect-internal', 'rootid', top]) !== '5') {
    throw new Error(`${top} must expose Btrfs subvolid=5`)
  }
  const blocks: Block[] = JSON.parse(raw).blockdevices
  const whole = blocks.find(b => b.name === disk)
  if (!whole || !['disk', 'loop'].includes(whole.type) || whole.ro || whole.pttype !== 'gpt' || !whole.ptuuid || !guid.test(whole.ptuuid) ||
      !(await stat(disk)).isBlockDevice()) throw new Error(`${diskInput} must identify a writable whole GPT disk or partitioned loop device`)
  const diskUuid = whole.ptuuid.toLowerCase()
  if (blocks.some(b => b !== whole && b.type !== 'part' && b.ptuuid?.toLowerCase() === diskUuid)) throw new Error(`duplicate GPT disk UUID: ${diskUuid}`)
  const children = blocks.filter(b => b.pkname === disk)
  if (children.length !== 4) throw new Error(`${disk} must have exactly four direct partitions: BIOS boot, ESP, swap, root`)
  function part(type: string, fs?: string): Part {
    const found = children.filter(b => b.parttype?.toLowerCase() === type)
    const p = found[0]
    if (found.length !== 1 || p.type !== 'part' || p.ro || !p.partuuid || !guid.test(p.partuuid) || (fs && (p.fstype !== fs || !p.uuid))) {
      throw new Error(`${disk} is missing a writable GPT partition of type ${type}${fs ? ` with ${fs}` : ''}`)
    }
    if (blocks.some(b => b !== p && (b.partuuid?.toLowerCase() === p.partuuid!.toLowerCase() ||
        (fs && b.uuid?.toLowerCase() === p.uuid!.toLowerCase())))) throw new Error(`duplicate PARTUUID/filesystem UUID for ${p.name}`)
    return { path: p.name, dev: p['maj:min'], partuuid: p.partuuid.toLowerCase(), uuid: p.uuid?.toLowerCase() ?? null, bytes: p.size }
  }
  const bios = part(types.bios), boot = part(types.esp, 'vfat'), swap = part(types.swap, 'swap'), root = part(arches[arch].root, 'btrfs')
  if (!root.uuid || !guid.test(root.uuid)) throw new Error(`unrecognized Btrfs UUID on ${root.path}`)
  for (const [mount, p] of [[rootMount, root], [espMount, boot]] as const) {
    if (!mount.source.startsWith('/dev/') || await realpath(mount.source) !== p.path) throw new Error(`${mount.path} is not mounted from ${p.path} on ${disk}`)
  }
  const kernelRoot = await realpath(`/sys/dev/block/${root.dev}`)
  const btrfsDevices = await readdir(`/sys/fs/btrfs/${root.uuid}/devices`)
  if (btrfsDevices.length !== 1 || btrfsDevices[0] !== basename(kernelRoot)) throw new Error('target Btrfs must consist of the single reviewed root partition')
  if (espMount.dev !== boot.dev) throw new Error('ESP mounted device number does not match the reviewed partition')
  const allowed = new Set([rootMount.id, espMount.id])
  const disks = [whole, ...children]
  const targetDevices = new Set([...disks.map(b => b['maj:min']), rootMount.dev])
  const targetPaths = new Set(disks.map(b => b.name))
  for (const m of table) {
    if (allowed.has(m.id)) continue
    if (targetDevices.has(m.dev) || (m.source.startsWith('/dev/') && targetPaths.has(await realpath(m.source).catch(() => m.source)))) {
      throw new Error(`additional mount from ${disk}: ${m.path}`)
    }
  }
  for (const b of disks) {
    if (b.mountpoints?.some(p => p && p !== top && p !== esp)) throw new Error(`unexpected mount or active swap on ${b.name}`)
    if ((await readdir(`/sys/dev/block/${b['maj:min']}/holders`)).length) throw new Error(`device in use by a stacked block device: ${b.name}`)
  }
  // Modern Linux exposes a per-attachment sequence that also distinguishes reused loop numbers.
  const diskSeq = await readFile(`/sys/dev/block/${whole['maj:min']}/diskseq`, 'utf8').then(s => s.trim(), error => {
    if (error.code === 'ENOENT') return null
    throw error
  })
  return { disk, diskInput, diskUuid, diskDev: whole['maj:min'], diskSeq, bios, boot, swap, root, rootMount, espMount }
}
