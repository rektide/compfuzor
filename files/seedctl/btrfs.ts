/** Local Btrfs observations and native proto-2 transfer; no installer policy. */
import { Buffer } from 'node:buffer'
import { spawn, type ChildProcess } from 'node:child_process'
import { lstat, readFile, readdir, realpath, stat } from 'node:fs/promises'
import { dirname, isAbsolute } from 'node:path'
import { createInterface } from 'node:readline'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { command, commandEnv, guid, mountAt, mounts, rejectDescendants, type Mount } from './devices.ts'

export const btrfsSegment: RegExp = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,254}$/
export type Subvolume = {
  name: string; id: number; uuid: string; parentUuid: string | null; receivedUuid: string | null;
  sendUuid: string; readOnly: boolean;
}
export type Snapshot = Subvolume & {
  path: string; fs: Filesystem; mount: Mount; generation: string | null; creationTransid: string | null;
  sendTransid: string | null; receiveTransid: string | null;
}
export type Filesystem = { uuid: string; device: string; dev: string; diskSeq: string | null }
export type StreamIdentity = { name: string; uuid: string; transid: string; parent: { uuid: string; transid: string } | null }

/** Parse stable C-locale fields; a previous receive retains its upstream stream identity. */
function parseDetails(text: string, readOnly: boolean, allowOtherNames = false) {
  const fields = new Map(text.split('\n').slice(1).filter(l => l.includes(':')).map(line => {
    const k = line.indexOf(':')
    return [line.slice(0, k).trim(), line.slice(k + 1).trim()]
  }))
  const uuid = fields.get('UUID')?.toLowerCase(), name = fields.get('Name'), id = Number(fields.get('Subvolume ID'))
  const parent = fields.get('Parent UUID')?.toLowerCase(), received = fields.get('Received UUID')?.toLowerCase()
  if (!uuid || !guid.test(uuid) || !name || (!allowOtherNames && !btrfsSegment.test(name)) || !Number.isSafeInteger(id) || id < 256 ||
      (!parent || (parent !== '-' && !guid.test(parent))) || (!received || (received !== '-' && !guid.test(received)))) {
    throw new Error('could not identify a regular Btrfs subvolume and its stream UUID')
  }
  function transid(key: string) {
    const value = fields.get(key)
    if (value === undefined || value === '-' || value === '0') return null
    if (!/^[1-9]\d*$/.test(value)) throw new Error(`invalid Btrfs ${key}`)
    return value // kernel transids are u64; keep their exact decimals.
  }
  const volume: Subvolume = { name, id, uuid, parentUuid: parent === '-' ? null : parent, receivedUuid: received === '-' ? null : received,
    sendUuid: received === '-' ? uuid : received, readOnly }
  return { volume, generation: transid('Generation'), creationTransid: transid('Gen at creation'),
    sendTransid: transid('Send transid'), receiveTransid: transid('Receive transid') }
}

/** Preserve the existing install receipt shape separately from richer transport facts. */
export function parseSubvolume(text: string, readOnly: boolean, allowOtherNames = false): Subvolume {
  return parseDetails(text, readOnly, allowOtherNames).volume
}

async function details(path: string) {
  const st = await lstat(path, { bigint: true })
  if (!st.isDirectory() || st.ino !== 256n) throw new Error(`not a Btrfs subvolume root: ${path}`)
  const [show, ro] = await Promise.all([
    command('btrfs', ['subvolume', 'show', path]), command('btrfs', ['property', 'get', '-ts', path, 'ro']),
  ])
  if (ro !== 'ro=true' && ro !== 'ro=false') throw new Error(`cannot establish read-only state: ${path}`)
  return parseDetails(show, ro === 'ro=true')
}

/** Inspect an identified Btrfs subvolume root, including writable candidates. */
export async function subvolume(path: string): Promise<Subvolume> {
  return (await details(path)).volume
}

export type LocalVolume = Subvolume & { generation: string | null; creationTransid: string | null }

export async function localVolume(path: string): Promise<LocalVolume> {
  const { volume, generation, creationTransid } = await details(path)
  return { ...volume, generation, creationTransid }
}

