/** Private namespace access. Managed mounts never outlive the foreground worker. */
import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { mkdtemp, mkdir, open, rmdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { seedCompression } from './compression.ts'
import { command, mounts, type Arch, type Mount } from './devices.ts'
import { idleDisk, observeDisk, sameAttachment, seedParts, type Block, type Disk } from './disk.ts'
import { heldCommand } from './offline.ts'
import { canonicalData, hash, rootRequired, sameData, trustedDirectory } from './plan-store.ts'
import { mountedPart } from './target-status.ts'

export type ManagedRequest = { action: 'inspect'; disk: string; store?: string; json?: boolean } |
  { action: 'provision' | 'layout'; id: string; confirm: string; store: string; json?: boolean; until?: import('./provision.ts').Until }

export async function runManaged(request: ManagedRequest): Promise<void> {
  rootRequired()
  const ns = String((await stat('/proc/self/ns/mnt')).ino)
  const worker = fileURLToPath(new URL('./managed-worker.ts', import.meta.url))
  const child = spawn('unshare', ['--mount', '--propagation', 'private', '--', process.execPath, worker, ns, JSON.stringify(request)],
    { stdio: 'inherit', detached: true })
  const interrupt = () => child.kill('SIGINT'), term = () => child.kill('SIGTERM'), hup = () => child.kill('SIGHUP')
  process.on('SIGINT', interrupt); process.on('SIGTERM', term); process.on('SIGHUP', hup)
  try {
    const outcome = await new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve, reject) => {
      child.once('error', reject); child.once('exit', (code, signal) => resolve({ code, signal }))
    })
    if (outcome.code !== 0) process.exitCode = outcome.code ?? (outcome.signal === 'SIGINT' ? 130 : 1)
  } finally { process.off('SIGINT', interrupt); process.off('SIGTERM', term); process.off('SIGHUP', hup) }
}

export async function withDiskLock<T>(disk: Disk, use: () => Promise<T>): Promise<T> {
  const path = '/run/seedctl-locks'
  await trustedDirectory(path, true)
  const fd = await open(join(path, `${hash(canonicalData(disk.identity.medium))}.lock`), constants.O_RDWR | constants.O_CREAT | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600)
  try {
    const s = await fd.stat()
    if (!s.isFile() || s.uid !== 0 || s.nlink !== 1 || (s.mode & 0o022) !== 0) throw new Error('untrusted host disk lock')
    await heldCommand(fd, 'flock', ['-n', '-x', '3']).catch(() => { throw new Error('could not acquire exclusive seedctl disk lock (busy)') })
    await rebindDisk(disk)
    return await use()
  } finally { await fd.close() }
}

export async function rebindDisk(disk: Disk): Promise<void> {
  const now = await observeDisk(disk.whole.name)
  if (!sameAttachment(now, disk) || !sameData(now.identity, disk.identity)) throw new Error(`disk attachment or identity changed: ${disk.whole.name}`)
}

