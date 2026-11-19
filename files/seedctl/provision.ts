/** First install only: prepare an offline root and UEFI entry from trusted local inputs. */
import { Buffer } from 'node:buffer'
import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { access, lstat, mkdir, readdir, readFile, readlink, realpath, rename, stat, statfs, symlink, unlink } from 'node:fs/promises'
import { basename, delimiter, isAbsolute, join, resolve } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { checkArtifact, confined, entryId, exists, inspectBundle, publishNew, stageEsp, writeNew, type BootArtifact, type BootFile, type Bundle } from './boot.ts'
import { arches, below, command, commandEnv, guid, mounts, observeTarget, rejectDescendants, type Arch, type Target } from './devices.ts'
import { identity, verifyIdentity } from './identity.ts'

export type InstallOptions = {
  disk: string; top: string; esp: string; source: string; boot: string; entry: string;
  generation: string; flavor: string; tag?: string; arch: Arch;
}
const stateName = '.seedctl-first-install'
const pinPath = 'loader/loader.conf'
const healer = 'etc/systemd/system/xfs_healer@-.service'
const segment = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/

/** Validate arguments before doing any host inspection. */
export function validateOptions(opts: InstallOptions): void {
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(opts.generation)
  const day = match && `${match[1]}-${match[2]}-${match[3]}`
  const date = new Date(day || '')
  if (!day || isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== day || match?.[1] === '0000') {
    throw new Error('--generation must be a valid YYYYMMDD date')
  }
  if (!segment.test(opts.flavor) || opts.flavor.includes('+')) throw new Error('invalid --flavor')
  if (opts.tag !== undefined && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/.test(opts.tag)) throw new Error('invalid --tag (use 1–63 ASCII letters, digits, dots, underscores or hyphens; start with a letter or digit)')
  if (!Object.hasOwn(arches, opts.arch)) throw new Error('--arch must be amd64 or arm64')
  for (const key of ['disk', 'source', 'top', 'esp', 'boot'] as const) {
    if (!isAbsolute(opts[key])) throw new Error(`${key} must be an absolute path`)
  }
  entryId(opts.entry)
}

type Subvolume = {
  name: string; id: number; uuid: string; parentUuid: string | null; receivedUuid: string | null;
  sendUuid: string; readOnly: boolean;
}

/** Parse stable C-locale fields; a previous receive retains its upstream send UUID. */
export function parseSubvolume(text: string, readOnly: boolean): Subvolume {
  const fields = new Map(text.split('\n').slice(1).filter(l => l.includes(':')).map(line => {
    const k = line.indexOf(':')
    return [line.slice(0, k).trim(), line.slice(k + 1).trim()]
  }))
  const uuid = fields.get('UUID')?.toLowerCase(), name = fields.get('Name'), id = Number(fields.get('Subvolume ID'))
  const parent = fields.get('Parent UUID')?.toLowerCase(), received = fields.get('Received UUID')?.toLowerCase()
  if (!uuid || !guid.test(uuid) || !name || !segment.test(name) || !Number.isSafeInteger(id) || id < 256 ||
      (!parent || (parent !== '-' && !guid.test(parent))) || (!received || (received !== '-' && !guid.test(received)))) {
    throw new Error('could not identify a regular Btrfs subvolume and its stream UUID')
  }
  return { name, id, uuid, parentUuid: parent === '-' ? null : parent, receivedUuid: received === '-' ? null : received,
    sendUuid: received === '-' ? uuid : received, readOnly }
}

async function subvolume(path: string) {
  if ((await lstat(path)).ino !== 256) throw new Error(`not a Btrfs subvolume root: ${path}`)
  const [show, ro] = await Promise.all([
    command('btrfs', ['subvolume', 'show', path]), command('btrfs', ['property', 'get', '-ts', path, 'ro']),
  ])
  if (!['ro=true', 'ro=false'].includes(ro)) throw new Error(`cannot establish read-only state: ${path}`)
  return parseSubvolume(show, ro === 'ro=true')
}

async function sourceSnapshot(path: string) {
  const [table, info] = await Promise.all([mounts(), subvolume(path)])
  rejectDescendants(table, path)
  const atPath = table.filter(m => m.path === path)
  if (atPath.length > 1) throw new Error(`stacked mounts at source: ${path}`)
  if (path === '/' || !info.readOnly || (!info.parentUuid && !info.receivedUuid)) {
    throw new Error(`source must be an immutable RO Btrfs snapshot or retained RO receive: ${path}`)
  }
  if (await command('btrfs', ['subvolume', 'list', '-o', path])) throw new Error(`source contains nested subvolumes: ${path}`)
  return info
}

