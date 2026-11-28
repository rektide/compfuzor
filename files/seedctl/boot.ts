/** Resolve and verify the exact type-1 closure; never mirror the staged tree. */
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { constants, type Stats } from 'node:fs'
import { copyFile, lstat, mkdir, open, readdir, readFile, statfs } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { arches, command, type Arch } from './devices.ts'
import { equal, flush, slotName } from './slots.ts'

const component = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/
export function entryId(id: string): string {
  if (!component.test(id) || !id.endsWith('.conf') || /\+\d+(?:-\d+)?\.conf$/.test(id)) {
    throw new Error('--entry must be one exact type-1 .conf filename (without boot-counting suffix)')
  }
  return id
}

export async function exists(path: string): Promise<Stats | null> {
  try { return await lstat(path) } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return null
  }
}

/** Reject symlinks at every level, including absolute guest links escaping the clone. */
export async function confined(root: string, relative: string, type: 'directory' | 'file'): Promise<string> {
  const segments = relative.split('/')
  if (segments.some(s => !s || s === '.' || s === '..')) throw new Error(`invalid path under ${root}: ${relative}`)
  let path = root
  for (const [idx, segment] of segments.entries()) {
    path = join(path, segment)
    const dir = idx < segments.length - 1 || type === 'directory'
    const st = await lstat(path)
    if (!(dir ? st.isDirectory() : st.isFile())) throw new Error(`expected a real ${dir ? 'directory' : 'regular file'}: ${path}`)
  }
  return path
}

function payloadPath(value: string) {
  const path = value.slice(1)
  if (!value.startsWith('/') || path.split('/').some(p => !component.test(p) || p.endsWith('.')) ||
      /^(efi|loader)(?:\/|$)/i.test(path)) throw new Error(`unsafe or reserved type-1 payload path: ${value}`)
  return path
}

/** Enforce the cmdline-less GPT auto-discovery policy for this install profile. */
export function parseEntry(text: string, arch: Arch): { kernel: string; linux: string; initrds: string[] } {
  const single = new Map<string, string>()
  const initrds: string[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const [, key, value = ''] = /^(\S+)(?:\s+(.*))?$/.exec(line) ?? []
    if (key === 'initrd') {
      if (initrds.length >= 32) throw new Error('too many type-1 initrd files')
      initrds.push(payloadPath(value)); continue
    }
    if (!['title', 'version', 'machine-id', 'sort-key', 'architecture', 'linux', 'options'].includes(key) || single.has(key)) {
      throw new Error(`unsupported or repeated type-1 directive: ${line}`)
    }
    single.set(key, value)
  }
  const version = single.get('version') ?? ''
  const emitted = /^\/seedctl\/([^/]+)\/([^/]+)\/linux$/.exec(single.get('linux') ?? '')
  if (emitted && slotName(emitted[1]) !== version) throw new Error('versioned entry does not identify its payload directory')
  const kernel = emitted?.[2] ?? version
  if (!component.test(kernel) || !single.get('title') || !single.get('linux') || !initrds.length) {
    throw new Error('type-1 entry requires title, kernel version, one linux path and at least one initrd')
  }
  if (single.get('options')) throw new Error('type-1 entry must have no kernel cmdline (omit options or leave it empty)')
  const architecture = single.get('architecture')
  if (architecture !== undefined && architecture !== arches[arch].efi) throw new Error(`type-1 architecture is not ${arches[arch].efi}`)
  const linux = payloadPath(single.get('linux')!)
  const seen = new Map<string, string>()
  for (const path of [linux, ...initrds]) {
    let prefix = ''
    for (const [idx, part] of path.split('/').entries()) {
      prefix += part
      const key = prefix.toLowerCase()
      const old = seen.get(key)
      if (old && (old !== prefix || idx === path.split('/').length - 1)) throw new Error(`colliding FAT payload path: ${path}`)
      seen.set(key, prefix)
      prefix += '/'
    }
  }
  const paths = [linux, ...initrds]
  if (paths.some(a => paths.some(b => b.toLowerCase().startsWith(`${a.toLowerCase()}/`)))) throw new Error('payload path is also a directory')
  return { kernel, linux, initrds }
}

