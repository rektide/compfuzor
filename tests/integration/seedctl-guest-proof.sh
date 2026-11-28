#!/bin/bash
# Delivered as a volatile systemd credential. Nothing is installed in the guest.
set -Eeuo pipefail
export LC_ALL=C
umask 077
run=$1 label=$2 mode=$3 b_serial=$4
exec >/dev/ttyS0 2>&1
stage=channel
frame="SEEDCTL-PROOF $run $label"
top='' esp=''
finish() {
  local rc=$?
  trap - ERR
  if [[ -n $esp ]] && mountpoint -q "$esp"; then umount "$esp" || rc=1; fi
  if [[ -n $top ]] && mountpoint -q "$top"; then umount "$top" || rc=1; fi
  if (( rc != 0 )); then
    printf '%s FAIL %s (exit %d)\n' "$frame" "$stage" "$rc"
    if [[ -e /proc/$$/fd/3 ]]; then printf '%s FAIL %s\n' "$frame" "$stage" >&3; fi
  else
    printf '%s PASS\n' "$frame" >&3
  fi
  systemctl --no-block poweroff
}
trap finish EXIT
trap 'printf "proof stage %s: line %d: %s\n" "$stage" "$LINENO" "$BASH_COMMAND"' ERR
port=/dev/virtio-ports/org.compfuzor.seedctl.proof
udevadm settle
if [[ ! -c $port ]]; then modprobe virtio_console; udevadm settle; fi
exec 3>"$port"

seed=/usr/local/bin/seedctl
node=/opt/compfuzor-toolkit/bin/node
work=$(mktemp -d /run/seedctl-proof.XXXXXX)
emit() {
  local compact
  compact=$("$node" -p 'JSON.stringify(JSON.parse(require("node:fs").readFileSync(process.argv[1])))' "$work/$1.json")
  printf '%s DATA %s %s\n' "$frame" "$1" "$compact" >&3
}
value() {
  "$node" -p 'process.argv[1].split(".").reduce((v,k)=>v[k], JSON.parse(require("node:fs").readFileSync(process.argv[2])))' "$2" "$work/$1.json"
}

stage=disk-inventory
b=/dev/disk/by-id/nvme-QEMU_NVMe_Ctrl_$b_serial
test -b "$b"
lsblk -w 160 -o NAME,TYPE,PKNAME,FSTYPE,SERIAL,PTUUID,PARTUUID
# Ignore guest-created RAM-backed zram swap, not other disks or host-style loops.
actual=$(lsblk -dnro KNAME,TYPE,SERIAL | awk '$1 !~ /^zram[0-9]+$/ && ($2=="disk" || $2=="loop") {print $2, $3}' | sort)
if [[ $mode == install ]]; then
  a_serial=$5 generation=$6 tag=$7 layout=$8
  expected=$(printf 'disk %s\n' "$a_serial" "$b_serial" | sort)
  live_serial=$a_serial
else
  expected="disk $b_serial"
  live_serial=$b_serial
fi
if [[ $actual != "$expected" ]]; then
  printf 'Expected disk inventory:\n%s\nObserved:\n%s\n' "$expected" "$actual"
  exit 1
fi

stage=live-root
"$node" --input-type=module - "$live_serial" >"$work/live.json" <<'JS'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { runningSeed } from '/opt/compfuzor-toolkit/seedctl/discover.ts'
import { localVolume } from '/opt/compfuzor-toolkit/seedctl/btrfs.ts'
const r = await runningSeed(), v = await localVolume('/')
assert.equal(r.disk.whole.serial, process.argv[2])
assert.equal(r.id, v.id)
assert.ok((await stat(`/usr/lib/modules/${r.kernel}`)).isDirectory())
const id = (await readFile('/etc/machine-id', 'utf8')).trim()
assert.match(id, /^(?!0{32}$)[a-f0-9]{32}$/)
console.log(JSON.stringify({ diskGpt: r.disk.identity.gpt, serial: r.disk.whole.serial, fsUuid: r.fs,
  rootId: r.id, slot: r.root.root.slice(1), rootUuid: v.uuid, kernel: r.kernel, entry: r.entry, espPartUuid: r.esp,
  machineIdSha256: createHash('sha256').update(id).digest('hex') }))
JS
emit live

if [[ $mode == install ]]; then
  store=$work/store
  mkdir "$store"
  if [[ $layout == blank ]]; then
    stage=layout
    test -z "$(lsblk -nrpo TYPE "$b" | sed '1d')"
    wipefs --no-act --noheadings --output TYPE -- "$b" >"$work/signatures"
    test ! -s "$work/signatures"
    "$seed" layout plan --disk "$b" --profile seed --save --store "$store" --json >"$work/layout-plan.json"
    emit layout-plan
    draft=$(value layout-plan saved.id)
    "$seed" layout apply --plan "$draft" --confirm "$b" --store "$store" --json >"$work/layout.json"
    emit layout
  fi
  stage=inspect
  printf 'Checking the live source and saving the deployment plan\n'
  "$seed" inspect --disk "$b" --from live --generation "$generation" --tag "$tag" --save-plan --store "$store" --json >"$work/inspect.json"
  emit inspect
  id=$(value inspect saved.id)
  gpt=$(value inspect saved.intent.target.gpt)
  stage=plan-show
  "$seed" plan show "$id" --store "$store" >"$work/plan-show.json"
  emit plan-show
  for stage in received ready selected; do
    printf 'Applying saved plan %s through %s\n' "$id" "$stage"
    "$seed" provision --plan "$id" --confirm "$gpt" --until "$stage" --store "$store" --json >"$work/$stage.json"
    emit "$stage"
    test "$(value "$stage" phase)" = "$stage"
    test "$(value "$stage" planId)" = "$id"
    test "$(value "$stage" mountsReleased)" = true
    if compgen -G '/run/seedctl-mount-*' >/dev/null; then exit 1; fi
    mounted=$(lsblk -nrpo MOUNTPOINTS "$b" | sed '/^$/d')
    test -z "$mounted"
  done
