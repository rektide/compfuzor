import assert from 'node:assert/strict'
import { chmod, mkdtemp, mkdir, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { guestPoweroff, guestReceipt, rehearseBridge } from '../../files/seedctl/bridge-rehearse.ts'
import { openBridgeSource } from '../../files/seedctl/bridge-source.ts'
import { bridgeBinding, bridgeReceipt, bridgeVerdict, readyDigest, storedUpdateReady, updateReady, verifyBridgeReceipt } from '../../files/seedctl/pair.ts'

const ID = '00000000-0000-4000-8000-000000000001'
const checksum = 'a'.repeat(64)
const part = { partuuid: ID, uuid: ID, bytes: 1048576 }
const slot = { id: 257, name: 'g1', uuid: ID, parentUuid: ID, receivedUuid: null, sendUuid: ID, creationTransid: '1', readOnly: false }
const artifact = { path: 'loader/entries/old.conf', sha256: checksum, bytes: 1 }
const boot = { id: 'old.conf', kernel: '7.1-old', entry: artifact, artifacts: Array.from({ length: 4 }, () => artifact),
  image: { modules: 'usr/lib/modules/7.1-old', kernel: artifact, loader: artifact } }
const old = { slotPath: 'image/seed/amd64/20261122', parentPath: 'image/seed/amd64/20261122-ro', slot, parent: { ...slot, readOnly: true }, boot, pinStyle: 'first' }
const next = { ...old, slotPath: 'image/seed/amd64/20261123', parentPath: 'image/seed/amd64/20261123-ro', slot: { ...slot, id: 259 },
  boot: { ...boot, id: 'new.conf', kernel: '7.2-new' }, pinStyle: 'update' }
const binding = bridgeBinding({ policy: 'ovmf-rehearsed-v2', profile: 'same-machine-v1', target: { diskUuid: ID, bios: part, esp: part, swap: part, root: part },
  arch: 'amd64', candidate: ID, old, next, nextParentGeneration: '1' })
const ready = updateReady({ version: 2, kind: 'seed-update-ready', binding, slotGeneration: '2' })
const run = `bridge-${ID}`, readySha256 = readyDigest(ready)
const guest = bridgeVerdict({ version: 2, kind: 'seed-bridge-guest', run, readySha256, checkedAt: '2026-11-22T00:01:02Z',
  observed: { kernel: boot.kernel, entry: boot.id, rootId: next.slot.id, slotUuid: next.slot.uuid, espPartUuid: ID, rootFsUuid: ID,
    userspace: 'multi-user.target', deviceConfig: 'matched', boot: 'pass' } })
const frame = (s: string, runId = run) => `SEEDCTL-BRIDGE ${runId} BEGIN\n${s}\nSEEDCTL-BRIDGE ${runId} PASS\n`
const json = JSON.stringify(guest, null, 2)

test('private channel accepts the run-specific guest verdict separately from the host proof', () => {
  assert.deepEqual(guestReceipt(frame(json), run, ready), guest)
  assert.deepEqual(guestReceipt(frame(json).replace(/\n/g, '\r\n'), run, ready), guest)
})

test('requires one source and rejects raw scratch with a block disk', { skip: !process.getuid?.() }, async () => {
  const opts = { workDir: '/nonexistent', confirm: ID, candidate: ID, timeout: '1' }
  await assert.rejects(rehearseBridge(opts), /exactly one/)
  await assert.rejects(rehearseBridge({ ...opts, image: 'file', disk: '/dev/null' }), /exactly one/)
  await assert.rejects(rehearseBridge({ ...opts, image: 'file', scratchFormat: 'invalid' }), /scratch-format must be/)
  await assert.rejects(rehearseBridge({ ...opts, disk: '/dev/null', scratchFormat: 'raw' }), /only supported with --image/)
})

test('backing path stays on the opened inode when the user path is replaced', { skip: !process.getuid?.() }, async () => {
  const root = resolve('.test-agent/seed-bridge-tool')
  await mkdir(root, { mode: 0o700, recursive: true })
  const wd = await mkdtemp(join(root, 'source-test-'))
  const image = join(wd, 'image.raw')
  try {
    await writeFile(image, Buffer.alloc(512, 1), { mode: 0o600 })
    const source = await openBridgeSource({ image, confirm: ID, uid: process.getuid!(), wd,
      signal: new AbortController().signal, run: async () => '' })
    try {
      await rename(image, join(wd, 'old.raw'))
      await writeFile(image, Buffer.alloc(512, 2), { mode: 0o600 })
      assert.equal((await readFile(source.pinned))[0], 1)
      await assert.rejects(source.stable(), /source image changed/)
    } finally { await source.close() }
  } finally { await rm(wd, { recursive: true }) }
})

test('refuses missing, fake, ambiguous, stale and mismatched bridge evidence', () => {
  const bad = ['', `SEEDCTL-BRIDGE ${run} FAIL probe\n`, frame('{}'), frame(json, 'bridge-other'), frame(json) + frame(json),
    frame(JSON.stringify({ ...guest, run: `bridge-${ID.replace(/1$/, '2')}` })), frame(JSON.stringify({ ...guest, readySha256: 'b'.repeat(64) })),
    frame(json + ' '.repeat(128 * 1024))]
  for (const channel of bad) assert.throws(() => guestReceipt(channel, run, ready))
})

for (const change of [{ entry: next.boot.id }, { kernel: next.boot.kernel }, { rootId: old.slot.id }, { slotUuid: 'f' + ID.slice(1) },
  { espPartUuid: 'f' + ID.slice(1) }, { rootFsUuid: 'f' + ID.slice(1) }, { userspace: 'initrd.target' }]) {
  test(`wrong observed ${Object.keys(change)[0]} cannot earn a bridge verdict`, () => {
    assert.throws(() => guestReceipt(frame(JSON.stringify({ ...guest, observed: { ...guest.observed, ...change } })), run, ready))
  })
}

test('only a v2 receipt with both cold and guest evidence can authorize forward selection', () => {
  const cold = { run, slotGeneration: ready.slotGeneration, readySha256 }
  const proof = bridgeReceipt({ version: 2, kind: 'seed-bridge-rehearsal', binding, cold, guest })
  assert.doesNotThrow(() => verifyBridgeReceipt(proof, ready))
  assert.throws(() => verifyBridgeReceipt(proof, { ...ready, slotGeneration: '3' }), /exact cold prepared inputs/)
  const legacyBinding = { ...binding, policy: 'ovmf-rehearsed-v1', projection: checksum }
  const legacyReady = { ...ready, version: 1, binding: legacyBinding }
  assert.deepEqual(storedUpdateReady(legacyReady), legacyReady)
  assert.throws(() => updateReady(legacyReady), /unsupported/)
  const { espPartUuid, rootFsUuid, userspace, ...legacyObserved } = guest.observed
  for (const value of [guest, { ...proof, cold: null }, { ...proof, guest: null },
    { version: 1, kind: 'seed-bridge-boot', binding: legacyBinding, run, checkedAt: guest.checkedAt, observed: legacyObserved }]) {
    assert.throws(() => bridgeReceipt(value), /unsupported/)
  }
})

test('QEMU exit or reset is not a guest poweroff', () => {
  const event = (reason: string, guest = true) => JSON.stringify({ event: 'SHUTDOWN', data: { reason, guest } })
  assert.equal(guestPoweroff('{"return": {}}\r\n' + event('guest-shutdown')), true)
  for (const input of ['', '{"return": {}}', event('guest-reset'), event('host-signal', false), event('guest-shutdown') + '\n' + event('guest-shutdown')]) {
    assert.equal(guestPoweroff(input), false)
  }
})

test('rejects symlinks, special files and broadly readable input before claiming a workspace', { skip: !process.getuid?.() }, async () => {
  const root = resolve('.test-agent/seed-bridge-tool')
  await mkdir(root, { mode: 0o700, recursive: true })
  const workDir = await mkdtemp(join(root, 'input-test-'))
  try {
    await writeFile(join(workDir, 'public.raw'), Buffer.alloc(512), { mode: 0o644 })
    await chmod(join(workDir, 'public.raw'), 0o644)
    await symlink(join(workDir, 'public.raw'), join(workDir, 'alias.raw'))
    for (const image of [join(workDir, 'public.raw'), join(workDir, 'alias.raw'), '/dev/null']) {
      await assert.rejects(rehearseBridge({ image, workDir, confirm: ID, candidate: ID, timeout: '1' }), /private, singly-linked regular file/)
    }
    assert.deepEqual((await readdir(workDir)).sort(), ['alias.raw', 'public.raw'])
  } finally { await rm(workDir, { recursive: true }) }
})
