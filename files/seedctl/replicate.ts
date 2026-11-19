/** Checked replication of one trusted local Btrfs snapshot to a mounted filesystem. */
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { mkdir, open, realpath, rename, type FileHandle } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { btrfsSegment, childExit, filesystem, sourceSnapshot, transfer, type Filesystem, type Snapshot, type StreamIdentity } from './btrfs.ts'
import { below, command, commandEnv, mountAt, mounts, rejectDescendants, type Mount } from './devices.ts'
import { dirFlags, directoryIdentity, fdMount, fdPath, leafStat } from './offline.ts'

type Transport = { mode: 'full' } | { mode: 'incremental'; parent: string; receivedParent: string }
export type ReplicateOptions = Transport & { source: string; top: string; into: string; compress: string }
type Target = { top: string; fs: Filesystem; mount: Mount; compression: string | null }
type Directory = { path: string; dev: string; inode: string; mode: string; uid: string }
export type ReplicationPlan = {
  version: 1; kind: 'replication-plan'; mode: Transport['mode']; source: Snapshot; target: Target;
  parent: Snapshot | null; receivedParent: Snapshot | null; into: string; destination: string;
  directories: Directory[]; transport: { protocol: 2; encoding: 'plain'; bytes: null; requireCompression: string };
}
export type ReplicationReceipt = {
  version: 1; kind: 'replication-receipt'; plan: ReplicationPlan; received: Snapshot;
  transport: { protocol: 2; encoding: 'plain'; bytes: number; streamIdentity: StreamIdentity }; verifiedAt: string;
}

const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const overlaps = (a: string, b: string) => a === b || below(a, b) || below(b, a)
const sync = (path: string) => command('sync', ['-f', '--', path])

/** The receiver mount policy is a commitment to configured compression, not to per-file ratios. */
export function requireCompression(mount: Mount, required: string): string | null {
  const valid = /^(?:lzo|(?:zstd|zlib)(?::-?[1-9][0-9]?)?)$/
  if (!['any', 'none'].includes(required) && !valid.test(required)) throw new Error('--compress must be any, none, lzo, zlib[:N], or zstd[:N]')
  const found = mount.superOptions.filter(o => /^compress(?:-force)?=/.test(o)).map(o => o.slice(o.indexOf('=') + 1))
  if (found.length > 1) throw new Error('ambiguous Btrfs receiver compression options')
  const effective = found[0] && valid.test(found[0]) ? found[0] : null
  if (required !== 'none' && (required === 'any' ? !effective : effective !== required)) {
    throw new Error(`receiver compression policy is ${effective ?? 'not configured'}; required ${required} (use --compress none only to waive)`)
  }
  return effective
}

function checkOptions(opts: ReplicateOptions) {
  const names = opts.into.split('/')
  if (names.some(s => !btrfsSegment.test(s))) throw new Error('--into must be a safe relative ordinary directory below --top (no empty, dot or parent components)')
  const paths = [opts.source, opts.top, ...(opts.mode === 'incremental' ? [opts.parent, opts.receivedParent] : [])]
  if (paths.some(p => !isAbsolute(p) || resolve(p) !== p || p === '/')) throw new Error('source, top and parents must use canonical absolute paths other than /')
  if (overlaps(opts.source, opts.top) || (opts.mode === 'incremental' && overlaps(opts.parent, opts.top))) throw new Error('sender paths and target top must not overlap')
  if (opts.mode === 'incremental' && !below(opts.receivedParent, opts.top)) throw new Error('--received-parent must be below --top')
  return names
}

