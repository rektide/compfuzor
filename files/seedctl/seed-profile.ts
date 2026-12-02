/** Shared first-install policy; custody of claims/selection stays with the caller. */
import { constants } from 'node:fs'
import { chmod, mkdir, open, readdir, readlink, rename, symlink, type FileHandle } from 'node:fs/promises'
import { basename, join, relative } from 'node:path'
import { localVolume } from './btrfs.ts'
import { command, type Target } from './devices.ts'
import { confined, exists, writeNew } from './boot.ts'
import { identity, verifyIdentity } from './identity.ts'
import { legacySeedCompression, seedCompression, type SeedCompression } from './compression.ts'
import { installMachineSeed, machinePackageIds, type SeedArtifact } from './machine-seed.ts'
import { dirFlags, directoryIdentity, fdPath, leafStat, sameLeaf, withOfflineRoot } from './offline.ts'
import { familyPath, flush, heldCommand, imagePath, ordinaryParents, slotName, trusted } from './slots.ts'

export const profile = 'seed-first-install' as const
export const pinPath = 'loader/loader.conf'
export const healer = 'etc/systemd/system/xfs_healer@-.service'

/** Persistent state sub-volumes laid out beside the slots, typed like the 0pointer scheme. */
export const stateSubvolumes = ['machine', 'home', 'homed'] as const
type Store = typeof stateSubvolumes[number]
export type StatePaths = Record<Store, string>
function stateMap<T>(f: (store: Store) => T): Record<Store, T> {
  return Object.fromEntries(stateSubvolumes.map(name => [name, f(name)])) as Record<Store, T>
}
export function initialState(slot: string): StatePaths {
  const { flavor, arch, version } = imagePath(slot)
  return stateMap(name => `${familyPath(name, flavor, arch)}/${version}`)
}
/** Home and homed keep their creation version. Machine's pointer can advance independently. */
export async function statePaths(top: string, slot: string, allowBlank = false): Promise<StatePaths> {
  const { flavor, arch } = imagePath(slot)
  const entries = await Promise.all(stateSubvolumes.map(async name => {
    const family = familyPath(name, flavor, arch), dir = join(top, family)
    await ordinaryParents(top, family.split('/'))
    const leaves = await readdir(dir).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return []; throw e })
    const versions = leaves.filter(leaf => name !== 'machine' || leaf !== 'current').map(slotName).sort()
    if (allowBlank && !leaves.length) return [name, initialState(slot)[name]] as const
    if (!versions.length || name !== 'machine' && versions.length !== 1) throw new Error(`missing or ambiguous ${name} store in ${family}`)
    let version = versions.at(-1)!
    if (name === 'machine') {
      const pointer = join(dir, 'current'), st = await leafStat(pointer)
      if (!st?.isSymbolicLink() || st.uid !== 0n || !versions.includes(version = await readlink(pointer))) {
        throw new Error('machine current pointer must name a dated machine store in this family')
      }
    }
    return [name, `${family}/${version}`] as const
  }))
  return Object.fromEntries(entries) as StatePaths
}
/** The machine store's trees, named as they are mounted in the boot. */
export const machineTrees = ['opt', 'srv', 'var/local', 'etc/opt', 'usr/local'] as const

/** The mount units a slot gets, with the enablement directory each needs. */
export type PolicyUnit = { name: string; content: string; enable: string | null }

export async function validateImage(root: string): Promise<void> {
  await confined(root, 'etc/passwd', 'file')
  await confined(root, 'var', 'directory')
  const fstab = await exists(join(root, 'etc/fstab'))
  if (fstab && !fstab.isFile()) throw new Error('source /etc/fstab is not a regular file')
  for (const dir of ['efi', 'etc/systemd', 'etc/systemd/system']) if (await exists(join(root, dir))) await confined(root, dir, 'directory')
  const mask = await exists(join(root, healer))
  if (mask && (!mask.isSymbolicLink() || await readlink(join(root, healer)) !== '/dev/null')) throw new Error(`conflicting source Btrfs policy mask: /${healer}`)
  for (const unit of mountUnitNames) {
    if (await exists(join(root, 'etc/systemd/system', unit))) throw new Error(`source already carries the seed mount unit /etc/systemd/system/${unit}`)
  }
  for (const tree of [...machineTrees, 'home', 'var/lib/systemd/home']) {
    if (await exists(join(root, tree)) && (await readdir(await confined(root, tree, 'directory'))).length) {
      throw new Error(`source ships content under a persistent mount: /${tree}`)
    }
  }
}

