import assert from 'node:assert/strict'
import { test } from 'node:test'
import { decodeInstall } from '../../files/seedctl/install-plan.ts'
import { decodeLayout } from '../../files/seedctl/layout.ts'
import { array, bootFile, bootManifest, diskIdentity, integer, literal, nullable, record, relativePath, segment, sha256, text, u64, uuid } from '../../files/seedctl/plan-schema.ts'
import { bridgeBinding, bridgeReceipt, bridgeVerdict, media, pairIntent, pairVolume, readyDigest, updateReady } from '../../files/seedctl/pair.ts'
import { planId } from '../../files/seedctl/plan-store.ts'
import { decodeStop } from '../../files/seedctl/provision.ts'
import { fstabFor, mountUnits } from '../../files/seedctl/seed-profile.ts'
import { fragmentOptions, optionPlan, parseChange, parseSpec, planFstab } from '../../files/mount-options/options.ts'
import * as node from '../../files/seedctl/schema.ts'

// Records the tool wrote before this change, under `.test-agent/`: `.test-agent/seedctl-guest-proof/clean.NJWsWp.g0nmK0/clean-build-install-1l_fbmim/` (a-install-*), `.test-agent/seedctl-update/cold-v2.wg2ywm/` (bridge.json, ready-g2.json)
// and `.test-agent/seedctl-planning/layout.8zxpT1/plan.json`. Device identifiers stay as recorded; none of it is key material.
const file = (path: string, bytes: number, sha256: string) => ({ path, bytes, sha256 })
const part = (partuuid: string, uuid: string | null, bytes: number) => ({ partuuid, uuid, bytes })
const BOOT = {
  id: 'debian-20261122-0900.conf',
  kernel: '7.3.4+deb14-amd64',
  entry: file('loader/entries/debian-20261122-0900.conf', 271, 'c8ae350a6813945f537fcd34c13bb48f31d09e028e74f11ed41cdc7c3b11c1cf'),
  artifacts: [
    file('debian/7.3.4+deb14-amd64/linux', 14743488, '6be46777bba594c0e5cbcb800142c9b2790bcad8b33da6b5ea56b31378dc6bab'),
    file('debian/7.3.4+deb14-amd64/microcode.initrd', 22844928, '55f0a65736cfc1a81b1a6f8bed7eebc6213401190855a9b157321c4fbffed568'),
    file('debian/7.3.4+deb14-amd64/initrd', 33224557, '8b92ad17b08ea83159ad59d8c7f788fe76e56dc03d09f8cecb5ceec96d4a3252'),
    file('debian/7.3.4+deb14-amd64/kernel-modules.initrd', 174714060, '09ec790c62cef702f1dc306b98d395f31b11b1944e18d9288ab1939f96df7edb'),
    file('EFI/systemd/systemd-bootx64.efi', 162304, '859d8198255a677fc64df0ce8e9561f8a7707820c310087d1e8fd4765f4b3886'),
    file('EFI/BOOT/BOOTX64.EFI', 162304, '859d8198255a677fc64df0ce8e9561f8a7707820c310087d1e8fd4765f4b3886')
  ],
  image: {
    modules: 'usr/lib/modules/7.3.4+deb14-amd64',
    kernel: file('boot/vmlinuz-7.3.4+deb14-amd64', 14743488, '6be46777bba594c0e5cbcb800142c9b2790bcad8b33da6b5ea56b31378dc6bab'),
    loader: file('usr/lib/systemd/boot/efi/systemd-bootx64.efi', 162304, '859d8198255a677fc64df0ce8e9561f8a7707820c310087d1e8fd4765f4b3886')
  }
}
const BOOT2 = {
  id: 'debian-20261122-0910.conf',
  kernel: '6.12.107+deb13-amd64',
  entry: file('loader/entries/debian-20261122-0910.conf', 286, 'a750b80f74d984ce4f452f760939727e434d3b52db8d8d2d7a37fb5faf99c8fa'),
  artifacts: [
    file('debian/6.12.107+deb13-amd64/linux', 12142528, '2b2358b37674d2505350528875bb17afae2a36522a9e8a9417eaca65a7da0e08'),
    file('debian/6.12.107+deb13-amd64/microcode.initrd', 22844928, '55f0a65736cfc1a81b1a6f8bed7eebc6213401190855a9b157321c4fbffed568'),
    file('debian/6.12.107+deb13-amd64/initrd', 33224557, '8b92ad17b08ea83159ad59d8c7f788fe76e56dc03d09f8cecb5ceec96d4a3252'),
    file('debian/6.12.107+deb13-amd64/kernel-modules.initrd', 94834773, '69ddd74cacdda45b15fe4f19157d35030948f1988df7c8aa77b411e6c52e08ad'),
    file('EFI/systemd/systemd-bootx64.efi', 162304, '859d8198255a677fc64df0ce8e9561f8a7707820c310087d1e8fd4765f4b3886'),
    file('EFI/BOOT/BOOTX64.EFI', 162304, '859d8198255a677fc64df0ce8e9561f8a7707820c310087d1e8fd4765f4b3886')
  ],
  image: {
    modules: 'usr/lib/modules/6.12.107+deb13-amd64',
    kernel: file('boot/vmlinuz-6.12.107+deb13-amd64', 12142528, '2b2358b37674d2505350528875bb17afae2a36522a9e8a9417eaca65a7da0e08'),
    loader: file('usr/lib/systemd/boot/efi/systemd-bootx64.efi', 162304, '859d8198255a677fc64df0ce8e9561f8a7707820c310087d1e8fd4765f4b3886')
  }
}
const EPOCH = {
  diskUuid: 'd7e36023-b47b-4f77-bc11-dd7abccabfe0',
  bios: part('f226e918-8752-4dbe-a0cc-c2cefecaf2bb', null, 1048576),
  esp: part('2fead7dd-e87b-488c-9734-f43b56206ad9', '2795-c957', 671088640),
  swap: part('de8b3d97-2f5d-4037-a571-106447a297c8', '9fe0e775-d63a-42d5-b456-2b6f01edb83a', 6442450944),
  root: part('925b4113-d0dc-4820-8f86-7b9b3788389a', 'b10b9320-36f1-42cf-82cf-3263eee0a689', 27244081152)
}
// The three partition identities the mount policy derives from, as a minimal Target.
const TARGET = { root: { partuuid: EPOCH.root.partuuid }, boot: { partuuid: EPOCH.esp.partuuid }, swap: { partuuid: EPOCH.swap.partuuid } } as Parameters<typeof mountUnits>[0]
const PARENT = {
  id: 256,
  name: '20261122-0900-ro',
  uuid: '7a4fcfc7-c513-4b46-bf74-788fdf438cce',
  parentUuid: null,
  receivedUuid: '3cfdaf28-50b2-8e45-8c2c-4bff1a912bdc',
  sendUuid: '3cfdaf28-50b2-8e45-8c2c-4bff1a912bdc',
  creationTransid: '12',
  readOnly: true
}
const SLOT = {
  id: 257,
  name: '20261122-0900',
  uuid: '97bc0d3f-8772-6645-9e4e-bf23c0ba89a9',
  parentUuid: '7a4fcfc7-c513-4b46-bf74-788fdf438cce',
  receivedUuid: null,
  sendUuid: '97bc0d3f-8772-6645-9e4e-bf23c0ba89a9',
  creationTransid: '48',
  readOnly: false
}
const NEXT_PARENT = {
  id: 258,
  name: '20261122-0910-ro',
  uuid: 'a8d617f6-56ef-5b4d-9961-3a85b04bd222',
  parentUuid: '7a4fcfc7-c513-4b46-bf74-788fdf438cce',
  receivedUuid: 'a95c59e4-7b87-504e-9edf-f6cccf0a5274',
  sendUuid: 'a95c59e4-7b87-504e-9edf-f6cccf0a5274',
  creationTransid: '73',
  readOnly: true
}
const NEXT_SLOT = {
  id: 259,
  name: '20261122-0910',
  uuid: 'd390e34c-eb3a-cf49-9d22-209e59434f50',
  parentUuid: 'a8d617f6-56ef-5b4d-9961-3a85b04bd222',
  receivedUuid: null,
  sendUuid: 'd390e34c-eb3a-cf49-9d22-209e59434f50',
  creationTransid: '80',
  readOnly: false
}
const OLD = { slotPath: 'image/desktop/amd64/20261122-0900', parentPath: 'image/desktop/amd64/20261122-0900-ro', slot: SLOT, parent: PARENT, boot: BOOT, pinStyle: 'first' }
const NEXT = { slotPath: 'image/desktop/amd64/20261122-0910', parentPath: 'image/desktop/amd64/20261122-0910-ro', slot: NEXT_SLOT, parent: NEXT_PARENT, boot: BOOT2, pinStyle: 'update' }
const BINDING = { policy: 'ovmf-rehearsed', profile: 'same-machine-v1', target: EPOCH, arch: 'amd64', candidate: '82d07452-a783-43aa-bb3f-3eb652c6905d', old: OLD, next: NEXT, nextParentGeneration: '76' }
const READY = { version: 1, kind: 'seed-update-ready', binding: BINDING, slotGeneration: '83' }
const RECEIPT = {
  version: 1,
  kind: 'seed-bridge-rehearsal',
  binding: BINDING,
  cold: { run: 'bridge-7f0b55e4-28ac-44e7-a6a9-0e108f50a95d', slotGeneration: '83', readySha256: '3276763b0bfd1c8aff6de9e17a2239b4f2be5e5e5d18d7a2a2419633b9c7da97' },
  guest: {
    version: 1,
    kind: 'seed-bridge-guest',
    run: 'bridge-7f0b55e4-28ac-44e7-a6a9-0e108f50a95d',
    readySha256: '3276763b0bfd1c8aff6de9e17a2239b4f2be5e5e5d18d7a2a2419633b9c7da97',
    checkedAt: '2026-11-23T04:58:54.043Z',
    observed: {
      kernel: '7.3.4+deb14-amd64',
      entry: BOOT.id,
      rootId: 259,
      slotUuid: 'd390e34c-eb3a-cf49-9d22-209e59434f50',
      deviceConfig: 'matched',
      boot: 'pass',
      espPartUuid: '2fead7dd-e87b-488c-9734-f43b56206ad9',
      rootFsUuid: 'b10b9320-36f1-42cf-82cf-3263eee0a689',
      userspace: 'multi-user.target'
    }
  }
}
const PAIR = {
  version: 1,
  kind: 'seed-first-pair',
  attempt: 'c511689b-4ce5-4318-ae48-e3fd2368525b',
  stageAttempt: 'c511689b-4ce5-4318-ae48-e3fd2368525b',
  target: EPOCH,
  arch: 'amd64',
  origin: { kind: 'provision', id: 'install-v1-aee2d4067c060fbeafe229ab393021a42b62ec523dc75779d5bf082190d2b63d' },
  from: { rootId: 5, pin: null },
  slotPath: OLD.slotPath,
  parentPath: OLD.parentPath,
  slot: SLOT,
  parent: PARENT,
  boot: BOOT
}
const MEDIUM_A = { kind: 'hardware', wwn: 'nvme.1b36-434c45414e2d4e4a575357502d41-51454d55204e564d65204374726c-00000001', serial: 'clean-njwswp-a', model: 'qemu nvme ctrl', transport: 'nvme', instance: null }
const MEDIUM_B = { kind: 'hardware', wwn: 'nvme.1b36-434c45414e2d4e4a575357502d42-51454d55204e564d65204374726c-00000001', serial: 'clean-njwswp-b', model: 'qemu nvme ctrl', transport: 'nvme', instance: null }
const BIOS = { type: '21686148-6449-6e6f-744e-656564454649', partuuid: 'f226e918-8752-4dbe-a0cc-c2cefecaf2bb', fs: null, uuid: null, bytes: 1048576, start: 2048 }
const ESP = { type: 'c12a7328-f81f-11d2-ba4b-00a0c93ec93b', partuuid: '2fead7dd-e87b-488c-9734-f43b56206ad9', fs: 'vfat', uuid: '2795-c957', bytes: 671088640, start: 4096 }
const SWAP = { type: '0657fd6d-a4ab-43c4-84e5-0933c84b4f4f', partuuid: 'de8b3d97-2f5d-4037-a571-106447a297c8', fs: 'swap', uuid: '9fe0e775-d63a-42d5-b456-2b6f01edb83a', bytes: 6442450944, start: 1314816 }
const ROOT = { type: '4f68bce3-e8cd-4db1-96e7-fbcaf984b709', partuuid: '925b4113-d0dc-4820-8f86-7b9b3788389a', fs: 'btrfs', uuid: 'b10b9320-36f1-42cf-82cf-3263eee0a689', bytes: 27244081152, start: 13897728 }
const DISK = { medium: MEDIUM_B, bytes: 34359738368, logicalSector: 512, physicalSector: 512, gpt: 'd7e36023-b47b-4f77-bc11-dd7abccabfe0', partitions: [BIOS, ESP, SWAP, ROOT] }
const SOURCE_DISK = {
  medium: MEDIUM_A,
  bytes: 34359738368,
  logicalSector: 512,
  physicalSector: 512,
  gpt: '451ad068-d719-42a6-a2f0-77e0b6089a02',
  partitions: [
    { type: '21686148-6449-6e6f-744e-656564454649', partuuid: '98758b29-7caf-496e-9c87-e6c93f41fc08', fs: null, uuid: null, bytes: 1048576, start: 2048 },
    { type: 'c12a7328-f81f-11d2-ba4b-00a0c93ec93b', partuuid: 'c101c925-3fce-4cb8-9362-d768a98351b8', fs: 'vfat', uuid: '0f85-7032', bytes: 671088640, start: 4096 },
    { type: '0657fd6d-a4ab-43c4-84e5-0933c84b4f4f', partuuid: 'edfa9bb3-1943-492b-8e6c-6aedde8ac855', fs: 'swap', uuid: '04b10c0b-e75a-4fe2-8a4f-c763277d52f4', bytes: 6442450944, start: 1314816 },
    { type: '4f68bce3-e8cd-4db1-96e7-fbcaf984b709', partuuid: 'b1cbafd5-280d-4dac-bd86-757b8468f7c0', fs: 'btrfs', uuid: '08e23914-7840-4f0b-a008-efbde7dc276f', bytes: 27244081152, start: 13897728 }
  ]
}
const INSTALL = {
  version: 1,
  kind: 'first-install',
  policyRevision: 1,
  method: 'live',
  target: DISK,
  arch: 'amd64',
  source: {
    disk: SOURCE_DISK,
    fs: '08e23914-7840-4f0b-a008-efbde7dc276f',
    name: PARENT.name,
    id: 256,
    uuid: '1fb936eb-1319-234e-a08f-f0bd8222b5db',
    parentUuid: null,
    receivedUuid: '3cfdaf28-50b2-8e45-8c2c-4bff1a912bdc',
    sendUuid: '3cfdaf28-50b2-8e45-8c2c-4bff1a912bdc',
    readOnly: true,
    generation: '15',
    creationTransid: '11',
    sendTransid: '1312960',
    receiveTransid: '13'
  },
  live: { retained: OLD.parentPath, slot: OLD.slotPath, slotId: 257, slotUuid: '4f9c55aa-6cd7-2f43-aaf0-3dc8ed563262', esp: 'c101c925-3fce-4cb8-9362-d768a98351b8' },
  boot: BOOT,
  generation: '20261122',
  flavor: 'desktop',
  tag: '0900',
  slot: OLD.slotPath,
  retained: OLD.parentPath,
  machineSeed: { bytes: 65536, sha256: 'a'.repeat(64) },
  transport: { mode: 'full', protocol: 2, encoding: 'plain', compression: 'zstd:3' },
  config: {
    profile: 'seed-first-install',
    fstab: fstabFor(TARGET, 'zstd:3'),
    units: mountUnits(TARGET, { machine: 'machine/desktop/amd64/20261122-0900', home: 'home/desktop/amd64/20261122-0900', homed: 'homed/desktop/amd64/20261122-0900' }, 'zstd:3'),
    identity: 'systemd first boot',
    mask: 'etc/systemd/system/xfs_healer@-.service'
  },
  selectors: { from: { defaultRootId: 5, pin: null }, to: { slot: OLD.slotPath, pin: BOOT.id } }
}
const LAYOUT = {
  version: 1,
  kind: 'layout',
  policyRevision: 1,
  profile: 'seed',
  arch: 'amd64',
  target: { medium: MEDIUM_B, bytes: 34359738368, logicalSector: 512, physicalSector: 512, gpt: null, partitions: [] },
  oldFingerprint: 'f9f6cd6b1a961d234cce764f178c5452b61e3e2da295eb88a5504e8c70c85041',
  bytesAtRisk: 34359738368,
  seed: '290bec4b-3de9-45b8-a6d5-e67b5ec8fedc',
  definitionsSha256: '616b7a2b8d5833130282b0841c407fa99e2a5fb309b7fc2ad452d45fbb9923ae',
  argumentsSha256: '4940a61cdf71d4ef815143324a214d2c437fa870ab58eeac627f8640bb9da4fe',
  proposed: [
    { type: '21686148-6449-6e6f-744e-656564454649', offset: 1048576, bytes: 1048576, partuuid: 'f226e918-8752-4dbe-a0cc-c2cefecaf2bb' },
    { type: 'c12a7328-f81f-11d2-ba4b-00a0c93ec93b', offset: 2097152, bytes: 671088640, partuuid: '2fead7dd-e87b-488c-9734-f43b56206ad9' },
    { type: '0657fd6d-a4ab-43c4-84e5-0933c84b4f4f', offset: 673185792, bytes: 6442450944, partuuid: 'de8b3d97-2f5d-4037-a571-106447a297c8' },
    { type: '4f68bce3-e8cd-4db1-96e7-fbcaf984b709', offset: 7115636736, bytes: 27244081152, partuuid: '925b4113-d0dc-4820-8f86-7b9b3788389a' }
  ]
}