async function targetTop(top: string, required: string): Promise<Target> {
  const table = await mounts(), mount = mountAt(table, top)
  rejectDescendants(table, top)
  if (top === '/' || mount.path !== top || mount.root !== '/' || mount.fs !== 'btrfs' ||
      !mount.options.includes('rw') || !mount.superOptions.includes('rw') || !mount.superOptions.includes('subvolid=5') ||
      await realpath(top) !== top || await command('btrfs', ['inspect-internal', 'rootid', top]) !== '5') {
    throw new Error('--top must be an exact writable Btrfs subvolid=5 mount')
  }
  return { top, mount, fs: await filesystem(mount), compression: requireCompression(mount, required) }
}

/** Acquire an inode-scoped Linux advisory lock. The child inherits the same open file description. */
export async function withReplicationLock<T>(top: string, operation: (lock: FileHandle) => Promise<T>): Promise<T> {
  const lock = await open(top, dirFlags)
  try {
    const id = await fdMount(lock)
    const check = async () => {
      if (mountAt(await mounts(), top).id !== id) throw new Error('target mount changed while acquiring the lock')
      await directoryIdentity(lock, top, id)
    }
    await check()
    const child = spawn('flock', ['--exclusive', '--nonblock', '3'], { env: commandEnv, stdio: ['ignore', 'ignore', 'inherit', lock.fd] })
    try { await childExit(child, 'flock') }
    catch (error) { throw new Error(`could not acquire exclusive seedctl target lock: ${(error as Error).message}`, { cause: error }) }
    await check()
    return await operation(lock)
  } finally { await lock.close() }
}

/** Every directory component must be ordinary, local and not writable by an untrusted user. */
async function directories(top: string, names: string[], allowMissingFinal = false): Promise<Directory[]> {
  const topStat = await leafStat(top)
  const trusted = (s: NonNullable<typeof topStat>) => (s.mode & 0o022n) === 0n && (s.uid === 0n || s.uid === BigInt(process.geteuid!()))
  if (!topStat?.isDirectory() || !trusted(topStat)) throw new Error(`unsafe target top directory: ${top}`)
  const out: Directory[] = []
  let path = top
  for (let i = 0; i < names.length; i++) {
    path = join(path, names[i])
    const st = await leafStat(path)
    if (!st && i === names.length - 1 && allowMissingFinal) break
    if (!st?.isDirectory() || st.ino === 256n || st.ino === 2n || st.dev !== topStat.dev ||
        !trusted(st)) {
      throw new Error(`expected a safe ordinary target directory (not a symlink, mount or subvolume): ${path}`)
    }
    out.push({ path, dev: String(st.dev), inode: String(st.ino), mode: String(st.mode), uid: String(st.uid) })
  }
  return out
}

/** A received UUID, not pathname or local parent UUID, binds the delta. */
export function checkReceive(source: Snapshot, received: Snapshot, expectedTransid?: string | null): void {
  if (!received.readOnly || received.receivedUuid !== source.sendUuid) {
    throw new Error(`expected a RO receive of stream UUID ${source.sendUuid}: ${received.path}`)
  }
  if (expectedTransid && received.sendTransid && expectedTransid !== received.sendTransid) {
    throw new Error(`send transaction differs for matching received UUID: ${received.path}`)
  }
}

/** Recognize one matching object across the entire target (native lookup is filesystem-wide). */
export function checkUniqueParent(list: string, senderUuid: string, parentId: number): void {
  const matches = list ? list.split('\n').flatMap(row => {
    const entry = /^ID\s+(\d+)\s+gen\s+\d+\s+top level\s+\d+\s+received_uuid\s+([\da-f-]+)\s+uuid\s+([\da-f-]+)\s+path /i.exec(row)
    if (!entry) throw new Error('could not check filesystem-wide received-parent uniqueness')
    return entry.slice(2).map(s => s.toLowerCase()).includes(senderUuid) ? [Number(entry[1])] : []
  }) : []
  if (matches.length !== 1 || matches[0] !== parentId) throw new Error('ambiguous or missing matching received parent on the target filesystem')
}

