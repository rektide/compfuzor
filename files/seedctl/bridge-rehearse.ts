/** Host-only cold-file rehearsal. Disk inspection and Btrfs writes run in a separate kernel. */
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import type { Stats } from 'node:fs'
import { chmod, copyFile, lstat, mkdir, mkdtemp, open, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { arches, types } from './devices.ts'
import { stagingNames, type BootFile } from './boot.ts'
import { bridgeReceipt, bridgeVerdict, pinText, readyDigest, storedUpdateReady, verifyBridgeVerdict, type BridgeVerdict, type PairVolume, type UpdateReady } from './pair.ts'
import { sha256, uuid } from './plan-schema.ts'
import { sameData } from './plan-store.ts'

const maxProof = 128 * 1024
const firmware = '/usr/share/OVMF/'
const privateMode = { mode: 0o600, flag: 'wx' } as const

// Supermin occasionally leaves restrictive directory modes in its build tree.
// Never chmod any file or symlink: only directories in this run's owned tree.
async function discard(path: string): Promise<void> {
  try { await rm(path, { recursive: true }); return } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return
    if ((e as NodeJS.ErrnoException).code !== 'EACCES') throw e
  }
  const allow = async (dir: string) => {
    await chmod(dir, 0o700)
    for (const entry of await readdir(dir, { withFileTypes: true })) if (entry.isDirectory()) await allow(join(dir, entry.name))
  }
  await allow(path)
  await rm(path, { recursive: true })
}

function runTool(tool: string, args: string[], cwd: string, timeout: number, signal: AbortSignal,
  { stdin = '', keepStdin = false, env }: { stdin?: string; keepStdin?: boolean; env?: NodeJS.ProcessEnv } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const child = spawn(tool, args, { cwd, env, detached: true, stdio: ['pipe', 'pipe', 'ignore'] })
    const chunks: Buffer[] = []
    let size = 0, failure: Error | undefined, killTimer: ReturnType<typeof setTimeout> | undefined
    const kill = (sig: NodeJS.Signals) => {
      if (!child.pid) return
      try { process.kill(-child.pid, sig) } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ESRCH') throw e }
    }
    const stop = (why: string) => {
      if (failure) return
      failure = new Error(`${tool}: ${why}`)
      kill('SIGTERM')
      killTimer = setTimeout(() => kill('SIGKILL'), 3000)
    }
    const interrupt = () => stop('interrupted')
    signal.addEventListener('abort', interrupt, { once: true })
    const timer = setTimeout(() => stop('timed out'), timeout * 1000)
    child.stdout.on('data', (b: Buffer) => {
      size += b.length
      if (size > maxProof * 2) stop('oversize output')
      else chunks.push(b)
    })
    // EPIPE is normal for tools that have already refused and shut down.
    child.stdin.on('error', () => {})
    if (keepStdin) child.stdin.write(stdin)
    else child.stdin.end(stdin)
    child.once('error', e => { failure = new Error(`${tool}: could not launch (${(e as NodeJS.ErrnoException).code})`) })
    child.once('close', code => {
      clearTimeout(timer)
      clearTimeout(killTimer)
      signal.removeEventListener('abort', interrupt)
      if (failure) { kill('SIGKILL'); reject(failure) }
      else if (code !== 0) reject(new Error(`${tool}: failed (exit ${code ?? 'signal'}; private tool output withheld)`))
      else resolve(Buffer.concat(chunks).toString('utf8'))
    })
  })
}

export function guestReceipt(channel: string, run: string, ready: UpdateReady): BridgeVerdict {
  const frame = `SEEDCTL-BRIDGE ${run}`
  const data = channel.replace(/\r\n/g, '\n')
  const begin = `${frame} BEGIN\n`, end = `${frame} PASS\n`
  if (data === '') throw new Error('no guest bridge verdict')
  const failure = /^FAIL (setup|probe|unmount|report)\n$/.exec(data.startsWith(`${frame} `) ? data.slice(frame.length + 1) : '')
  if (failure) throw new Error(`guest bridge refused (${failure[1]})`)
  if (!data.startsWith(begin) || !data.endsWith(end) || data.slice(begin.length, -end.length).includes('SEEDCTL-BRIDGE ')) {
    throw new Error('missing, stale or ambiguous guest bridge verdict')
  }
  const exact = data.slice(begin.length, -end.length)
  if (Buffer.byteLength(exact) > maxProof) throw new Error('oversize guest bridge receipt')
  let guest
  try { guest = bridgeVerdict(JSON.parse(exact)) } catch { throw new Error('invalid or unsupported guest bridge verdict') }
  verifyBridgeVerdict(guest, ready, run)
  return guest
}