test('a fresh seed uses zstd:5 in its fstab and all native Btrfs mounts', () => {
  const fstab = fstabFor(TARGET)
  const units = mountUnits(TARGET, { machine: 'machine/desktop/amd64/20261122-0900', home: 'home/desktop/amd64/20261122-0900', homed: 'homed/desktop/amd64/20261122-0900' })
  assert.equal(decodeInstall({ ...INSTALL, transport: { ...INSTALL.transport, compression: 'zstd:5' }, config: { ...INSTALL.config, fstab, units } }).transport.compression, 'zstd:5')
  const root = planFstab(fstab, parseSpec({ '/': { assert: ['compress=zstd:5', 'ssd', 'noatime', 'lazytime'] } }))
  assert.equal(root.text, fstab)
  assert.equal(root.rows[0].changed, false)
  for (const unit of units.filter(unit => unit.name.endsWith('.mount'))) {
    const before = fragmentOptions(unit.content)
    const expected = unit.name === 'home.mount' || unit.name === 'run-machine.mount' || unit.name === 'var-lib-systemd-home.mount'
      ? 'compress=zstd:5' : unit.name === 'efi.mount' ? 'umask=0077' : 'bind'
    assert.equal(optionPlan(before, parseChange({ assert: [expected] }), 'unit').changed, false, unit.name)
    if (expected === 'compress=zstd:5') {
      const plan = optionPlan(before, parseChange({ assert: ['compress=zstd:7'] }), 'unit')
      assert.equal(plan.after, before.replace('compress=zstd:5', 'compress=zstd:7'))
    }
  }
})
const LOOP_DISK = { medium: { kind: 'loop', backingDevice: '0:30', inode: '355206204', birthNs: '1795212351466160661' }, bytes: 17179869184, logicalSector: 512, physicalSector: 512, gpt: null, partitions: [] }
// The install plan and the layout plan the tool recorded on 2026-11-22 hashed to PLAN_ID and LAYOUT_ID with no LUN
// instance in a medium. That field (2026-11-26) changes the canonical form: the same documents now carry `instance: null`
// and hash to the *_WITH_INSTANCE ids, and a plan saved without the field is refused rather than decoded to its old digest.
// The mount-unit policy revision (2026-11-28) changes the install plan again: the fstab shrank to root and swap, the
// persistent machine/home/homed mounts moved into /etc/systemd/system units, and the plan's id moved to
// PLAN_ID_WITH_UNITS. The records above stay on the ids the tool wrote at the time.
const withoutInstance = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (k, x) => k === 'instance' ? undefined : x))
const PLAN_ID = 'install-v1-aee2d4067c060fbeafe229ab393021a42b62ec523dc75779d5bf082190d2b63d'
const PLAN_ID_WITH_INSTANCE = 'install-v1-864a481a24397819e8a140054c8f4663dc551318fccd0837d7cdeac88361763f'
const PLAN_ID_WITH_UNITS = 'install-v1-2d4884ba41299bf5188d5014b0e149675967c0778fcfb0bf76bff2d15bf1b4d8'
const LAYOUT_ID_WITH_INSTANCE = 'layout-v1-389ac012aef07dc3e282609f2e5d144eec3a0f18efe707b7a9aeb1f03c8065fe'
const STOP = (phase: 'received' | 'ready', pair: unknown): unknown => ({
  version: 1, phase, planId: PLAN_ID, attempt: 'c511689b-4ce5-4318-ae48-e3fd2368525b', received: PARENT, transport: { protocol: 2, bytes: 7136162879 }, pair,
})
const ZERO = '00000000-0000-0000-0000-000000000000'
// What `skeleton` stands in for the records above.
const SKELETON_FILE = file('path/to/entry', 1, '0'.repeat(64))
const SKELETON_EPOCH = { diskUuid: ZERO, bios: part(ZERO, 'example', 1), esp: part(ZERO, 'example', 1), swap: part(ZERO, 'example', 1), root: part(ZERO, 'example', 1) }
const SKELETON_VOLUME = { id: 256, name: 'example', uuid: ZERO, parentUuid: ZERO, receivedUuid: ZERO, sendUuid: ZERO, creationTransid: '1', readOnly: true }
const SKELETON_BOOT = { id: 'name.conf', kernel: 'example', entry: SKELETON_FILE, artifacts: [SKELETON_FILE, SKELETON_FILE, SKELETON_FILE, SKELETON_FILE],
  image: { modules: 'path/to/entry', kernel: SKELETON_FILE, loader: SKELETON_FILE } }