/** Bind mounted Btrfs UUID to a single kernel device and its attachment, not just a pathname. */
export async function filesystem(mount: Mount): Promise<Filesystem> {
  if (mount.fs !== 'btrfs' || !mount.source.startsWith('/dev/')) throw new Error(`not a local Btrfs mount: ${mount.path}`)
  const show = await command('btrfs', ['filesystem', 'show', '--mounted', '--raw', mount.path])
  const uuid = /^Label: .*\buuid:\s*([\da-f-]+)$/mi.exec(show)?.[1].toLowerCase()
  const paths = [...show.matchAll(/^\s*devid\s+\d+\s+size\s+\d+\s+used\s+\d+\s+path (\/dev\/[^\n]+)$/gm)]
  if (!uuid || !guid.test(uuid) || !/^\s*Total devices 1\b/m.test(show) || paths.length !== 1) {
    throw new Error(`expected a mounted single-device Btrfs filesystem: ${mount.path}`)
  }
  const directory = `/sys/fs/btrfs/${uuid}/devices`
  const devices = await readdir(directory)
  if (devices.length !== 1) throw new Error(`not a single-device Btrfs filesystem: ${mount.path}`)
  const [device, source, kernel] = await Promise.all([realpath(paths[0][1]), realpath(mount.source), realpath(`${directory}/${devices[0]}`)])
  const [listed, mounted, dev] = await Promise.all([stat(device, { bigint: true }), stat(source, { bigint: true }), readFile(`${kernel}/dev`, 'utf8').then(s => s.trim())])
  if (!listed.isBlockDevice() || !mounted.isBlockDevice() || listed.rdev !== mounted.rdev ||
      !/^\d+:\d+$/.test(dev) || await realpath(`/sys/dev/block/${dev}`) !== kernel ||
      (await stat(`/dev/block/${dev}`, { bigint: true })).rdev !== listed.rdev) throw new Error(`mount source and kernel Btrfs device differ: ${mount.path}`)
  const absent = (error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; return null }
  const diskSeq = (await readFile(`${kernel}/diskseq`, 'utf8').catch(absent) ??
    await readFile(`${dirname(kernel)}/diskseq`, 'utf8').catch(absent))?.trim() ?? null
  return { uuid, device, dev, diskSeq }
}

/** Inspect only an immutable snapshot or retained receive, with no nested mounts/subvolumes. */
export async function sourceSnapshot(path: string): Promise<Snapshot> {
  if (!isAbsolute(path) || path === '/') throw new Error(`snapshot needs an absolute path other than /: ${path}`)
  // A floating name may be a symlink, such as var/builds/<flavor>/g1-ro. What is verified and
  // recorded is the resolved subvolume: a plan pins its identity and apply re-checks it, so a
  // name that moved between review and application is caught, not silently followed.
  const real = await realpath(path)
  if (real === '/') throw new Error(`snapshot needs an absolute path other than /: ${path}`)
  const table = await mounts()
  const mount = mountAt(table, real)
  rejectDescendants(table, real)
  if (mount.fs !== 'btrfs') throw new Error(`snapshot is not on Btrfs: ${path}`)
  const { volume, ...transids } = await details(real)
  if (!volume.readOnly || (!volume.parentUuid && !volume.receivedUuid)) {
    throw new Error(`source must be an immutable RO Btrfs snapshot or retained RO receive: ${path}`)
  }
  if (await command('btrfs', ['subvolume', 'list', '-o', real])) throw new Error(`snapshot contains nested subvolumes: ${path}`)
  return { path: real, fs: await filesystem(mount), mount, ...volume, ...transids }
}

/** Check the short stream header while forwarding all bytes with backpressure. */
export function proto2Counter(): { stream: Transform; bytes: () => number } {
  const magic = Buffer.from('btrfs-stream\0')
  const headerSize = magic.length + 4
  let header = Buffer.alloc(0), bytes = 0
  const stream = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      bytes += chunk.length
      if (header.length < headerSize) {
        const missing = headerSize - header.length
        header = Buffer.concat([header, chunk.subarray(0, missing)])
        if (header.length < headerSize) return done()
        if (!header.subarray(0, magic.length).equals(magic) || header.readUInt32LE(magic.length) !== 2) return done(new Error('expected a Btrfs send protocol 2 stream'))
        this.push(header)
        return done(null, chunk.subarray(missing))
      }
      done(null, chunk)
    },
    flush(done) { done(header.length < headerSize ? new Error('truncated Btrfs stream header') : undefined) },
  })
  return { stream, bytes: () => bytes }
}

