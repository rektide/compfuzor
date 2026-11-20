/** Linux descriptor and mount guards for quiescent, explicitly named offline trees. */
import { constants, type BigIntStats } from 'node:fs'
import { spawn } from 'node:child_process'
import { lstat, open, readFile, readlink, realpath, stat, type FileHandle } from 'node:fs/promises'
import { dirname, isAbsolute, resolve } from 'node:path'
import { command, commandEnv, mountAt, mounts, rejectDescendants } from './devices.ts'
import { childExit } from './btrfs.ts'

export const dirFlags: number = constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW
export const fdPath = (fd: FileHandle) => `/proc/self/fd/${fd.fd}`
export const sameInode = (a: BigIntStats, b: BigIntStats): boolean => a.dev === b.dev && a.ino === b.ino
export const sameLeaf = (a: BigIntStats, b: BigIntStats): boolean => sameInode(a, b) && a.ctimeNs === b.ctimeNs && a.nlink === b.nlink && a.mode === b.mode

/** lstat without following the leaf; only absence is optional. */
export async function leafStat(path: string): Promise<BigIntStats | null> {
  return lstat(path, { bigint: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    return null
  })
}

/** Kernel mount identity of a held fd, including a bind mount of the same inode. */
export async function fdMount(fd: FileHandle): Promise<string> {
  const id = /^mnt_id:\s*(\d+)$/m.exec(await readFile(`/proc/self/fdinfo/${fd.fd}`, 'utf8'))?.[1]
  if (!id) throw new Error('could not identify pinned mount via /proc/self/fdinfo')
  return id
}

/** A pinned directory must still be at its original name and on the expected mount. */
export async function directoryIdentity(dir: FileHandle, expected: string, mountId: string): Promise<BigIntStats> {
  const [pinned, named, name, id] = await Promise.all([
    dir.stat({ bigint: true }), lstat(expected, { bigint: true }), readlink(fdPath(dir)), fdMount(dir),
  ])
  if (!named.isDirectory() || !sameInode(pinned, named) || name !== expected || id !== mountId) {
    throw new Error(`directory changed or is an alias: ${expected}`)
  }
  return pinned
}

export async function checkTopLock(lock: FileHandle, top: string, mountId: string): Promise<void> {
  if (mountAt(await mounts(), top).id !== mountId) throw new Error('target mount changed while holding the lock')
  await directoryIdentity(lock, top, mountId)
}

/** Shared inode lock on the open ID-5 directory, not on a pathname or a marker. */
export async function withTopLock<T>(top: string, operation: (lock: FileHandle) => Promise<T>): Promise<T> {
  const lock = await open(top, dirFlags)
  try {
    const id = await fdMount(lock)
    await checkTopLock(lock, top, id)
    const child = spawn('flock', ['--exclusive', '--nonblock', '3'], { env: commandEnv, stdio: ['ignore', 'ignore', 'inherit', lock.fd] })
    try { await childExit(child, 'flock') }
    catch (error) { throw new Error(`could not acquire exclusive seedctl target lock: ${(error as Error).message}`, { cause: error }) }
    await checkTopLock(lock, top, id)
    return await operation(lock)
  } finally { await lock.close() }
}

/** A mutating child keeps the advisory lock even if its TS caller is killed. */
export async function heldCommand(lock: FileHandle, tool: string, args: string[]): Promise<void> {
  await childExit(spawn(tool, args, { env: commandEnv, stdio: ['ignore', 'ignore', 'inherit', lock.fd] }), tool)
}

async function offlineMount(root: string) {
  const table = await mounts()
  rejectDescendants(table, root)
  return mountAt(table, root)
}