const LAYOUT_ID = 'layout-v1-d62619334adf5ac12f2d8c0869b9ec801eb186c83f642f3a01ecd5266e43ad1b'

type Decode = ((v: unknown, p?: string) => unknown) & { readonly node?: node.Node }
type Object_ = Record<string, unknown>
// A node of one kind, as a test must see it before reading what only that kind carries.
function ofKind<K extends node.Node['kind']>(n: node.Node | undefined, expected: K): Extract<node.Node, { kind: K }> {
  assert.equal(n?.kind, expected)
  return n as Extract<node.Node, { kind: K }>
}
const MAX = Number.MAX_SAFE_INTEGER
const refusal = (path: string): { name: string; message: string } => ({ name: 'Error', message: `invalid/unsupported saved plan schema at ${path}` })
// `given` may be `''` or `null`: paths a caller may pass, and not the same as none.
const refuse = (schema: Decode, input: unknown, path: string, given?: string | null): void => {
  assert.throws(() => schema(input, given as string | undefined), refusal(path), `${JSON.stringify(input)?.slice(0, 80)} at ${path}`)
}
const reversed = (v: unknown): unknown => Array.isArray(v) ? v.map(reversed) : v && typeof v === 'object'
  ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, reversed(x)])) : v
// One change at a time at every path of a document: enough to reach every field, bound and kind of value.
function* changes(base: unknown, path: (string | number)[] = []): Generator<[string, unknown]> {
  const at = path.reduce<string>((text, k) => text + (typeof k === 'number' ? `[${k}]` : `${text ? '.' : ''}${k}`), '')
  const value = path.reduce<any>((o, k) => o[k], base)
  const put = (x: unknown): unknown => {
    if (!path.length) return x
    const copy = structuredClone(base)
    path.slice(0, -1).reduce<any>((o, k) => o[k], copy)[path.at(-1)!] = x
    return copy
  }
  if (!path.length) yield [at, base]
  if (Array.isArray(value)) {
    yield [`${at}=[]`, put([])]
    yield [`${at}+[]`, put([...value, []])]
    yield [`${at}[0]={}`, put([{}, ...value.slice(1)])]
    yield [`${at}=long`, put('x'.repeat(600))]
    for (const i of value.keys()) yield* changes(base, [...path, i])
  } else if (value && typeof value === 'object') {
    yield [`${at}+?`, put({ ...value, '?': 1 })]
    yield [`${at}=[]`, put([])]
    for (const key of Object.keys(value)) {
      yield [`${at}-${key}`, put(Object.fromEntries(Object.entries(value).filter(([k]) => k !== key)))]
      yield [`${at}.${key}={}`, put({ ...value, [key]: {} })]
      yield* changes(base, [...path, key])
    }
  } else if (typeof value === 'string') {
    yield [`${at}=""`, put('')]
    yield [`${at}=long`, put('x'.repeat(600))]
    yield [`${at}=0`, put(0)]
  } else if (typeof value === 'number') {
    yield [`${at}-1`, put(value - 1)]
    yield [`${at}+1`, put(value + 1)]
  } else if (typeof value === 'boolean') yield [`${at}=flip`, put(!value)]
  else yield [`${at}="x"`, put('x')]
}
const admits = (schema: Decode, input: unknown): boolean => { try { schema(input); return true } catch { return false } }
const has = (n: node.Node, kind: node.Node['kind']): boolean => n.kind === kind || 'item' in n && has(n.item, kind) || 'fields' in n && Object.values(n.fields).some(f => has(f, kind)) ||
  'cases' in n && n.cases.some(c => has(c.node, kind))
