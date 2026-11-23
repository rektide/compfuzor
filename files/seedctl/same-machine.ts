/** A narrow offline device policy. No first-boot arm, and no secret material in evidence. */
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { mkdir, open, readdir, readlink, rename, symlink, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { writeNew } from './boot.ts'
import { commandEnv } from './devices.ts'
import { dirFlags, directoryIdentity, fdMount, fdPath, leafStat, sameLeaf, withOfflineRoot } from './offline.ts'
import { flush, ordinaryParents } from './slots.ts'

export const sameMachine = 'same-machine-v1' as const
const alias = 'var/lib/dbus/machine-id'
const locale = ['etc/locale.conf', 'etc/default/locale']
const fixed = ['etc/machine-id', 'etc/hostname', 'etc/hosts', ...locale, 'etc/network/interfaces', 'var/lib/systemd/credential.secret', alias]
const sets = [
  ['etc/ssh', /^ssh_host_(?:rsa|ecdsa|ed25519|dsa|mldsa44_ed25519)_key(?:\.pub)?$/],
  ['etc/systemd/network', /^[\w.-]+\.(?:network|netdev|link)$/],
  ['etc/network/interfaces.d', /^[\w-]+$/],
  ['etc/NetworkManager/system-connections', /^[\w.-]+\.nmconnection$/],
] as const
const disallowedNetwork = ['etc/netplan', 'etc/NetworkManager/conf.d', 'etc/systemd/networkd.conf.d']
const wpaDir = 'etc/wpa_supplicant'
const iwdDir = 'var/lib/iwd', iwdHotspot = `${iwdDir}/hotspot`
// Debian snapshot 20261121T000000Z; wpasupplicant 2:2.11-7 amd64.
// Locked .deb SHA-256: 9047c31efebe502440b7f3ed7099efc7a34061aca03ef3f500ad958261d5c5c4.
// Derived from the package payload, never a root's mutable conffile database.
const wpaHelpers = {
  'action_wpa.sh': [0o755, 'fdfb11ca5fb9231397d25275c5c2d1c3a9b0e091bd103d33946ecf4672b3e85b'],
  'functions.sh': [0o644, '5e1009c23a7a49a28421dc4623f3c42f46e223648e9dcbb9e6206fdd7a69eda8'],
  'ifupdown.sh': [0o755, '9d493c00b36cf074070ac84890390dea850b99108856c25a7e945b46c19664b7'],
} as const
type Leaf = null | { link: string } | { bytes: Buffer; mode: number }

const privateFile = (p: string) => p.endsWith('/credential.secret') || /ssh_host_.*_key$/.test(p) || p.endsWith('.nmconnection')
const invalid = (p: string, why = 'unsupported type, ownership, permissions or size') => new Error(`${sameMachine}: /${p}: ${why}`)

async function tree<T>(root: string, write: boolean, use: (api: {
  names: (rel: string) => Promise<string[]>; get: (rel: string) => Promise<Leaf>; set: (rel: string, leaf: Leaf) => Promise<void>;
}) => Promise<T>, allowLiveReadOnlyAlias = false): Promise<T> {
  return withOfflineRoot(root, write, true, async t => {
    const inDir = async <V>(rel: string, create: boolean, run: (p: string, mode: bigint) => Promise<V>): Promise<V | null> => {
      const parts = rel === '.' ? [] : rel.split('/')
      const path = join(root, ...parts)
      await t.check()
      const mode = rel === 'etc/NetworkManager/system-connections' ? 0o700 : 0o755
      // The caller owns an exclusive offline target. Also pin each immediate
      // parent, and never follow a leaf link or an intervening mount/subvolume.
      await ordinaryParents(root, parts, create, mode)
      if (!await leafStat(path)) return null
      const fd = await open(path, dirFlags)
      try {
        const st = await directoryIdentity(fd, path, t.mountId)
        // The incoming journal root can be a distribution-created setgid
        // systemd-journal directory. We only list it and never copy from it.
        if (st.uid !== 0n || (st.gid !== 0n && rel !== 'var/log/journal') || st.dev !== t.dev || (st.mode & 0o022n)) throw invalid(rel)
        if (rel === wpaDir && (st.mode & 0o7777n) !== 0o755n) throw invalid(rel)
        return await run(fdPath(fd), st.mode & 0o7777n)
      } finally { await fd.close() }
    }
    const read = async (p: string, name: string, rel: string): Promise<Leaf> => {
      const path = `${p}/${name}`
      const st = await leafStat(path)
      if (!st) return null
      if (st.dev !== t.dev || st.uid !== 0n || st.gid !== 0n || st.nlink !== 1n) throw invalid(rel)
      if (st.isSymbolicLink() && (rel === alias || rel === 'etc/default/locale')) {
        const link = await readlink(path)
        const allowed = rel === alias ? ['/etc/machine-id', '../../../etc/machine-id'] : ['/etc/locale.conf', '../locale.conf']
        if (!allowed.includes(link)) throw invalid(rel, 'unsupported alias')
        return { link }
      }
      if (!st.isFile() || st.mode & 0o7022n || !(st.mode & 0o400n) || st.size > 256n * 1024n ||
          (privateFile(rel) && (st.mode & 0o077n || !st.size))) throw invalid(rel)
      const fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
      try {
        if (!sameLeaf(st, await fd.stat({ bigint: true })) || await fdMount(fd) !== t.mountId) throw invalid(rel, 'file changed')
        const bytes = Buffer.alloc(Number(st.size) + 1)
        const { bytesRead } = await fd.read(bytes)
        if (bytesRead !== Number(st.size) || !sameLeaf(st, await fd.stat({ bigint: true }))) throw invalid(rel, 'file changed')
        return { bytes: bytes.subarray(0, bytesRead), mode: Number(st.mode & 0o777n) }
      } finally { await fd.close() }
    }
    const names = async (rel: string) => (await inDir(rel, false, p => readdir(p)))?.sort() ?? []
    const get = async (rel: string) => inDir(dirname(rel), false, p => read(p, rel.split('/').at(-1)!, rel))
    const set = async (rel: string, leaf: Leaf) => {
      if (!write) throw new Error('internal: preservation tree opened for observation')
      await inDir(dirname(rel), leaf !== null, async p => {
        const path = `${p}/${rel.split('/').at(-1)}`
        if (leaf === null) { if (await leafStat(path)) await unlink(path); return }
        const tmp = `${p}/.seedctl-device-${randomUUID()}`
        if ('link' in leaf) await symlink(leaf.link, tmp)
        else {
          // A restrictive mode from the first write. Do not stream secrets to
          // child commands, terminals or serialized diagnostics.
          await writeNew(tmp, leaf.bytes, 0o600)
          const fd = await open(tmp, constants.O_NOFOLLOW | constants.O_RDONLY)
          try { await fd.chmod(leaf.mode); await fd.sync() } finally { await fd.close() }
        }
        await rename(tmp, path)
      })
    }
    await inDir(wpaDir, false, async p => {
      const found = (await readdir(p)).sort(), expected = Object.keys(wpaHelpers).sort()
      if (found.length === 0) return
      if (found.length !== expected.length || found.some((name, i) => name !== expected[i])) {
        throw invalid(wpaDir, 'expected only the complete set of supported Debian package helpers; Wi-Fi configuration is not supported')
      }
      for (const [name, [mode, sha256]] of Object.entries(wpaHelpers)) {
        const rel = `${wpaDir}/${name}`, file = await read(p, name, rel)
        if (!file || !('bytes' in file) || file.mode !== mode || createHash('sha256').update(file.bytes).digest('hex') !== sha256) {
          throw invalid(rel, 'does not match the pinned Debian package helper bytes and mode')
        }
      }
    })
    // Debian's iwd creates an empty hotspot state directory even on a
    // machine with no NIC. Never accept, read or migrate any actual profile.
    const iwd = await names(iwdDir)
    if (iwd.length) {
      if (iwd.length !== 1 || iwd[0] !== 'hotspot') throw invalid(iwdDir, 'iwd profiles are not supported')
      for (const rel of [iwdDir, iwdHotspot]) {
        if (!await inDir(rel, false, async (p, mode) => {
          if (mode !== 0o700n || (rel === iwdHotspot && (await readdir(p)).length)) {
            throw invalid(rel, 'expected empty private iwd hotspot scaffold, not a profile')
          }
          return true
        })) throw invalid(rel, 'iwd hotspot scaffold changed')
      }
    }
    return use({ names, get, set })
  }, allowLiveReadOnlyAlias)
}

async function capture(root: string, image = false, allowLiveReadOnlyAlias = false): Promise<Map<string, Leaf>> {
  return tree(root, false, async ({ get, names }) => {
    const paths = [...fixed]
    for (const rel of disallowedNetwork) if ((await names(rel)).length) throw invalid(rel, 'network layout not supported')
    for (const [dir, pattern] of sets) {
      for (const name of await names(dir)) {
        if (pattern.test(name)) paths.push(`${dir}/${name}`)
        else if (dir !== 'etc/ssh' || name.startsWith('ssh_host_')) throw invalid(dir, 'unsupported network or host-key layout')
      }
    }
    if (paths.length > 256) throw invalid('etc', 'device allowlist exceeds file limit')
    const found = new Map<string, Leaf>()
    for (const p of paths) {
      // Fresh CI images may have a zero-length machine-id stub. It is wholly
      // replaced, not interpreted as a configured identity.
      if (image && p === 'etc/machine-id') {
        const st = await leafStat(join(root, p))
        if (st?.isFile() && st.uid === 0n && st.gid === 0n && st.nlink === 1n && st.size === 0n && !(st.mode & 0o7022n)) continue
      }
      found.set(p, await get(p))
    }
    if (!image) {
      const id = found.get('etc/machine-id')
      if (!id || !('bytes' in id) || !/^[a-f0-9]{32}\n?$/.test(id.bytes.toString()) || /^0{32}/.test(id.bytes.toString())) throw invalid('etc/machine-id', 'initialized machine ID required')
      const dbus = found.get(alias)
      if (dbus && 'bytes' in dbus && dbus.bytes.toString().trim() !== id.bytes.toString().trim()) throw invalid(alias, 'not the same machine ID')
      for (const [p, leaf] of found) if (leaf && p.startsWith('etc/ssh/ssh_host_')) {
        const other = p.endsWith('.pub') ? p.slice(0, -4) : `${p}.pub`
        if (!found.get(other)) throw invalid('etc/ssh', 'incomplete host key pair')
      }
    } else if (await leafStat(join(root, 'var/lib/systemd/random-seed')) || (await names('var/log/journal')).length) {
      throw invalid('var', 'incoming image must not carry random seed or persistent journals')
    }
    return found
  }, allowLiveReadOnlyAlias)
}

export async function verifySameMachine(current: string, next: string, probeReadOnly = false): Promise<void> {
  const [from, to] = await Promise.all([capture(current), capture(next, false, probeReadOnly)])
  for (const path of new Set([...from.keys(), ...to.keys()])) {
    const a = from.get(path) ?? null, b = to.get(path) ?? null
    const same = !a || !b ? a === b : 'link' in a ? 'link' in b && a.link === b.link : 'bytes' in b && a.mode === b.mode && a.bytes.equals(b.bytes)
    if (!same) throw invalid(path, 'device value or permissions differ; no selector changed')
  }
}

export async function preserveMachine(current: string, next: string, rebind: () => Promise<void>): Promise<void> {
  const [from, to] = await Promise.all([capture(current), capture(next, true)])
  await tree(next, true, async ({ set }) => {
    for (const p of new Set([...from.keys(), ...to.keys()])) { await rebind(); await set(p, from.get(p) ?? null) }
  })
  await flush(next)
  await verifySameMachine(current, next)
}

export async function preflightMachine(current: string, source: string): Promise<void> {
  await Promise.all([capture(current), capture(source, true)])
}

/** Boot-sensitive mutable projection; device values are compared privately, not hashed into the receipt. */
export async function bridgeProjection(root: string): Promise<string> {
  const exclude = [...fixed, 'etc/ssh/ssh_host_*', 'etc/systemd/network', 'etc/network/interfaces.d', 'etc/NetworkManager/system-connections',
    'etc/adjtime', 'etc/resolv.conf', 'etc/.pwd.lock', 'etc/.updated', 'etc/ld.so.cache']
  const paths = ['usr', 'boot', 'etc']
  for (const p of ['bin', 'sbin', 'lib', 'lib64', 'lib32', 'libx32']) if (await leafStat(join(root, p))) paths.push(p)
  // PAX metadata binds capabilities/ACLs too; exclude time fields that change
  // merely by reading or copying. Names and archive order are deterministic.
  const child = spawn('tar', ['--create', '--file=-', '--sort=name', '--one-file-system', '--numeric-owner', '--mtime=@0',
    '--format=pax', '--pax-option=exthdr.name=%d/PaxHeaders/%f,delete=atime,delete=ctime', '--acls', '--xattrs', '--xattrs-include=*',
    ...exclude.map(p => `--exclude=${p}`), '-C', root, '--', ...paths], { env: { ...commandEnv, TAR_OPTIONS: undefined, POSIXLY_CORRECT: undefined }, stdio: ['ignore', 'pipe', 'ignore'] })
  const exit = new Promise<number | null>((ok, fail) => { child.once('error', fail); child.once('close', ok) })
  const hash = createHash('sha256')
  await Promise.all([(async () => { for await (const b of child.stdout) hash.update(b) })(), exit.then(code => {
    if (code !== 0) throw new Error('could not bind boot-sensitive root inputs (GNU tar failed)')
  })])
  return hash.digest('hex')
}