/**
 * Root and swap are the entries that cannot leave fstab. The initrd mounts the
 * selected Btrfs default sub-volume before the main manager runs, so a mount
 * unit never establishes /; `systemd-remount-fs.service`(8) applies this
 * line's options to the already-mounted root afterwards. Swap is a one-line
 * activation that `systemd-fstab-generator`(8) maps onto swap.target exactly;
 * a `.swap` unit would embed the device identity in its file name and gain
 * nothing while the fstab must exist for the root line anyway.
 */
export function fstabFor(t: Target, compression: SeedCompression = seedCompression): string {
  return `# seedctl first install: use the disk's selected Btrfs default\nPARTUUID=${t.root.partuuid} / btrfs compress=${compression},ssd,noatime,lazytime 0 1\n` +
    `PARTUUID=${t.swap.partuuid} none swap defaults 0 0\n`
}

const requires = 'local-fs.target.requires'

/**
 * The mount units that replace the fstab entries seedctl used to write. What=
 * spells the same GPT partition UUID the fstab spells `PARTUUID=` as udev's
 * stable link, so the device unit exists and the mounts wait for the partition
 * instead of racing udev. The machine store is one sub-volume: it is staged
 * once at /run/machine and its five trees are bind-mounted at the paths they
 * are named for, each bind inheriting the staging mount's Btrfs options. Every
 * persistent mount is required by local-fs.target: a missing or broken store
 * must fail the boot loudly rather than shadow it with an empty directory.
 * /efi alone is lazy — the ESP is touched only by boot-loader updates — and
 * keeps the automount semantics the fstab line had.
 */
export function mountUnits(t: Target, state: StatePaths, compression: SeedCompression = seedCompression): PolicyUnit[] {
  const subvolumeOptions = `compress=${compression},ssd,noatime`
  const root = `/dev/disk/by-partuuid/${t.root.partuuid}`, esp = `/dev/disk/by-partuuid/${t.boot.partuuid}`
  const subvolume = (name: string, where: string, description: string, options: string, comment: string): PolicyUnit => ({
    name, enable: requires,
    content: `# seedctl first install: ${comment}\n[Unit]\nDescription=${description}\n\n[Mount]\nWhat=${root}\nWhere=${where}\nType=btrfs\nOptions=${options}\n\n[Install]\nRequiredBy=local-fs.target\n`,
  })
  const bind = (name: string, where: string, description: string): PolicyUnit => ({
    name, enable: requires,
    content: `# seedctl first install: ${where} from the persistent machine store\n[Unit]\nDescription=${description}\nRequires=run-machine.mount\nAfter=run-machine.mount\n\n[Mount]\nWhat=/run/machine${where === '/' ? '' : where}\nWhere=${where}\nType=none\nOptions=bind\n\n[Install]\nRequiredBy=local-fs.target\n`,
  })
  return [
    {
      name: 'run-machine.mount', enable: null,
      content: `# seedctl first install: the machine store, staged for its bind mounts\n[Unit]\nDescription=Machine subvolume (persistent local additions)\n\n[Mount]\nWhat=${root}\nWhere=/run/machine\nType=btrfs\nOptions=subvol=${state.machine.replace(/[^/]+$/, 'current')},${subvolumeOptions}\n`,
    },
    bind('opt.mount', '/opt', '/opt from the machine subvolume'),
    bind('srv.mount', '/srv', '/srv from the machine subvolume'),
    bind('var-local.mount', '/var/local', '/var/local from the machine subvolume'),
    bind('etc-opt.mount', '/etc/opt', '/etc/opt from the machine subvolume'),
    bind('usr-local.mount', '/usr/local', '/usr/local from the machine subvolume'),
    subvolume('home.mount', '/home', 'Persistent home subvolume (/home)', `subvol=${state.home},${subvolumeOptions},nodev,nosuid`, '/home from the persistent home subvolume'),
    subvolume('var-lib-systemd-home.mount', '/var/lib/systemd/home', 'Homed state subvolume (/var/lib/systemd/home)', `subvol=${state.homed},${subvolumeOptions},nodev,nosuid,noexec`, "homed's records and signing keys, persistent across slot changes"),
    {
      name: 'efi.mount', enable: null,
      content: `# seedctl first install: the ESP, mounted through efi.automount\n[Unit]\nDescription=EFI System Partition\n\n[Mount]\nWhat=${esp}\nWhere=/efi\nType=vfat\nOptions=umask=0077\n`,
    },
    {
      name: 'efi.automount', enable: requires,
      content: `# seedctl first install: mount the ESP only when something reads /efi\n[Unit]\nDescription=Automount the EFI System Partition\n\n[Automount]\nWhere=/efi\n\n[Install]\nRequiredBy=local-fs.target\n`,
    },
  ]
}