// Enough of draft 2020-12 to read what the emitter writes: `$ref` into `$defs`, anyOf and oneOf, and the plain keywords.
function accepts(schema: Object_, value: unknown, root: Object_ = schema): boolean {
  if (typeof schema.$ref === 'string') return accepts((root.$defs as Record<string, Object_>)[schema.$ref.slice('#/$defs/'.length)], value, root)
  if (schema.anyOf && !(schema.anyOf as Object_[]).some(s => accepts(s, value, root))) return false
  if (schema.oneOf && (schema.oneOf as Object_[]).filter(s => accepts(s, value, root)).length !== 1) return false
  if (schema.enum && !(schema.enum as unknown[]).includes(value)) return false
  const actual = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value
  if (schema.type && ![schema.type].flat().some(t => t === actual || t === 'integer' && actual === 'number' && Number.isInteger(value))) return false
  if (typeof value === 'string') {
    if (typeof schema.pattern === 'string' && !new RegExp(schema.pattern).test(value)) return false
    if (schema.maxLength !== undefined && value.length > Number(schema.maxLength)) return false
    if (schema.minLength !== undefined && value.length < Number(schema.minLength)) return false
  }
  if (typeof value === 'number' && (schema.minimum !== undefined && value < Number(schema.minimum) || schema.maximum !== undefined && value > Number(schema.maximum))) return false
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < Number(schema.minItems) || schema.maxItems !== undefined && value.length > Number(schema.maxItems)) return false
    if (schema.items && !value.every(item => accepts(schema.items as Object_, item, root))) return false
  }
  if (value && typeof value === 'object') {
    const properties = (schema.properties ?? {}) as Record<string, Object_>, keys = Object.keys(value)
    if (schema.additionalProperties === false && keys.some(k => !(k in properties))) return false
    if ((schema.required as string[] | undefined)?.some(k => !(k in value))) return false
    if (schema.properties && !keys.every(k => !(k in properties) || accepts(properties[k], (value as Object_)[k], root))) return false
  }
  return true
}

