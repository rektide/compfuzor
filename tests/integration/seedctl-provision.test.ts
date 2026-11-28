import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { spawnSync } from 'node:child_process'
import { Readable, Writable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { entryId, parseEntry } from '../../files/seedctl/boot.ts'
import { parseMounts, rejectDescendants } from '../../files/seedctl/devices.ts'
import { parseSubvolume, proto2Counter } from '../../files/seedctl/btrfs.ts'

const kernel = '7.3.4+deb14-amd64'
const config = `title Debian\nversion ${kernel}\nlinux /debian/${kernel}/linux\ninitrd /debian/${kernel}/initrd\noptions \n`
const local = 'c6620346-7cc0-5a40-9898-2eb1e4470bcf'
const upstream = '6f2f5a2c-8e04-0b43-811c-4285146e475d'

test('type-1 accepts the scratch policy and ordered initrd paths', () => {
  assert.deepEqual(parseEntry(config + 'initrd /debian/extra\n', 'amd64'), {
    kernel, linux: `debian/${kernel}/linux`, initrds: [`debian/${kernel}/initrd`, 'debian/extra'],
  })
  assert.equal(entryId(`debian-${kernel}.conf`), `debian-${kernel}.conf`)
})

test('type-1 rejects cmdline overrides, path escapes, boot counting and FAT aliases', () => {
  assert.throws(() => parseEntry(config.replace('options ', 'options root=/dev/sda4'), 'amd64'), /no kernel cmdline/)
  assert.throws(() => parseEntry(config.replace('/debian/', '/debian/../'), 'amd64'), /unsafe/)
  assert.throws(() => parseEntry(config.replace('/debian/', '/EFI/Linux/'), 'amd64'), /reserved/)
  assert.throws(() => parseEntry(config + `initrd /debian/${kernel}/LINUX\n`, 'amd64'), /colliding FAT/)
  assert.throws(() => parseEntry(config + `initrd /debian/${kernel}/linux/longer\n`, 'amd64'), /also a directory/)
  assert.throws(() => entryId('debian+1-0.conf'), /boot-counting/)
})

test('resend expects upstream UUID, not the local UUID of the retained receive', () => {
  const show = (received: string) => `/image/desktop/amd64/20261119-ro\n Name: 20261119-ro\n UUID: ${local}\n Parent UUID: -\n Received UUID: ${received}\n Subvolume ID: 256\n`
  assert.equal(parseSubvolume(show('-'), true).sendUuid, local)
  assert.deepEqual(parseSubvolume(show(upstream), true), {
    name: '20261119-ro', id: 256, uuid: local, parentUuid: null, receivedUuid: upstream, sendUuid: upstream, readOnly: true,
  })
  assert.throws(() => parseSubvolume(show('unknown'), true), /stream UUID/)
})

test('mount table retains stacked mounts and decodes path boundaries', () => {
  const data = [
    '123 1 0:51 / /mnt/usb\\040root rw - btrfs /dev/loop0p4 rw,subvolid=5',
    '124 1 0:52 /other /mnt/usb\\040root rw - btrfs /dev/loop0p4 rw,subvolid=256',
    '125 124 0:53 / /mnt/usb\\040root/nested rw shared:21 - tmpfs tmpfs rw',
  ].join('\n')
  const mounts = parseMounts(data)
  assert.equal(mounts.filter(m => m.path === '/mnt/usb root').length, 2)
  assert.equal(mounts[1].root, '/other')
  assert.throws(() => rejectDescendants(mounts, '/mnt/usb root'), /nested/)
  assert.doesNotThrow(() => rejectDescendants(mounts, '/mnt/usb'))
})

test('full transfer header accepts split proto-2 bytes, not v1 or truncation', async () => {
  const bytes = Buffer.concat([Buffer.from('btrfs-stream\0'), Buffer.from([2, 0, 0, 0, 5, 4, 3, 2])])
  const version = Buffer.from(bytes)
  version[13] = 1
  async function forward(chunks: Buffer[]) {
    const counter = proto2Counter()
    const output: Buffer[] = []
    await pipeline(Readable.from(chunks), counter.stream, new Writable({ write(chunk, _, cb) { output.push(chunk); cb() } }))
    assert.equal(counter.bytes(), bytes.length)
    return Buffer.concat(output)
  }
  assert.deepEqual(await forward([bytes.subarray(0, 7), bytes.subarray(7, 14), bytes.subarray(14, 17), bytes.subarray(17)]), bytes)
  await assert.rejects(forward([version]), /protocol 2/)
  await assert.rejects(forward([bytes.subarray(0, 14)]), /truncated/)
})

test('help requires no privileged probes; CLI refuses ambiguous options', () => {
  const cli = fileURLToPath(new URL('../../files/seedctl/cli.ts', import.meta.url))
  for (const cmd of ['plan', 'provision']) {
    const help = spawnSync(process.execPath, [cli, cmd, '--help'], { encoding: 'utf8', env: { PATH: '' } })
    assert.equal(help.status, 0, help.stderr)
    assert.match(help.stdout, /generation's own Type-1 entry/)
    assert.doesNotMatch(help.stdout, /--boot|--entry/)
  }
  const bad = spawnSync(process.execPath, [cli, 'plan', '--disk', '/dev/one', '--disk', '/dev/two'], { encoding: 'utf8' })
  assert.notEqual(bad.status, 0)
  assert.match(bad.stderr, /duplicate --disk/)
})
