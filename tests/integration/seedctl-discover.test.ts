import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { discover } from '../../files/seedctl/discover.ts'

const cli = fileURLToPath(new URL('../../files/seedctl/cli.ts', import.meta.url))
type Disk = Awaited<ReturnType<typeof discover>>['disks'][number]
const guid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, ntSignature = /^[0-9a-f]{8}$/

// The inventory is read from this host, read-only. A GPT disk carries a GUID as its table id and a DOS
// disk the eight hex digits of its NT signature; both used to be reported under the key `gpt`.
test('every whole disk reports its table id as ptuuid, with the table type beside it', async t => {
  const { disks } = await discover()
  if (!disks.length) return t.skip('no whole disk attached')
  for (const disk of disks as Disk[]) {
    assert.equal('gpt' in disk, false, `${disk.device} still reports gpt`)
    assert.equal('ptuuid' in disk, true, `${disk.device} does not report ptuuid`)
    if (disk.table === 'gpt') assert.match(disk.ptuuid ?? '', guid, `${disk.device} is GPT`)
    if (disk.table === 'dos') assert.match(disk.ptuuid ?? '', ntSignature, `${disk.device} is DOS`)
  }
})

test('the text inventory names the table type before its id and never calls a DOS disk GPT', async t => {
  const text = spawnSync(process.execPath, [cli, 'discover'], { encoding: 'utf8' })
  assert.equal(text.status, 0, text.stderr)
  const json = spawnSync(process.execPath, [cli, 'discover', '--json'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  assert.equal(json.status, 0, json.stderr)
  const disks: Disk[] = JSON.parse(json.stdout).disks
  if (!disks.length) return t.skip('no whole disk attached')
  for (const disk of disks) {
    const line = text.stdout.split('\n').find(l => l.startsWith(`${disk.device}  `))
    assert.ok(line, `${disk.device} has no line`)
    assert.ok(line.startsWith(`${disk.device}  ${disk.bytes} B  ${disk.table ?? 'no table'}${disk.ptuuid ? ` ${disk.ptuuid}` : ''}`), line)
    if (disk.table === 'dos') assert.ok(!line.includes('gpt'), line)
  }
})
