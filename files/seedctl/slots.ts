/** Mounted slot population shared by repart and seedctl. No disk or boot policy. */
import { constants } from 'node:fs'
import { mkdir, open, readdir, realpath, rename, type FileHandle } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { filesystem, localVolume, parseSubvolume, type LocalVolume, type Subvolume } from './btrfs.ts'
import { below, command, mountAt, mounts, rejectDescendants, type Mount } from './devices.ts'
import { checkTopLock, fdMount, heldCommand, leafStat, sameLeaf, withTopLock } from './offline.ts'

export const slotPattern: RegExp = /^(\d{8})(?:-([A-Za-z0-9][A-Za-z0-9._-]{0,62}))?$/

export function calendarDate(value: string): string {
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(value)
  const iso = match && `${match[1]}-${match[2]}-${match[3]}`
  const day = new Date(iso ?? '')
  if (!iso || match[1] === '0000' || !Number.isFinite(+day) || day.toISOString().slice(0, 10) !== iso) {
    throw new Error('date must be a valid YYYYMMDD calendar date')
  }
  return value
}

export function schemeSegment(value: string, what: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value)) throw new Error(`invalid ${what} '${value}' (use letters, digits, dot, dash, or underscore)`)
  return value
}

export function slotName(value: string): string {
  const match = slotPattern.exec(value)
  if (!match || /-ro$/i.test(value)) throw new Error(`bad version '${value}' (want YYYYMMDD[-EXTRA]; -ro is reserved)`)
  calendarDate(match[1])
  if (/^\d{4}$/.test(match[2] ?? '') && !/^(?:[01]\d|2[0-3])[0-5]\d$/.test(match[2])) throw new Error('minute version must use 24-hour HHMM')
  return value
}

export type VolumeType = 'image' | 'machine' | 'home' | 'homed'
export function familyPath(base: VolumeType, flavor: string, arch: string): string {
  return [base, schemeSegment(flavor, 'flavor'), schemeSegment(arch, 'architecture')].join('/')
}
export function schemePath(base: VolumeType, flavor: string, arch: string, name: string): string {
  return `${familyPath(base, flavor, arch)}/${slotName(name)}`
}
export function imagePath(path: string, ro = false): { flavor: string; arch: 'amd64' | 'arm64'; version: string } {
  const [base, flavor, arch, name, ...extra] = path.split('/')
  if (base !== 'image' || !flavor || !name || extra.length || (arch !== 'amd64' && arch !== 'arm64') || (ro && !name.endsWith('-ro'))) {
    throw new Error(`expected a shaped image ${ro ? 'generation' : 'slot'}: ${path}`)
  }
  return { flavor: schemeSegment(flavor, 'flavor'), arch, version: slotName(ro ? name.slice(0, -3) : name) }
}

