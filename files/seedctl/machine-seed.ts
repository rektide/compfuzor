/** Local, operator-trusted package input. Never extract a seed obtained from an image generation. */
import { constants } from 'node:fs'
import { copyFile, mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { FileHandle } from 'node:fs/promises'
import { confined, fileDigest } from './boot.ts'
import { localVolume } from './btrfs.ts'
import { canonical, flush, heldCommand } from './slots.ts'
import { leafStat } from './offline.ts'

export const machineSeedLeaf = 'var/local/seedctl/machine-seed.tar'
export const machinePackages = ['compfuzor-toolkit', 'repart-main', 'mount-options'] as const
export type SeedArtifact = { bytes: number; sha256: string }
export async function observeMachineSeed(path: string): Promise<SeedArtifact> {
  await canonical(path)
  const st = await leafStat(path)
  if (!st?.isFile() || (st.mode & 0o022n) !== 0n) throw new Error('machine seed must be a trusted regular archive, not writable by group or others')
  return fileDigest(path)
}

export async function machinePackageIds(machine: string): Promise<number[]> {
  const revisions = await Promise.all(machinePackages.map(async name => {
    const path = await confined(machine, `opt/${name}`, 'directory'), st = await leafStat(path)
    const v = await localVolume(path)
    const text = await readFile(await confined(path, 'README.md', 'file'), 'utf8')
    if (st?.ino !== 256n || v.readOnly || !/^Compfuzor revision [0-9a-f]{7,40}\n$/.test(text)) throw new Error(`not an installed machine package: ${name}`)
    return { id: v.id, text }
  }))
  if (new Set(revisions.map(r => r.text)).size !== 1) throw new Error('installed machine package revisions differ')
  return revisions.map(r => r.id)
}

export async function installMachineSeed(machine: string, source: string, expected: SeedArtifact, lock: FileHandle, check: () => Promise<void>): Promise<void> {
  const artifact = join(machine, machineSeedLeaf)
  await check()
  await mkdir(dirname(artifact), { mode: 0o700 }).catch(async (e: NodeJS.ErrnoException) => {
    const st = await leafStat(dirname(artifact))
    if (e.code !== 'EEXIST' || !st?.isDirectory() || st.uid !== 0n || (st.mode & 0o077n) !== 0n) throw e
  })
  await copyFile(source, artifact, constants.COPYFILE_EXCL)
  const actual = await observeMachineSeed(artifact)
  if (actual.sha256 !== expected.sha256 || actual.bytes !== expected.bytes) throw new Error('reviewed machine seed changed before install')
  for (const name of machinePackages) {
    await check()
    await heldCommand(lock, 'btrfs', ['subvolume', 'create', '--', join(machine, 'opt', name)])
  }
  await check()
  // The archive is trusted package input from the installer, not a tarball
  // supplied by the target or network. Restrict its install surface to these
  // named packages and the public commands, not other machine state.
  await heldCommand(lock, 'tar', ['--extract', '--file', artifact, '--directory', machine, '--same-permissions',
    '--', ...machinePackages.map(name => `opt/${name}`), 'usr/local'])
  await machinePackageIds(machine)
  await confined(machine, 'usr/local/bin/seedctl', 'file')
  await confined(machine, 'usr/local/bin/mount-options', 'file')
  await flush(machine)
  await check()
}