/** Every unit file name the policy writes, for source-image conflict checks. */
export const mountUnitNames = ['opt.mount', 'srv.mount', 'var-local.mount', 'etc-opt.mount', 'usr-local.mount', 'home.mount', 'var-lib-systemd-home.mount',
  'run-machine.mount', 'efi.mount', 'efi.automount'] as const

/** The whole slot policy: the shrunken fstab plus its mount units. */
export type SlotPolicy = { fstab: string; units: PolicyUnit[] }
export function policyFor(t: Target, state: StatePaths, compression: SeedCompression = seedCompression): SlotPolicy {
  return { fstab: fstabFor(t, compression), units: mountUnits(t, state, compression) }
}
export async function existingPolicy(t: Target, slot: string): Promise<SlotPolicy> {
  const state = await statePaths(t.rootMount.path, slot)
  const facts = await stateVolumeFacts(t.rootMount.path, state)
  if (stateSubvolumes.some(name => !facts[name])) throw new Error('missing persistent state volume')
  // A same-machine update preserves the exact selected slot policy, including
  // the former level 3 default. Do not take arbitrary edited fstab as policy.
  return configTree(join(t.rootMount.path, slot), async tree => {
    const fstab = fstabFor(t)
    if (!tree.fstab || tree.fstab.size !== BigInt(Buffer.byteLength(fstab)))
      throw new Error('selected slot lacks a supported seed fstab')
    const actual = await readConfigFile(`${fdPath(tree.etc)}/fstab`)
    await tree.check()
    if (actual === fstab) return policyFor(t, state)
    if (actual === fstabFor(t, legacySeedCompression)) return policyFor(t, state, legacySeedCompression)
    throw new Error('selected slot fstab does not match a supported seed policy')
  }, false)
}

/** The identity of one state sub-volume, without its mutable generation. */
export type StateVolume = { name: string; id: number; uuid: string }

async function stateVolume(top: string, name: string): Promise<StateVolume | null> {
  const path = join(top, name), st = await leafStat(path)
  if (!st) return null
  if (st.ino !== 256n || !st.isDirectory() || !trusted(st)) throw new Error(`not a trusted state sub-volume: ${path}`)
  if (await command('btrfs', ['property', 'get', '-ts', path, 'ro']) !== 'ro=false') throw new Error(`state sub-volume must be writable: ${path}`)
  const volume = await localVolume(path)
  return { name, id: volume.id, uuid: volume.uuid }
}

/** Observe the state sub-volumes; absent ones are null, foreign ones are refused. */
export async function stateVolumeFacts(top: string, paths: StatePaths): Promise<Record<Store, StateVolume | null>> {
  const observed = await Promise.all(stateSubvolumes.map(async name => {
    await ordinaryParents(top, paths[name].split('/').slice(0, -1))
    return stateVolume(top, paths[name])
  }))
  return Object.fromEntries(stateSubvolumes.map((name, i) => [name, observed[i]])) as Record<(typeof stateSubvolumes)[number], StateVolume | null>
}

