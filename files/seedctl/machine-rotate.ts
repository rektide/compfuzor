/** Upgrade machine-owned packages without changing image boot selectors. */
import { randomUUID } from 'node:crypto'
import { readdir, readlink, rename, rmdir, symlink, unlink } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { command, below } from './devices.ts'
import { idleDisk, observeDisk } from './disk.ts'
import { exists, confined } from './boot.ts'
import { installMachineSeed, machinePackageIds, machinePackages, machineSeedLeaf, observeMachineSeed } from './machine-seed.ts'
import { pairJournal, selectedEndpoint, statePath } from './pair.ts'
import { sameData } from './plan-store.ts'
import { statePaths, stateVolumeFacts } from './seed-profile.ts'
import { flush, heldCommand, slotName } from './slots.ts'
import { withUpdate } from './update.ts'

type Options = { disk: string; top: string; esp: string; confirm: string; version: string; seed: string }
export async function rotateMachine(o: Options): Promise<{ machine: string; previous: string }> {
  const version = slotName(o.version), artifact = await observeMachineSeed(o.seed)
  return withUpdate(o, async s => {
    const t = s.target, top = t.rootMount.path, disk = await observeDisk(o.disk)
    if ([top, t.espMount.path].some(p => p === o.seed || below(o.seed, p))) throw new Error('supply the new seed archive outside the machine being upgraded')
    const j = await pairJournal(t.rootMount), { selected } = await selectedEndpoint(s, j)
    const paths = await statePaths(top, selected.slotPath), before = await stateVolumeFacts(top, paths)
    const family = dirname(paths.machine), current = join(top, family, 'current'), old = join(top, paths.machine)
    const next = `${family}/${version}`, dest = join(top, next)
    const check = async () => {
      await s.rebind()
      await idleDisk(disk, [t.rootMount, t.espMount], true)
      if (!sameData(before, await stateVolumeFacts(top, paths)) || await readlink(current) !== basename(old)) throw new Error('persistent stores changed during machine rotation')
    }
    const valid = async (path: string) => {
      await machinePackageIds(path)
      if (!sameData(await observeMachineSeed(join(path, machineSeedLeaf)), artifact)) throw new Error('machine revision has a different installed seed')
      await confined(path, 'usr/local/bin/seedctl', 'file')
      await confined(path, 'usr/local/bin/mount-options', 'file')
    }
    await check()
    if (next === paths.machine) { await valid(dest); return { machine: next, previous: next } }
    const names = (await readdir(join(top, family))).filter(n => n !== 'current').sort()
    if (version < names.at(-1)!) throw new Error('machine rotation requires the newest dated name')
    if (!await exists(dest)) {
      const ids = await machinePackageIds(old)
      const nested = (await command('btrfs', ['subvolume', 'list', '-o', old])).split('\n').map(line => Number(/^ID (\d+) /.exec(line)?.[1]))
      if (!sameData(ids.sort((a, b) => a - b), nested.sort((a, b) => a - b))) throw new Error('extra nested machine subvolumes need an independent backup/restore policy')
      const stage = join(await statePath(top, ['.seedctl', 'machine'], true), `${version}-${randomUUID()}`)
      await check()
      await heldCommand(s.lock, 'btrfs', ['subvolume', 'snapshot', '--', old, stage])
      for (const pkg of machinePackages) await rmdir(join(stage, 'opt', pkg)) // Nonrecursive snapshot stubs, not the old packages.
      await unlink(await confined(stage, machineSeedLeaf, 'file'))
      for (const leaf of ['bin/seedctl', 'bin/repart', 'bin/mount-options', 'bin/mise', 'share/man/man1/mise.1']) {
        const path = join(stage, 'usr/local', leaf)
        if (await exists(path)) await unlink(await confined(stage, `usr/local/${leaf}`, 'file'))
      }
      await installMachineSeed(stage, o.seed, artifact, s.lock, check)
      await valid(stage)
      await check()
      await heldCommand(s.lock, 'mv', ['-T', '--no-clobber', '--', stage, dest])
      if (await exists(stage)) throw new Error('machine version appeared during publication')
      await flush(top)
    } else if (!(await stateVolumeFacts(top, { ...paths, machine: next })).machine) {
      throw new Error('existing machine version is not a writable subvolume')
    }
    // If interrupted after publishing the dated volume, the next invocation
    // verifies and selects it. Until then, the previous pointer still boots.
    await valid(dest)
    const tmp = join(await statePath(top, ['.seedctl', 'machine']), `.current-${randomUUID()}`)
    // Put the symlink into its final directory via rename; its target is
    // deliberately relative to where the name will live, not to staging.
    await symlink(version, tmp)
    await check()
    await rename(tmp, current)
    await flush(top)
    if ((await statePaths(top, selected.slotPath)).machine !== next) throw new Error('machine pointer readback differs')
    return { machine: next, previous: paths.machine }
  })
}