type ColdCheck = { command: string; expected: string }
const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const readFileChecks = (file: BootFile, root = '', path = file.path): ColdCheck[] => [
  { command: `is-file ${root}/${path} followsymlinks:false`, expected: 'true' },
  { command: `checksum sha256 ${root}/${path}`, expected: file.sha256 },
]

/** Recheck the reviewed closure on the cold copy without reading or exporting device secrets. */
function coldClosure({ binding: { old, next, candidate, nextParentGeneration }, slotGeneration }: UpdateReady) {
  const esp = [old, next].flatMap((p, i) => [
    ...readFileChecks(p.boot.entry, '', i === 0 ? p.boot.entry.path : stagingNames(next.boot.id, candidate).entry),
    ...p.boot.artifacts.flatMap(f => readFileChecks(f)),
  ])
  esp.push({ command: 'checksum sha256 /loader/entries.srel', expected: hash('type1\n') })
  const root = [[old.slotPath, old.boot], [old.parentPath, old.boot], [next.slotPath, old.boot],
    [next.slotPath, next.boot], [next.parentPath, next.boot]] as const
  const deps = root.flatMap(([path, { image }]) => [
    { command: `is-dir /${path}/${image.modules} followsymlinks:false`, expected: 'true' },
    ...readFileChecks(image.kernel, `/${path}`), ...readFileChecks(image.loader, `/${path}`),
  ])
  const volumes = [ { path: old.slotPath, volume: old.slot }, { path: old.parentPath, volume: old.parent },
    { path: next.slotPath, volume: next.slot, generation: slotGeneration },
    { path: next.parentPath, volume: next.parent, generation: nextParentGeneration } ]
  return { esp, deps, volumes }
}

function checkColdVolume(output: string, path: string, v: PairVolume, generation?: string) {
  const fields = new Map(output.split('\n').map(line => {
    const colon = line.indexOf(':')
    return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()]
  }))
  if (fields.get('path') !== path || fields.get('Name') !== v.name || fields.get('Subvolume ID') !== String(v.id) || fields.get('UUID') !== v.uuid ||
      (fields.get('Parent UUID') || null) !== v.parentUuid || (fields.get('Received UUID') || null) !== v.receivedUuid ||
      fields.get('Gen at creation') !== v.creationTransid || fields.get('Flags') !== (v.readOnly ? 'readonly' : '') ||
      (generation && fields.get('Generation') !== generation)) throw new Error('cold clone slot, immutable parent or prepared generation differs from ready evidence')
}

export function guestPoweroff(qmp: string): boolean {
  const events = qmp.trim().split('\n').filter(Boolean).map(line => JSON.parse(line))
  const shut = events.filter(e => e?.event === 'SHUTDOWN')
  return shut.length === 1 && shut[0].data?.guest === true && shut[0].data?.reason === 'guest-shutdown'
}