async function defaultRoot(top: string) {
  const output = await command('btrfs', ['subvolume', 'get-default', top])
  const id = /^ID (\d+)\b/.exec(output)?.[1]
  if (!id) throw new Error(`cannot determine default Btrfs root: ${output}`)
  return Number(id)
}

async function blankTarget(top: string, esp: string, owned = false) {
  // The format stage may create the empty ordinary replication directory, not an active slot.
  const paths = await readdir(top)
  if (!owned && paths.includes(stateName)) throw new Error(`first-install state already exists: ${join(top, stateName)}; inspect checkpoint.json and any pending.json; no automatic retry`)
  if (paths.some(name => name !== 'replication' && !(owned && name === stateName))) throw new Error(`${top} is not blank`)
  if (paths.includes('replication') && (!(await lstat(join(top, 'replication'))).isDirectory() || (await readdir(join(top, 'replication'))).length)) {
    throw new Error('target replication path must be absent or an empty ordinary directory')
  }
  if (await command('btrfs', ['subvolume', 'list', '-o', top])) throw new Error(`${top} already contains subvolumes`)
  if (await defaultRoot(top) !== 5) throw new Error('initial Btrfs default must be ID 5')
  if ((await readdir(esp)).length) throw new Error(`${esp} is not an empty ESP`)
}

async function ensureTool(tool: string) {
  for (const dir of (process.env.PATH ?? '/usr/bin:/bin').split(delimiter)) {
    const path = resolve(dir, tool)
    try { if ((await stat(path)).isFile()) { await access(path, constants.X_OK); return } } catch { /* try the next PATH entry */ }
  }
  throw new Error(`required executable not found in PATH: ${tool}`)
}

async function validateImage(root: string) {
  await confined(root, 'etc/passwd', 'file')
  await confined(root, 'var', 'directory')
  const fstab = await exists(join(root, 'etc/fstab'))
  if (fstab && !fstab.isFile()) throw new Error('source /etc/fstab is not a regular file')
  if (await exists(join(root, 'efi'))) await confined(root, 'efi', 'directory')
  // Existing directories must be real even when the leaf mask is absent.
  for (const dir of ['etc/systemd', 'etc/systemd/system']) if (await exists(join(root, dir))) await confined(root, dir, 'directory')
  const mask = await exists(join(root, healer))
  if (mask && (!mask.isSymbolicLink() || await readlink(join(root, healer)) !== '/dev/null')) throw new Error(`conflicting source Btrfs policy mask: /${healer}`)
}

function fstabFor(t: Target) {
  return `# seedctl first install: use the disk's selected Btrfs default\nPARTUUID=${t.root.partuuid} / btrfs compress=zstd:3,ssd,noatime,lazytime 0 1\n` +
    `PARTUUID=${t.boot.partuuid} /efi vfat umask=0077,x-systemd.automount 0 2\nPARTUUID=${t.swap.partuuid} none swap defaults 0 0\n`
}

export type Plan = {
  mode: 'first-install'; generation: string; tag?: string; arch: Arch; target: Target; source: Subvolume & { path: string };
  stagedBoot: { path: string; id: string; kernel: string; entry: BootFile; artifacts: BootArtifact[] };
  slot: string; retained: string; statePath: string;
  space: { espAvailable: number; espMinimum: number; btrfsAvailableEstimate: number; streamBytes: null };
  selectors: { before: { defaultRootId: 5; pin: null }; desired: { slot: string; pin: string } };
  config: { fstab: string; identity: 'systemd first boot'; mask: string };
  notVerified: string[];
}

