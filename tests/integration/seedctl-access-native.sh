#!/usr/bin/env bash
# Opt-in. No device operands: creates and owns a new sparse file disk only.
set -euo pipefail
umask 022
export LC_ALL=C
repo=$(cd -- "$(dirname -- "$0")/../.." && pwd -P)
node=${1:?pass absolute TS-capable Node}
test "$EUID" = 0 && test "$#" = 1 && test -x "$node"
test "$(readlink /proc/self/ns/mnt)" != "$(readlink /proc/1/ns/mnt)"
test "$(findmnt -n -o PROPAGATION /)" = private
for tool in btrfs blkid jq losetup sgdisk systemd-repart udevadm; do command -v "$tool" >/dev/null; done
mkdir -p "$repo/.test-agent/seedctl-planning"
work=$(mktemp -d "$repo/.test-agent/seedctl-planning/access.XXXXXX")
store=$(mktemp -d /var/lib/seedctl-test.XXXXXX)
echo "Access evidence: $work; host store: $store"
disk= image="$work/disposable.raw"
cleanup() {
  rc=$?
  if [ -n "$disk" ]; then
    if [ "$(losetup -l -n --raw -O BACK-FILE "$disk")" = "$image" ]; then losetup -d "$disk" || rc=1; else rc=1; fi
  fi
  chmod 0755 "$work"
  echo "Access test exit: $rc"
  exit "$rc"
}
trap cleanup EXIT
truncate -s 16G "$image"
disk=$(losetup --find --show --nooverlap --partscan "$image")
seed() { "$node" "$repo/files/seedctl/cli.ts" "$@"; }
refuse() {
  local label=$1 pattern=$2; shift 2
  if "$@" >"$work/$label.log" 2>&1; then echo "unexpected success: $label" >&2; exit 1; fi
  grep -E "$pattern" "$work/$label.log"
}
mkdir "$work/fakes"
export REAL_REPART; REAL_REPART=$(command -v systemd-repart)
export COMMAND_LOG="$work/repart.argv" TEST_DISK="$disk"
cat >"$work/fakes/systemd-repart" <<'SH'
#!/bin/bash
set -eu
printf '%s\n' "$@" >> "$COMMAND_LOG"
[[ $# = 8 && $1 = --definitions=/run/seedctl-defs-* && $2 = --offline=yes && $3 = --empty=force && $4 =~ ^--dry-run=(yes|no)$ && $5 =~ ^--seed=[0-9a-f-]+$ && $6 =~ ^--architecture=(x86-64|arm64)$ && $7 = --json=short && $8 =~ ^/proc/[0-9]+/fd/[0-9]+$ && $(readlink -f "$8") = "$TEST_DISK" ]]
if [[ $4 = --dry-run=no && ${INJECT_LAYOUT:-} = fail ]]; then exit 74; fi
exec "$REAL_REPART" "$@"
SH
chmod +x "$work/fakes/systemd-repart"
review() { PATH="$work/fakes:$PATH" seed layout plan --disk "$disk" --profile seed --store "$store" --save --json; }
review >"$work/failed-layout-preview.json"
bad_id=$(jq -r .saved.id "$work/failed-layout-preview.json")
refuse deployment-cannot-format 'wrong plan kind' seed provision --plan "$bad_id" --store "$store" --confirm 00000000-0000-0000-0000-000000000000
INJECT_LAYOUT=fail PATH="$work/fakes:$PATH" refuse partial-format 'layout attempt failed or incomplete' seed layout apply --plan "$bad_id" --store "$store" --confirm "$disk"
test -f "$store/layouts/$bad_id.attempt.json" && test ! -e "$store/layouts/$bad_id.complete.json"
PATH="$work/fakes:$PATH" refuse partial-retry 'already attempted' seed layout apply --plan "$bad_id" --store "$store" --confirm "$disk"
review >"$work/layout-preview.json"
id=$(jq -r .saved.id "$work/layout-preview.json")
blkid -p "$disk" >"$work/should-be-no-signature" && exit 1
seed layout show "$id" --store "$store" >"$work/layout-show.json"
PATH="$work/fakes:$PATH" seed layout apply --plan "$id" --store "$store" --confirm "$disk" --json >"$work/layout-applied.json"
jq -e '.before.gpt == null and .after.gpt != null and (.after.partitions|length) == 4 and .bootable == false' "$work/layout-applied.json" >/dev/null
refuse layout-replay 'pre-format disk identity' seed layout apply --plan "$id" --store "$store" --confirm "$disk"
review >"$work/replacement-preview.json"
jq -e '.intent.target.gpt != null and (.intent.target.partitions|length) == 4' "$work/replacement-preview.json" >/dev/null
replacement=$(jq -r .saved.id "$work/replacement-preview.json")
# A changed GPT label does not change PARTUUID/FS UUID; the table fingerprint still blocks the draft.
sgdisk --change-name=4:changed-after-review "$disk" >/dev/null
udevadm settle
refuse changed-table 'pre-format fingerprint changed' seed layout apply --plan "$replacement" --store "$store" --confirm "$disk"

export ROOT_MODULE="file://$repo/files/seedctl" NS_ORIGIN; NS_ORIGIN=$(stat -Lc %i /proc/self/ns/mnt)
cat >"$work/access.mjs" <<'JS'
import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
const { withAccess, acquireTarget, withDiskLock } = await import(`${process.env.ROOT_MODULE}/access.ts`)
const { observeDisk, seedParts } = await import(`${process.env.ROOT_MODULE}/disk.ts`)
const { mounts } = await import(`${process.env.ROOT_MODULE}/devices.ts`)
const disk = await observeDisk(process.env.TEST_DISK), arch = seedParts(disk).arch
const test = async () => withAccess(process.env.NS_ORIGIN, async a => {
  const ro = await acquireTarget(a, disk, arch, false)
  assert.ok(ro.top.mount.options.includes('ro') && ro.esp.mount.options.includes('ro'))
  assert.ok(ro.top.mount.superOptions.some(s => s.includes('nologreplay')))
  assert.equal((await readdir(ro.top.path)).length, 0)
  await ro.esp.release(); await ro.top.release()
  const rw = await acquireTarget(a, disk, arch, true)
  assert.ok(rw.top.mount.superOptions.includes('compress=zstd:5') && rw.esp.mount.options.includes('rw'))
  console.log(JSON.stringify({ ro, rw }))
})
const before = JSON.stringify(await mounts()), dirs = (await readdir('/run')).filter(n => n.startsWith('seedctl-mount-')).sort()
if (process.env.INJECT_MOUNT) await assert.rejects(withDiskLock(disk, test), /mount.*injected/)
else if (process.env.INTERRUPT_MOUNT) await assert.rejects(withDiskLock(disk, test), /interrupted by SIGTERM/)
else await withDiskLock(disk, test)
assert.equal(JSON.stringify(await mounts()), before, 'only owned views released; private mount table restored')
assert.deepEqual((await readdir('/run')).filter(n => n.startsWith('seedctl-mount-')).sort(), dirs)
JS
export REAL_MOUNT; REAL_MOUNT=$(command -v mount)
cat >"$work/fakes/mount" <<'SH'
#!/bin/bash
set -eu
"$REAL_MOUNT" "$@"
if [[ ${!#} = /run/seedctl-mount-*/view-"${INJECT_MOUNT:-x}" ]]; then echo 'injected failure after successful syscall' >&2; exit 71; fi
if [[ ${!#} = /run/seedctl-mount-*/view-"${INTERRUPT_MOUNT:-x}" ]]; then kill -TERM "$PPID"; fi
SH
chmod +x "$work/fakes/mount"
for n in 1 2 3 4; do
  INJECT_MOUNT=$n PATH="$work/fakes:$PATH" unshare --mount --propagation private "$node" "$work/access.mjs" >"$work/acquisition-$n.log"
done
INTERRUPT_MOUNT=2 PATH="$work/fakes:$PATH" unshare --mount --propagation private "$node" "$work/access.mjs" >"$work/interrupt.log"
unshare --mount --propagation private "$node" "$work/access.mjs" >"$work/access-ok.json"
echo 'PASS sanitized separate layout args, interrupted layout no retry, nonbootable readback, RO/RW access, cleanup after each mount'