/**
 * Lay out blank home/homed and install the independently rendered machine seed.
 * An existing store is verified, never overwritten by preparing another slot.
 */
export async function ensureStateVolumes(top: string, slot: string, lock: FileHandle, check: () => Promise<void>, seed: { path: string; artifact: SeedArtifact }): Promise<Record<(typeof stateSubvolumes)[number], StateVolume>> {
  const run = (tool: string, args: string[]) => heldCommand(lock, tool, args)
  await check()
  const paths = await statePaths(top, relative(top, slot), true)
  const before = await stateVolumeFacts(top, paths), fresh: string[] = []
  for (const name of stateSubvolumes) {
    if (before[name]) continue
    await ordinaryParents(top, paths[name].split('/').slice(0, -1), true)
    await run('btrfs', ['subvolume', 'create', '--', join(top, paths[name])])
    fresh.push(name)
  }
  await check()
  if (fresh.includes('machine')) {
    const machine = join(top, paths.machine)
    for (const tree of ['etc', 'usr', 'var', ...machineTrees]) {
      await mkdir(join(machine, tree), { mode: 0o755 })
      await chmod(join(machine, tree), 0o755)
    }
    await installMachineSeed(machine, seed.path, seed.artifact, lock, check)
    await symlink(basename(paths.machine), join(top, paths.machine.replace(/[^/]+$/, 'current')))
  } else {
    await machinePackageIds(join(top, paths.machine))
  }
  if (fresh.includes('home')) await chmod(join(top, paths.home), 0o755)
  if (fresh.includes('homed')) await chmod(join(top, paths.homed), 0o700)
  await flush(top)
  await check()
  const after = await stateVolumeFacts(top, await statePaths(top, relative(top, slot)))
  for (const name of stateSubvolumes) {
    const volume = after[name]
    if (!volume || (before[name] && (before[name]!.id !== volume.id || before[name]!.uuid !== volume.uuid))) {
      throw new Error(`state sub-volume ${name} is missing or changed across its layout`)
    }
  }
  return after as Record<(typeof stateSubvolumes)[number], StateVolume>
}

/** The state sub-volumes must still be the ones the policy laid out. */
export async function verifyStateVolumes(top: string, expected: Record<(typeof stateSubvolumes)[number], StateVolume>): Promise<void> {
  const now = await stateVolumeFacts(top, stateMap(name => expected[name].name))
  for (const name of stateSubvolumes) {
    if (!now[name] || now[name]!.id !== expected[name].id || now[name]!.uuid !== expected[name].uuid) {
      throw new Error(`state sub-volume ${name} differs from the reviewed layout`)
    }
  }
}

/** Parse recorded state-volume facts; a record is evidence, not live truth. */
export function decodeStateVolumes(value: unknown, paths: StatePaths): Record<(typeof stateSubvolumes)[number], StateVolume> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid state sub-volume record')
  const source = value as Record<string, unknown>, out = {} as Record<(typeof stateSubvolumes)[number], StateVolume>
  for (const name of stateSubvolumes) {
    const entry = source[name]
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error(`invalid state sub-volume record: ${name}`)
    const v = entry as Record<string, unknown>
    if (v.name !== paths[name] || !Number.isSafeInteger(v.id) || (v.id as number) < 256 || typeof v.uuid !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v.uuid)) {
      throw new Error(`invalid state sub-volume record: ${name}`)
    }
    out[name] = { name: paths[name], id: v.id as number, uuid: v.uuid }
  }
  return out
}

type Check = () => Promise<void>

