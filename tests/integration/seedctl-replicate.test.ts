import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { type Snapshot } from '../../files/seedctl/btrfs.ts'
import { parseMounts } from '../../files/seedctl/devices.ts'
import { checkReceive, checkUniqueParent, requireCompression } from '../../files/seedctl/replicate.ts'

const cli = fileURLToPath(new URL('../../files/seedctl/cli.ts', import.meta.url))
const btrfs = new URL('../../files/seedctl/btrfs.ts', import.meta.url).href
const upstream = '6f2f5a2c-8e04-0b43-811c-4285146e475d'
const local = 'c6620346-7cc0-5a40-9898-2eb1e4470bcf'

test('replicate refuses ambiguous modes and unsafe relative paths before native probes', () => {
  const run = (args: string[]) => spawnSync(process.execPath, [cli, 'replicate', ...args], { env: { PATH: '' }, encoding: 'utf8' })
  assert.equal(run(['--help']).status, 0)
  const common = ['--source', '/a/base', '--top', '/b', '--into', 'archive', '--dry-run']
  for (const rest of [[], ['--parent', '/a/p'], ['--received-parent', '/b/p'], ['--full', '--parent', '/a/p', '--received-parent', '/b/p']]) {
    const r = run([...common, ...rest])
    assert.equal(r.status, 1)
    assert.match(r.stderr, /choose --full or both/)
  }
  assert.match(run([...common, '--into', 'next', '--full']).stderr, /duplicate --into/)
  assert.match(run(['--source', '/a/base', '--top', '/b', '--into', 'archive/../escape', '--dry-run', '--full']).stderr, /safe relative/)
})

test('receiver compression, RO/UUID/transid and filesystem-wide uniqueness checks', () => {
  const mount = parseMounts('123 1 0:51 / /mnt rw - btrfs /dev/loop0 rw,compress-force=zstd:3,subvolid=5')[0]
  assert.equal(requireCompression(mount, 'any'), 'zstd:3')
  assert.equal(requireCompression(mount, 'zstd:3'), 'zstd:3')
  assert.throws(() => requireCompression(mount, 'zstd:9'), /required zstd:9/)
  assert.throws(() => requireCompression({ ...mount, superOptions: [] }, 'any'), /not configured/)
  assert.equal(requireCompression({ ...mount, superOptions: [] }, 'none'), null)
  const source = { sendUuid: upstream, sendTransid: '9007199254740993' } as Snapshot
  const received = { path: '/b/p', readOnly: true, receivedUuid: upstream, sendTransid: source.sendTransid } as Snapshot
  assert.doesNotThrow(() => checkReceive(source, received))
  assert.throws(() => checkReceive(source, { ...received, readOnly: false }), /expected a RO receive/)
  assert.throws(() => checkReceive(source, { ...received, receivedUuid: local }), /expected a RO receive/)
  assert.throws(() => checkReceive(source, { ...received, sendTransid: '9007199254740994' }, source.sendTransid), /transaction differs/)
  const list = `ID 256 gen 8 top level 5 received_uuid ${upstream} uuid ${local} path archive/p`
  assert.doesNotThrow(() => checkUniqueParent(`${list}\nID 257 gen 9 top level 5 received_uuid -          uuid ${local} path archive/n`, upstream, 256))
  assert.throws(() => checkUniqueParent(`${list}\n${list.replace('256', '257')}`, upstream, 256), /ambiguous/)
})

test('checked transfer rejects send failure, peer signal, EPIPE, spawn error and parent interrupt; reaps peers', async t => {
  const scratch = fileURLToPath(new URL('../../.test-agent/seedctl-primitives', import.meta.url))
  await mkdir(scratch, { recursive: true })
  const fixture = await mkdtemp(join(scratch, 'children.'))
  t.after(() => rm(fixture, { recursive: true, force: true }))
  const fake = join(fixture, 'btrfs')
  await writeFile(join(fixture, 'package.json'), '{"type":"commonjs"}\n')
  await writeFile(fake, `#!${process.execPath}
const fs = require('node:fs');
const [verb, ...args] = process.argv.slice(2);
const dir = process.env.CASE_DIR, mode = process.env.CASE_MODE;
fs.writeFileSync(dir + '/' + verb + '.pid', String(process.pid));
if (verb === 'send') {
  const stream = Buffer.concat([Buffer.from('btrfs-stream\\0'), Buffer.from([2, 0, 0, 0, 5])]);
  if (mode === 'epipe') {
    const data = Buffer.alloc(32 * 1024 * 1024);
    stream.copy(data);
    process.stdout.on('error', () => setInterval(() => {}, 1000));
    process.stdout.write(data);
  } else if (mode === 'peer-signal' || mode === 'interrupt') {
    process.on('SIGTERM', () => {});
    process.stdout.write(stream);
    setInterval(() => {}, 1000);
  } else if (mode === 'send-fail') {
    process.stdout.write(stream, () => {
      process.stdout.end();
      setTimeout(() => process.exit(7), 400);
    });
  } else process.stdout.end(stream);
} else if (mode === 'epipe') {
  setTimeout(() => process.exit(0), 200);
} else if (mode === 'peer-signal' || mode === 'interrupt') {
  process.stdin.once('data', () => mode === 'peer-signal' ? process.kill(process.pid, 'SIGTERM') : process.kill(process.ppid, 'SIGTERM'));
  process.stdin.resume();
} else {
  process.stdin.resume();
  process.stdin.on('end', () => {
    console.error('receiving snapshot child uuid=${upstream}, ctransid=20 parent_uuid=${local}, parent_ctransid=19');
    fs.writeFileSync(dir + '/receiver-consumed', JSON.stringify(args));
  });
}
`, { mode: 0o755 })
  const cases = [
    ['success', /18/], ['send-fail', /btrfs send failed: exit 7/], ['peer-signal', /btrfs receive failed: SIGTERM/],
    ['epipe', /EPIPE|ECONNRESET|ERR_STREAM_PREMATURE_CLOSE/], ['interrupt', /transfer interrupted/], ['spawn', /spawn btrfs ENOENT/],
  ] as const
  for (const [mode, expected] of cases) {
    const dir = join(fixture, mode)
    await mkdir(dir)
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', `
      import { transfer } from ${JSON.stringify(btrfs)};
      try { console.log(JSON.stringify(await transfer('/src/child', '/dst', '/dst/archive', '/src/parent'))); }
      catch (err) { console.error(err.message); process.exitCode = 1; }
    `], { env: { PATH: mode === 'spawn' ? dir : fixture, CASE_DIR: dir, CASE_MODE: mode }, encoding: 'utf8', timeout: 5000 })
    assert.equal(r.status, mode === 'success' ? 0 : 1, `${mode}: ${r.error ?? r.stderr}`)
    assert.match(r.stderr + r.stdout, expected)
    if (mode === 'send-fail' || mode === 'success') {
      assert.deepEqual(JSON.parse(await readFile(join(dir, 'receiver-consumed'), 'utf8')), ['-v', '-m', '/dst', '/dst/archive'])
    }
    if (mode !== 'spawn') for (const role of ['send', 'receive']) {
      const pid = Number(await readFile(join(dir, `${role}.pid`), 'utf8'))
      assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
    }
  }
})
