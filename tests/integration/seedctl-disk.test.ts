import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readlink, rm, stat, symlink } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { byIdLinks, diskCandidates, hardware, hardwareTwins, lunInstance, namespaceMounts, sameHardware, type Block, type DiskIdentity } from '../../files/seedctl/disk.ts'
import { sourceSnapshot } from '../../files/seedctl/btrfs.ts'
import { diskIdentity } from '../../files/seedctl/plan-schema.ts'

const scratch = fileURLToPath(new URL('../../.test-agent/seedctl-disk', import.meta.url))

// One USB bridge with two LUNs that share a model and serial and carry no WWN: the 64G stick's shape.
const row = (name: string, over: Partial<Block> = {}): Block => ({ name, type: 'disk', pkname: null, pttype: null, ptuuid: null, parttype: null,
  partuuid: null, fstype: null, uuid: null, 'maj:min': `8:${name}`, ro: false, size: 2 ** 36, start: null, 'log-sec': 512, 'phy-sec': 512,
  wwn: null, serial: 'P604230-SA12-120A07E', model: 's-talentst3u64sps', tran: 'usb', hctl: '8:0:0:0', mountpoints: [], ...over })
const companion = (over: Partial<Block> = {}): Block => row('sdb', { size: 2 ** 25, hctl: '8:0:0:1', ...over })
const names = (rows: Block[]) => rows.map(b => b.name)
const saved = (b: Block): DiskIdentity => diskIdentity({ medium: hardware(b), bytes: b.size, logicalSector: 512, physicalSector: 512, gpt: null, partitions: [] })

test('the LUN instance drops the SCSI host number and exists only for USB disks', () => {
  assert.equal(lunInstance(row('sda')), '0:0:0')
  assert.equal(lunInstance(companion()), '0:0:1')
  assert.equal(lunInstance(row('sda', { hctl: '14:0:0:0' })), '0:0:0')
  for (const over of [{ tran: 'nvme', hctl: null }, { tran: 'sata', hctl: '3:0:0:0' }, { tran: null, hctl: '3:0:0:0' }, { hctl: null }, { hctl: '8:0:0' }]) {
    assert.equal(lunInstance(row('sda', over)), null)
  }
})

test('a unique serial binds alone', () => {
  const a = row('sda', { serial: 'one' }), b = row('sdb', { serial: 'two' }), rows = [a, b]
  assert.deepEqual(hardwareTwins(hardware(a), a, rows), [])
  assert.deepEqual(names(diskCandidates(saved(a), rows)), ['sda'])
})

test('two LUNs of one bridge differ by instance and a plan selects only its own LUN', () => {
  const data = row('sda'), other = companion(), rows = [data, other]
  assert.deepEqual(hardwareTwins(hardware(data), data, rows), [])
  assert.deepEqual(hardwareTwins(hardware(other), other, rows), [])
  assert.deepEqual(names(diskCandidates(saved(data), rows)), ['sda'])
  assert.deepEqual(names(diskCandidates(saved(other), rows)), ['sdb'])
  assert.equal(sameHardware(hardware(data), hardware(other)), false)
})

test('a plan made on one host number still selects its LUN after a reattach and never the companion', () => {
  const data = row('sda'), rows = [row('sda', { hctl: '21:0:0:0' }), row('sdb', { hctl: '21:0:0:1' })]
  assert.deepEqual(names(diskCandidates(saved(data), rows)), ['sda'])
  assert.deepEqual(names(diskCandidates(saved(companion()), rows)), ['sdb'])
})

