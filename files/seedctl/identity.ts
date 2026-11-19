/** Arm systemd first boot on one quiescent offline clone, without guest code or disk rekeying. */
import { Buffer } from 'node:buffer'
import { constants, type BigIntStats } from 'node:fs'
import { open, readdir, rmdir, unlink, type FileHandle } from 'node:fs/promises'
import { dirFlags, directoryIdentity, fdMount, fdPath, leafStat, sameInode, sameLeaf, withOfflineRoot } from './offline.ts'
import { mountAt, mounts } from './devices.ts'

const marker = Buffer.from('uninitialized\n')
const machineId = '/etc/machine-id'
const journalPath = '/var/log/journal'
const losses = ['Persistent journals are lost.', 'SSH host keys are removed; fingerprint changes depend on guest regeneration.',
  'Host-secret-encrypted credentials may need reissue.']
const classes = ['dbusMachineId', 'sshHostKeys', 'randomSeed', 'credentialSecret', 'journalEntries'] as const
type Cleanup = typeof classes[number]
type Counts = Record<Cleanup, number>
type Parent = { fd: FileHandle; path: string; before: BigIntStats; parent?: Parent }
type Removal = { parent: Parent; name: string; path: string; kind: Cleanup; before: BigIntStats; dir?: Parent }
export type IdentityReport = {
  version: 1; mode: 'plan' | 'arm'; root: string; mountReadOnly: boolean | null; subvolumeReadOnly: boolean | null;
  machineId: 'would-create' | 'would-write-in-place' | 'armed' | 'unverified';
  found: Counts; removed: Counts; consequences: string[]; status: 'planned' | 'armed' | 'refused' | 'failed';
  error?: { path: string; code?: string; message: string };
}

const counts = () => Object.fromEntries(classes.map(name => [name, 0])) as Counts
const display = (path: string) => path.replace(/(?<=\/)\w{32}(?=\/|$)/g, value => /^[0-9a-f]{32}$/i.test(value) ? '<old-id>' : value)
const childPath = (dir: Parent, name: string) => `${fdPath(dir.fd)}/${name}`
const singleFile = (s: BigIntStats) => s.isFile() && s.nlink === 1n
const fileFlags = constants.O_NOFOLLOW | constants.O_NONBLOCK