type Digest = { bytes: number; sha256: string }
export type BootFile = Digest & { path: string }
export type BootArtifact = BootFile & { input: string }
export type Bundle = {
  id: string; kernel: string; entry: BootFile; entryBytes: Buffer;
  payloads: BootArtifact[]; loaders: BootArtifact[];
  image: { modules: string; kernel: BootFile; loader: BootFile };
}

const maxArtifact = 1024 ** 3 // bounded profile; VFAT cannot store arbitrarily large payloads
const textDigest = (text: string | Buffer): Digest => ({ bytes: Buffer.byteLength(text), sha256: createHash('sha256').update(text).digest('hex') })

export async function fileDigest(file: string): Promise<Digest> {
  const hash = createHash('sha256')
  let bytes = 0
  const fd = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const st = await fd.stat()
    if (!st.isFile() || st.size > maxArtifact) throw new Error(`not a bounded regular boot artifact: ${file}`)
    for await (const chunk of fd.createReadStream({ autoClose: false })) {
      hash.update(chunk); bytes += chunk.length
      if (bytes > st.size) throw new Error(`boot artifact grew while hashing: ${file}`)
    }
    if (bytes !== st.size) throw new Error(`boot artifact changed size: ${file}`)
  } finally { await fd.close() }
  if (!bytes) throw new Error(`empty boot artifact: ${file}`)
  return { bytes, sha256: hash.digest('hex') }
}
const digest = fileDigest

/** Bind the staged entry/kernel to the immutable image; trust its operator-supplied generic initrd. */
export async function inspectBundle(source: string, staged: string, id: string, arch: Arch, inertEntry?: string): Promise<Bundle> {
  const entryPath = `loader/entries/${entryId(id)}`
  const entryFile = await confined(staged, inertEntry ?? entryPath, 'file')
  if ((await lstat(entryFile)).size > 64 * 1024) throw new Error(`unreasonably large entry: ${entryFile}`)
  const entryBytes = await readFile(entryFile)
  return inspectClosure(source, staged, id, arch, entryBytes)
}

async function inspectClosure(source: string, staged: string, id: string, arch: Arch, entryBytes: Buffer): Promise<Bundle> {
  const { kernel, linux, initrds } = parseEntry(new TextDecoder('utf-8', { fatal: true }).decode(entryBytes), arch)
  const entryPath = `loader/entries/${entryId(id)}`
  const modules = `usr/lib/modules/${kernel}`
  await confined(source, modules, 'directory')
  const payloads: BootArtifact[] = []
  for (const path of [linux, ...initrds]) {
    const input = await confined(staged, path, 'file')
    payloads.push({ path, input, ...await digest(input) })
    if (payloads.reduce((n, file) => n + file.bytes, 0) > 2 * maxArtifact) throw new Error('boot payloads exceed 2 GiB profile limit')
  }
  let imageKernel: BootFile | undefined
  for (const candidate of [`boot/vmlinuz-${kernel}`, `usr/lib/modules/${kernel}/vmlinuz`]) {
    if (!(await exists(join(source, candidate)))) continue
    const original = await digest(await confined(source, candidate, 'file'))
    if (original.sha256 === payloads[0].sha256 && original.bytes === payloads[0].bytes) {
      imageKernel = { path: candidate, ...original }; break
    }
  }
  if (!imageKernel) throw new Error(`staged linux bytes do not match the image kernel ${kernel}: ${source}`)
  const efi = arches[arch].efi
  const bootLoader = `usr/lib/systemd/boot/efi/systemd-boot${efi}.efi`
  const loaderPath = (await exists(join(source, `${bootLoader}.signed`))) ? `${bootLoader}.signed` : bootLoader
  const input = await confined(source, loaderPath, 'file')
  // Check the PE/COFF machine field. This is not a Secure Boot signature check.
  const fd = await open(input, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const dos = Buffer.alloc(64), pe = Buffer.alloc(6)
    const { bytesRead } = await fd.read(dos, 0, dos.length, 0)
    if (bytesRead !== dos.length || dos.toString('ascii', 0, 2) !== 'MZ' ||
        (await fd.read(pe, 0, pe.length, dos.readUInt32LE(60))).bytesRead !== pe.length ||
        pe.readUInt32LE(0) !== 0x4550 || pe.readUInt16LE(4) !== (arch === 'amd64' ? 0x8664 : 0xaa64)) {
      throw new Error(`unexpected EFI machine or PE header: ${input}`)
    }
  } finally { await fd.close() }
  const loader = await digest(input)
  const loaders: BootArtifact[] = [`EFI/systemd/systemd-boot${efi}.efi`, `EFI/BOOT/BOOT${efi.toUpperCase()}.EFI`]
    .map(path => ({ path, input, ...loader }))
  const entry = { path: entryPath, ...textDigest(entryBytes) }
  return { id, kernel, entry, entryBytes, payloads, loaders, image: { modules, kernel: imageKernel, loader: { path: loaderPath, ...loader } } }
}

