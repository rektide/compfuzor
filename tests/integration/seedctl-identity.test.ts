import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmod, link, lstat, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { verifyIdentity, type IdentityReport } from '../../files/seedctl/identity.ts'

const scratch = fileURLToPath(new URL('../../.test-agent/seedctl-identity', import.meta.url))
const cli = fileURLToPath(new URL('../../files/seedctl/cli.ts', import.meta.url))
const invoke = (...args: string[]) => spawnSync(process.execPath, [cli, 'identity', ...args], { encoding: 'utf8' })

async function fixture(t: TestContext) {
  await mkdir(scratch, { recursive: true })
  const base = await mkdtemp(join(scratch, 'case.'))
  t.after(() => rm(base, { recursive: true, force: true }))
  const root = join(base, 'offline tree')
  const write = async (name: string, data = 'sentinel') => {
    const path = join(root, name)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, data)
    return path
  }
  await write('etc/passwd')
  await mkdir(join(root, 'var'))
  const run = (mode: string, code = 0): IdentityReport => {
    const result = invoke(mode, '--root', root, '--json')
    assert.equal(result.status, code, result.stderr + result.stdout)
    return JSON.parse(result.stdout)
  }
  return { base, root, write, run }
}

test('preview and arm preserve inode, mode, referents and unrelated configuration; rerun is harmless', async t => {
  const { base, root, write, run } = await fixture(t)
  const id = await write('etc/machine-id', 'f'.repeat(32) + '\n')
  await chmod(id, 0o640)
  const before = await lstat(id)
  const preserve = ['etc/passwd', 'etc/shadow', 'etc/group', 'etc/gshadow', 'etc/ssh/sshd_config', 'etc/ssh/ssh_config',
    'etc/locale.conf', 'etc/vconsole.conf', 'etc/localtime', 'etc/hostname', 'etc/cloud/cloud-init.disabled',
    'etc/fstab', 'etc/kernel/cmdline', 'etc/credstore/user-secret', 'root/.ssh/authorized_keys']
  for (const path of preserve) await write(path)
  const outside = join(base, 'outside')
  await writeFile(outside, 'do not follow')
  await mkdir(join(root, 'var/lib/dbus'), { recursive: true })
  await symlink('../../../etc/machine-id', join(root, 'var/lib/dbus/machine-id'))
  const oldId = '7'.repeat(32)
  const stale = ['etc/ssh/ssh_host_ed25519_key', 'etc/ssh/ssh_host_ed25519_key.pub', 'var/lib/systemd/random-seed',
    'var/lib/systemd/credential.secret', 'var/log/journal/.hidden', `var/log/journal/${oldId}/system.journal`]
  for (const path of stale) await write(path, 'secret fixture payload')
  await symlink(outside, join(root, 'var/log/journal/escape-link'))
  const expected = { dbusMachineId: 1, sshHostKeys: 2, randomSeed: 1, credentialSecret: 1, journalEntries: 4 }
  const plan = run('plan')
  assert.equal(plan.status, 'planned')
  assert.equal(plan.machineId, 'would-write-in-place')
  assert.deepEqual(plan.found, expected)
  assert.equal((await lstat(id)).mtimeMs, before.mtimeMs)
  await assert.rejects(verifyIdentity(root), /stale identity/)
  const armed = run('arm')
  assert.equal(armed.status, 'armed')
  assert.deepEqual(armed.removed, expected)
  assert.doesNotMatch(JSON.stringify(armed), /secret fixture payload|f{32}|7{32}/)
  const after = await lstat(id)
  assert.deepEqual([after.dev, after.ino, after.mode, after.uid, after.gid], [before.dev, before.ino, before.mode, before.uid, before.gid])
  assert.equal(await readFile(id, 'utf8'), 'uninitialized\n')
  assert.equal(await readFile(outside, 'utf8'), 'do not follow')
  for (const path of preserve) assert.equal(await readFile(join(root, path), 'utf8'), 'sentinel')
  for (const path of [...stale, 'var/lib/dbus/machine-id']) await assert.rejects(lstat(join(root, path)), { code: 'ENOENT' })
  assert.deepEqual(await readdir(join(root, 'var/log/journal')), [])
  const again = run('arm')
  assert.ok(Object.values(again.found).every(n => n === 0))
  assert.equal((await lstat(id)).ino, before.ino)
  await verifyIdentity(root)
})