/** Validate the entire removal tree before the first write. Never follow a leaf link. */
async function inspect(root: string, write: boolean, visit: (path: string) => void, use: (tree: {
  machine: BigIntStats | null; etc: Parent; removals: Removal[]; mountId: string; mountReadOnly: boolean;
  subvolumeReadOnly: boolean | null; check: (parent: Parent) => Promise<void>;
}) => Promise<void>) {
  await withOfflineRoot(root, write, true, async tree => {
    const onBtrfs = mountAt(await mounts(), root).fs === 'btrfs'
    const dirs: FileHandle[] = []
    const removals: Removal[] = []
    const trusted = (s: BigIntStats, path: string) => {
      if (s.dev !== tree.dev || s.nlink < 1n || (s.mode & 0o022n) !== 0n || (s.uid !== 0n && s.uid !== BigInt(process.geteuid!()))) {
        throw new Error(`unsafe parent directory: ${display(path || '/')}`)
      }
    }
    const boundary = (s: BigIntStats) => onBtrfs && (s.ino === 256n || s.ino === 2n)
    const pin = async (fd: FileHandle, path: string, parent?: Parent) => {
      const before = await directoryIdentity(fd, root + path, tree.mountId)
      if (parent && boundary(before)) throw new Error('nested Btrfs subvolume or snapshot stub')
      trusted(before, path)
      return { fd, path, before, parent }
    }
    const dir = async (parent: Parent, name: string) => {
      const path = `${parent.path}/${name}`
      visit(path)
      const before = await leafStat(childPath(parent, name))
      if (!before) return null
      if (!before.isDirectory()) throw new Error('refusing symlink or non-directory parent')
      if (dirs.length >= 512) throw new Error('identity preflight directory limit exceeded')
      const fd = await open(childPath(parent, name), dirFlags)
      dirs.push(fd)
      const pinned = await pin(fd, path, parent)
      if (!sameLeaf(before, pinned.before)) throw new Error('directory changed during preflight')
      return pinned
    }
    const schedule = (item: Removal) => {
      if (removals.length >= 32_768) throw new Error('identity preflight removal limit exceeded')
      removals.push(item)
    }
    const leaf = async (parent: Parent, name: string, kind: Cleanup) => {
      const path = `${parent.path}/${name}`
      visit(path)
      const before = await leafStat(childPath(parent, name))
      if (!before) return
      if (before.dev !== tree.dev || before.nlink !== 1n || !(before.isFile() || before.isSymbolicLink())) {
        throw new Error('refusing unexpected leaf type, filesystem or hardlink')
      }
      schedule({ parent, name, path, kind, before })
    }
    async function names(parent: Parent, prefix = '') {
      visit(parent.path)
      return (await readdir(fdPath(parent.fd), { encoding: 'buffer' })).flatMap(raw => {
        const name = raw.toString('utf8')
        if (!name.startsWith(prefix)) return []
        if (!Buffer.from(name).equals(raw)) throw new Error('refusing a cleanup name that is not valid UTF-8')
        return [name]
      }).sort()
    }
    async function journal(parent: Parent, depth: number) {
      if (depth > 64) throw new Error('journal cleanup depth limit exceeded')
      for (const name of await names(parent)) {
        const path = `${parent.path}/${name}`
        visit(path)
        const before = await leafStat(childPath(parent, name))
        if (!before) throw new Error('journal entry disappeared during preflight')
        if (before.isDirectory()) {
          const nested = await dir(parent, name)
          if (!nested || !sameLeaf(before, nested.before)) throw new Error('journal directory changed during preflight')
          await journal(nested, depth + 1)
          schedule({ parent, name, path, before, kind: 'journalEntries', dir: nested })
        } else await leaf(parent, name, 'journalEntries')
      }
    }
    try {
      visit('/')
      const rootDir = await pin(tree.root, '')
      visit('/etc')
      const etc = await pin(tree.etc, '/etc', rootDir)
      visit('/var')
      const varDir = await pin(tree.varDir, '/var', rootDir)
      visit(machineId)
      const machine = await leafStat(childPath(etc, 'machine-id'))
      if (machine && (!singleFile(machine) || machine.dev !== tree.dev)) throw new Error('refusing symlink, hardlink or non-regular machine ID')
      const ssh = await dir(etc, 'ssh')
      if (ssh) for (const name of await names(ssh, 'ssh_host_')) await leaf(ssh, name, 'sshHostKeys')
      const lib = await dir(varDir, 'lib')
      if (lib) {
        const dbus = await dir(lib, 'dbus')
        if (dbus) await leaf(dbus, 'machine-id', 'dbusMachineId')
        const systemd = await dir(lib, 'systemd')
        if (systemd) for (const [name, kind] of [['random-seed', 'randomSeed'], ['credential.secret', 'credentialSecret']] as const) await leaf(systemd, name, kind)
      }
      const log = await dir(varDir, 'log')
      if (log) {
        const journalDir = await dir(log, 'journal')
        if (journalDir) await journal(journalDir, 0)
      }
      const check = async (parent: Parent) => {
        await tree.check()
        for (let p: Parent | undefined = parent; p; p = p.parent) {
          const current = await directoryIdentity(p.fd, root + p.path, tree.mountId)
          trusted(current, p.path)
          if (!sameInode(p.before, current) || p.before.nlink !== current.nlink || p.before.mode !== current.mode || p.before.uid !== current.uid) {
            throw new Error('cleanup parent changed after preflight')
          }
        }
      }
      await check(etc)
      await use({ machine, etc, removals, check, mountId: tree.mountId, mountReadOnly: tree.mountReadOnly, subvolumeReadOnly: tree.subvolumeReadOnly })
    } finally { await Promise.all(dirs.reverse().map(fd => fd.close())) }
  })
}

async function checkMachine(fd: FileHandle, leaf: string, mountId: string, expected?: BigIntStats) {
  const [pinned, named, id] = await Promise.all([fd.stat({ bigint: true }), leafStat(leaf), fdMount(fd)])
  if (!named || !singleFile(pinned) || !sameLeaf(pinned, named) || id !== mountId || (expected && !sameLeaf(expected, pinned))) {
    throw new Error('machine ID changed or is not a local regular single-link file')
  }
  return pinned
}

async function verifyMarker(fd: FileHandle) {
  const out = Buffer.alloc(marker.length + 1)
  const { bytesRead } = await fd.read(out, 0, out.length, 0)
  if (bytesRead !== marker.length || !out.subarray(0, bytesRead).equals(marker)) throw new Error('machine ID marker readback did not match')
}