/** On Btrfs, a writable mount alone does not establish a writable subvolume. */
async function btrfsPolicy(root: string, mountPath: string, mountReadOnly: boolean): Promise<boolean | null> {
  const id = await command('btrfs', ['inspect-internal', 'rootid', root])
  if (!/^\d+$/.test(id)) throw new Error(`cannot determine Btrfs root ID: ${root}`)
  let subvol = root
  while ((await lstat(subvol, { bigint: true })).ino !== 256n) {
    if (subvol === mountPath) {
      if (mountReadOnly) return null // Already blocked for writes; the subvolume property is not visible.
      throw new Error(`cannot identify containing Btrfs subvolume from a subtree mount: ${root}`)
    }
    subvol = dirname(subvol)
  }
  if (subvol === root && id === '5') throw new Error('Btrfs ID 5 is not an offline clone root')
  const property = await command('btrfs', ['property', 'get', '-ts', subvol, 'ro'])
  if (property !== 'ro=true' && property !== 'ro=false') throw new Error(`cannot determine Btrfs read-only state: ${subvol}`)
  return property === 'ro=true'
}

/** Pin /, /etc and /var inside the clone; reject aliases of the live system. */
export async function withOfflineRoot<T>(root: string, write: boolean, checkBtrfs: boolean, use: (tree: {
  root: FileHandle; etc: FileHandle; varDir: FileHandle; mountId: string; mountReadOnly: boolean;
  subvolumeReadOnly: boolean | null; dev: bigint; check: () => Promise<void>;
}) => Promise<T>, allowLiveReadOnlyAlias = false): Promise<T> {
  if (!isAbsolute(root) || resolve(root) !== root || root === '/') {
    throw new Error('--root must be a canonical absolute path to an offline system, not /')
  }
  if (await realpath(root) !== root) throw new Error('--root must not traverse symlinks or use a path alias')
  const mount = await offlineMount(root)
  const readOnly = (m: typeof mount) => !m.options.includes('rw') || !m.superOptions.includes('rw')
  if (allowLiveReadOnlyAlias && (write || !mount.options.includes('ro'))) throw new Error('live alias observation requires a read-only mount view')
  if (write && readOnly(mount)) throw new Error(`target mount is read-only: ${root}`)
  const dirs: FileHandle[] = []
  try {
    const pin = async (path: string) => { const fd = await open(path, dirFlags); dirs.push(fd); return fd }
    const rootDir = await pin(root)
    const rootStat = await directoryIdentity(rootDir, root, mount.id)
    const live = await Promise.all(['/', '/etc', '/var'].map(path => stat(path, { bigint: true })))
    const rejectLive = (s: BigIntStats) => {
      if (!allowLiveReadOnlyAlias && live.some(l => sameInode(s, l))) throw new Error('--root or its /etc or /var aliases the live system')
    }
    rejectLive(rootStat)
    const subvolumeReadOnly = checkBtrfs && mount.fs === 'btrfs' ? await btrfsPolicy(root, mount.path, readOnly(mount)) : null
    if (write && subvolumeReadOnly) throw new Error(`target Btrfs subvolume is read-only: ${root}`)
    const etc = await pin(`${fdPath(rootDir)}/etc`)
    const varDir = await pin(`${fdPath(rootDir)}/var`)
    const check = async () => {
      const [current, r, e, v, passwd] = await Promise.all([
        offlineMount(root), directoryIdentity(rootDir, root, mount.id),
        directoryIdentity(etc, `${root}/etc`, mount.id), directoryIdentity(varDir, `${root}/var`, mount.id),
        leafStat(`${fdPath(etc)}/passwd`),
      ])
      if (current.id !== mount.id || (write && readOnly(current)) || (allowLiveReadOnlyAlias && !current.options.includes('ro'))) throw new Error('target mount identity or required permissions changed')
      for (const s of [r, e, v]) rejectLive(s)
      if (e.dev !== r.dev || v.dev !== r.dev || !passwd?.isFile() ||
          (checkBtrfs && current.fs === 'btrfs' && [e, v].some(s => s.ino === 256n || s.ino === 2n))) {
        throw new Error('target must have a local ordinary /etc, regular /etc/passwd and ordinary /var directory')
      }
    }
    await check()
    return await use({ root: rootDir, etc, varDir, mountId: mount.id, mountReadOnly: readOnly(mount), subvolumeReadOnly, dev: rootStat.dev, check })
  } finally {
    await Promise.all(dirs.reverse().map(fd => fd.close()))
  }
}