test('a shared serial with one instance is still ambiguous, whichever side lacks it', () => {
  const other = companion()
  for (const blank of [{ hctl: null }, { tran: null }]) {
    const bare = row('sda', blank), data = row('sda'), twin = companion(blank), pair = [data, twin]
    // A disk cannot bind while a sibling LUN has no instance to compare.
    assert.deepEqual(names(hardwareTwins(hardware(bare), bare, [bare, other])), ['sdb'])
    assert.deepEqual(names(hardwareTwins(hardware(data), data, pair)), ['sdb'])
    assert.deepEqual(names(hardwareTwins(hardware(twin), twin, pair)), ['sda'])
    // A plan keeps its own LUN and never adopts the sibling.
    assert.deepEqual(names(diskCandidates(saved(data), pair)), ['sda'])
    assert.deepEqual(names(diskCandidates(saved(data), [twin])), [])
    assert.deepEqual(names(diskCandidates(saved(twin), pair)), ['sdb'])
    assert.deepEqual(names(diskCandidates(saved(twin), [data])), [])
  }
})

test('a unique candidate is not enough: the bind-time twin check refuses a sibling without an instance', () => {
  const data = row('sda'), twin = companion({ hctl: null }), rows = [data, twin]
  // findDisk sees one candidate for this plan and then calls bindDisk, whose twin check is what refuses it.
  assert.deepEqual(names(diskCandidates(saved(data), rows)), ['sda'])
  assert.deepEqual(names(hardwareTwins(hardware(data), data, rows)), ['sdb'])
  // With both instances present the same two calls select the data disk and find no twin.
  const other = companion(), whole = [data, other]
  assert.deepEqual(names(diskCandidates(saved(data), whole)), ['sda'])
  assert.deepEqual(names(hardwareTwins(hardware(data), data, whole)), [])
})

test('two physically distinct disks with one serial and one instance still collide', () => {
  const first = row('sda', { hctl: '3:0:0:0' }), second = row('sdc', { hctl: '7:0:0:0' }), rows = [first, second]
  assert.deepEqual(names(hardwareTwins(hardware(first), first, rows)), ['sdc'])
  assert.deepEqual(names(hardwareTwins(hardware(second), second, rows)), ['sda'])
  assert.deepEqual(names(diskCandidates(saved(first), rows)), ['sda', 'sdc'])
})

test('a WWN disk binds by its WWN, and a repeated WWN is a twin', () => {
  const wwn = '0x5000c50015ea71c9'
  const a = row('sda', { wwn, serial: null, tran: 'sata', hctl: '1:0:0:0' }), b = row('sdb', { wwn: '0x5000c50015ea71c8', tran: 'sata', hctl: '2:0:0:0' }), rows = [a, b]
  assert.equal(lunInstance(a), null)
  assert.deepEqual(hardwareTwins(hardware(a), a, rows), [])
  assert.deepEqual(names(diskCandidates(saved(a), rows)), ['sda'])
  const copy = row('sdc', { wwn, serial: null, tran: 'sata', hctl: '4:0:0:0' })
  assert.deepEqual(names(hardwareTwins(hardware(a), a, [...rows, copy])), ['sdc'])
  assert.deepEqual(names(diskCandidates(saved(a), [...rows, copy])), ['sda', 'sdc'])
})

test('a WWN is one selector with the LUN instance: a bridge that repeats it is still two disks', () => {
  const data = row('sda', { wwn: 'naa.0000000000000001' }), other = companion({ wwn: 'naa.0000000000000001' })
  assert.deepEqual(names(diskCandidates(saved(data), [data, other])), ['sda'])
})