/** Observational preflight shared by `plan` and `provision`. No mounts or generated stream. */
export async function inspectInstall(opts: InstallOptions): Promise<{ plan: Plan; bundle: Bundle }> {
  validateOptions(opts)
  const [top, esp, source, boot] = await Promise.all([opts.top, opts.esp, opts.source, opts.boot].map(path => realpath(path)))
  if (source === '/' || [source, boot].some(p => [top, esp].some(t => p === t || below(p, t) || below(t, p)))) {
    throw new Error('source and bundle must not overlap the target mounts or use the live root as source')
  }
  const target = await observeTarget(opts.disk, top, esp, opts.arch)
  await blankTarget(top, esp)
  const sourceInfo = await sourceSnapshot(source)
  await validateImage(source)
  const bundle = await inspectBundle(source, boot, opts.entry, opts.arch)
  await Promise.all(['btrfs', 'findmnt', 'mountpoint', 'repart', 'mv', 'sync'].map(ensureTool))
  const slot = `root/${opts.flavor}/${opts.arch}/${opts.generation}${opts.tag ? `-${opts.tag}` : ''}`
  const retained = `replication/${sourceInfo.name}`
  const publicBundle = {
    id: bundle.id, kernel: bundle.kernel, entry: bundle.entry,
    artifacts: [...bundle.payloads, ...bundle.loaders],
  }
  const [espSpace, rootSpace] = await Promise.all([statfs(esp), statfs(top)])
  const espAvailable = espSpace.bavail * espSpace.bsize
  const espMinimum = [bundle.entry, ...publicBundle.artifacts].reduce((sum, a) => sum + a.bytes, 64 * 1024)
  if (espAvailable < espMinimum) throw new Error(`insufficient ESP space: ${espAvailable} available, at least ${espMinimum} required`)
  const plan: Plan = { mode: 'first-install', generation: opts.generation, tag: opts.tag, arch: opts.arch, target, source: { path: source, ...sourceInfo },
    stagedBoot: { path: boot, ...publicBundle }, slot, retained, statePath: join(top, stateName),
    space: { espAvailable, espMinimum, btrfsAvailableEstimate: rootSpace.bavail * rootSpace.bsize, streamBytes: null },
    selectors: { before: { defaultRootId: 5, pin: null }, desired: { slot, pin: bundle.id } },
    config: { fstab: fstabFor(target), identity: 'systemd first boot', mask: `/${healer}` },
    notVerified: ['source initrd is generic and matches the kernel', 'Btrfs receive fits', 'firmware/Secure Boot, actual boot and live assessment'],
  }
  return { plan, bundle }
}

