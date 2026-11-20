import { execFile } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { release } from 'node:os'
import { promisify } from 'node:util'
import type { LiveEvidence } from './status.ts'

const exec = promisify(execFile)
const loaderGuid = '4a67b082-0a4c-41cf-b6c7-440b29bb8c4f'
export async function loaderVariable(name: 'LoaderEntrySelected' | 'LoaderDevicePartUUID'): Promise<string> {
  const bytes = await readFile(`/sys/firmware/efi/efivars/${name}-${loaderGuid}`)
  // efivarfs prefixes the UTF-16LE loader value with four attribute bytes.
  const value = bytes.toString('utf16le', 4).replace(/\0+$/, '')
  if (!value || value.length > 512 || /[\x00-\x20\x7f]/.test(value)) throw new Error(`invalid ${name}`)
  return value
}
async function output(cmd: string, args: string[]): Promise<string> {
  const { stdout } = await exec(cmd, args, { env: { ...process.env, LC_ALL: 'C' }, timeout: 5000 })
  return stdout.trim()
}

/** btrfs-progs uses a special spelling for the filesystem top level. */
export function defaultRoot(text: string): string {
  if (/^ID 5 \(FS_TREE\)$/.test(text)) return '/'
  const path = /^ID \d+ gen \d+ top level \d+ path (.+)$/.exec(text)?.[1]
  if (!path) throw new Error('unrecognized btrfs get-default output')
  return `/${path}`
}

/** Inspect kernel mountinfo without a pathname lookup that could trigger autofs. */
export function espMounted(info: string): boolean {
  return info.split('\n').some(line => line.split(' ')[4] === '/efi' && line.includes(' - vfat '))
}

/** Read observations independently: an unavailable loader must not hide the running root. */
export async function collectLive(): Promise<LiveEvidence> {
  const notes: string[] = []
  async function observe<T>(label: string, read: () => Promise<T>): Promise<T | null> {
    try { return await read() } catch (error) {
      notes.push(`${label}: ${error instanceof Error ? error.message.trim() : String(error)}`)
      return null
    }
  }
  const kernel = release()
  const modules = await observe('module directory', async () => {
    try { return (await stat(`/usr/lib/modules/${kernel}`)).isDirectory() }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error }
  })
  const root = await observe('root mount', async () => {
    const text = await output('findmnt', ['--json', '--mountpoint', '/', '--output', 'FSTYPE,FSROOT,UUID'])
    const row = JSON.parse(text).filesystems?.[0]
    if (typeof row?.fstype !== 'string' || typeof row.fsroot !== 'string') throw new Error('missing root mount fields')
    return { filesystem: row.fstype, root: row.fsroot, uuid: row.uuid ?? null }
  })
  const nextRoot = root?.filesystem === 'btrfs' ? await observe('Btrfs default', async () =>
    defaultRoot(await output('btrfs', ['subvolume', 'get-default', '/']))) : null
  const entry = await observe('booted entry', () => loaderVariable('LoaderEntrySelected'))
  const nextEntry = await observe('loader default', async () => {
    if (!espMounted(await readFile('/proc/self/mountinfo', 'utf8'))) throw new Error('no mounted vfat ESP at /efi')
    const entries = JSON.parse(await output('bootctl', ['--esp-path=/efi', '--json=short', 'list']))
    const defaults = entries.filter((e: { isDefault?: boolean }) => e.isDefault === true)
    if (defaults.length !== 1 || typeof defaults[0].id !== 'string') throw new Error('no unique default entry reported')
    return defaults[0].id as string
  })
  return { kernel, modules, filesystem: root?.filesystem ?? null, uuid: root?.uuid ?? null,
    root: root?.root ?? null, defaultRoot: nextRoot, entry, defaultEntry: nextEntry, notes }
}