/** Observe both filesystems and bind the exact objects; never send or write during preview. */
export async function inspectReplication(opts: ReplicateOptions, allowMissingInto = false): Promise<ReplicationPlan> {
  const names = checkOptions(opts)
  const [target, source] = await Promise.all([targetTop(opts.top, opts.compress), sourceSnapshot(opts.source)])
  if (source.fs.uuid === target.fs.uuid || source.fs.dev === target.fs.dev) throw new Error('source and target must be distinct single-device Btrfs filesystems')
  const into = join(target.top, ...names), destination = join(into, source.name)
  const dirs = await directories(target.top, names, allowMissingInto)
  if (await leafStat(destination)) throw new Error(`receive destination already exists: ${destination}`)
  let parent: Snapshot | null = null, receivedParent: Snapshot | null = null
  if (opts.mode === 'incremental') {
    const relative = opts.receivedParent.slice(target.top.length + 1).split('/')
    if (relative.some(n => !btrfsSegment.test(n))) throw new Error('--received-parent must use safe components below --top')
    await directories(target.top, relative.slice(0, -1))
    ;[parent, receivedParent] = await Promise.all([sourceSnapshot(opts.parent), sourceSnapshot(opts.receivedParent)])
    if (!equal(parent.fs, source.fs) || parent.uuid === source.uuid || parent.sendUuid === source.sendUuid || overlaps(parent.path, source.path)) {
      throw new Error('incremental source and parent must be distinct RO snapshots on the same sender filesystem')
    }
    if (!equal(receivedParent.fs, target.fs) || receivedParent.mount.id !== target.mount.id) throw new Error('received parent is not on the target mount')
    // For an unchanged native snapshot, its creation transaction is the send
    // transaction. A re-send keeps the upstream UUID but emits a local ctransid;
    // check that transaction against the receiver's actual stream below.
    checkReceive(parent, receivedParent, !parent.receivedUuid && parent.creationTransid === parent.generation ? parent.creationTransid : null)
    checkUniqueParent(await command('btrfs', ['subvolume', 'list', '-u', '-R', target.top]), parent.sendUuid, receivedParent.id)
  }
  return { version: 1, kind: 'replication-plan', mode: opts.mode, source, target, parent, receivedParent, into, destination,
    directories: dirs, transport: { protocol: 2, encoding: 'plain', bytes: null, requireCompression: opts.compress } }
}

async function recheckTarget(plan: ReplicationPlan) {
  const now = await targetTop(plan.target.top, plan.transport.requireCompression)
  if (!equal(plan.target, now)) throw new Error('reviewed target filesystem, mount identity or compression changed')
  const dirs = await directories(now.top, plan.into.slice(now.top.length + 1).split('/'))
  if (!equal(plan.directories, dirs)) throw new Error('reviewed destination directory changed')
}

/** Execute under the caller's target lock; no private attempt records for composite provision. */
export async function executeReplication(opts: ReplicateOptions, plan: ReplicationPlan, lock: FileHandle): Promise<ReplicationReceipt> {
  const checked = await inspectReplication(opts)
  if (!equal(plan, checked)) throw new Error('reviewed replication filesystem, snapshot, parent or destination changed')
  await recheckTarget(plan)
  await directoryIdentity(lock, plan.target.top, plan.target.mount.id)
  const { bytes, streamIdentity } = await transfer(plan.source.path, plan.target.top, plan.into, plan.parent?.path, lock.fd)
  await recheckTarget(plan)
  await sync(plan.target.top)
  await recheckTarget(plan)
  const [source, received] = await Promise.all([sourceSnapshot(plan.source.path), sourceSnapshot(plan.destination)])
  if (!equal(source, plan.source)) throw new Error('source snapshot or filesystem changed during transfer')
  if (!equal(received.fs, plan.target.fs) || received.mount.id !== plan.target.mount.id || received.name !== plan.source.name) {
    throw new Error('received snapshot is not the reviewed output on the destination filesystem')
  }
  if (streamIdentity.name !== source.name || streamIdentity.uuid !== source.sendUuid) throw new Error('native stream identity did not match the reviewed source')
  checkReceive(source, received, streamIdentity.transid)
  if (plan.parent && plan.receivedParent) {
    const [sender, receiver] = await Promise.all([sourceSnapshot(plan.parent.path), sourceSnapshot(plan.receivedParent.path)])
    if (!equal(sender, plan.parent) || !equal(receiver, plan.receivedParent)) throw new Error('incremental parent changed during transfer')
    if (streamIdentity.parent?.uuid !== sender.sendUuid) throw new Error('native stream parent did not match the reviewed parent')
    checkReceive(sender, receiver, streamIdentity.parent.transid)
    checkUniqueParent(await command('btrfs', ['subvolume', 'list', '-u', '-R', plan.target.top]), sender.sendUuid, receiver.id)
  }
  return { version: 1, kind: 'replication-receipt', plan, received, transport: { protocol: 2, encoding: 'plain', bytes, streamIdentity }, verifiedAt: new Date().toISOString() }
}

