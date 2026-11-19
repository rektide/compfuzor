import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { link, lstat, mkdir, mkdtemp, readFile, readlink, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'

const scratch = fileURLToPath(new URL('../../.test-agent/seedctl-firstboot', import.meta.url))
const cli = fileURLToPath(new URL('../../files/seedctl/cli.ts', import.meta.url))
const invoke = (...args: string[]) => spawnSync(process.execPath, [cli, 'firstboot', ...args], { encoding: 'utf8' })

async function write(root: string, path: string, data = `${path}: fixture\n`) {
  await mkdir(join(root, path, '..'), { recursive: true })
  await writeFile(join(root, path), data)
}

async function fixture(t: TestContext) {
  await mkdir(scratch, { recursive: true })
  const base = await mkdtemp(join(scratch, 'case.'))
  t.after(() => rm(base, { recursive: true, force: true }))
  const root = join(base, 'seed root')
  await mkdir(join(root, 'var'), { recursive: true })
  await write(root, 'etc/passwd')
  return { base, root }
}

type Row = { id: string; path: string; status: string; selected: boolean; reason?: string }
function rows(result: ReturnType<typeof invoke>): Row[] {
  assert.equal(result.status, 0, result.stderr)
  return (JSON.parse(result.stdout) as { entries: Row[] }).entries
}
const status = (result: ReturnType<typeof invoke>) => Object.fromEntries(rows(result).map(e => [e.id, e.status]))

test('list needs no target and matches the catalog only; includes union and excludes win', () => {
  const result = invoke('list', '--json', '--exclude', 'vconsole', '--include', '/etc/*.conf',
    '--include', 'etc/localtime', '--exclude', '/etc/hostnam?')
  assert.deepEqual(rows(result).map(e => [e.id, e.path, e.selected, e.reason]), [
    ['locale', '/etc/locale.conf', true, undefined],
    ['vconsole', '/etc/vconsole.conf', false, 'excluded by --exclude'],
    ['timezone', '/etc/localtime', true, undefined],
    ['hostname', '/etc/hostname', false, 'excluded by --exclude'],
  ])
  assert.equal(invoke('--help').status, 0)
  assert.equal(invoke('plan', '--help').status, 0)
  assert.match(invoke('list', '--root', '/').stderr, /Unknown option/)
  assert.match(invoke('list', '--include', '../etc/*').stderr, /invalid --include/)
  assert.match(invoke('list', '--include', '/etc/Locale.conf').stderr, /matches no catalog/)
  assert.match(invoke('list', '--exclude', 'typo').stderr, /matches no catalog/)
  for (const path of ['/etc/machine-id', '/etc/passwd', '/etc/shadow', '/etc/default/locale', '/etc/kernel/cmdline']) {
    assert.match(invoke('list', '--include', path).stderr, /matches no catalog/)
  }
})

test('plan is read-only, reset only applies named leaves, and repeat reports missing', async t => {
  const { root } = await fixture(t)
  const sentinels = [
    'etc/passwd', 'etc/shadow', 'etc/group', 'etc/gshadow', 'etc/machine-id', 'etc/machine-info', 'etc/kernel/cmdline',
    'etc/default/locale', 'etc/locale.conf.d/custom.conf', 'etc/timezone', 'etc/credstore/secret',
    'usr/lib/credstore/firstboot.locale', 'root/.ssh/authorized_keys', 'etc/ssh/ssh_host_key', 'var/lib/dbus/machine-id',
    'var/lib/systemd/random-seed', 'var/lib/systemd/credential.secret', 'var/log/journal/copied', 'etc/fstab', 'etc/hostname',
    'usr/share/zoneinfo/UTC',
  ]
  for (const path of [...sentinels, 'etc/locale.conf']) await write(root, path)
  await symlink('../usr/share/zoneinfo/UTC', join(root, 'etc/localtime'))
  const options = ['--root', root, '--json', '--include', '/etc/*', '--exclude', '/etc/hostname']
  assert.deepEqual(status(invoke('plan', ...options)), {
    locale: 'would-remove', vconsole: 'missing', timezone: 'would-remove', hostname: 'skipped',
  })
  assert.equal(await readFile(join(root, 'etc/locale.conf'), 'utf8'), 'etc/locale.conf: fixture\n')
  assert.equal(await readlink(join(root, 'etc/localtime')), '../usr/share/zoneinfo/UTC')
  assert.deepEqual(status(invoke('reset', ...options)), {
    locale: 'removed', vconsole: 'missing', timezone: 'removed', hostname: 'skipped',
  })
  for (const path of ['etc/localtime', 'etc/locale.conf']) await assert.rejects(lstat(join(root, path)), { code: 'ENOENT' })
  for (const path of sentinels) assert.equal(await readFile(join(root, path), 'utf8'), `${path}: fixture\n`)
  assert.deepEqual(status(invoke('reset', ...options)), {
    locale: 'missing', vconsole: 'missing', timezone: 'missing', hostname: 'skipped',
  })
  await write(root, 'etc/vconsole.conf')
  assert.equal(status(invoke('reset', '--root', root, '--include', 'vconsole', '--json')).vconsole, 'removed')
})

test('timezone symlinks are unlinked without following them; unsafe other leaves are skipped', async t => {
  const { base, root } = await fixture(t)
  const sentinel = join(base, 'external-account-data')
  await writeFile(sentinel, 'keep me')
  await link(join(root, 'etc/passwd'), join(root, 'etc/locale.conf'))
  await symlink(sentinel, join(root, 'etc/localtime'))
  await symlink(sentinel, join(root, 'etc/hostname'))
  await write(root, 'etc/vconsole.conf/child')
  const reset = () => invoke('reset', '--root', root, '--include', '*', '--json')
  assert.deepEqual(status(reset()), { locale: 'skipped', vconsole: 'skipped', timezone: 'removed', hostname: 'skipped' })
  assert.equal(await readFile(sentinel, 'utf8'), 'keep me')
  assert.equal(await readFile(join(root, 'etc/passwd'), 'utf8'), 'etc/passwd: fixture\n')
  assert.equal(await readlink(join(root, 'etc/hostname')), sentinel)
  assert.equal(await readFile(join(root, 'etc/vconsole.conf/child'), 'utf8'), 'etc/vconsole.conf/child: fixture\n')
  await symlink(`${sentinel}.absent`, join(root, 'etc/localtime'))
  assert.equal(status(reset()).timezone, 'removed')
  await write(root, 'etc/localtime')
  assert.equal(status(reset()).timezone, 'removed')
})

test('reset requires an explicit unambiguous offline root and include; refuses symlinked directories', async t => {
  const { base, root } = await fixture(t)
  await write(root, 'etc/hostname')
  await symlink(root, join(base, 'alias'))
  const outer = join(base, 'outer')
  await mkdir(join(outer, 'var'), { recursive: true })
  await symlink(join(root, 'etc'), join(outer, 'etc'))
  const failures: [string[], RegExp][] = [
    [['reset', '--include', 'hostname'], /missing --root/],
    [['reset', '--root', root], /explicit --include/],
    [['reset', '--root', root, '--root', root, '--include', 'hostname'], /duplicate --root/],
    [['reset', '--root', root, '--include', '/etc/passwd'], /matches no catalog/],
    [['plan', '--root', '/'], /offline system, not \//],
    [['reset', '--root', 'relative', '--include', 'hostname'], /canonical absolute path/],
    [['reset', '--root', join(base, 'alias'), '--include', 'hostname'], /symlinks or use a path alias/],
    [['reset', '--root', outer, '--include', 'hostname'], /ENOTDIR|ELOOP/],
  ]
  for (const [args, message] of failures) {
    const result = invoke(...args)
    assert.equal(result.status, 1, result.stderr)
    assert.match(result.stderr, message)
  }
  assert.equal(await readFile(join(root, 'etc/hostname'), 'utf8'), 'etc/hostname: fixture\n')
})

test('rejects bind aliases of live /etc and descendant mounts; plans but cannot reset a read-only mount', async t => {
  const { base, root } = await fixture(t)
  const probe = spawnSync('unshare', ['--user', '--map-root-user', '--mount', 'true'], { encoding: 'utf8' })
  if (probe.status !== 0) return t.skip('private user/mount namespace unavailable')
  await write(root, 'etc/hostname')
  await write(base, 'external')
  const result = spawnSync('unshare', ['--user', '--map-root-user', '--mount', 'sh', '-ceu', `
    node=$1 cli=$2 root=$3 base=$4
    cat_output() { "$node" "$cli" firstboot "$@" 2>&1; }
    mkdir "$base/alias"
    mount --bind /etc "$base/alias"
    if result=$(cat_output plan --root "$base/alias"); then exit 11; fi
    printf '%s\n' "$result"
    umount "$base/alias"
    mount --bind "$base/external" "$root/etc/hostname"
    if result=$(cat_output reset --root "$root" --include hostname); then exit 12; fi
    printf '%s\n' "$result"
    umount "$root/etc/hostname"
    mount --bind "$root" "$root"
    mount -o remount,bind,ro "$root"
    cat_output plan --root "$root" --include hostname
    if result=$(cat_output reset --root "$root" --include hostname); then exit 13; fi
    printf '%s\n' "$result"
  `, 'mount-probe', process.execPath, cli, root, base], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stdout + result.stderr)
  assert.match(result.stdout, /aliases the live system/)
  assert.match(result.stdout, /mounted descendant.+\/etc\/hostname/)
  assert.match(result.stdout, /Firstboot plan .+\(read-only mount\)/)
  assert.match(result.stdout, /target mount is read-only:/)
  assert.equal(await readFile(join(root, 'etc/hostname'), 'utf8'), 'etc/hostname: fixture\n')
  assert.equal(await readFile(join(base, 'external'), 'utf8'), 'external: fixture\n')
})