else
  stage=selected-readback
  top=$work/top esp=$work/esp
  mkdir "$top" "$esp"
  systemctl start efi.mount
  root=$(findmnt -n -o SOURCE --mountpoint /)
  mount -t btrfs -o ro,subvolid=5,noatime -- "${root%%\[*}" "$top"
  # /efi can have stacked autofs and vfat mounts. status needs one exact view.
  mount --bind /efi "$esp"
  mount -o remount,bind,ro "$esp"
  # A G1 rollback boot can retain an older kit that cannot read the v2
  # journal. Run the accepted update's reader from its RO view for evidence.
  status_cmd=("$seed")
  current=$top/.seedctl/pair/current.json
  if [[ -f $current ]]; then
    kit=$(
      "$node" --input-type=module - "$current" <<'JS'
import { readFile } from 'node:fs/promises'
const active = JSON.parse(await readFile(process.argv[2], 'utf8'))
if (active.version === 2 && active.bridge?.version === 2) {
  const path = active.bridge.binding.next.slotPath
  if (!/^root\/[A-Za-z0-9_-]+\/(amd64|arm64)\/[A-Za-z0-9._+-]+$/.test(path) || /(?:^|\/)\.{1,2}$/.test(path)) throw new Error('invalid v2 update slot')
  console.log(path)
}
JS
    )
    if [[ -n $kit ]]; then status_cmd=("$node" "$top/$kit/opt/compfuzor-toolkit/seedctl/cli.ts"); fi
  fi
  "${status_cmd[@]}" status --disk "$b" --top "$top" --esp "$esp" --json >"$work/status.json"
  emit status
  if [[ $(value status evidence.pair.active) != null ]]; then
    stage=device-continuity
    "$node" --input-type=module - "$top" "$work/status.json" >"$work/continuity.json" <<'JS'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
const [top, status] = process.argv.slice(2)
const { selected, bridge: { binding } } = JSON.parse(await readFile(status, 'utf8')).evidence.pair.active
const other = selected === 'next' ? 'old' : 'next'
// After rollback the running generation may have an older verifier. Use the
// same candidate kit that issued the bridge proof, through its read-only view.
const verifier = join(top, binding.next.slotPath, 'opt/compfuzor-toolkit/seedctl/same-machine.ts')
const { verifySameMachine } = await import(pathToFileURL(verifier).href)
await verifySameMachine(join(top, binding[other].slotPath), join(top, binding[selected].slotPath), true)
console.log(JSON.stringify({ policy: binding.profile, result: 'matched', selected, comparedTo: other }))
JS
    emit continuity
  fi
  # Qualification-only: read stock services and their generated file metadata.
  # Do not start, stop, mask, override or reconfigure them.
  stage=desktop-services
  systemctl is-active multi-user.target >/dev/null
  for unit in smbd tuned tuned-ppd; do
    printf 'qualification-unit %s\n' "$unit"
    systemctl show "$unit.service" --property=LoadState,ActiveState,SubState,Result,ExecMainStatus,ActiveEnterTimestampMonotonic
  done
  # Read out the seedctl mount policy: the persistent machine, home and homed
  # units (older kits predate them; their LoadState reports not-found, which
  # is the honest observation, not a failure of this stage).
  for unit in run-machine.mount opt.mount srv.mount var-local.mount etc-opt.mount home.mount var-lib-systemd-home.mount efi.mount efi.automount; do
    printf 'qualification-mount %s\n' "$unit"
    systemctl show "$unit" --property=LoadState,ActiveState,SubState,Result,ActiveEnterTimestampMonotonic
  done
  findmnt -t btrfs,vfat -o TARGET,SOURCE,FSTYPE,OPTIONS
  for p in /etc/apparmor.d/samba/smbd-shares /etc/tuned/active_profile /etc/tuned/profile_mode /etc/modprobe.d/tuned.conf; do
    if [[ -f $p ]]; then stat -c 'qualification-generated %n %s %Y' "$p"; fi
  done
  if [[ -n ${kit:-} ]]; then
    stage=wrong-bridge-runtime
    id=$(value status evidence.pair.active.bridge.binding.candidate)
    if "${status_cmd[@]}" update bridge-probe --top "$top" --esp "$esp" --candidate "$id" \
      --run bridge-00000000-0000-4000-8000-000000000001 >"$work/nonbridge.json" 2>"$work/nonbridge.stderr"; then exit 90; fi
    grep -q 'guest did not boot the required old-entry/new-root bridge' "$work/nonbridge.stderr"
    test ! -s "$work/nonbridge.json"
    printf '%s\n' 'qualification-nonbridge guest probe refused; no verdict'
  fi
  # Require the read-only views to come down before PASS, not merely power off.
  stage=unmount
  umount "$esp" "$top"
fi