async function configTree<T>(slot: string, use: (tree: {
  root: string; etc: FileHandle; system: FileHandle | null; units: FileHandle | null; dev: bigint;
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
      return await use({ root, etc: tree.etc, system, units, dev: tree.dev, fstab, check, directory })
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

export async function configureSlot(slot: string, policy: SlotPolicy, attempt: string, rebind: Check, mode: 'first-install' | 'same-machine' = 'first-install'): Promise<void> {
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
    const unitPath = fdPath(units)
    const mask = `${unitPath}/${healer.split('/').at(-1)}`
    if (!(await leafStat(mask))) await symlink('/dev/null', mask)
    await check()
    // Every policy file is published through an exclusive temporary and a rename,
    // its preflight leaf pinned across the write so nothing else can replace it.
    const pinned = new Map<string, Awaited<ReturnType<typeof leafStat>>>()
    const replaceFile = async (dest: string, content: string) => {
      const before = pinned.get(dest) ?? await leafStat(dest)
      pinned.set(dest, before)
      const temporary = `${etc}/.seedctl-policy-${attempt}-${dest.split('/').at(-1)}`
      await writeNew(temporary, content)
      await check()
      const now = await leafStat(dest)
      if (before ? !now || !sameLeaf(before, now) : now) throw new Error(`policy path changed after preflight: ${dest}`)
      await rename(temporary, dest)
      await check()
    }
    const enableLink = async (unit: PolicyUnit) => {
      if (!unit.enable) return
      const directory = `${unitPath}/${unit.enable}`, link = `${directory}/${unit.name}`
      let st = await leafStat(directory)
      if (!st) {
        await mkdir(directory)
        st = await leafStat(directory)
      }
      if (!st?.isDirectory() || !trusted(st) || st.dev !== tree.dev || st.uid !== 0n || st.ino === 256n || st.ino === 2n) {
        throw new Error(`unsafe enablement directory: ${directory}`)
      }
      const before = pinned.get(link) ?? await leafStat(link)
      pinned.set(link, before)
      if (before && (!before.isSymbolicLink() || before.nlink !== 1n || await readlink(link) !== `../${unit.name}`)) {
        throw new Error(`conflicting enablement link: ${link}`)
      }
      if (!before) await symlink(`../${unit.name}`, link)
      await check()
    }
    await replaceFile(`${etc}/fstab`, policy.fstab)
    for (const unit of policy.units) await replaceFile(`${unitPath}/${unit.name}`, unit.content)
    for (const unit of policy.units) await enableLink(unit)
    if (mode === 'first-install') {
      const armed = await identity('arm', slot)
      if (armed.error) throw new Error(`identity ${armed.status} at ${JSON.stringify(armed.error.path)}: ${armed.error.message}; removed ${JSON.stringify(armed.removed)}`)
    }
  })
  await rebind()
  await flush(slot)
  await verifyConfig(slot, policy, mode)
  await rebind()
}

async function readConfigFile(path: string): Promise<string> {
  const fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try { return await fd.readFile('utf8') } finally { await fd.close() }
}

export async function verifyConfig(slot: string, policy: SlotPolicy, mode: 'first-install' | 'same-machine' = 'first-install'): Promise<void> {
  await configTree(slot, async tree => {
    if (!tree.units || !tree.fstab || tree.fstab.size !== BigInt(Buffer.byteLength(policy.fstab)) || !(await leafStat(`${tree.root}/efi`))) {
      throw new Error('prepared slot configuration is missing /efi, fstab or policy mount units')
    }
    if (await readConfigFile(`${fdPath(tree.etc)}/fstab`) !== policy.fstab ||
        await readlink(`${fdPath(tree.units)}/${healer.split('/').at(-1)}`) !== '/dev/null') {
      throw new Error('prepared slot configuration does not match the first-install policy')
    }
    for (const unit of policy.units) {
      const path = `${fdPath(tree.units)}/${unit.name}`, st = await leafStat(path)
      if (!st?.isFile() || st.nlink !== 1n || st.dev !== tree.dev || !trusted(st) || await readConfigFile(path) !== unit.content) {
        throw new Error(`prepared slot configuration is missing or unsafe unit: /etc/systemd/system/${unit.name}`)
      }
      if (unit.enable) {
        const link = `${fdPath(tree.units)}/${unit.enable}/${unit.name}`, ls = await leafStat(link)
        if (!ls?.isSymbolicLink() || ls.nlink !== 1n || ls.uid !== 0n || await readlink(link) !== `../${unit.name}`) {
          throw new Error(`prepared slot configuration is missing enablement for /etc/systemd/system/${unit.name}`)
        }
      }
    }
    if (mode === 'first-install') await verifyIdentity(slot)
    await tree.check()
  }, false)
}