test('each combinator accepts what it describes and names the value that fails', () => {
  // The generic narrows mixed choices to the first at compile time; at run time a literal takes primitives of any kind.
  const anyLiteral = literal as (...choices: unknown[]) => Decode
  const word = text(/^[a-z]+$/), bounded = text(/^[abc]+$/, 3), small = integer(1, 3), open = integer(5), choice = anyLiteral('a', 1, true, null)
  const maybe = nullable(text(/^x$/)), list = array(integer(0, 1), 1, 2)
  const shape = record({ a: text(/^a$/), b: nullable(integer(1)), c: array(record({ d: literal(1) }), 0, 2) })
  for (const v of ['a', 'abc']) assert.equal(word(v), v)
  for (const v of ['', 'A', '1', 'a\n', 5, null, undefined, {}, []]) refuse(word, v, 'value')
  assert.equal(word('a'.repeat(512)), 'a'.repeat(512))
  refuse(word, 'a'.repeat(513), 'value')
  assert.equal(bounded('abc'), 'abc')
  refuse(bounded, 'abcd', 'value')
  assert.equal(small(1), 1)
  assert.equal(small(3), 3)
  for (const v of [0, 4, 2.5, -1, MAX + 1, NaN, Infinity, '1', null, true, [], {}]) refuse(small, v, 'value')
  assert.equal(open(5), 5)
  assert.equal(open(MAX), MAX)
  refuse(open, 4, 'value')
  for (const v of ['a', 1, true, null]) assert.equal(choice(v), v)
  for (const v of ['b', 0, 2, false, undefined, {}, []]) refuse(choice, v, 'value')
  for (const v of [null, 'x']) assert.equal(maybe(v), v)
  refuse(maybe, 'y', 'value')
  refuse(maybe, 0, 'value')
  assert.deepEqual(list([0]), [0])
  assert.deepEqual(list([1, 0]), [1, 0])
  for (const v of [[], [0, 1, 0], 1, 'x', null, {}, undefined]) refuse(list, v, 'value')
  refuse(list, [2], 'value[0]')
  refuse(list, [0, '1'], 'value[1]')
  refuse(list, [2], 'root[0]', 'root')
  const good = { a: 'a', b: null, c: [{ d: 1 }] }
  assert.deepEqual(shape(good), good)
  assert.deepEqual(shape({ a: 'a', b: 2, c: [] }), { a: 'a', b: 2, c: [] })
  for (const v of [{ ...good, extra: 1 }, { a: 'a', b: null }, null, undefined, 'a', 0, [], [good]]) refuse(shape, v, 'intent')
  refuse(shape, { ...good, c: undefined }, 'intent.c')
  refuse(shape, { ...good, a: 'b' }, 'intent.a')
  refuse(shape, { ...good, b: 0 }, 'intent.b')
  refuse(shape, { ...good, c: [{ d: 1 }, { d: 2 }] }, 'intent.c[1].d')
  refuse(shape, { ...good, extra: 1 }, 'root', 'root')
  refuse(shape, { ...good, b: 0 }, 'root.b', 'root')
  // Closed keys are checked before any field, so an unknown key is named before a wrong value.
  refuse(shape, { ...good, a: 'b', extra: 1 }, 'intent')
  refuse(shape, { ...good, a: 'b', extra: 1 }, 'root', 'root')
  // Only an omitted path falls back; an empty or null path is the caller's.
  refuse(shape, null, '', '')
  refuse(shape, null, 'null', null)
  assert.equal(uuid(DISK.gpt), DISK.gpt)
  for (const v of [DISK.gpt!.toUpperCase(), DISK.gpt!.slice(1), '', 5, null]) refuse(uuid, v, 'value')
  assert.equal(sha256('0'.repeat(64)), '0'.repeat(64))
  refuse(sha256, '0'.repeat(63), 'value')
  refuse(sha256, 'A'.repeat(64), 'value')
  assert.equal(u64('1'.repeat(20)), '1'.repeat(20))
  for (const v of ['0', '01', '1'.repeat(21), 1, '']) refuse(u64, v, 'value')
  assert.equal(segment('g1-ro'), 'g1-ro')
  for (const v of ['g1/ro', '.hidden', 'a'.repeat(256), '']) refuse(segment, v, 'value')
  assert.equal(relativePath('loader/entries/x.conf'), 'loader/entries/x.conf')
  for (const v of ['../x', '/x', 'x/./b', '.', 'x//b', 'x/../b', 'x/', '', 5, null, `${'a/'.repeat(511)}abc`]) refuse(relativePath, v, 'path')
  assert.equal(relativePath(`${'a/'.repeat(511)}ab`).length, 1024)
  refuse(relativePath, '../x', 'target.path', 'target.path')
})

test('a node is frozen data, and each combinator carries the node it compiled', () => {
  assert.deepEqual(text(/^a+$/).node, node.string(/^a+$/, 512))
  assert.deepEqual(integer(1, 3).node, node.integer(1, 3))
  assert.deepEqual(integer(1).node, node.integer(1, MAX))
  assert.deepEqual(literal('a', 'b').node, node.literal('a', 'b'))
  assert.deepEqual(nullable(integer(1)).node, node.nullable(node.integer(1, MAX)))
  assert.deepEqual(array(uuid, 0, 2).node, node.array(uuid.node, 0, 2))
  assert.deepEqual(record({ a: text(/^a$/), b: uuid }).node, node.record({ a: node.string(/^a$/, 512), b: uuid.node }))
  assert.deepEqual(uuid.node, node.name('uuid', 'a lowercase UUID, as the tool prints it', node.string(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, 512)))
  assert.equal(text(/^a$/).node.kind, 'string')
  assert.deepEqual(Object.keys(text(/^a$/)), [])
  assert.equal(Object.getOwnPropertyDescriptor(uuid, 'node')!.enumerable, false)
  const intent = ofKind(pairIntent.node, 'record')
  for (const frozen of [uuid.node, ofKind(uuid.node, 'name').item, intent, intent.fields, ofKind(node.union('kind', [['loop', uuid]]), 'union').cases, ofKind(node.literal(1), 'literal').choices]) {
    assert.equal(Object.isFrozen(frozen), true)
    assert.equal(Reflect.set(frozen, 'kind', 'null'), false)
  }
  // A hand-written decoder carries no node and still runs; a combinator keeps it as an opaque custom node.
  const handwritten: Decode = (v, p) => { if (v === 7) return v; throw new Error(`handwritten refusal at ${p}`) }
  const wrapped = record({ m: handwritten, n: text(/^n$/) }), kept = ofKind(ofKind(node.record({ m: handwritten }), 'record').fields.m, 'custom')
  assert.deepEqual(kept.schema, {})
  assert.deepEqual(node.skeleton(kept), '<undescribed>')
  assert.equal(wrapped({ m: 7, n: 'n' }).m, 7)
  assert.throws(() => wrapped({ m: 8, n: 'n' }), /handwritten refusal at intent\.m$/)
  assert.throws(() => array(handwritten, 1, 2)([7, 8]), /handwritten refusal at value\[1\]$/)
  // The wrapper hands the path on untouched, so a decoder without one still sees none.
  assert.throws(() => node.compile(node.nullable(handwritten))('x'), /handwritten refusal at undefined$/)
})

test('every reachable record schema decodes a recorded example, round-trips its canonical form and refuses an extra key', () => {
  // A record called without a path reports at `intent`, except the disk, which has always reported at `disk`.
  // The last column names the decoders that take no path at all.
  const reachable: [string, Decode, unknown[], string, boolean][] = [
    ['bootFile', bootFile, [BOOT.entry], 'intent', true], ['bootManifest', bootManifest, [BOOT], 'intent', true], ['diskIdentity', diskIdentity, [DISK, LOOP_DISK], 'disk', true],
    ['media', media, [EPOCH], 'intent', true], ['pairVolume', pairVolume, [PARENT, SLOT], 'intent', true], ['pairIntent', pairIntent, [PAIR], 'intent', true],
    ['bridgeBinding', bridgeBinding, [BINDING], 'intent', true], ['bridgeVerdict', bridgeVerdict, [RECEIPT.guest], 'intent', true], ['bridgeReceipt', bridgeReceipt, [RECEIPT], 'intent', true],
    ['updateReady', updateReady, [READY], 'intent', true],
    ['decodeStop', decodeStop, [STOP('received', null), STOP('ready', PAIR)], 'intent', true], ['decodeInstall', decodeInstall, [INSTALL], 'intent', false], ['decodeLayout', decodeLayout, [LAYOUT], 'intent', false],
  ]
  let compared = 0
  for (const [name, schema, fixtures, at, takesPath] of reachable) for (const fixture of fixtures) {
    const decoded = schema(fixture)
    assert.deepEqual(decoded, fixture, `${name} decodes its recorded example`)
    const form = schema.node ? node.canonical(schema.node, fixture) : JSON.stringify(decoded)
    assert.deepEqual(schema(JSON.parse(form)), decoded, `${name} re-reads its canonical form`)
    assert.equal(schema.node ? node.canonical(schema.node, reversed(fixture)) : form, form, `${name} writes keys in declared order`)
    const extra = Object.assign({}, fixture, { extra: 1 })
    refuse(schema, extra, at)
    if (takesPath) refuse(schema, extra, 'root', 'root')
    if (!schema.node) continue
    // The JSON Schema admits exactly what the decoder does, wherever the check is structural; a `refine` is beyond what it can say.
    const json = node.jsonSchema(schema.node) as Object_, structural = !has(schema.node, 'refine')
    for (const [change, input] of changes(fixture)) {
      const accepted = admits(schema, input)
      assert.ok(!accepted || accepts(json, input), `${name} decodes ${change} but its JSON Schema refuses it`)
      if (structural) assert.equal(accepts(json, input), accepted, `${name} and its JSON Schema disagree on ${change}`)
      compared++
    }
  }
  assert.ok(compared > 3000, `${compared} changed documents compared`)
})