export type View = { path: string; mount: Mount; release: () => Promise<void> }
export type Access = { acquire: (part: Block, fs: 'btrfs' | 'vfat', options: string, bind?: Mount) => Promise<View>; check: () => void }
export async function assertPrivateNamespace(outside: string): Promise<void> {
  rootRequired()
  if (!/^\d+$/.test(outside) || outside === String((await stat('/proc/self/ns/mnt')).ino) ||
      (await command('findmnt', ['-n', '-o', 'PROPAGATION', '--mountpoint', '/'])) !== 'private') {
    throw new Error('managed mounts require a new private mount namespace')
  }
}
export async function withAccess<T>(outside: string, use: (a: Access) => Promise<T>): Promise<T> {
  await assertPrivateNamespace(outside)
  let interrupted: string | null = null
  const stop = (s: NodeJS.Signals) => { interrupted = s }
  process.on('SIGINT', stop); process.on('SIGTERM', stop); process.on('SIGHUP', stop)
  const base = await mkdtemp('/run/seedctl-mount-').catch(e => {
    process.off('SIGINT', stop); process.off('SIGTERM', stop); process.off('SIGHUP', stop)
    throw e
  })
  const cleanups: (() => Promise<void>)[] = []
  let sequence = 0
  const check = () => { if (interrupted) throw new Error(`interrupted by ${interrupted}`) }
  let result!: T, failure: unknown
  try {
    result = await use({ check, async acquire(part, fs, options, bind) {
      check()
      const path = join(base, `view-${++sequence}`)
      await mkdir(path, { mode: 0o700 })
      let owned: string | undefined, released = false
      const release = async () => {
        if (released) return
        const table = await mounts(), views = table.filter(m => m.path === path)
        if (views.length) {
          if (views.length !== 1 || owned !== views[0].id || table.some(m => m.path.startsWith(`${path}/`))) {
            throw new Error(`residual use at ${path}: refuse to unmount an unknown or stacked view`)
          }
          await command('umount', ['--', path])
          if ((await mounts()).some(m => m.path === path)) throw new Error(`residual mount at ${path}`)
        }
        await rmdir(path)
        released = true
      }
      cleanups.push(release) // Register before mounting, including a native command that reports failure after mounting.
      try {
        if (bind) await command('mount', ['--bind', '--', bind.path, path])
        else await command('mount', ['--internal-only', '-t', fs, '-o', options, '--', part.name, path])
      } finally {
        const views = (await mounts()).filter(m => m.path === path)
        if (views.length === 1 && views[0].fs === fs && views[0].root === '/' &&
            (fs === 'vfat' ? views[0].dev === part['maj:min'] : views[0].source === part.name)) owned = views[0].id
      }
      if (bind) await command('mount', ['--internal-only', '-o', 'remount,bind,ro,nodev,nosuid,noexec,noatime', '--', path])
      check()
      const view = await mountedPart(path, part, fs)
      const ro = bind || options.split(',').includes('ro')
      if (view.id !== owned || !view.options.includes(ro ? 'ro' : 'rw') || (!ro && !view.superOptions.includes('rw')) ||
          (options.includes('nologreplay') && (!view.superOptions.includes('ro') || !view.superOptions.some(o => /^nologreplay$|^rescue=.*\bnologreplay\b/.test(o))))) {
        throw new Error(`kernel did not mount ${part.name} with the required access/log-replay options`)
      }
      return { path, mount: view, release }
    } })
    check()
  } catch (e) { failure = e }
  const errors: string[] = []
  for (const release of cleanups.reverse()) try { await release() } catch (e) { errors.push((e as Error).message) }
  try { await rmdir(base) } catch (e) { errors.push((e as Error).message) }
  process.off('SIGINT', stop); process.off('SIGTERM', stop); process.off('SIGHUP', stop)
  if (errors.length) throw new Error(`${failure ? `${(failure as Error).message}; ` : 'operation ran but no clean success can be reported; '}mount cleanup/residual use: ${errors.join('; ')}`)
  if (failure) throw failure
  return result
}

export async function requirePristineLog(root: Block): Promise<void> {
  const superblocks = await command('btrfs', ['inspect-internal', 'dump-super', '-a', root.name])
  const roots = [...superblocks.matchAll(/^log_root\s+(\d+)$/gm)]
  if (!roots.length || roots.some(m => m[1] !== '0')) throw new Error('possible Btrfs log replay; inspect/cleanly unmount the destination before reviewing another plan')
}

export async function managedIdle(disk: Disk): Promise<void> {
  await rebindDisk(disk)
  await idleDisk(disk, [], true)
  // Btrfs registers mounted backing devices globally, including in other namespaces.
  for (const p of disk.identity.partitions.filter(p => p.fs === 'btrfs' && p.uuid)) {
    if (await stat(`/sys/fs/btrfs/${p.uuid}`).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'ENOENT') throw e; return null })) {
      throw new Error(`${disk.whole.name} is busy: Btrfs is already active`)
    }
  }
}

export async function acquireTarget(a: Access, disk: Disk, arch: Arch, writable: boolean): Promise<{ top: View; esp: View }> {
  const parts = seedParts(disk, arch)
  await managedIdle(disk)
  if (writable) await requirePristineLog(parts.root)
  await rebindDisk(disk)
  const top = await a.acquire(parts.root, 'btrfs', `${writable ? `rw,compress=${seedCompression}` : 'ro,rescue=nologreplay'},subvolid=5,noatime,nodev,nosuid,noexec`)
  await rebindDisk(disk)
  const esp = await a.acquire(parts.esp, 'vfat', `${writable ? 'rw' : 'ro'},umask=0077,noatime,nodev,nosuid,noexec`)
  await rebindDisk(disk)
  await idleDisk(disk, [top.mount, esp.mount], true)
  return { top, esp }
}