const guestCred = (name: string, body: string) => ['-smbios', `type=11,value=io.systemd.credential.binary:${name}=${Buffer.from(body).toString('base64')}`]
async function bootBridge(cwd: string, run: string, candidate: string, timeout: number, signal: AbortSignal) {
  const stem = `seedctl-${run}`
  const script = await readFile(new URL('./bridge-rehearse-guest.sh', import.meta.url), 'utf8')
  const service = `[Unit]
ConditionPathExists=!/etc/initrd-release
ConditionPathExists=/usr/local/bin/seedctl
After=multi-user.target
[Service]
Type=oneshot
ImportCredential=${stem}
ExecStart=/bin/bash \${CREDENTIALS_DIRECTORY}/${stem} ${candidate} ${run}
StandardOutput=null
StandardError=null
`
  const timer = `[Unit]\nConditionPathExists=!/etc/initrd-release\n[Timer]\nOnActiveSec=1s\nUnit=${stem}.service\n`
  await copyFile(`${firmware}OVMF_CODE_4M.fd`, join(cwd, 'OVMF_CODE.fd'), constants.COPYFILE_EXCL)
  await copyFile(`${firmware}OVMF_VARS_4M.fd`, join(cwd, 'OVMF_VARS.fd'), constants.COPYFILE_EXCL)
  await writeFile(join(cwd, 'channel'), '', privateMode)
  const qmp = await runTool('qemu-system-x86_64', [
    '-no-user-config', '-nodefaults', '-machine', 'q35', '-accel', 'tcg,thread=multi', '-cpu', 'max', '-smp', '4', '-m', '4G',
    '-nic', 'none', '-display', 'none', '-monitor', 'none', '-no-reboot', '-qmp', 'stdio',
    '-drive', 'if=pflash,format=raw,readonly=on,file=OVMF_CODE.fd', '-drive', 'if=pflash,format=raw,file=OVMF_VARS.fd',
    '-device', 'nvme,drive=clone,serial=SEEDCTL-BRIDGE', '-drive', 'if=none,id=clone,format=raw,file=clone.raw',
    '-serial', 'null', '-chardev', 'file,id=receipt,path=channel', '-device', 'virtio-serial-pci,id=receiptbus',
    '-device', 'virtserialport,bus=receiptbus.0,chardev=receipt,name=org.compfuzor.seedctl.bridge',
    ...guestCred(stem, script), ...guestCred(`systemd.extra-unit.${stem}.service`, service),
    ...guestCred(`systemd.extra-unit.${stem}.timer`, timer),
    ...guestCred(`systemd.unit-dropin.multi-user.target~${stem}`, `[Unit]\nWants=${stem}.timer\n`),
  ], cwd, timeout, signal, { stdin: '{"execute":"qmp_capabilities"}\n', keepStdin: true })
  if (!guestPoweroff(qmp)) throw new Error('QEMU did not report a guest poweroff')
  const file = await open(join(cwd, 'channel'), constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    if ((await file.stat()).size > maxProof + 1024) throw new Error('oversize guest bridge channel')
    return await file.readFile('utf8')
  } finally { await file.close() }
}

