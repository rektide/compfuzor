import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { switchPosition } from '../../files/seedctl/pair.ts'
import { bridgeProjection } from '../../files/seedctl/same-machine.ts'

const old = { rootId: 257, pin: 'old.conf', slot: 'old', slotUuid: 'old', entry: 'old', kernel: 'old' }
const next = { rootId: 259, pin: 'new.conf', slot: 'new', slotUuid: 'new', entry: 'new', kernel: 'new' }

test('selector states permit only root-first forward and old-pin-first rollback', () => {
  const forward = [[257, 'old.conf', false], [259, 'old.conf', false], [259, 'old.conf', true], [259, 'new.conf', true]] as const
  const rollback = [[259, 'new.conf', true], [259, 'old.conf', true], [257, 'old.conf', true]] as const
  for (const [direction, states] of [['forward', forward], ['rollback', rollback]] as const) {
    const publish = direction === 'forward'
    for (const root of [5, 257, 259, 260]) for (const pin of ['old.conf', 'new.conf', 'outsider.conf']) for (const entry of [false, true]) {
      const expected = states.findIndex(s => s[0] === root && s[1] === pin && s[2] === entry)
      const inspect = () => switchPosition(direction, root, pin, entry, old, next, publish)
      if (expected < 0) assert.throws(inspect, /third\/unrecognized/)
      else assert.equal(inspect(), expected)
    }
  }
})

test('bridge projection binds real boot input bytes, not regenerated files or private device values', async () => {
  await mkdir(resolve('.test-agent/seedctl-update'), { recursive: true })
  const root = await mkdtemp(resolve('.test-agent/seedctl-update/projection.'))
  try {
    for (const dir of ['boot', 'etc/ssh', 'usr/lib/modules/old']) await mkdir(resolve(root, dir), { recursive: true })
    await writeFile(resolve(root, 'usr/lib/modules/old/a.ko'), 'module contents A')
    const initial = await bridgeProjection(root)
    for (const p of ['etc/.updated', 'etc/ld.so.cache', 'etc/machine-id', 'etc/ssh/ssh_host_ed25519_key']) {
      await writeFile(resolve(root, p), 'synthetic excluded value')
    }
    assert.equal(await bridgeProjection(root), initial)
    await writeFile(resolve(root, 'usr/lib/modules/old/a.ko'), 'module contents B')
    assert.notEqual(await bridgeProjection(root), initial)
  } finally { await rm(root, { recursive: true }) }
})
