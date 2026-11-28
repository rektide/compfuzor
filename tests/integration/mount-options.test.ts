import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmod, link, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('../../files/mount-options/mount-options.ts', import.meta.url))
const scratch = fileURLToPath(new URL('../../.test-agent/mount-options/', import.meta.url))
async function fixture(t: TestContext) {
  await mkdir(scratch, { recursive: true })
  const dir = await mkdtemp(join(scratch, 'fixture-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}
function run(code: number, ...args: string[]) {
  const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' })
  assert.equal(result.status, code, `${result.stdout}\n${result.stderr}`)
  return result
}
const get = (file: string) => readFile(file, 'utf8')

test('fstab plan, status, and one atomic edit preserve bytes outside selected option fields', async t => {
  const dir = await fixture(t), fstab = join(dir, 'fstab'), spec = join(dir, 'spec.json')
  const original = '# example\r\n\tLABEL=host  /data\\040disk\txfs noatime,ro,ro,nofail   1 2 # note\r\n/dev/altswap none swap sw 0 0'
  await writeFile(fstab, original)
  await chmod(fstab, 0o640)
  await writeFile(spec, JSON.stringify({ '/data\\040disk': { assert: ['ro', 'x-systemd.device-timeout=4s'], remove: ['noatime'] }, none: { remove: ['sw'] } }))
  const args = ['--fstab', fstab, '--spec', spec, '--json']
  const { rows } = JSON.parse(run(0, 'plan', ...args).stdout)
  assert.deepEqual(rows.map((row: { after: string }) => row.after), ['ro,nofail,x-systemd.device-timeout=4s', 'defaults'])
  assert.equal(await get(fstab), original)
  run(1, 'status', ...args)
  const old = await stat(fstab)
  run(0, 'edit', ...args)
  assert.equal(await get(fstab), original.replace('noatime,ro,ro,nofail', rows[0].after).replace('swap sw', 'swap defaults'))
  const now = await stat(fstab)
  assert.notEqual(now.ino, old.ino)
  assert.deepEqual([now.mode, now.uid, now.gid], [old.mode, old.uid, old.gid])
  run(0, 'status', ...args)
  run(0, 'edit', ...args)
  assert.equal((await stat(fstab)).ino, now.ino)
  assert.deepEqual((await readdir(dir)).sort(), ['fstab', 'spec.json'])
})

test('fstab refuses ambiguous/missing selections and edits no part of a bad request', async t => {
  const dir = await fixture(t), fstab = join(dir, 'fstab'), spec = join(dir, 'spec.json')
  const original = 'LABEL=host / xfs defaults 0 1\nLABEL=data /data xfs nofail 0 0\nLABEL=other /data xfs ro 0 0\n'
  await writeFile(fstab, original)
  const edit = ['edit', '--fstab', fstab, '--spec', spec]
  for (const target of ['/data', '/missing']) {
    await writeFile(spec, JSON.stringify({ '/': { assert: ['ro'] }, [target]: { assert: ['nodev'] } }))
    assert.match(run(2, ...edit).stderr, /multiple entries|no fstab entry/)
    assert.equal(await get(fstab), original)
  }
  const direct = ['edit', '--fstab', fstab, '--mount', '/']
  assert.match(run(2, ...direct, '--assert', 'ro\n').stderr, /invalid assert/)
  assert.match(run(2, ...direct, '--assert', 'ro', '--remove', 'ro').stderr, /conflicting keys/)
  const foreign = join(dir, 'foreign')
  await symlink(fstab, foreign)
  assert.match(run(2, 'edit', '--fstab', foreign, '--mount', '/', '--assert', 'ro').stderr, /regular file/)
  await link(fstab, join(dir, 'linked'))
  assert.match(run(2, ...direct, '--assert', 'ro').stderr, /single-link/)
  assert.equal(await get(fstab), original)
})

const fragment = '[Unit]\nDescription=Options fixture\n[Mount]\nWhat=tmpfs\nWhere=/srv/data\nType=tmpfs\n'
const unitName = 'srv-data.mount'
const dropName = '50-mount-options.conf'
test('unit retains the complete scalar in an idempotent drop-in and refuses a stale base', async t => {
  const dir = await fixture(t), unit = join(dir, unitName), dropDir = join(dir, `${unitName}.d`), drop = join(dropDir, dropName)
  await writeFile(unit, `${fragment}Options = nodev,size=64M,nosuid\n`)
  await chmod(unit, 0o640)
  const args = ['--unit', unit, '--unit-path', dir, '--assert', 'size=32M', '--remove', 'nosuid']
  const plan = JSON.parse(run(0, 'plan', ...args, '--json').stdout)
  assert.equal(plan.output, drop)
  assert.equal(plan.rows[0].after, 'nodev,size=32M')
  await assert.rejects(stat(dropDir), { code: 'ENOENT' })
  run(1, 'status', ...args)
  run(0, 'edit', ...args)
  assert.equal(await get(unit), `${fragment}Options = nodev,size=64M,nosuid\n`)
  assert.match(await get(drop), /^# mount-options: base-options-sha256=[0-9a-f]{64}\n\[Mount\]\nOptions=nodev,size=32M\n$/)
  const revision = await stat(drop)
  assert.equal(revision.mode & 0o777, 0o640)
  run(0, 'status', ...args)
  run(0, 'edit', ...args)
  assert.equal((await stat(drop)).ino, revision.ino)
  const clear = ['--unit', unit, '--unit-path', dir, '--remove', 'size', '--remove', 'nodev']
  run(0, 'edit', ...clear)
  assert.match(await get(drop), /\nOptions=\n$/)
  run(0, 'status', ...clear)
  await writeFile(unit, `${fragment}Options=nodev,size=16M\n`)
  assert.match(run(2, 'status', ...args).stderr, /base Options= changed/)
  assert.match(await get(drop), /\nOptions=\n$/)
})

test('unit refuses unsupported grammar and all competing files in its declared lookup directories', async t => {
  const dir = await fixture(t), etc = join(dir, 'etc'), usr = join(dir, 'usr')
  await mkdir(etc)
  await mkdir(usr)
  const unit = join(etc, unitName), dropDir = join(etc, `${unitName}.d`)
  const args = ['--unit', unit, '--unit-path', etc, '--unit-path', usr, '--assert', 'nosuid']
  for (const options of ['Options=nodev\nOptions=ro\n', 'Options=nodev,\\\n ro\n', 'Options=size=%H\n', 'Options=nodev,"size=4M"\n']) {
    await writeFile(unit, fragment + options)
    assert.match(run(2, 'edit', ...args).stderr, /unsupported|not supported/)
    await assert.rejects(stat(dropDir), { code: 'ENOENT' })
  }
  await writeFile(unit, fragment)
  assert.match(run(2, 'plan', '--unit', unit, '--unit-path', usr, '--assert', 'ro').stderr, /parent directory/)
  for (const [path, message] of [[unitName, /competing unit fragment/], ['mount.d/.hidden.conf', /competing drop-in/], ['srv-.mount.d/10-foreign.conf', /competing drop-in/], [`${unitName}.d/${dropName}`, /competing drop-in/]] as const) {
    const foreign = join(usr, path)
    await mkdir(join(foreign, '..'), { recursive: true })
    await symlink('/dev/null', foreign)
    assert.match(run(2, 'plan', ...args).stderr, message)
    await rm(foreign)
  }
  await mkdir(dropDir)
  const foreign = join(dropDir, dropName)
  await writeFile(foreign, '[Mount]\nOptions=noauto\n')
  assert.match(run(2, 'edit', ...args).stderr, /unrecognized drop-in/)
  assert.equal(await get(foreign), '[Mount]\nOptions=noauto\n')
})

test('systemd loads the complete override, not a merge with the base scalar', async t => {
  const help = spawnSync('systemd-analyze', ['--help'], { encoding: 'utf8' })
  if (!help.stdout?.includes('--generators')) return t.skip('requires systemd-analyze verify with --generators')
  const dir = await fixture(t), unit = join(dir, unitName)
  await writeFile(unit, fragment.replace('[Unit]', '[Unit]\nDefaultDependencies=no') + 'Options=nodev,nosuid,size=64M\n')
  run(0, 'edit', '--unit', unit, '--unit-path', dir, '--assert', 'size=32M', '--remove', 'nosuid')
  // Static, isolated manager verification; no generators, runtime manager or mount.
  const result = spawnSync('systemd-analyze', ['verify', '--generators=no', '--man=no', unit], {
    encoding: 'utf8', env: { ...process.env, SYSTEMD_UNIT_PATH: dir, SYSTEMD_LOG_LEVEL: 'debug' },
  })
  const output = result.stdout + result.stderr
  assert.equal(result.status, 0, output)
  assert.ok(output.includes(`DropIn Path: ${join(dir, `${unitName}.d`, dropName)}`), output)
  assert.match(output, /^\s*Options: nodev,size=32M$/m)
})
