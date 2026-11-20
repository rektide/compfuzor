/** Shared first-install policy; custody of claims/selection stays with the caller. */
import { constants } from 'node:fs'
import { mkdir, open, readlink, rename, symlink, type FileHandle } from 'node:fs/promises'
import { join } from 'node:path'
import { confined, exists, writeNew } from './boot.ts'
import type { Target } from './devices.ts'
import { identity, verifyIdentity } from './identity.ts'
import { dirFlags, directoryIdentity, fdPath, leafStat, sameLeaf, withOfflineRoot } from './offline.ts'
import { flush, trusted } from './slots.ts'

export const profile = 'seed-first-install' as const
export const legacyState = '.seedctl-first-install'
export const pinPath = 'loader/loader.conf'
export const healer = 'etc/systemd/system/xfs_healer@-.service'

export async function validateImage(root: string): Promise<void> {
  await confined(root, 'etc/passwd', 'file')
  await confined(root, 'var', 'directory')
  const fstab = await exists(join(root, 'etc/fstab'))
  if (fstab && !fstab.isFile()) throw new Error('source /etc/fstab is not a regular file')
  for (const dir of ['efi', 'etc/systemd', 'etc/systemd/system']) if (await exists(join(root, dir))) await confined(root, dir, 'directory')
  const mask = await exists(join(root, healer))
  if (mask && (!mask.isSymbolicLink() || await readlink(join(root, healer)) !== '/dev/null')) throw new Error(`conflicting source Btrfs policy mask: /${healer}`)
}

export function fstabFor(t: Target): string {
  return `# seedctl first install: use the disk's selected Btrfs default\nPARTUUID=${t.root.partuuid} / btrfs compress=zstd:3,ssd,noatime,lazytime 0 1\n` +
    `PARTUUID=${t.boot.partuuid} /efi vfat umask=0077,x-systemd.automount 0 2\nPARTUUID=${t.swap.partuuid} none swap defaults 0 0\n`
}

type Check = () => Promise<void>

async function configTree<T>(slot: string, use: (tree: {
  root: string; etc: FileHandle; system: FileHandle | null; units: FileHandle | null;
  fstab: Awaited<ReturnType<typeof leafStat>>; check: Check;
  directory: (parent: FileHandle, name: string, path: string) => Promise<FileHandle | null>;
}) => Promise<T>, write = true): Promise<T> {
  return withOfflineRoot(slot, write, true, async tree => {
    const pinned: [FileHandle, string][] = [[tree.root, slot], [tree.etc, `${slot}/etc`]]
    const dir = async (fd: FileHandle, path: string) => {
      const st = await directoryIdentity(fd, path, tree.mountId)
      if (!trusted(st) || st.dev !== tree.dev || (path !== slot && (st.ino === 256n || st.ino === 2n))) throw new Error(`unsafe config directory: ${path}`)
    }
    const directory = async (parent: FileHandle, name: string, path: string) => {
      const leaf = `${fdPath(parent)}/${name}`
      const st = await leafStat(leaf)
      if (!st) return null
      if (!st.isDirectory()) throw new Error(`expected a real config directory: ${path}`)
      const fd = await open(leaf, dirFlags)
      pinned.push([fd, path])
      await dir(fd, path)
      return fd
    }
    const check = async () => {
      await tree.check()
      await Promise.all(pinned.map(([fd, path]) => dir(fd, path)))
    }
    try {
      await check()
      await directory(tree.root, 'efi', `${slot}/efi`)
      const root = fdPath(tree.root), etc = fdPath(tree.etc)
      const system = await directory(tree.etc, 'systemd', `${slot}/etc/systemd`)
      const units = system && await directory(system, 'system', `${slot}/etc/systemd/system`)
      if (units) {
        const path = `${fdPath(units)}/${healer.split('/').at(-1)}`
        const mask = await leafStat(path)
        if (mask && (!mask.isSymbolicLink() || mask.nlink !== 1n || mask.uid !== 0n || await readlink(path) !== '/dev/null')) throw new Error(`conflicting policy mask: /${healer}`)
      }
      const fstab = await leafStat(`${etc}/fstab`)
      if (fstab && (!fstab.isFile() || fstab.dev !== tree.dev || fstab.nlink !== 1n || !trusted(fstab))) throw new Error('unsafe config file: /etc/fstab')
      return await use({ root, etc: tree.etc, system, units, fstab, check, directory })
    } finally { await Promise.all(pinned.slice(2).reverse().map(([fd]) => fd.close())) }
  })
}

