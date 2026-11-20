import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canonicalData, idKind, planId, readPlan } from '../../files/seedctl/plan-store.ts'
import { array, diskIdentity, literal, record, relativePath } from '../../files/seedctl/plan-schema.ts'
import { decodeInstall } from '../../files/seedctl/install-plan.ts'
import { decodeLayout } from '../../files/seedctl/layout.ts'
import { seedFormatArgs } from '../../files/seedctl/repart-args.ts'

test('canonical plan IDs preserve ordered lists, ignore object key insertion and separate kinds', async () => {
  const install = { kind: 'first-install', version: 1, policyRevision: 1, ordered: ['a', 'b'] } as const
  assert.equal(canonicalData(install), '{"kind":"first-install","ordered":["a","b"],"policyRevision":1,"version":1}')
  const id = planId(install)
  assert.equal(id, planId({ ordered: ['a', 'b'], version: 1, policyRevision: 1, kind: 'first-install' } as typeof install))
  assert.notEqual(id, planId({ ...install, ordered: ['b', 'a'] } as unknown as typeof install))
  assert.notEqual(id, planId({ ...install, kind: 'layout' }))
  assert.equal(idKind(id), 'first-install')
  assert.throws(() => idKind(`../${id}`), /invalid plan ID/)
  await assert.rejects(readPlan('/no-store-needed', id, 'layout', decodeLayout), /wrong plan kind/)
  assert.throws(() => canonicalData({ bad: undefined }), /non-canonical/)
  assert.throws(() => canonicalData({ bad: NaN }), /non-canonical/)
})

test('plan readers reject unknown fields, unsafe paths, weak identity and invalid native args', () => {
  const shape = record({ version: literal(1), paths: array(relativePath, 1, 2) })
  assert.deepEqual(shape({ version: 1, paths: ['boot/foo', 'tree-2'] }), { version: 1, paths: ['boot/foo', 'tree-2'] })
  for (const path of ['../x', '/x', 'x/./b', '.', 'x//b', 'x/../b']) assert.throws(() => shape({ version: 1, paths: [path] }), /schema/)
  assert.throws(() => shape({ version: 1, paths: ['a'], argv: [] }), /schema/)
  assert.throws(() => decodeInstall({ version: 2, kind: 'first-install', policyRevision: 1 }), /schema/)
  assert.throws(() => decodeLayout({ version: 1, kind: 'first-install', policyRevision: 1 }), /schema/)
  const storage = { bytes: 1024, logicalSector: 512, physicalSector: 512, gpt: null, partitions: [] }
  assert.throws(() => diskIdentity({ ...storage, medium: { kind: 'hardware', model: 'disk', transport: null, serial: null, wwn: null } }), /schema/)
  assert.throws(() => seedFormatArgs('evil --copy-source=/nowhere', false), /invalid layout seed/)
  const uuid = 'd36d0fcd-f442-4db9-a531-055cf00586fd'
  const preview = seedFormatArgs(uuid, true), apply = seedFormatArgs(uuid, false)
  assert.deepEqual(apply, preview.map(a => a === '--dry-run=yes' ? '--dry-run=no' : a))
})