type Options = { image: string; confirm: string; candidate: string; workDir: string; timeout: string }
export async function rehearseBridge(o: Options): Promise<{ run: string; receipt: string; selectors: string }> {
  const uid = process.getuid?.()
  if (process.platform !== 'linux' || process.arch !== 'x64' || !uid) throw new Error('run as a non-root user on an x86-64 Linux host')
  const confirm = uuid(o.confirm.toLowerCase()), candidate = uuid(o.candidate.toLowerCase())
  if (!/^[1-9][0-9]{0,3}$/.test(o.timeout) || Number(o.timeout) > 3600) throw new Error('--timeout must be 1–3600 seconds')
  const wd = await realpath(o.workDir), work = await lstat(wd)
  if (!work.isDirectory() || work.uid !== uid || (work.mode & 0o777) !== 0o700) throw new Error('--work-dir must be a mode 0700 directory you own')
  // Check before opening, then pin the inode O_RDONLY and never reopen through the user path for I/O.
  const acceptable = (st: Stats) => st.isFile() && st.nlink === 1 && st.uid === uid && (st.mode & 0o077) === 0 && st.size >= 512
  if (!acceptable(await lstat(o.image))) throw new Error('--image must be a private, singly-linked regular file you own (not a symlink or device)')
  const image = await realpath(o.image)
  const input = await open(image, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  const pinned = `/proc/${process.pid}/fd/${input.fd}`
  const ctrl = new AbortController(), signal = ctrl.signal
  const interrupted = () => ctrl.abort(new Error('bridge rehearsal interrupted'))
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(sig, interrupted)
  let out: string | undefined, socketDir: string | undefined, success = false
  try {
    if (!acceptable(await input.stat())) throw new Error('source image changed before opening')
    const beforeStat = await input.stat({ bigint: true })
    const stableImage = async () => {
      const now = await lstat(image, { bigint: true })
      if (['dev', 'ino', 'nlink', 'size', 'mtimeNs', 'ctimeNs'].some(k => now[k as keyof typeof now] !== beforeStat[k as keyof typeof beforeStat])) throw new Error('cold source image changed during rehearsal')
      if ((await runTool('losetup', ['--associated', image], wd, 10, signal)).trim()) throw new Error('detach the source image from host loops before rehearsal')
    }
    await stableImage()
    out = await mkdtemp(join(wd, 'bridge-'))
    const scratch = join(out, 'private')
    await mkdir(scratch, { mode: 0o700 })
    // libguestfs resolves its socket directory, so its own short Unix socket
    // needs a user-runtime path independent of workspace length. No disk data here.
    const runtime = `/run/user/${uid}`, runtimeStat = await lstat(runtime)
    if (!runtimeStat.isDirectory() || runtimeStat.uid !== uid || (runtimeStat.mode & 0o077) !== 0) throw new Error('a private /run/user/UID runtime directory is required')
    socketDir = await mkdtemp(join(runtime, 'seed-'))
    // Avoid libvirt storage pools, networking, external QEMU settings and shared appliance caches.
    const env = { PATH: process.env.PATH, HOME: scratch, LC_ALL: 'C', LIBGUESTFS_BACKEND: 'direct', LIBGUESTFS_BACKEND_SETTINGS: 'force_tcg',
      LIBGUESTFS_CACHEDIR: scratch, LIBGUESTFS_TMPDIR: scratch, XDG_RUNTIME_DIR: socketDir, TMPDIR: scratch,
      SUPERMIN_KERNEL: process.env.SUPERMIN_KERNEL, SUPERMIN_KERNEL_VERSION: process.env.SUPERMIN_KERNEL_VERSION, SUPERMIN_MODULES: process.env.SUPERMIN_MODULES }
    const fish = (mode: '--ro' | '--rw', drive: string, commands: string[]) =>
      runTool('guestfish', [mode, '--format=raw', '-a', drive], scratch, 180, signal, {
        env, stdin: ['network false', 'run', ...commands, 'umount-all', 'shutdown', ''].join('\n'),
      })
    const ids = ['bios', 'esp', 'swap', 'root'] as const
    const top = 'mount-vfs ro,rescue=nologreplay,subvolid=5 btrfs /dev/sda4 /'
    const esp = 'mount-vfs ro vfat /dev/sda2 /'
    const scan = async () => {
      const record = `/.seedctl/update/${candidate}/ready.json`
      const lines = (await fish('--ro', pinned, ['list-partitions', 'part-get-disk-guid /dev/sda',
        ...ids.flatMap((_, i) => [`part-get-gpt-type /dev/sda ${i + 1}`, `part-get-gpt-guid /dev/sda ${i + 1}`]),
        'checksum-device sha256 /dev/sda2', esp, 'checksum sha256 /loader/loader.conf', 'umount-all', top,
        'btrfs-subvolume-get-default /', 'exists /.seedctl/pair/pending.json', `-cat ${record}`])).trimEnd().split('\n')
      if (lines.slice(0, 4).join(' ') !== '/dev/sda1 /dev/sda2 /dev/sda3 /dev/sda4' || lines[4]?.toLowerCase() !== confirm ||
          ids.some((k, i) => lines[5 + i * 2]?.toLowerCase() !== (k === 'root' ? arches.amd64.root : types[k]))) throw new Error('source GPT differs from confirmed amd64 seed layout')
      if (lines[16] !== 'false') throw new Error('source pair has a pending switch')
      let ready
      try { ready = storedUpdateReady(JSON.parse(lines.slice(17).join('\n'))) } catch { throw new Error('source has no valid ready record for candidate') }
      if (ready.version !== 2) throw new Error('legacy ready candidate; prepare and rehearse a new candidate')
      const b = ready.binding, rootDefault = Number(lines[15])
      if (b.arch !== 'amd64' || b.target.diskUuid !== confirm || b.candidate !== candidate ||
          ids.some((k, i) => b.target[k].partuuid !== lines[6 + i * 2]?.toLowerCase()) || rootDefault !== b.old.slot.id || rootDefault === b.next.slot.id ||
          hash(pinText(b.old)) !== lines[14]) throw new Error('ready binding or original selectors differ')
      return { ready, selectors: { rootDefault, pin: b.old.boot.id, pinSha256: sha256(lines[14]) }, espDigest: sha256(lines[13]) }
    }
    const before = await scan()
    await stableImage()
    await runTool('cp', ['--reflink=auto', '--sparse=always', '--', pinned, 'clone.raw'], scratch, 3600, signal)
    await stableImage()
    const rootId = before.ready.binding.next.slot.id, original = before.selectors
    const closure = coldClosure(before.ready), sep = '\nSEEDCTL-COLD\n'
    const epochChecks = ids.flatMap((id, i) => {
      const part = before.ready.binding.target[id], device = `/dev/sda${i + 1}`
      return [{ command: `part-get-gpt-guid /dev/sda ${i + 1}`, expected: part.partuuid },
        { command: `vfs-uuid ${device}`, expected: part.uuid ?? '' },
        { command: `blockdev-getsize64 ${device}`, expected: String(part.bytes) }]
    })
    const cold = (await fish('--ro', 'clone.raw', [
      'part-get-disk-guid /dev/sda', ...epochChecks.map(c => c.command), 'checksum-device sha256 /dev/sda2',
      esp, ...closure.esp.map(c => c.command), 'umount-all', top, ...closure.deps.map(c => c.command),
      ...closure.volumes.flatMap(v => ['echo SEEDCTL-COLD', `btrfs-subvolume-show /${v.path}`]),
      'echo SEEDCTL-COLD', `cat /.seedctl/update/${candidate}/ready.json`,
    ])).split(sep)
    const expected = [confirm, ...epochChecks.map(c => c.expected), before.espDigest, ...[...closure.esp, ...closure.deps].map(c => c.expected)]
    if (cold.length !== closure.volumes.length + 2 || !sameData(cold[0].toLowerCase().split('\n'), expected)) throw new Error('cold clone disk or reviewed boot closure differs from ready evidence')
    for (const [i, v] of closure.volumes.entries()) checkColdVolume(cold[i + 1], v.path, v.volume, v.generation)
    if (!sameData(storedUpdateReady(JSON.parse(cold.at(-1)!)), before.ready)) throw new Error('cold clone ready record differs from original')
    const changed = (await fish('--rw', 'clone.raw', [
      'mount-vfs subvolid=5,noatime btrfs /dev/sda4 /', 'btrfs-subvolume-get-default /',
      `btrfs-subvolume-set-default ${rootId} /`, 'btrfs-subvolume-get-default /', 'umount-all', 'sync', 'checksum-device sha256 /dev/sda2',
    ])).trim().split('\n')
    if (!sameData(changed, [`${original.rootDefault}`, `${rootId}`, before.espDigest])) throw new Error('clone selectors or ESP failed readback')
    const run = `bridge-${randomUUID()}`
    const channel = await bootBridge(scratch, run, candidate, Number(o.timeout), signal)
    const guest = guestReceipt(channel, run, before.ready)
    const after = await scan()
    await stableImage()
    if (!sameData(before, after)) throw new Error('original selectors or ready record changed')
    await discard(scratch)
    await discard(socketDir)
    signal.throwIfAborted()
    const receipt = join(out, 'bridge.json'), selectors = join(out, 'selectors.json')
    const proof = bridgeReceipt({ version: 2, kind: 'seed-bridge-rehearsal', binding: before.ready.binding,
      cold: { run, slotGeneration: before.ready.slotGeneration, readySha256: readyDigest(before.ready) }, guest })
    await writeFile(selectors, JSON.stringify({ run, confirm, candidate, original: { before: original, after: after.selectors, unchanged: true },
      cloneBeforeBoot: { ...original, rootDefault: rootId, espUnchanged: true }, qemu: { guestPoweroff: true, network: 'none' } }, null, 2) + '\n', privateMode)
    await writeFile(receipt, JSON.stringify(proof, null, 2) + '\n', privateMode)
    signal.throwIfAborted()
    success = true
    return { run, receipt, selectors }
  } finally {
    try {
      const cleanup = await Promise.allSettled([input.close(), ...(!success ? [out && discard(out), socketDir && discard(socketDir)] : [])])
      if (cleanup.some(result => result.status === 'rejected')) throw new Error('could not clean owned bridge run resources; review the private run directory')
    } finally { for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.removeListener(sig, interrupted) }
  }
}
