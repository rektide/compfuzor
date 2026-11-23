import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { appendFile, chmod, chown, link, mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { preflightMachine, preserveMachine, verifySameMachine } from '../../files/seedctl/same-machine.ts'

const archive = process.env.SEEDCTL_WPASUPPLICANT_DEB
const canRead = process.getuid?.() === 0 && process.platform === 'linux'
const home = resolve('.test-agent/seedctl-vendor-helpers')
async function roots() {
  await mkdir(home, { recursive: true })
  const work = await mkdtemp(join(home, 'policy-'))
  const [old, next] = ['old', 'next'].map(n => join(work, n))
  for (const root of [old, next]) {
    await mkdir(join(root, 'etc'), { recursive: true, mode: 0o755 })
    await mkdir(join(root, 'var'), { mode: 0o755 })
    await writeFile(join(root, 'etc/passwd'), '')
  }
  await writeFile(join(old, 'etc/machine-id'), `${'1'.repeat(32)}\n`)
  return { work, old, next }
}

test('absent and empty supplicant directories remain supported; Wi-Fi files and directory aliases do not', { skip: !canRead }, async () => {
  const { work, old, next } = await roots()
  const dir = join(next, 'etc/wpa_supplicant')
  try {
    await preflightMachine(old, next)
    await mkdir(dir, { mode: 0o755 })
    await chmod(dir, 0o755)
    await preflightMachine(old, next)
    await chmod(dir, 0o775)
    await assert.rejects(preflightMachine(old, next), /wpa_supplicant/)
    await chmod(dir, 0o755)
    await writeFile(join(dir, 'wpa_supplicant.conf'), 'dummy credential configuration')
    await assert.rejects(preflightMachine(old, next), /Wi-Fi configuration is not supported/)
    const alias = join(work, 'alias')
    await rename(dir, alias)
    await symlink(alias, dir)
    await assert.rejects(preflightMachine(old, next), /wpa_supplicant/)
  } finally { await rm(work, { recursive: true }) }
})

test('a private empty iwd hotspot scaffold is not a device profile', { skip: !canRead }, async () => {
  const { work, old, next } = await roots()
  try {
    const iwd = join(old, 'var/lib/iwd'), hotspot = join(iwd, 'hotspot')
    await mkdir(hotspot, { recursive: true, mode: 0o700 })
    await preflightMachine(old, next)
    await preserveMachine(old, next, async () => {})
    const { lstat } = await import('node:fs/promises')
    await assert.rejects(lstat(join(next, 'var/lib/iwd')), { code: 'ENOENT' })
    await chmod(hotspot, 0o755)
    await assert.rejects(verifySameMachine(old, next), /private iwd hotspot scaffold/)
    await chmod(hotspot, 0o700)
    await writeFile(join(hotspot, 'test.psk'), 'dummy profile')
    await assert.rejects(verifySameMachine(old, next), /not a profile/)
    await rm(join(hotspot, 'test.psk'))
    await writeFile(join(iwd, 'outside.psk'), 'dummy profile')
    await assert.rejects(verifySameMachine(old, next), /iwd profiles are not supported/)
    await rm(join(iwd, 'outside.psk'))
    await rename(hotspot, join(work, 'hotspot-alias'))
    await symlink(join(work, 'hotspot-alias'), hotspot)
    await assert.rejects(verifySameMachine(old, next), /hotspot/)
  } finally { await rm(work, { recursive: true }) }
})

test('preserve only the exact supported hybrid OpenSSH host-key pair', { skip: !canRead }, async () => {
  const { work, old, next } = await roots()
  const path = 'etc/ssh/ssh_host_mldsa44_ed25519_key'
  try {
    await mkdir(join(old, 'etc/ssh'), { mode: 0o755 })
    await writeFile(join(old, path), 'sample private', { mode: 0o600 })
    await assert.rejects(preflightMachine(old, next), /incomplete host key pair/)
    await writeFile(join(old, `${path}.pub`), 'sample public', { mode: 0o644 })
    await preserveMachine(old, next, async () => {})
    assert.equal(await readFile(join(next, path), 'utf8'), 'sample private')
    await verifySameMachine(old, next)
    await writeFile(join(old, `${path}-unknown`), 'not a host key', { mode: 0o600 })
    await assert.rejects(preflightMachine(old, next), /unsupported network or host-key layout/)
  } finally { await rm(work, { recursive: true }) }
})

test('real locked Debian package helpers are image-owned, never preserved as device files', { skip: !canRead || !archive }, async () => {
  const { work, old, next } = await roots()
  try {
    const deb = resolve(archive!)
    const hash = execFileSync('sha256sum', ['--', deb], { encoding: 'utf8' }).split(/\s/)[0]
    assert.equal(hash, '9047c31efebe502440b7f3ed7099efc7a34061aca03ef3f500ad958261d5c5c4')
    const payload = execFileSync('dpkg-deb', ['--fsys-tarfile', deb], { maxBuffer: 10 * 1024 * 1024 })
    const install = (root: string) => execFileSync('tar', ['-xf', '-', '-C', root, './etc/wpa_supplicant'], { input: payload })
    install(old)
    install(next)
    await preflightMachine(old, next)
    await preserveMachine(old, next, async () => {})
    await verifySameMachine(old, next)
    const dir = join(next, 'etc/wpa_supplicant'), helper = join(dir, 'functions.sh')
    // A generation can omit these image-owned scripts; preservation never copies them back.
    await rm(dir, { recursive: true })
    await preserveMachine(old, next, async () => {})
    const { lstat } = await import('node:fs/promises')
    await assert.rejects(lstat(dir), { code: 'ENOENT' })
    install(next)
    await chmod(helper, 0o755)
    await assert.rejects(verifySameMachine(old, next), /pinned Debian package helper bytes and mode/)
    await chmod(helper, 0o644)
    await chown(helper, 65534, 0)
    await assert.rejects(verifySameMachine(old, next), /functions\.sh/)
    await chown(helper, 0, 0)
    const alias = join(work, 'helper-alias')
    await link(helper, alias)
    await assert.rejects(verifySameMachine(old, next), /functions\.sh/)
    await rm(alias)
    await rename(helper, alias)
    await assert.rejects(verifySameMachine(old, next), /complete set/)
    await symlink(alias, helper)
    await assert.rejects(verifySameMachine(old, next), /functions\.sh/)
    await rm(helper)
    await rename(alias, helper)
    await appendFile(helper, '# local override\n')
    await assert.rejects(verifySameMachine(old, next), /pinned Debian package helper bytes and mode/)
    await appendFile(join(old, 'etc/wpa_supplicant/ifupdown.sh'), '# local override\n')
    await rm(dir, { recursive: true })
    install(next)
    await assert.rejects(preflightMachine(old, next), /pinned Debian package helper bytes and mode/)
  } finally { await rm(work, { recursive: true }) }
})