test('the canonical form is pinned and only the current plan shape at revision one decodes', () => {
  assert.equal(readyDigest(updateReady(READY)), RECEIPT.cold.readySha256)
  assert.equal(readyDigest(updateReady(reversed(READY) as ReturnType<typeof updateReady>)), RECEIPT.cold.readySha256)
  assert.equal(RECEIPT.guest.readySha256, RECEIPT.cold.readySha256)
  assert.equal(planId(decodeInstall(INSTALL)), PLAN_ID_WITH_UNITS)
  assert.throws(() => decodeInstall({ ...INSTALL, policyRevision: 2 }), /schema/)
  assert.throws(() => decodeInstall({ ...INSTALL, policyRevision: 3 }), /schema/)
  assert.equal(PAIR.origin.id, PLAN_ID)
  assert.equal(planId(decodeInstall(reversed(INSTALL) as typeof INSTALL)), PLAN_ID_WITH_UNITS)
  // The journals on disk still name the plan the tool recorded; the plan itself no longer decodes.
  assert.throws(() => decodeInstall(withoutInstance(INSTALL) as typeof INSTALL), /saved plan schema at \w+\.target\.medium$/)
  assert.throws(() => { const { units: _units, ...rest } = INSTALL.config; decodeInstall({ ...INSTALL, config: rest }) },
    /saved plan schema at \w+\.config$/)
  assert.equal(planId(decodeLayout(LAYOUT)), LAYOUT_ID_WITH_INSTANCE)
  // The same documents no longer hash to what the tool recorded before the field existed.
  assert.notEqual(LAYOUT_ID, LAYOUT_ID_WITH_INSTANCE)
  assert.notEqual(PLAN_ID, PLAN_ID_WITH_INSTANCE)
  assert.notEqual(PLAN_ID_WITH_INSTANCE, PLAN_ID_WITH_UNITS)
  assert.equal(planId(decodeLayout(reversed(LAYOUT) as typeof LAYOUT)), LAYOUT_ID_WITH_INSTANCE)
  assert.throws(() => decodeLayout(withoutInstance(LAYOUT) as typeof LAYOUT), /saved plan schema at \w+\.target\.medium$/)
  assert.equal(planId(decodeInstall(INSTALL)), PLAN_ID_WITH_UNITS)
  assert.notEqual(JSON.stringify(reversed(READY)), JSON.stringify(updateReady(reversed(READY) as ReturnType<typeof updateReady>)))
  // Cross-checks beyond structure keep their own message, and their schema is the structural part alone.
  assert.throws(() => decodeInstall({ ...INSTALL, slot: 'image/desktop/amd64/20261122-0920' }), /^Error: inconsistent first-install plan intent$/)
  assert.throws(() => pairIntent({ ...PAIR, slotPath: 'root/desktop/amd64/20261122' }), /schema/)
  assert.throws(() => pairIntent({ ...PAIR, parentPath: 'replication/g1-ro' }), /schema/)
  assert.throws(() => pairIntent({ ...PAIR, slotPath: 'image/desktop/amd64/20261122-2430' }), /schema/)
  assert.throws(() => decodeLayout({ ...LAYOUT, bytesAtRisk: 1 }), /^Error: inconsistent layout plan$/)
})

test('the medium union and the disk checks refuse exactly where the hand-written ones did', () => {
  const LOOP_MEDIUM = LOOP_DISK.medium
  const disk = (medium: unknown, changes: Object_ = {}): unknown => ({ medium, bytes: DISK.bytes, logicalSector: 512, physicalSector: 512, gpt: DISK.gpt, partitions: [], ...changes })
  const RETARGETED = { ...ROOT, partuuid: '11111111-1111-1111-1111-111111111111' }
  assert.deepEqual(diskIdentity(disk(MEDIUM_B, { partitions: DISK.partitions })), DISK)
  assert.deepEqual(diskIdentity(disk(MEDIUM_B, { partitions: [BIOS, ESP, SWAP, RETARGETED] })), { ...DISK, partitions: [BIOS, ESP, SWAP, RETARGETED] })
  assert.deepEqual(diskIdentity(disk(MEDIUM_B, { partitions: [] })), { ...DISK, partitions: [] })
  assert.deepEqual(diskIdentity(LOOP_DISK), LOOP_DISK)
  assert.equal(ofKind(ofKind(diskIdentity.node, 'name').item, 'refine').kind, 'refine')
  // Any other `kind` is read as hardware, so the refusal names the field that is wrong.
  refuse(diskIdentity, disk({ ...MEDIUM_B, kind: 'other' }), 'disk.medium.kind')
  refuse(diskIdentity, disk({ ...MEDIUM_B, kind: 'other' }), 'root.medium.kind', 'root')
  refuse(diskIdentity, disk({ kind: 'other', backingDevice: '7:0', inode: '1', birthNs: '2' }), 'disk.medium')
  refuse(diskIdentity, disk({ ...LOOP_MEDIUM, extra: 1 }), 'disk.medium')
  refuse(diskIdentity, disk({ ...LOOP_MEDIUM, inode: '0' }), 'disk.medium.inode')
  assert.deepEqual(diskIdentity(disk({ ...LOOP_MEDIUM, backingDevice: '259:0' })).medium, { ...LOOP_MEDIUM, backingDevice: '259:0' })
  // A physical disk needs its WWN, or its serial and model.
  assert.deepEqual(diskIdentity(disk({ ...MEDIUM_B, wwn: null })).medium, { ...MEDIUM_B, wwn: null })
  assert.deepEqual(diskIdentity(disk({ ...MEDIUM_B, transport: null })).medium, { ...MEDIUM_B, transport: null })
  refuse(diskIdentity, disk({ ...MEDIUM_B, instance: '0:0:0:0' }), 'disk.medium.instance')
  refuse(diskIdentity, disk(withoutInstance(MEDIUM_B)), 'disk.medium')
  refuse(diskIdentity, disk({ ...MEDIUM_B, wwn: null, model: null }), 'disk.medium')
  refuse(diskIdentity, disk({ ...MEDIUM_B, wwn: null, serial: null }), 'disk.medium')
  refuse(diskIdentity, disk({ kind: 'hardware', wwn: null, serial: null, model: null, transport: null }), 'disk.medium')
  refuse(diskIdentity, disk({ ...MEDIUM_B, wwn: null, model: null }), 'root.medium', 'root')
  for (const v of ['loop', null, 7, [], {}, undefined]) refuse(diskIdentity, disk(v), 'disk.medium')
  // The structure can pass and the disk still be inconsistent: the refusal is the disk's own path.
  for (const v of [null, undefined, [], 'x', { ...DISK, extra: 1 }]) refuse(diskIdentity, v, 'disk')
  refuse(diskIdentity, { ...DISK, gpt: undefined }, 'disk.gpt')
  refuse(diskIdentity, { ...DISK, partitions: [BIOS, ESP, SWAP, { ...ROOT, start: '13897728' }] }, 'disk.partitions[3].start')
  refuse(diskIdentity, disk(MEDIUM_B, { gpt: null, partitions: DISK.partitions }), 'disk')
  refuse(diskIdentity, disk(MEDIUM_B, { partitions: [BIOS, { ...ESP, partuuid: BIOS.partuuid }] }), 'disk')
  refuse(diskIdentity, disk(MEDIUM_B, { partitions: [ROOT, ESP] }), 'disk')
  refuse(diskIdentity, disk(MEDIUM_B, { partitions: [{ ...ROOT, bytes: DISK.bytes }] }), 'disk')
  refuse(diskIdentity, disk(MEDIUM_B, { partitions: [{ ...ESP, start: '4096' }] }), 'disk.partitions[0].start')
  refuse(diskIdentity, disk(MEDIUM_B, { gpt: null, partitions: [BIOS] }), 'root', 'root')
  // An empty or null path is kept as it was given, not read as none.
  refuse(diskIdentity, disk(MEDIUM_B, { gpt: null, partitions: [BIOS] }), '', '')
  refuse(diskIdentity, disk(MEDIUM_B, { gpt: null, partitions: [BIOS] }), 'null', null)
  refuse(diskIdentity, disk({ ...MEDIUM_B, wwn: null, model: null }), 'null.medium', null)
  refuse(diskIdentity, disk({ ...MEDIUM_B, kind: 'other' }), 'null.medium.kind', null)
  refuse(diskIdentity, disk(MEDIUM_B, { logicalSector: 256 }), 'root.logicalSector', 'root')
})