/** Re-inspect the complete fixed policy; a marker alone is not proof of cleanup. */
export async function verifyIdentity(root: string): Promise<void> {
  let path = '/'
  try {
    await inspect(root, false, p => { path = p }, async ({ machine, removals, etc, mountId, check }) => {
      if (removals.length) { path = removals[0].path; throw new Error('stale identity data remains') }
      path = machineId
      if (!machine) throw new Error('missing machine ID marker')
      const leaf = childPath(etc, 'machine-id')
      await check(etc)
      const fd = await open(leaf, constants.O_RDONLY | fileFlags)
      try { await checkMachine(fd, leaf, mountId, machine); await verifyMarker(fd) }
      finally { await fd.close() }
    })
  } catch (error) {
    const e = error as NodeJS.ErrnoException
    throw new Error(`identity verification at ${JSON.stringify(display(path))}: ${e.code ?? e.message}`, { cause: error })
  }
}

/** Plan without writes, or remove preflighted leaves then write the marker via a pinned fd. */
export async function identity(mode: 'plan' | 'arm', root: string): Promise<IdentityReport> {
  let path = '/', applying = false
  const report: IdentityReport = { version: 1, mode, root, mountReadOnly: null, subvolumeReadOnly: null,
    machineId: 'unverified', found: counts(), removed: counts(), consequences: losses, status: 'refused' }
  try {
    await inspect(root, mode === 'arm', p => { path = p }, async ({ machine, removals, etc, check, mountId, mountReadOnly, subvolumeReadOnly }) => {
      Object.assign(report, { mountReadOnly, subvolumeReadOnly })
      for (const item of removals) report.found[item.kind]++
      report.machineId = machine ? 'would-write-in-place' : 'would-create'
      if (mode === 'plan') { report.status = 'planned'; return }
      applying = true
      for (const item of removals) {
        path = item.path
        await check(item.dir ?? item.parent)
        const leaf = childPath(item.parent, item.name)
        const current = await leafStat(leaf)
        if (!current || !sameLeaf(item.dir?.before ?? item.before, current)) throw new Error('cleanup leaf changed after preflight')
        if (item.dir) await rmdir(leaf)
        else await unlink(leaf)
        report.removed[item.kind]++
        const after = await item.parent.fd.stat({ bigint: true })
        if (after.mode !== item.parent.before.mode || after.uid !== item.parent.before.uid ||
            (!item.dir && after.nlink !== item.parent.before.nlink)) throw new Error('cleanup parent metadata changed')
        item.parent.before = after
      }
      path = machineId
      report.machineId = 'unverified'
      await check(etc)
      const leaf = childPath(etc, 'machine-id')
      // Open existing files without O_TRUNC; if absent, only O_EXCL may create the name.
      const fd = await open(leaf, constants.O_RDWR | fileFlags | (machine ? 0 : constants.O_CREAT | constants.O_EXCL), 0o644)
      try {
        await check(etc)
        const pinned = await checkMachine(fd, leaf, mountId, machine ?? undefined)
        await fd.truncate(0)
        if ((await fd.write(marker, 0, marker.length, 0)).bytesWritten !== marker.length) throw new Error('short machine ID marker write')
        const modeBits = pinned.mode & 0o7777n
        if (((await fd.stat({ bigint: true })).mode & 0o7777n) !== modeBits) await fd.chmod(Number(modeBits))
        await fd.sync()
        const after = await checkMachine(fd, leaf, mountId)
        if (!sameInode(pinned, after) || pinned.uid !== after.uid || pinned.gid !== after.gid || pinned.mode !== after.mode) {
          throw new Error('machine ID inode, owner or mode changed')
        }
        await verifyMarker(fd)
      } finally { await fd.close() }
    })
    if (mode === 'arm') {
      await verifyIdentity(root)
      report.machineId = 'armed'
      report.status = 'armed'
    }
  } catch (error) {
    const e = error as NodeJS.ErrnoException
    report.status = applying ? 'failed' : 'refused'
    report.error = { path: display(path), code: e.code, message: e.code ? `offline identity operation failed: ${e.code}` : e.message }
  }
  return report
}

/** Format bounded counts without reporting machine IDs or key material. */
export function formatIdentity(report: IdentityReport): string {
  return [
    `Identity ${report.mode}: ${report.status} for ${JSON.stringify(report.root)}`,
    ...(report.mountReadOnly || report.subvolumeReadOnly ? ['Target is read-only; arm needs a writable clone.'] : []),
    `Machine ID: ${report.machineId}`,
    ...classes.map(name => `${name}: ${report.found[name]} found, ${report.removed[name]} removed`),
    ...report.consequences,
    'Accounts, hostname, basic settings, boot policy and block IDs are unchanged.',
    ...(report.error ? [`Stopped at ${JSON.stringify(report.error.path)}: ${report.error.message}`] : []),
    ...(report.status === 'failed' ? ['Work may be partial; earlier changes were not rolled back.'] : []),
  ].join('\n')
}