/** Validate every config branch and identity cleanup before the caller claims effects. */
export async function preflightConfig(slot: string, write = true): Promise<void> {
  await configTree(slot, async () => {
    const plan = await identity('plan', slot)
    if (plan.error) throw new Error(`identity preflight at ${JSON.stringify(plan.error.path)}: ${plan.error.message}`)
  }, write)
}

export async function configureSlot(slot: string, fstab: string, attempt: string, rebind: Check, mode: 'first-install' | 'same-machine' = 'first-install'): Promise<void> {
  if (mode === 'first-install') await preflightConfig(slot)
  await configTree(slot, async tree => {
    const check = async () => { await rebind(); await tree.check() }
    await check()
    if (!(await leafStat(`${tree.root}/efi`))) await mkdir(`${tree.root}/efi`)
    await check()
    const etc = fdPath(tree.etc)
    if (!tree.system) await mkdir(`${etc}/systemd`)
    // The descriptor anchors both remaining write parents, including when just created.
    const system = tree.system ?? await tree.directory(tree.etc, 'systemd', `${slot}/etc/systemd`)
    if (!system) throw new Error('/etc/systemd disappeared after creation')
    await check()
    if (!tree.units) await mkdir(`${fdPath(system)}/system`)
    const units = tree.units ?? await tree.directory(system, 'system', `${slot}/etc/systemd/system`)
    if (!units) throw new Error('/etc/systemd/system disappeared after creation')
    await check()
    const mask = `${fdPath(units)}/${healer.split('/').at(-1)}`
    if (!(await leafStat(mask))) await symlink('/dev/null', mask)
    await check()
    const temporary = `${etc}/.seedctl-fstab-${attempt}`, dest = `${etc}/fstab`
    await writeNew(temporary, fstab)
    await check()
    const now = await leafStat(dest)
    if (tree.fstab ? !now || !sameLeaf(tree.fstab, now) : now) throw new Error('/etc/fstab changed after preflight')
    await rename(temporary, dest)
    await check()
    if (mode === 'first-install') {
      const armed = await identity('arm', slot)
      if (armed.error) throw new Error(`identity ${armed.status} at ${JSON.stringify(armed.error.path)}: ${armed.error.message}; removed ${JSON.stringify(armed.removed)}`)
    }
  })
  await rebind()
  await flush(slot)
  await verifyConfig(slot, fstab, mode)
  await rebind()
}

export async function verifyConfig(slot: string, fstab: string, mode: 'first-install' | 'same-machine' = 'first-install'): Promise<void> {
  await configTree(slot, async tree => {
    if (!tree.units || !tree.fstab || tree.fstab.size !== BigInt(Buffer.byteLength(fstab)) || !(await leafStat(`${tree.root}/efi`))) {
      throw new Error('prepared slot configuration is missing /efi, fstab or policy mask')
    }
    const fd = await open(`${fdPath(tree.etc)}/fstab`, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      if (!sameLeaf(tree.fstab, await fd.stat({ bigint: true })) || await fd.readFile('utf8') !== fstab ||
          await readlink(`${fdPath(tree.units)}/${healer.split('/').at(-1)}`) !== '/dev/null') throw new Error('prepared slot configuration does not match the first-install policy')
    } finally { await fd.close() }
    if (mode === 'first-install') await verifyIdentity(slot)
    await tree.check()
  }, false)
}
