#!/bin/bash
set -euo pipefail
exec >/dev/ttyS0 2>&1
top=/run/seed4-top esp=/run/seed4-esp
trap 'rc=$?; umount "$esp" 2>/dev/null || :; umount "$top" 2>/dev/null || :; echo "SEED4_EXIT=$rc"; systemctl poweroff --no-block' EXIT
seed=/usr/local/bin/seedctl
node=/opt/compfuzor-toolkit/bin/node
udevadm settle
test "$(lsblk -ndo SERIAL | grep -cx SEEDCTL4-NVME)" = 1
test "$(lsblk -ndo TYPE | grep -Ec '^(disk|loop)$')" = 1
systemctl start efi.mount
install -d "$top" "$esp"
root=$(findmnt -n -o SOURCE / | cut -d'[' -f1)
mount -o ro,subvolid=5,noatime -- "$root" "$top"
mount --bind /efi "$esp"
mount -o remount,bind,ro "$esp"
if [ ! -e "$top/.seedctl/update" ]; then systemd-creds setup >/dev/null; fi
export top esp
"$node" --input-type=module - <<'JS'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readFile, readdir, readlink, stat } from 'node:fs/promises'
import { runningSeed } from '/opt/compfuzor-toolkit/seedctl/discover.ts'
import { localVolume } from '/opt/compfuzor-toolkit/seedctl/btrfs.ts'
import { targetStatus } from '/opt/compfuzor-toolkit/seedctl/target-status.ts'
import { probeBridge } from '/opt/compfuzor-toolkit/seedctl/update.ts'
const { top, esp } = process.env, r = await runningSeed()
const result = await targetStatus({ disk: r.disk.whole.name, top, esp })
const active = result.evidence.pair?.active, first = result.evidence.pair?.current
const ids = await readdir(join(top, '.seedctl/update')).catch(e => { if (e.code === 'ENOENT') return []; throw e })
const ready = ids.length === 1 ? JSON.parse(await readFile(join(top, '.seedctl/update', ids[0], 'ready.json'))) : null
const vol = await localVolume('/')
const bridge = !active && ready && vol.uuid === ready.binding.next.slot.uuid
const phase = bridge ? 'bridge' : active?.selected === 'next' ? 'g2' : active?.selected === 'old' ? 'g1-again' : 'g1'
const expected = bridge ? ready.binding.next.slot : active ? active.bridge.binding[active.selected].slot : first?.intent.slot
assert.equal(vol.uuid, expected?.uuid)
assert.equal(vol.id, expected?.id)
assert.equal(r.id, expected?.id)
assert.ok((await stat(`/usr/lib/modules/${r.kernel}`)).isDirectory())
assert.equal(Number((await stat('/etc/ssh/ssh_host_ed25519_key')).mode & 0o777), 0o600)
assert.equal(Number((await stat('/var/lib/systemd/credential.secret')).mode & 0o777), 0o400)
if (!bridge) {
  assert.equal(result.checked.selected?.selectorsMatch, true)
  assert.equal(result.checked.selected?.pair.pin, r.entry)
  assert.equal(result.checked.selected?.pair.kernel, r.kernel)
  assert.equal(result.checked.selected?.pair.slot, r.root.root.slice(1))
}
if (ready) {
  const other = phase === 'g1-again' ? ready.binding.next.slotPath : ready.binding.old.slotPath
  for (const p of ['etc/machine-id', 'etc/hostname', 'etc/hosts', 'etc/locale.conf', 'etc/systemd/network/10-seed-four.network',
    'etc/ssh/ssh_host_ed25519_key', 'etc/ssh/ssh_host_ed25519_key.pub', 'var/lib/systemd/credential.secret']) {
    if (!(await readFile(`/${p}`)).equals(await readFile(join(top, other, p)))) throw new Error(`in-guest device preservation check failed: /${p}`)
  }
}
assert.equal(await readlink('/var/lib/dbus/machine-id'), '/etc/machine-id')
if (bridge) {
  const proof = await probeBridge({ top, esp, candidate: ids[0], run: 'seed4-bridge-ovmf' })
  console.log('SEED4_BRIDGE_RECEIPT_BEGIN\n' + JSON.stringify(proof, null, 2) + '\nSEED4_BRIDGE_RECEIPT_END')
}
console.log('SEED4_LIVE=' + JSON.stringify({ phase, kernel: r.kernel, entry: r.entry, root: r.root.root, id: r.id, uuid: vol.uuid, deviceConfig: ready ? 'matched privately' : 'initial fixture' }))
console.log(`SEED4_PASS=${phase}`)
JS