async function record(path: string, value: unknown) {
  const fd = await open(path, constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW | constants.O_WRONLY, 0o600)
  try { await fd.writeFile(`${JSON.stringify(value, null, 2)}\n`); await fd.sync() }
  finally { await fd.close() }
}

/** Standalone writer retains a durable pre-send attempt and failure or verified receipt. */
export async function replicate(opts: ReplicateOptions): Promise<ReplicationReceipt & { attempt: string; receiptPath: string }> {
  if (process.geteuid?.() !== 0) throw new Error('replicate apply requires root; use --dry-run to inspect')
  const plan = await inspectReplication(opts)
  return withReplicationLock(opts.top, async lock => {
    await recheckTarget(plan)
    if (!equal(plan, await inspectReplication(opts))) throw new Error('reviewed replication input changed before claim')
    const attempt = randomUUID()
    const components = ['.seedctl', 'replicate', attempt]
    for (let i = 0; i < components.length; i++) {
      const path = join(opts.top, ...components.slice(0, i + 1))
      try { await mkdir(path, { mode: 0o700 }) }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || i === components.length - 1) throw error }
      const st = await leafStat(path)
      if (!st?.isDirectory() || st.uid !== 0n || (st.mode & 0o077n) !== 0n) throw new Error(`untrusted replication state directory: ${path}`)
      await directories(opts.top, components.slice(0, i + 1))
    }
    const state = join(opts.top, ...components)
    const fd = await open(state, dirFlags)
    const checkState = async () => {
      await recheckTarget(plan)
      await directories(opts.top, components)
      await directoryIdentity(fd, state, plan.target.mount.id)
    }
    let phase = 'record attempt'
    try {
      await checkState()
      await record(`${fdPath(fd)}/intent.json`, { attempt, startedAt: new Date().toISOString(), plan })
      await sync(opts.top)
      phase = 'receive and validate'
      const verified = await executeReplication(opts, plan, lock)
      phase = 'publish verified receipt'
      const result = { ...verified, attempt, receiptPath: join(state, 'receipt.json') }
      await checkState()
      const staging = `${fdPath(fd)}/.receipt.tmp`
      await record(staging, result)
      await rename(staging, `${fdPath(fd)}/receipt.json`)
      await sync(opts.top)
      return result
    } catch (error) {
      const cause = (error as Error).message
      let failure = ''
      try {
        await checkState()
        await record(`${fdPath(fd)}/failure.json`, { attempt, phase, error: cause, at: new Date().toISOString() })
        await sync(opts.top)
      } catch (e) { failure = ` Could not record failure: ${(e as Error).message}.` }
      throw new Error(`replication failed during ${phase}: ${cause}. Inspect ${state} and ${plan.destination}; no cleanup or retry performed.${failure}`, { cause: error })
    } finally { await fd.close() }
  })
}