/** A generation is complete only if one native Type-1 entry resolves within its own /boot. */
export async function inspectGeneration(source: string, name: string, arch: Arch): Promise<Bundle> {
  const version = slotName(name), boot = await confined(source, 'boot', 'directory')
  const entries = await confined(boot, 'loader/entries', 'directory')
  const names = (await readdir(entries)).filter(n => /\.conf$/i.test(n))
  if (names.length !== 1) throw new Error('generation needs exactly one boot/loader/entries/*.conf')
  const input = await confined(boot, `loader/entries/${entryId(names[0])}`, 'file')
  if ((await lstat(input)).size > 64 * 1024) throw new Error('unreasonably large generation boot entry')
  // The native entry selects the kernel and records initrd order. The seed
  // uses EFI GPT auto-discovery and does not copy build-time command lines.
  const native = new TextDecoder('utf-8', { fatal: true }).decode(await readFile(input)).split(/\r?\n/)
    .filter(line => !/^\s*options(?:\s|$)/.test(line)).join('\n')
  const old = await inspectClosure(source, boot, names[0], arch, Buffer.from(native)), id = `debian-${version}.conf`
  const prefix = `seedctl/${version}/${old.kernel}`
  const payloads = old.payloads.map((f, i) => ({ ...f, path: `${prefix}/${i === 0 ? 'linux' : `initrd-${i}`}` }))
  const entryBytes = Buffer.from(`title Debian ${version}\nversion ${version}\narchitecture ${arches[arch].efi}\nsort-key debian\n` +
    `linux /${payloads[0].path}\n` + payloads.slice(1).map(f => `initrd /${f.path}\n`).join(''))
  return { ...old, id, payloads, entryBytes, entry: { path: `loader/entries/${id}`, ...textDigest(entryBytes) } }
}

export async function generationSlotBoot(parent: string, slot: string, name: string, arch: Arch): Promise<Bundle> {
  const [original, child] = await Promise.all([inspectGeneration(parent, name, arch), inspectGeneration(slot, name, arch)])
  if (!equal(manifest(original), manifest(child))) throw new Error('candidate boot closure does not match its RO parent')
  return child
}

export type Manifest = { id: string; kernel: string; entry: BootFile; artifacts: BootFile[]; image: Bundle['image'] }
export function manifest(bundle: Bundle): Manifest {
  return { id: bundle.id, kernel: bundle.kernel, entry: bundle.entry,
    artifacts: [...bundle.payloads, ...bundle.loaders].map(({ path, bytes, sha256 }) => ({ path, bytes, sha256 })), image: bundle.image }
}

export async function inspectPreparedBoot(parent: string, slot: string, boot: string, entry: string, arch: Arch, inertEntry?: string): Promise<Bundle> {
  const original = await inspectBundle(parent, boot, entry, arch, inertEntry)
  const child = await inspectBundle(slot, boot, entry, arch, inertEntry)
  if (!equal(manifest(original), manifest(child))) throw new Error('candidate boot closure does not match its RO parent (kernel paths, bytes or loader differ)')
  return child
}