test('a plan saved without an instance is refused rather than guessed at', () => {
  const storage = { bytes: 1024, logicalSector: 512, physicalSector: 512, gpt: null, partitions: [] }
  const older = { kind: 'hardware', wwn: null, serial: 'P604230-SA12-120A07E', model: 's-talentst3u64sps', transport: 'usb' }
  assert.throws(() => diskIdentity({ ...storage, medium: older }), /schema/)
  for (const instance of ['', '0:0:0:0', 'sda', '0:0:0\n']) {
    assert.throws(() => diskIdentity({ ...storage, medium: { ...older, instance } }), /schema/)
  }
  // Only a USB disk reports a LUN instance; a saved medium that claims one otherwise can never bind.
  assert.throws(() => diskIdentity({ ...storage, medium: { ...older, instance: '0:0:0', transport: 'nvme' } }), /schema/)
  assert.throws(() => diskIdentity({ ...storage, medium: { ...older, instance: '0:0:0', transport: null } }), /schema/)
  const withInstance = (instance: unknown): unknown =>
    (diskIdentity({ ...storage, medium: { ...older, instance } }) as { medium: { instance: unknown } }).medium.instance
  assert.equal(withInstance(null), null)
  assert.equal(withInstance('0:0:1'), '0:0:1')
})

test('by-id links are matched by the whole-disk name they resolve to', async (t: TestContext) => {
  await mkdir(scratch, { recursive: true })
  const dir = await mkdtemp(join(scratch, 'by-id.'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  for (const [name, target] of [['usb-a-0:0', '../sda'], ['usb-a-0:0-part1', '../sda1'], ['usb-a-0:1', '../sdb'], ['ata-a', '../sdb']]) {
    await symlink(target, join(dir, name))
  }
  assert.deepEqual(await byIdLinks(['sda'], dir), [join(dir, 'usb-a-0:0')])
  assert.deepEqual((await byIdLinks(['sdb'], dir)).map(l => basename(l)), ['ata-a', 'usb-a-0:1'])
  assert.deepEqual(await byIdLinks(['sdc'], dir), [])
  assert.deepEqual(await byIdLinks(['sda'], join(dir, 'absent')), [])
})

test('namespaceMounts reads a visible mount table directly; only a hidden one needs entering', async () => {
  const table = await namespaceMounts(String(process.ppid))
  assert.ok(table.some(m => m.path === '/' && m.fs))
  // A process that does not exist holds nothing: the caller skips ENOENT itself.
  await assert.rejects(namespaceMounts('99999999'), (e: Error & { code?: string }) => e.code === 'ENOENT')
})

test('a floating name may point at a read-only snapshot; sourceSnapshot resolves it', async (t: TestContext) => {
  const direct = '/usr/local/src/mkosi-git/var/replication/superbfowle-usb/20261118'
  if (process.getuid?.() !== 0 || !(await stat(direct).catch(() => null))) return t.skip('needs root and the host retained snapshot')
  await mkdir(scratch, { recursive: true })
  const link = join(scratch, 'floating-ro')
  await rm(link, { force: true })
  await symlink(direct, link)
  const viaLink = await sourceSnapshot(link), viaPath = await sourceSnapshot(direct)
  assert.equal(viaLink.path, viaPath.path)
  assert.equal(viaLink.uuid, viaPath.uuid)
  assert.ok(viaLink.readOnly)
})

test('refusals name whole disks by their by-id links, read from symlinks only', async (t: TestContext) => {
  const own = 'usb-S-Talent_ST3U64SPS_P604230-SA12-120A07E-'
  const shared = 'ata-S-TalentST3U64SPS_P604230-SA12-120A07E'
  const attached = async (link: string) => readlink(`/dev/disk/by-id/${link}`).catch((e: Error & { code?: string }) => t.skip(`stick not attached (${e.code})`))
  const data = await attached(own + '0:0'), other = await attached(own + '0:1')
  if (!data || !other) return
  const links = async (device: string) => (await byIdLinks([basename(device)])).map(l => basename(l))
  const dataLinks = await links(data), otherLinks = await links(other)
  assert.ok(dataLinks.includes(own + '0:0') && otherLinks.includes(own + '0:1'))
  // The shared ATA alias has named either LUN in one session: udev moved it from the companion
  // to the data disk when the data disk was re-partitioned. Exactly one holds it at a time.
  assert.notEqual(dataLinks.includes(shared), otherLinks.includes(shared))
  assert.deepEqual(await byIdLinks(['sdzz']), [])
})