/** Wait for exit and for the child's stdio to close, also on spawn error. */
export function childExit(child: ChildProcess, role: string): Promise<void> {
  return new Promise((ok, fail) => {
    let error: Error | undefined
    child.once('error', e => { error = e })
    child.once('close', (code, signal) => {
      if (code === 0 && !error) ok()
      else fail(new Error(`${role} failed: ${error?.message ?? signal ?? `exit ${code}`}`, { cause: error }))
    })
  })
}

/** Deliver one proto-2 stream; get its transaction identities from the native decoder, not a TS wire parser. */
export async function transfer(source: string, top: string, dest: string, parent?: string, lockFd?: number): Promise<{
  bytes: number; streamIdentity: StreamIdentity;
}> {
  const args = ['send', '--proto', '2', ...(parent ? ['-p', parent] : []), source]
  const lock = lockFd === undefined ? [] : [lockFd]
  const send = spawn('btrfs', args, { env: commandEnv, stdio: ['ignore', 'pipe', 'inherit', ...lock] })
  const receive = spawn('btrfs', ['receive', '-v', '-m', top, dest], { env: commandEnv, stdio: ['pipe', 2, 'pipe', ...lock] })
  const counter = proto2Counter()
  const kill = () => {
    // No rollback is possible; don't let a child that ignores SIGTERM stall the failed attempt.
    for (const child of [send, receive]) if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
  }
  let interrupted = false
  const interrupt = () => { interrupted = true; kill() }
  process.on('SIGINT', interrupt)
  process.on('SIGTERM', interrupt)
  try {
    async function stopOnError(p: Promise<void>) { try { await p } catch (error) { kill(); throw error } }
    let streamIdentity: StreamIdentity | undefined
    const diagnostics = createInterface({ input: receive.stderr! })
    async function inspectStream() {
      const uuid = '([0-9a-f-]{36})', tx = '([1-9][0-9]*)'
      const full = new RegExp(`^receiving subvol (\\S+) uuid=${uuid}, stransid=${tx}$`, 'i')
      const delta = new RegExp(`^receiving snapshot (\\S+) uuid=${uuid}, ctransid=${tx} parent_uuid=${uuid}, parent_ctransid=${tx}$`, 'i')
      let invalid = false
      for await (const line of diagnostics) {
        const f = full.exec(line), d = delta.exec(line), match = f ?? d
        if (match) {
          if (streamIdentity || !guid.test(match[2]) || (d && !guid.test(d[4]))) invalid = true
          streamIdentity = { name: match[1], uuid: match[2].toLowerCase(), transid: match[3],
            parent: d ? { uuid: d[4].toLowerCase(), transid: d[5] } : null }
        } else if (/^(At |ERROR|WARNING|cannot |btrfs:)/i.test(line)) console.error(line)
      }
      if (invalid || !streamIdentity || !!streamIdentity.parent !== !!parent) throw new Error('receiver did not decode exactly one stream of the expected mode')
    }
    const results = await Promise.allSettled([
      stopOnError(childExit(send, 'btrfs send')), stopOnError(childExit(receive, 'btrfs receive')),
      stopOnError(pipeline(send.stdout!, counter.stream, receive.stdin!)), // `pipe` explicitly requested above.
      stopOnError(inspectStream()),
    ])
    const errors = results.flatMap(r => r.status === 'rejected' ? [String(r.reason)] : [])
    if (interrupted || errors.length) throw new Error(`${interrupted ? 'transfer interrupted; ' : ''}${errors.join('; ') || 'stream not accepted'}`)
    return { bytes: counter.bytes(), streamIdentity: streamIdentity! }
  } finally { process.off('SIGINT', interrupt); process.off('SIGTERM', interrupt) }
}