export const recordPath = (slot: string): string => join(dirname(slot), `.${basename(slot)}.install.json`)
export const flush = (path: string): Promise<string> => command('sync', ['-f', '--', path])
export const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`
export const equal = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

export function requireAbsolute(path: string): void {
  if (!isAbsolute(path) || resolve(path) !== path || path === '/') throw new Error(`expected a canonical absolute path other than /: ${path}`)
}

export async function canonical(path: string): Promise<string> {
  requireAbsolute(path)
  if (await realpath(path) !== path) throw new Error(`path must not traverse symlinks: ${path}`)
  return path
}

type Stat = NonNullable<Awaited<ReturnType<typeof leafStat>>>
export function trusted(st: Stat): boolean {
  return (st.mode & 0o022n) === 0n && (st.uid === 0n || st.uid === BigInt(process.geteuid!()))
}

/** Only ordinary trusted directories below root, never Btrfs nested roots or stubs. */
export async function ordinaryParents(root: string, names: string[], create = false, mode = 0o755): Promise<string[]> {
  const base = await leafStat(root)
  if (!base?.isDirectory() || !trusted(base)) throw new Error(`unsafe directory: ${root}`)
  const ids: string[] = []
  let path = root
  let missing = false
  for (const name of names) {
    if (!name || name === '.' || name === '..' || name.includes('/') || name.includes('\0')) throw new Error('unsafe path component')
    path = join(path, name)
    if (missing) continue
    if (create) await mkdir(path, { mode }).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'EEXIST') throw e })
    const st = await leafStat(path)
    if (!st) { missing = true; continue }
    if (!st.isDirectory() || !trusted(st) || st.dev !== base.dev || st.ino === 2n || st.ino === 256n) {
      throw new Error(`not a real directory owned by a trusted user (ordinary/local only): ${path}`)
    }
    ids.push(`${st.dev}:${st.ino}:${st.uid}:${st.mode}`)
  }
  return ids
}

export async function writeRecord(path: string, value: unknown): Promise<void> {
  const fd = await open(path, 'wx', 0o600)
  try { await fd.writeFile(json(value)); await fd.sync() } finally { await fd.close() }
}

/** Records are small, private and single-link. An absent record is not evidence. */
export async function readRecord(path: string, mountId: string): Promise<unknown> {
  const st = await leafStat(path)
  if (!st?.isFile() || st.uid !== 0n || (st.mode & 0o077n) !== 0n || st.nlink !== 1n || st.size > 128n * 1024n) {
    throw new Error(`missing or untrusted record: ${path}`)
  }
  const fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    if (!sameLeaf(st, await fd.stat({ bigint: true })) || await fdMount(fd) !== mountId) throw new Error(`record changed: ${path}`)
    const buffer = Buffer.alloc(Number(st.size) + 1)
    const { bytesRead } = await fd.read(buffer)
    const named = await leafStat(path)
    if (bytesRead !== Number(st.size) || !named || !sameLeaf(st, named)) throw new Error(`record changed: ${path}`)
    try { return JSON.parse(buffer.subarray(0, bytesRead).toString('utf8')) }
    catch (error) { throw new Error(`invalid JSON record: ${path}`, { cause: error }) }
  } finally { await fd.close() }
}

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid evidence object')
  return value as Record<string, unknown>
}

type RepartTop = { target: string; fstype: string; fsroot: string; options: string; uuid: string; id?: number; 'maj:min'?: string; children?: unknown[] }
export async function repartTop(top: string): Promise<RepartTop> {
  const { filesystems }: { filesystems?: RepartTop[] } = JSON.parse(await command('findmnt', [
    '--json', '--submounts', '--mountpoint', top, '--output', 'TARGET,FSTYPE,FSROOT,OPTIONS,UUID,ID,MAJ:MIN',
  ]))
  const m = filesystems?.[0]
  if (filesystems?.length !== 1 || !m || m.target !== top || m.fstype !== 'btrfs' || m.fsroot !== '/' || !m.options.split(',').includes('rw') ||
      m.children?.length || await command('btrfs', ['inspect-internal', 'rootid', top]) !== '5') {
    throw new Error('MOUNT must be an exact writable btrfs top-level mount (subvolid=5) without nested mounts')
  }
  return m
}

export async function withRepartTop<T>(top: string, use: (lock: FileHandle, rebind: () => Promise<void>) => Promise<T>): Promise<T> {
  const observed = await repartTop(top)
  return withTopLock(top, async lock => {
    const id = await fdMount(lock)
    const rebind = async () => {
      await checkTopLock(lock, top, id)
      if (!equal(observed, await repartTop(top))) throw new Error('target mount changed')
    }
    await rebind()
    return use(lock, rebind)
  })
}

export { heldCommand }

export async function seedTop(top: string): Promise<{ mount: Mount; fs: Awaited<ReturnType<typeof filesystem>> }> {
  await canonical(top)
  const table = await mounts(), mount = mountAt(table, top)
  rejectDescendants(table, top)
  if (mount.path !== top || mount.root !== '/' || mount.fs !== 'btrfs' || !mount.options.includes('rw') ||
      !mount.superOptions.includes('rw') || !mount.superOptions.includes('subvolid=5') ||
      await command('btrfs', ['inspect-internal', 'rootid', top]) !== '5') throw new Error('--top must be an exact writable Btrfs subvolid=5 mount')
  return { mount, fs: await filesystem(mount) }
}

export async function defaultRoot(top: string): Promise<number> {
  const output = await command('btrfs', ['subvolume', 'get-default', top])
  const id = Number(/^ID (\d+)\b/.exec(output)?.[1])
  if (!Number.isSafeInteger(id) || id < 5) throw new Error(`cannot determine default Btrfs root: ${output}`)
  return id
}

export async function rejectRecord(slot: string): Promise<void> {
  const record = recordPath(slot)
  if (await leafStat(record)) throw new Error(`installation record already exists; inspect before reuse: ${record}`)
}

export async function emptySlot(slot: string): Promise<boolean> {
  const st = await leafStat(slot)
  if (!st) return false
  if (!st.isDirectory()) throw new Error(`slot is not a real directory: ${slot}`)
  if ((await readdir(slot)).length) throw new Error(`slot is occupied: ${slot}`)
  await command('btrfs', ['subvolume', 'show', slot])
  if (await command('btrfs', ['property', 'get', '-ts', slot, 'ro']) !== 'ro=false') throw new Error(`empty slot must be writable: ${slot}`)
  return true
}

/** The seed lane requires both roots below this top, with no intervening subvolume. */
export async function seedVolume(top: string, path: string, requireTrustedRoot = true): Promise<LocalVolume> {
  if (!below(path, top)) throw new Error(`expected subvolume below --top: ${path}`)
  await canonical(path)
  await ordinaryParents(top, relative(top, path).split('/').slice(0, -1))
  const st = await leafStat(path)
  if (!st || requireTrustedRoot && !trusted(st)) throw new Error(`untrusted subvolume root: ${path}`)
  const volume = await localVolume(path)
  if (await command('btrfs', ['subvolume', 'list', '-o', path])) throw new Error(`nested subvolumes under ${path}`)
  return volume
}

type Method = 'auto' | 'copy' | 'reflink' | 'snapshot'
type Options = { top: string; from: string; flavor: string; arch: string; name: string; method: Method; lane: 'repart' | 'seed' | 'composite' }
export type SnapshotBinding = {
  fsUuid: string; sourcePath: string; slotPath: string; source: LocalVolume; slot: LocalVolume;
  defaultBefore: number; defaultAfter: number;
}
type Result = { path: string; record: string; snapshot: SnapshotBinding | null }

async function legacyVolume(path: string): Promise<Subvolume> {
  const show = await command('btrfs', ['subvolume', 'show', path])
  const ro = await command('btrfs', ['property', 'get', '-ts', path, 'ro'])
  if (ro !== 'ro=false' && ro !== 'ro=true') throw new Error(`cannot establish read-only state: ${path}`)
  return parseSubvolume(show, ro === 'ro=true', true)
}

async function rejectRepartSourceMounts(from: string) {
  const { filesystems }: { filesystems?: { target: string }[] } = JSON.parse(await command('findmnt', ['--json', '--list', '--all', '--output', 'TARGET']))
  if (!filesystems?.length || filesystems.some(m => !isAbsolute(m.target))) throw new Error('findmnt could not enumerate source mount boundaries')
  const nested = filesystems.find(m => below(m.target, from))
  if (nested) throw new Error(`source tree contains a mounted descendant: ${nested.target}`)
}

async function rejectOverlap(top: string, from: string, slot: string) {
  if (from === slot || below(slot, from) || below(from, slot)) throw new Error('source tree and root slot must not overlap')
  const identity = async (path: string) => { const st = await leafStat(path); return st ? `${st.dev}:${st.ino}` : null }
  const source = await identity(from), dest = await identity(slot)
  for (let path = slot; ; path = dirname(path)) {
    if (await identity(path) === source) throw new Error('source tree and slot overlap through an alias')
    if (path === top) break
  }
  for (let path = from; dest; path = dirname(path)) {
    if (await identity(path) === dest) throw new Error('source tree and slot overlap through an alias')
    if (path === dirname(path)) break
  }
}

/** Caller may already hold the shared lock (the first-install composite). */
export async function installMountedSlot(o: Options, held?: FileHandle): Promise<Result> {
  const top = await canonical(o.top), from = await canonical(o.from)
  const rel = schemePath('image', o.flavor, o.arch, o.name), slot = join(top, rel), record = recordPath(slot)
  if (!(await leafStat(from))?.isDirectory()) throw new Error(`source is not a directory: ${from}`)
  const parents = rel.split('/').slice(0, -1), seed = o.lane !== 'repart'
  if (seed && o.method !== 'snapshot') throw new Error('the seed slot operation requires snapshot mode')
  const target = seed ? await seedTop(top) : await repartTop(top)
  const apply = async (lock: FileHandle): Promise<Result> => {
    const id = 'mount' in target ? target.mount.id : await fdMount(lock)
    const checkTop = async () => {
      await checkTopLock(lock, top, id)
      if (!equal(target, seed ? await seedTop(top) : await repartTop(top))) throw new Error('target mount changed')
    }
    const source = async () => {
      await canonical(from)
      if (seed) {
        const s = await seedVolume(top, from)
        if (!s.readOnly) throw new Error(`seed slot source must be a RO Btrfs subvolume: ${from}`)
        if (relative(top, from) !== `${rel}-ro`) throw new Error(`seed slot source must be its adjacent generation: ${rel}-ro`)
        return s
      }
      if (o.method !== 'snapshot') return null
      const found = JSON.parse(await command('findmnt', ['--json', '--target', from, '--output', 'FSTYPE,UUID'])).filesystems
      if ('mount' in target || !target.uuid || found?.length !== 1 || found[0].fstype !== 'btrfs' || found[0].uuid !== target.uuid) {
        throw new Error('snapshot source must be on the same btrfs filesystem as MOUNT')
      }
      if (await command('btrfs', ['subvolume', 'list', '-o', from])) throw new Error('snapshot source contains nested subvolumes; snapshots are not recursive')
      return legacyVolume(from)
    }
    await checkTop()
    await ordinaryParents(top, parents)
    if (!seed) await rejectRepartSourceMounts(from)
    await rejectOverlap(top, from, slot)
    await rejectRecord(slot)
    const occupancy = async () => {
      if (o.method !== 'snapshot') return emptySlot(slot)
      if (await leafStat(slot)) throw new Error('snapshot requires an absent slot; slot is occupied (use auto/copy/reflink for a prepared empty slot)')
      return false
    }
    const existed = await occupancy()
    // Settle a just-created RO source before binding its generation. In
    // particular, setting ro=true on a plain subvolume can still be pending.
    if (seed) { await flush(top); await checkTop() }
    const parent = await source(), before = await defaultRoot(top)
    const dirs = await ordinaryParents(top, parents, true)
    const checkDirs = async () => {
      await checkTop()
      if (!equal(dirs, await ordinaryParents(top, parents))) throw new Error('slot parents changed')
    }
    const metadata = { version: 1, method: o.method, source: from, slot, started: new Date().toISOString() }
    await checkDirs()
    await writeRecord(record, { ...metadata, status: 'installing' })
    const finish = async (data: object) => {
      await checkDirs()
      const tmp = `${record}.${randomUUID()}.tmp`
      await writeRecord(tmp, data)
      await rename(tmp, record)
      await flush(top)
    }
    try {
      await flush(top)
      await checkDirs()
      if (!seed) await rejectRepartSourceMounts(from)
      if (await occupancy() !== existed || !equal(parent, await source()) || await defaultRoot(top) !== before) throw new Error('slot, source or default changed before population')
      if (o.method === 'snapshot') await heldCommand(lock, 'btrfs', ['subvolume', 'snapshot', from, slot])
      else {
        if (!existed) await heldCommand(lock, 'btrfs', ['subvolume', 'create', slot])
        await checkDirs()
        const reflink = o.method === 'copy' ? 'never' : o.method === 'reflink' ? 'always' : 'auto'
        await heldCommand(lock, 'cp', ['--archive', '--preserve=xattr', `--reflink=${reflink}`, '--', `${from}/.`, slot])
      }
      await flush(top)
      await checkDirs()
      const after = await defaultRoot(top)
      if (after !== before) throw new Error('Btrfs default changed during slot installation')
      let snapshot: SnapshotBinding | null = null
      if (o.method === 'snapshot') {
        const child = seed ? await seedVolume(top, slot) : await legacyVolume(slot)
        if (!parent || child.readOnly || child.uuid === parent.uuid || child.parentUuid !== parent.uuid || !equal(parent, await source())) {
          throw new Error('slot is not a distinct writable snapshot of the checked source')
        }
        if ('mount' in target) {
          snapshot = { fsUuid: target.fs.uuid, sourcePath: relative(top, from), slotPath: rel,
            source: parent as LocalVolume, slot: child as LocalVolume, defaultBefore: before, defaultAfter: after }
        }
      } else {
        await command('btrfs', ['subvolume', 'show', slot])
        if (await command('btrfs', ['property', 'get', '-ts', slot, 'ro']) !== 'ro=false') throw new Error(`populated slot is not writable: ${slot}`)
      }
      await finish({ ...metadata, status: 'complete', finished: new Date().toISOString(), ...(o.lane === 'seed' ? { seedSnapshot: snapshot } : {}) })
      return { path: slot, record, snapshot }
    } catch (error) {
      let warning = ''
      try { await finish({ ...metadata, status: 'failed', finished: new Date().toISOString(), error: (error as Error).message }) }
      catch (e) { warning = ` Could not record failure: ${(e as Error).message}.` }
      throw new Error(`${(error as Error).message}; incomplete slot retained at ${slot}; inspect ${record}; no cleanup or retry performed.${warning}`, { cause: error })
    }
  }
  return held ? apply(held) : withTopLock(top, apply)
}
