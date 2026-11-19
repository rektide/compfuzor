/** Resolve and verify the exact type-1 closure; never mirror the staged tree. */
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { constants, type Stats } from 'node:fs'
import { copyFile, lstat, mkdir, open, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { arches, command, type Arch } from './devices.ts'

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
    if (key === 'initrd') { initrds.push(payloadPath(value)); continue }
    if (!['title', 'version', 'machine-id', 'sort-key', 'architecture', 'linux', 'options'].includes(key) || single.has(key)) {
      throw new Error(`unsupported or repeated type-1 directive: ${line}`)
    }
    single.set(key, value)
  }
  const kernel = single.get('version') ?? ''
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
}

async function digest(file: string): Promise<Digest> {
  const hash = createHash('sha256')
  let bytes = 0
  const fd = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    for await (const chunk of fd.createReadStream({ autoClose: false })) { hash.update(chunk); bytes += chunk.length }
  } finally { await fd.close() }
  if (!bytes) throw new Error(`empty boot artifact: ${file}`)
  return { bytes, sha256: hash.digest('hex') }
}

/** Bind the staged entry/kernel to the immutable image; trust its operator-supplied generic initrd. */
export async function inspectBundle(source: string, staged: string, id: string, arch: Arch): Promise<Bundle> {
  const entryPath = `loader/entries/${entryId(id)}`
  const entryFile = await confined(staged, entryPath, 'file')
  if ((await lstat(entryFile)).size > 64 * 1024) throw new Error(`unreasonably large entry: ${entryFile}`)
  const entryBytes = await readFile(entryFile)
  const { kernel, linux, initrds } = parseEntry(new TextDecoder('utf-8', { fatal: true }).decode(entryBytes), arch)
  await confined(source, `usr/lib/modules/${kernel}`, 'directory')
  const payloads = await Promise.all([linux, ...initrds].map(async path => {
    const input = await confined(staged, path, 'file')
    return { path, input, ...await digest(input) }
  }))
  let matches = false
  for (const candidate of [`boot/vmlinuz-${kernel}`, `usr/lib/modules/${kernel}/vmlinuz`]) {
    if (!(await exists(join(source, candidate)))) continue
    const original = await digest(await confined(source, candidate, 'file'))
    if (original.sha256 === payloads[0].sha256) { matches = true; break }
  }
  if (!matches) throw new Error(`staged linux bytes do not match the immutable source kernel ${kernel}`)
  const efi = arches[arch].efi
  const bootLoader = `usr/lib/systemd/boot/efi/systemd-boot${efi}.efi`
  const input = await confined(source, (await exists(join(source, `${bootLoader}.signed`))) ? `${bootLoader}.signed` : bootLoader, 'file')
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
  const entry = { path: entryPath, bytes: entryBytes.length, sha256: createHash('sha256').update(entryBytes).digest('hex') }
  return { id, kernel, entry, entryBytes, payloads, loaders }
}

/** Exclusive file creation; useful for FAT staging and same-directory transactions. */
export async function writeNew(path: string, value: Buffer | string, mode = 0o644): Promise<void> {
  const f = await open(path, 'wx', mode)
  try { await f.writeFile(value); await f.sync() } finally { await f.close() }
}

/** Stage outside the loader's discovery suffix. Leave all written paths on any failure. */
export async function stageEsp(esp: string, bundle: Bundle, attempt: string): Promise<{ entry: string; pin: string; pinText: string }> {
  for (const artifact of [...bundle.payloads, ...bundle.loaders]) {
    const dest = join(esp, artifact.path)
    await mkdir(dirname(dest), { recursive: true })
    const parent = dirname(artifact.path)
    if (parent !== '.') await confined(esp, parent, 'directory')
    await copyFile(artifact.input, dest, constants.COPYFILE_EXCL)
    await checkArtifact(esp, artifact)
  }
  await mkdir(join(esp, 'loader/entries'), { recursive: true })
  const entry = `loader/entries/.seedctl-${attempt}.tmp`
  const pin = `loader/.seedctl-${attempt}.tmp`
  const pinText = `# seedctl first install\ntimeout 5\ndefault ${bundle.id}\n`
  await writeNew(join(esp, 'loader/entries.srel'), 'type1\n')
  await writeNew(join(esp, entry), bundle.entryBytes)
  await writeNew(join(esp, pin), pinText)
  return { entry, pin, pinText }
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