test('a union with an otherwise case reproduces the hand-written version dispatch', () => {
  const legacy = record({ version: literal(1), kind: literal('legacy'), projection: sha256, nested: record({ a: integer(1) }) })
  const current = record({ version: literal(2), kind: literal('current'), cold: record({ run: uuid }), nested: record({ a: integer(1) }) })
  // The dispatch pair.ts writes by hand: version 1 is legacy, and anything else is read as the current record.
  const handwritten: Decode = (v, p) => (v as { version?: unknown } | null)?.version === 1 ? legacy(v, p) : current(v, p)
  const described = node.compile(node.union('version', [[1, legacy], [2, current]], 2))
  assert.equal(described.node.kind, 'union')
  const outcome = (schema: Decode, input: unknown, p?: string | null): string => {
    try { return `ok ${JSON.stringify(schema(input, p as string | undefined))}` } catch (e) { return `no ${(e as Error).message}` }
  }
  let compared = 0
  const documents = [{ version: 1, kind: 'legacy', projection: '0'.repeat(64), nested: { a: 1 } },
    { version: 2, kind: 'current', cold: { run: '00000000-0000-0000-0000-000000000000' }, nested: { a: 2 } }]
  for (const base of documents) for (const [, input] of changes(base)) for (const p of [undefined, 'root', '', null]) {
    assert.equal(outcome(described, input, p), outcome(handwritten, input, p), `${JSON.stringify(input)} at ${p}`)
    compared++
  }
  assert.ok(compared > 200, `${compared} outcomes compared`)
  // The match is strict: the string '1' is not the number 1, and reads as the otherwise case.
  const tagged = node.compile(node.union('tag', [[1, node.custom({}, () => 'one')], [2, node.custom({}, () => 'two')]], 2))
  for (const [v, expected] of [[{ tag: 1 }, 'one'], [{ tag: '1' }, 'two'], [{ tag: 2 }, 'two'], [null, 'two'], ['1', 'two']] as const) assert.equal(tagged(v), expected)
  // Without an otherwise case, a discriminator no case names is the field that is wrong.
  const closed = node.compile(node.union('version', [[1, legacy], [2, current]]))
  refuse(closed, { version: 3 }, 'intent.version')
  refuse(closed, null, 'intent.version')
  refuse(closed, 'x', '.version', '')
  assert.deepEqual(node.jsonSchema(described.node).discriminator, { propertyName: 'version' })
})

test('JSON Schema: one representative of every node kind', () => {
  const closed = { type: 'object', properties: { kind: { enum: ['a'] } }, required: ['kind'], additionalProperties: false }
  const cases: [node.Node, Object_][] = [
    [node.string(), { type: 'string' }],
    [node.string(/^a/, 3, 1), { type: 'string', minLength: 1, maxLength: 3, pattern: '^a' }],
    [node.integer(1, 9), { type: 'integer', minimum: 1, maximum: 9 }],
    [node.literal('a', 1, null), { enum: ['a', 1, null] }],
    [node.nil(), { type: 'null' }],
    [node.nullable(node.integer(1)), { anyOf: [{ type: 'integer', minimum: 1, maximum: MAX }, { type: 'null' }] }],
    [node.array(node.literal(1), 1, 2), { type: 'array', minItems: 1, maxItems: 2, items: { enum: [1] } }],
    [node.record({ a: node.string(), b: node.nil() }, 'disk'), { type: 'object', properties: { a: { type: 'string' }, b: { type: 'null' } }, required: ['a', 'b'], additionalProperties: false }],
    [node.union('kind', [['a', node.record({ kind: node.literal('a') })], ['b', node.record({ kind: node.literal('b') })]]),
      { oneOf: [closed, { ...closed, properties: { kind: { enum: ['b'] } } }], discriminator: { propertyName: 'kind' } }],
    [node.custom({ type: 'string', const: 'fixed' }, (v): unknown => v), { type: 'string', const: 'fixed' }],
    [node.refine(node.integer(1), (n: number) => n < 5), { type: 'integer', minimum: 1, maximum: MAX }],
    [node.name('small', 'one small thing', node.integer(1, 9)),
      { $ref: '#/$defs/small', $defs: { small: { description: 'one small thing', type: 'integer', minimum: 1, maximum: 9 } } }],
  ]
  for (const [n, expected] of cases) assert.deepEqual(node.jsonSchema(n), { $schema: 'https://json-schema.org/draft/2020-12/schema', ...expected }, n.kind)
  for (const [n] of cases) {
    const json = JSON.stringify(node.jsonSchema(n))
    assert.equal(JSON.stringify(node.jsonSchema(n)), json, `${n.kind} emits the same schema twice`)
    assert.deepEqual(JSON.parse(json), node.jsonSchema(n), `${n.kind} emits JSON`)
  }
})