export function formatPlan(p: Plan): string {
  const { target: t, stagedBoot: b } = p
  return [
    `First install preflight passed (observational; no writes)`,
    `Disk: ${t.disk}  GPT UUID: ${t.diskUuid}`,
    `Root: ${t.root.path} at ${t.rootMount.path}  PARTUUID=${t.root.partuuid}  FS UUID=${t.root.uuid}`,
    `ESP: ${t.boot.path} at ${t.espMount.path}  PARTUUID=${t.boot.partuuid}  ${p.space.espMinimum}/${p.space.espAvailable} bytes needed/available (estimate)`,
    `Swap: ${t.swap.path}  PARTUUID=${t.swap.partuuid}`,
    `Source: ${p.source.path} (RO; stream UUID ${p.source.sendUuid})`,
    `Full proto-2 receive to ${p.retained}; mount options ${t.rootMount.superOptions.join(',')}`,
    `Btrfs available estimate: ${p.space.btrfsAvailableEstimate} bytes; receive size unknown`,
    `Writable slot: ${p.slot}; arm first boot and replace fstab in that slot only`,
    `Boot: ${b.path}/${b.entry.path} (${b.kernel}); ${b.artifacts.length} payload/loader files`,
    `Selectors: root ID 5 / no pin -> ${p.slot} / ${b.id}`,
    `Not verified: ${p.notVerified.join('; ')}`,
    `To apply, use provision with --confirm ${t.diskUuid}`,
  ].join('\n')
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

function childExit(child: ChildProcess, role: string): Promise<void> {
  return new Promise((ok, fail) => {
    let error: Error | undefined
    child.once('error', e => { error = e })
    child.once('close', (code, signal) => {
      if (code === 0 && !error) ok()
      else fail(new Error(`${role} failed: ${error?.message ?? signal ?? `exit ${code}`}`))
    })
  })
}

async function transfer(source: string, top: string, dest: string) {
  const send = spawn('btrfs', ['send', '--proto', '2', source], { env: commandEnv, stdio: ['ignore', 'pipe', 'inherit'] })
  const receive = spawn('btrfs', ['receive', '-m', top, dest], { env: commandEnv, stdio: ['pipe', 2, 'inherit'] })
  const counter = proto2Counter()
  const kill = () => { send.kill(); receive.kill() }
  let interrupted = false
  const interrupt = () => { interrupted = true; kill() }
  process.on('SIGINT', interrupt)
  process.on('SIGTERM', interrupt)
  try {
    async function stopOnError(p: Promise<void>) { try { await p } catch (error) { kill(); throw error } }
    const results = await Promise.allSettled([
      stopOnError(childExit(send, 'btrfs send')), stopOnError(childExit(receive, 'btrfs receive')),
      stopOnError(pipeline(send.stdout!, counter.stream, receive.stdin!)), // `pipe` explicitly requested above.
    ])
    const errors = results.flatMap(r => r.status === 'rejected' ? [String(r.reason)] : [])
    if (interrupted || errors.length) throw new Error(`${interrupted ? 'transfer interrupted; ' : ''}${errors.join('; ') || 'stream not accepted'}`)
    return counter.bytes()
  } finally { process.off('SIGINT', interrupt); process.off('SIGTERM', interrupt) }
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`
const flush = (path: string) => command('sync', ['-f', '--', path])

async function configureSlot(slot: string, fstab: string, attempt: string) {
  await validateImage(slot)
  if (!(await exists(join(slot, 'efi')))) await mkdir(join(slot, 'efi'))
  if (!(await exists(join(slot, healer)))) {
    await mkdir(join(slot, 'etc/systemd/system'), { recursive: true })
    await symlink('/dev/null', join(slot, healer))
  }
  const temporary = join(slot, 'etc', `.seedctl-fstab-${attempt}`)
  await writeNew(temporary, fstab)
  await rename(temporary, join(slot, 'etc/fstab'))
  const armed = await identity('arm', slot)
  if (armed.error) throw new Error(`identity ${armed.status} at ${JSON.stringify(armed.error.path)}: ${armed.error.message}; removed ${JSON.stringify(armed.removed)}`)
  await verifyConfig(slot, fstab)
}

async function verifyConfig(slot: string, fstab: string) {
  if (await readFile(await confined(slot, 'etc/fstab', 'file'), 'utf8') !== fstab ||
    await readlink(join(slot, healer)) !== '/dev/null') throw new Error('prepared slot configuration does not match the first-install policy')
  await verifyIdentity(slot)
}

type Receipt = {
  version: 1; attempt: string; generation: string; started: string; plan: Plan; received: Subvolume;
  current: { slot: string; rootId: number; slotUuid: string; pin: string; entry: string; kernel: string };
  previous: null; transport: { protocol: 2; bytes: number };
  reuse: { sourceRelativeToTop: string; bootOnEsp: '.'; entry: string }; bootTest: 'not run';
}

/** One attempt, never retries, never deletes candidate state, never edits the source. */
export async function provision(opts: InstallOptions, confirm: string): Promise<Receipt & { selectedAt: string; receiptPath: string }> {
  if (process.geteuid?.() !== 0) throw new Error('provision requires root')
  if (!guid.test(confirm)) throw new Error('--confirm must be the GPT disk UUID printed by plan')
  const { plan, bundle } = await inspectInstall(opts)
  const { target, source, statePath } = plan
  if (target.diskUuid !== confirm.toLowerCase()) throw new Error(`--confirm does not match observed GPT disk UUID ${target.diskUuid}`)
  const top = target.rootMount.path, esp = target.espMount.path
  const receivedPath = join(top, plan.retained), slotPath = join(top, plan.slot)
  const attempt = randomUUID()
  const started = new Date().toISOString()
  let step = 'claim target', last = 'preflight passed', activation = false, acquired = false
  const recheck = async () => {
    const now = await observeTarget(opts.disk, top, esp, opts.arch)
    if (JSON.stringify(now) !== JSON.stringify(target)) throw new Error('reviewed disk/mount identity or options changed')
  }
  const checkpoint = async (phase: string, details: object = {}) => {
    await recheck()
    const tmp = join(statePath, `.checkpoint-${randomUUID()}.tmp`)
    await writeNew(tmp, json({ version: 1, attempt, phase, started, at: new Date().toISOString(), plan, ...details }), 0o600)
    await rename(tmp, join(statePath, 'checkpoint.json'))
    await flush(top)
    last = phase
  }
  try {
    await recheck()
    await mkdir(statePath, { mode: 0o700 }) // Exclusive claim, including across aliases visible in different mount namespaces.
    acquired = true
    await blankTarget(top, esp, true)
    await checkpoint('claimed')
    step = 'full Btrfs receive'
    const latest = await sourceSnapshot(source.path)
    if (latest.sendUuid !== source.sendUuid || latest.uuid !== source.uuid || latest.name !== source.name) throw new Error('source snapshot changed')
    if (!(await exists(join(top, 'replication')))) await mkdir(join(top, 'replication'))
    if (await exists(receivedPath)) throw new Error(`receive destination already exists: ${receivedPath}`)
    const bytes = await transfer(source.path, top, join(top, 'replication'))
    await recheck()
    const received = await sourceSnapshot(receivedPath)
    if (received.receivedUuid !== source.sendUuid) throw new Error(`receive UUID mismatch: expected ${source.sendUuid}, found ${received.receivedUuid}`)
    await checkpoint('received', { received, transport: { protocol: 2, bytes } })

    step = 'install the writable slot'
    const path = await command('repart', ['btrfs-install', top, basename(plan.slot), '--method', 'snapshot', '--from', receivedPath,
      '--flavor', opts.flavor, '--arch', opts.arch])
    if (path !== slotPath) throw new Error(`repart returned an unexpected slot: ${path}`)
    await recheck()
    const slot = await subvolume(slotPath)
    if (slot.readOnly || slot.parentUuid !== received.uuid) throw new Error('repart did not produce a writable snapshot of the verified receive')
    if (await defaultRoot(top) !== 5) throw new Error('root default unexpectedly changed during slot installation')
    step = 'prepare target-specific fstab, mask and identity'
    await configureSlot(slotPath, plan.config.fstab, attempt)
    await checkpoint('configured', { received, slot, transport: { protocol: 2, bytes } })

    step = 'stage and verify ESP payloads'
    if ((await readdir(esp)).length) throw new Error('ESP is no longer blank')
    const staged = await stageEsp(esp, bundle, attempt)
    await flush(esp)
    await checkArtifact(esp, { ...bundle.entry, path: staged.entry })
    if (await readFile(join(esp, staged.pin), 'utf8') !== staged.pinText) throw new Error('staged loader pin differs')
    const pair = { slot: plan.slot, rootId: slot.id, slotUuid: slot.uuid, pin: bundle.id, entry: bundle.entry.path, kernel: bundle.kernel }
    const receipt: Receipt = { version: 1, attempt, generation: opts.generation, started, plan, received, current: pair, previous: null,
      transport: { protocol: 2, bytes }, reuse: { sourceRelativeToTop: plan.retained, bootOnEsp: '.', entry: bundle.id }, bootTest: 'not run' }
    await checkpoint('ready', { ...receipt, staged })

    step = 'record intent before activating selectors'
    if (await defaultRoot(top) !== 5 || await exists(join(esp, pinPath)) || await exists(join(esp, bundle.entry.path))) {
      throw new Error('selectors or entry changed before activation')
    }
    await writeNew(join(statePath, 'pending.json'), json({ ...receipt, staged, before: { rootId: 5, pin: null }, after: pair }), 0o600)
    await flush(top)
    activation = true

    step = 'select the root, publish the entry and select the loader pin'
    await recheck()
    await command('btrfs', ['subvolume', 'set-default', slotPath])
    await flush(top)
    if (await defaultRoot(top) !== slot.id) throw new Error('root default readback did not match the candidate')
    await recheck()
    await publishNew(esp, staged.entry, bundle.entry.path)
    await publishNew(esp, staged.pin, pinPath)
    await flush(esp)

    step = 'verify both selectors and publish the receipt'
    await recheck()
    if (await defaultRoot(top) !== slot.id || await readFile(await confined(esp, pinPath, 'file'), 'utf8') !== staged.pinText) {
      throw new Error('observed selectors do not match the intended pair')
    }
    for (const file of [bundle.entry, ...plan.stagedBoot.artifacts]) await checkArtifact(esp, file)
    await verifyConfig(slotPath, plan.config.fstab)
    const final = { ...receipt, selectedAt: new Date().toISOString() }
    await writeNew(join(statePath, '.receipt.tmp'), json(final), 0o600)
    await publishNew(statePath, '.receipt.tmp', 'receipt.json')
    await checkpoint('selected', final)
    await unlink(join(statePath, 'pending.json'))
    await flush(top)
    return { ...final, receiptPath: join(statePath, 'receipt.json') }
  } catch (error) {
    const cause = (error as Error).message
    if (acquired) {
      try {
        await recheck()
        await writeNew(join(statePath, 'failure.json'), json({ attempt, last, step, error: cause, at: new Date().toISOString() }), 0o600)
        await flush(top)
      } catch (recordError) { console.error(`seedctl: could not record failure: ${(recordError as Error).message}`) }
    }
    throw new Error(`${step} failed (last durable phase: ${last}): ${cause}. Inspect ${statePath}${activation ? ' including pending.json and both live selectors' : ''}; no cleanup or retry performed.`, { cause: error })
  }
}