export async function espCapacity(esp: string, bundle: Bundle, check = true): Promise<{ espAvailable: number; espMinimum: number }> {
  const { bavail, bsize } = await statfs(esp)
  const espAvailable = bavail * bsize
  const files = [bundle.entry, ...bundle.payloads, ...bundle.loaders]
  const dirs = new Set(['loader/entries', 'loader'])
  for (const file of files) for (let p = dirname(file.path); p !== '.'; p = dirname(p)) dirs.add(p)
  const espMinimum = files.reduce((n, file) => n + Math.ceil(file.bytes / bsize) * bsize, (dirs.size + 4) * bsize + 64 * 1024)
  if (check && espAvailable < espMinimum) throw new Error(`insufficient ESP space: ${espAvailable} available, at least ${espMinimum} required (estimate)`)
  return { espAvailable, espMinimum }
}

/** Exclusive file creation; useful for FAT staging and same-directory transactions. */
export async function writeNew(path: string, value: Buffer | string, mode = 0o644): Promise<void> {
  const f = await open(path, 'wx', mode)
  try { await f.writeFile(value); await f.sync() } finally { await f.close() }
}

/** Stage outside the loader's discovery suffix. Leave all written paths on any failure. */
type Staged = { entry: string; pin: string; pinText: string }
export function stagingNames(id: string, attempt: string): Staged {
  return { entry: `loader/entries/.seedctl-${attempt}.tmp`, pin: `loader/.seedctl-${attempt}.tmp`, pinText: `# seedctl first install\ntimeout 5\ndefault ${id}\n` }
}

export async function stageEsp(esp: string, bundle: Bundle, attempt: string, rebind: () => Promise<void>): Promise<Staged> {
  await rebind()
  if ((await readdir(esp)).length) throw new Error('ESP is not blank')
  await espCapacity(esp, bundle)
  for (const artifact of [...bundle.payloads, ...bundle.loaders]) {
    await rebind()
    const dest = join(esp, artifact.path)
    await mkdir(dirname(dest), { recursive: true })
    const parent = dirname(artifact.path)
    if (parent !== '.') await confined(esp, parent, 'directory')
    await copyFile(artifact.input, dest, constants.COPYFILE_EXCL)
    await checkArtifact(esp, artifact)
  }
  await rebind()
  await mkdir(join(esp, 'loader/entries'), { recursive: true })
  const { entry, pin, pinText } = stagingNames(bundle.id, attempt)
  await writeNew(join(esp, 'loader/entries.srel'), 'type1\n')
  await writeNew(join(esp, entry), bundle.entryBytes)
  await writeNew(join(esp, pin), pinText)
  await flush(esp)
  await rebind()
  await verifyStaged(esp, bundle, { entry, pin, pinText })
  return { entry, pin, pinText }
}

export function stagedFiles(bundle: Bundle, staged: Staged): BootFile[] {
  return [...manifest(bundle).artifacts, { ...bundle.entry, path: staged.entry },
    { path: staged.pin, ...textDigest(staged.pinText) }, { path: 'loader/entries.srel', ...textDigest('type1\n') }]
}

export async function verifyStaged(esp: string, bundle: Bundle, staged: Staged): Promise<void> {
  for (const file of stagedFiles(bundle, staged)) await checkArtifact(esp, file)
  if (await exists(join(esp, 'loader/loader.conf')) || !(await readdir(join(esp, 'loader/entries'))).every(name => name === staged.entry.split('/').at(-1))) {
    throw new Error('published loader entry or pin found during staging')
  }
}

export async function checkArtifact(root: string, expected: BootFile): Promise<void> {
  const actual = await digest(await confined(root, expected.path, 'file'))
  if (actual.bytes !== expected.bytes || actual.sha256 !== expected.sha256) throw new Error(`boot artifact changed: ${expected.path}`)
}

/** Publish on the same filesystem without replacing files; mv may report a skipped move as success. */
export async function publishNew(root: string, from: string, to: string): Promise<void> {
  await command('mv', ['-T', '--no-clobber', '--', join(root, from), join(root, to)])
  if (await exists(join(root, from))) throw new Error(`refusing to overwrite existing path: ${join(root, to)}`)
}