test('missing ID is created exclusively; hardlinks, special journal entries and unsafe parents fail before removal', async t => {
  const { base, root, write, run } = await fixture(t)
  const id = join(root, 'etc/machine-id')
  const key = await write('etc/ssh/ssh_host_ed25519_key')
  const outside = join(base, 'outside')
  await writeFile(outside, 'keep')
  await link(outside, id)
  assert.equal(run('arm', 1).error?.path, '/etc/machine-id')
  assert.equal(await readFile(key, 'utf8'), 'sentinel')
  await rm(id)
  const journal = join(root, 'var/log/journal')
  await mkdir(journal, { recursive: true })
  await chmod(journal, 0o777)
  assert.match(run('arm', 1).error!.message, /unsafe parent/)
  await chmod(journal, 0o755)
  const fifo = join(journal, '.fifo')
  assert.equal(spawnSync('mkfifo', [fifo]).status, 0)
  assert.deepEqual([run('plan', 1).status, run('arm', 1).status], ['refused', 'refused'])
  assert.equal(await readFile(outside, 'utf8'), 'keep')
  assert.equal(await readFile(key, 'utf8'), 'sentinel')
  await assert.rejects(lstat(id), { code: 'ENOENT' })
  await rm(fifo)
  assert.equal(run('plan').machineId, 'would-create')
  assert.equal(run('arm').machineId, 'armed')
  assert.equal(await readFile(id, 'utf8'), 'uninitialized\n')
  assert.equal((await lstat(id)).mode & 0o777, 0o644 & ~process.umask())
})

test('partial error reports the failed path and removed counts, and never claims armed', async t => {
  if (process.geteuid?.() === 0) return t.skip('requires an unprivileged runner for EACCES')
  const { write, run } = await fixture(t)
  const path = await write('etc/machine-id')
  const key = await write('etc/ssh/ssh_host_key')
  await chmod(path, 0o444)
  const report = run('arm', 1)
  assert.equal(report.status, 'failed')
  assert.equal(report.machineId, 'unverified')
  assert.equal(report.removed.sshHostKeys, 1)
  assert.deepEqual([report.error?.path, report.error?.code], ['/etc/machine-id', 'EACCES'])
  assert.equal(await readFile(path, 'utf8'), 'sentinel')
  await assert.rejects(lstat(key), { code: 'ENOENT' })
})

test('mount guards reject live aliases and a bound machine ID; plan is allowed on a RO mount', async t => {
  const { base, root, write } = await fixture(t)
  const args = ['--user', '--map-root-user', '--mount']
  if (spawnSync('unshare', [...args, 'true']).status) return t.skip('private mount namespace unavailable')
  const id = await write('etc/machine-id')
  const key = await write('etc/ssh/ssh_host_key')
  const result = spawnSync('unshare', [...args, 'sh', '-ceu', `
    node=$1 cli=$2 root=$3 base=$4
    seed() { "$node" "$cli" identity "$@"; }
    mkdir "$base/alias"
    mount --bind /etc "$base/alias"
    if seed plan --root "$base/alias"; then exit 21; fi
    umount "$base/alias"
    touch "$base/foreign"
    mount --bind "$base/foreign" "$root/etc/machine-id"
    if seed arm --root "$root"; then exit 22; fi
    umount "$root/etc/machine-id"
    mount --bind "$root" "$root"
    mount -o remount,bind,ro "$root"
    seed plan --root "$root"
    if seed arm --root "$root"; then exit 23; fi
  `, 'probe', process.execPath, cli, root, base], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stdout + result.stderr)
  assert.match(result.stdout, /aliases the live system/)
  assert.match(result.stdout, /mounted descendant.*machine-id/)
  assert.match(result.stdout, /Target is read-only/)
  assert.equal(await readFile(id, 'utf8'), 'sentinel')
  assert.equal(await readFile(key, 'utf8'), 'sentinel')
})