test('JSON Schema: a name is one definition, referenced wherever the node is used', () => {
  const intent = ofKind(pairIntent.node, 'record')
  const json = node.jsonSchema(intent) as Object_ & { properties: Record<string, Object_>; $defs: Record<string, Object_> }
  assert.deepEqual(Object.keys(json), ['$schema', 'type', 'properties', 'required', 'additionalProperties', '$defs'])
  assert.equal(Object.keys(json.$defs).join(), 'bootFile,bootManifest,generationPath,relativePath,segment,sha256,slotPath,u64,uuid')
  assert.deepEqual(json.properties.attempt, { $ref: '#/$defs/uuid' })
  assert.deepEqual(json.properties.boot, { $ref: '#/$defs/bootManifest' })
  assert.deepEqual(json.$defs.uuid, { description: 'a lowercase UUID, as the tool prints it', type: 'string', maxLength: 512,
    pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' })
  assert.deepEqual(json.$defs.relativePath, { description: 'a relative path of Btrfs-safe segments', type: 'string', maxLength: 1024,
    pattern: '^(?:[A-Za-z0-9][A-Za-z0-9._+-]{0,254})(?:/[A-Za-z0-9][A-Za-z0-9._+-]{0,254})*$' })
  // The same name for the same node is one definition; for a different node it is a mistake worth stopping on.
  const uuidTwice = ofKind(node.record({ a: uuid, b: uuid }), 'record').fields
  assert.deepEqual(node.jsonSchema(node.record({ first: uuidTwice.a, again: uuidTwice.b })).$defs, { uuid: json.$defs.uuid })
  assert.deepEqual(node.jsonSchema(node.record({ a: node.name('x', 'first', node.string()), b: node.name('x', 'later', node.string()) })).$defs, { x: { description: 'first', type: 'string' } })
  assert.throws(() => node.jsonSchema(node.record({ a: node.name('x', 'first', node.string()), b: node.name('x', 'second', node.integer(1)) })), /schema name 'x' describes two different nodes/)
  // The medium is a discriminated union; the checks a record carries beyond structure leave no trace.
  const defs = (node.jsonSchema(diskIdentity.node) as Object_ & { $defs: Record<string, Object_> }).$defs
  assert.deepEqual((defs.diskIdentity.properties as Record<string, Object_>).medium, { oneOf: [{ $ref: '#/$defs/hardwareMedium' }, { $ref: '#/$defs/loopMedium' }], discriminator: { propertyName: 'kind' } })
  assert.deepEqual(defs.loopMedium, { description: 'a loop device, identified by its backing device, inode and birth time', type: 'object',
    properties: { kind: { enum: ['loop'] }, backingDevice: { type: 'string', maxLength: 512, pattern: '^\\d+:\\d+$' }, inode: { $ref: '#/$defs/u64' }, birthNs: { $ref: '#/$defs/u64' } },
    required: ['kind', 'backingDevice', 'inode', 'birthNs'], additionalProperties: false })
  assert.equal('minimum' in defs.hardwareMedium, false)
})

test('a skeleton for every node kind', () => {
  const cases: [node.Node, unknown][] = [
    [node.string(), 'example'],
    [node.string(/^[^/\r\n\0]+$/), 'example'],
    [node.string(/^\d+:\d+$/), '7:0'],
    [node.string(/^\d{8}$/), '20260101'],
    [node.string(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/), '2026-01-01T00:00:00.000Z'],
    [node.string(/^[0-9a-f]{64}$/), '0'.repeat(64)],
    [node.string(/^bridge-[a-f0-9-]{36}$/), 'bridge-00000000-0000-0000-0000-000000000000'],
    [node.string(/^\/[^\0\r\n]+$/), '/path'],
    [node.string(/^[A-Za-z0-9][A-Za-z0-9._+-]{0,122}\.conf$/), 'name.conf'],
    [node.string(/^a+$/, 3), 'a'],
    [node.string(/^[A-Za-z]+$/, 2), 'A'],
    [node.string(/nothing in the list matches/), 'example'],
    [node.integer(1, 9), 1],
    [node.integer(256), 256],
    [node.integer(0), 1],
    [node.integer(512, 65536), 512],
    [node.literal('a', 1), 'a'],
    [node.nil(), null],
    [node.nullable(node.integer(1)), 1],
    [node.array(node.integer(1), 0, 2), [1]],
    [node.array(node.integer(1), 2, 2), [1, 1]],
    [node.record({ a: node.integer(1), b: node.nullable(node.string()) }, 'disk'), { a: 1, b: 'example' }],
    [node.union('kind', [['loop', node.record({ kind: node.literal('loop') })], ['hardware', node.record({ kind: node.literal('hardware') })]], 'hardware'), { kind: 'loop' }],
    [node.name('x', 'a name', node.integer(1)), 1],
    [node.custom({ type: 'string' }, (v): unknown => v, 'chosen'), 'chosen'],
    [node.custom({}, (v): unknown => v), '<undescribed>'],
    [node.refine(node.integer(1), (n: number) => n > 0), 1],
    [uuid.node, '00000000-0000-0000-0000-000000000000'],
    [sha256.node, '0'.repeat(64)],
    [u64.node, '1'],
    [segment.node, 'example'],
    [relativePath.node, 'path/to/entry'],
  ]
  for (const [n, expected] of cases) assert.deepEqual(node.skeleton(n), expected, n.kind)
  assert.deepEqual(node.skeleton(node.record({ a: node.integer(1), b: node.literal('x'), c: node.nullable(node.nil()) })), { a: 1, b: 'x', c: null })
  // Illustrative: the shape of a document, with stand-ins, and no promise that it decodes.
  const standIns = node.skeleton(ofKind(pairIntent.node, 'record'))
  assert.deepEqual(standIns, { version: 1, kind: 'seed-first-pair', attempt: ZERO, stageAttempt: ZERO, target: SKELETON_EPOCH, arch: 'amd64',
    origin: { kind: 'provision', id: `install-v1-${'0'.repeat(64)}` }, from: { rootId: 5, pin: null }, slotPath: 'image/desktop/amd64/20261122', parentPath: 'image/desktop/amd64/20261122-ro',
    slot: SKELETON_VOLUME, parent: SKELETON_VOLUME, boot: SKELETON_BOOT })
  // These stand-ins happen to decode; that is luck of the samples, not a promise a skeleton makes.
  assert.deepEqual(pairIntent(standIns), standIns)
  const artifacts = (node.skeleton(bootManifest.node) as { artifacts: object[] }).artifacts
  assert.equal(artifacts.length, 4)
  assert.notEqual(artifacts[0], artifacts[1])
  // A custom's example is handed out as a copy.
  const example = { a: 1 }, custom = node.custom({}, (v): unknown => v, example)
  ;(node.skeleton(custom) as { a: number }).a = 2
  assert.deepEqual(example, { a: 1 })
})

test('a malformed node is refused when it is built, and a hand-built one decodes with the same conventions', () => {
  assert.throws(() => node.array(node.nil(), 3, 2), /schema bounds/)
  assert.throws(() => node.array(node.nil(), -1, 2), /schema bounds/)
  assert.throws(() => node.integer(2, 1), /schema bounds/)
  assert.throws(() => node.string(/a/, 1, 2), /schema bounds/)
  assert.throws(() => node.string(/a/, -1), /schema bounds/)
  assert.throws(() => node.union('kind', []), /distinct cases/)
  assert.throws(() => node.union('kind', [['a', node.nil()], ['a', node.nil()]]), /distinct cases/)
  assert.throws(() => node.union('kind', [['a', node.nil()]], 'b'), /otherwise value among them/)
  assert.throws(() => node.name('not a key', 'a description', node.nil()), /definition key/)
  assert.throws(() => node.name('ok', '', node.nil()), /one-line description/)
  assert.throws(() => node.name('ok', 'two\nlines', node.nil()), /one-line description/)
  assert.throws(() => node.record({}, ''), /cannot be empty/)
  // A node built by hand decodes with the same conventions as the combinators.
  const handwritten = node.compile(node.record({ a: node.string(/^[a-z]+$/), b: node.nullable(node.record({ c: node.nil() }, 'inner')) }, 'outer'))
  assert.deepEqual(handwritten({ a: 'x', b: { c: null } }), { a: 'x', b: { c: null } })
  assert.throws(() => handwritten(null), refusal('outer'))
  assert.throws(() => handwritten({ a: 'x', b: {} }, undefined), refusal('outer.b'))
  assert.throws(() => handwritten({ a: 'x', b: {} }, 'root'), refusal('root.b'))
  assert.throws(() => node.compile(node.record({ c: node.nil() }, 'inner'))({}), refusal('inner'))
  assert.equal(node.canonical(node.record({ b: node.nil(), a: node.nil() }), { a: null, b: null }), '{"b":null,"a":null}')
  assert.throws(() => node.canonical(node.record({ a: node.nil() }), { a: null, extra: true }), refusal('intent'))
})
