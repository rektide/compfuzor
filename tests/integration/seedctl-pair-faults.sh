#!/usr/bin/env bash
# Called by seedctl-native.sh with its detached, C-ready scratch image. No device input.
set -euo pipefail
umask 022
export LC_ALL=C
repo=$(cd -- "$(dirname -- "$0")/../.." && pwd -P)
node=${1:?} work=${2:?}
[[ $# = 2 && $EUID = 0 && $work == "$repo"/.test-agent/*/native.* ]]
test "$(readlink /proc/self/ns/mnt)" != "$(readlink /proc/1/ns/mnt)"
test "$(findmnt -n -o PROPAGATION /)" = private
test -f "$work/pair-ready.img" && test ! -L "$work/pair-ready.img"
out="$work/pair-faults"
mkdir "$out" "$out/top" "$out/esp"
top="$out/top" esp="$out/esp" image="$out/clone.img"
candidate=$(jq -r .id "$work/ready.json")
slot=$(jq -r .slotPath "$work/ready.json")
disk='' root_mounted=no esp_mounted=no
cleanup() {
  if [[ $esp_mounted == yes ]]; then umount "$esp" || return 1; esp_mounted=no; fi
  if [[ $root_mounted == yes ]]; then umount "$top" || return 1; root_mounted=no; fi
  if [[ -n $disk ]]; then
    [[ $disk =~ ^/dev/loop[0-9]+$ && $(losetup -l -n --raw -O BACK-FILE "$disk") == "$image" ]] || return 1
    losetup -d "$disk"; disk=''; udevadm settle
    rm -- "$image"
  fi
}
trap cleanup EXIT
seed() { "$node" "$repo/files/seedctl/cli.ts" "$@"; }
cat > "$out/kill-at.mjs" <<'JS'
const [repo, point, mode, disk, top, esp, confirm, candidate] = process.argv.slice(2)
const stop = at => { if (point === at) process.kill(process.pid, 'SIGKILL') }
if (mode === 'activate') await (await import(`${repo}/files/seedctl/prepared.ts`)).activatePrepared({ disk, top, esp, confirm, candidate }, stop)
else await (await import(`${repo}/files/seedctl/pair.ts`)).recoverPair({ disk, top, esp, confirm, direction: mode }, stop)
throw new Error(`did not reach ${point}`)
JS
attach() {
  cp --reflink=auto "$work/pair-ready.img" "$image"
  disk=$(losetup --find --show --nooverlap --partscan "$image")
  [[ $disk =~ ^/dev/loop[0-9]+$ && $(losetup -l -n --raw -O BACK-FILE "$disk") == "$image" ]]
  udevadm settle
  mount -o subvolid=5,compress=zstd:5 "${disk}p4" "$top"; root_mounted=yes
  mount -o umask=0077 "${disk}p2" "$esp"; esp_mounted=yes
  confirm=$(lsblk -dnro PTUUID "$disk")
  args=(--disk "$disk" --top "$top" --esp "$esp")
}
interrupted() {
  local point=$1 mode=$2 rc=0
  "$node" "$out/kill-at.mjs" "$repo" "$point" "$mode" "$disk" "$top" "$esp" "$confirm" "$candidate" || rc=$?
  test "$rc" = 137
}
refuse() {
  local reason=$1 path=$2; shift 2
  if "$@" > "$path" 2>&1; then echo unexpected success >&2; exit 1; fi
  grep -qE "$reason" "$path"
}
finish() { seed recover finish "${args[@]}" --confirm "$confirm" --json; }
restore() { seed recover restore "${args[@]}" --confirm "$confirm" --json; }
status() { seed status "${args[@]}" --json; }
for step in pending root entry pin receipt clear; do
  for edge in before after flushed; do
    point="$edge-$step"
    if [[ $edge == flushed ]]; then point="after-$step-flush"; fi
    attach
    interrupted "$point" activate
    status > "$out/$point.json"
    fs="$out/$point.json"
    if [[ $point == before-pending ]]; then
      jq -e '.truth.defaultRoot.id == 5 and (.truth.espState.pinFile | not) and .evidence.pair.claimed and .evidence.pair.pending == null' "$fs" >/dev/null
      refuse 'no pending pair' "$out/$point-no-pending.log" finish
    elif [[ $step == clear && $edge != before ]]; then
      jq -e '.checked.selected.selectorsMatch and .evidence.pair.pending == null' "$fs" >/dev/null
      refuse 'no pending pair' "$out/$point-no-pending.log" finish
    else
      case "$step/$edge" in
        pending/*|root/before) pos=0 ;;
        root/*|entry/before) pos=1 ;;
        entry/*|pin/before) pos=2 ;;
        *) pos=3 ;;
      esac
      jq -e --argjson p "$pos" '.evidence.pair.pending and .checked.pending.position == $p and .checked.selected == null and
        .truth.espState.pinFile == ($p == 3) and .truth.espState.entries == (if $p >= 2 then ["debian-20261119-prepared.conf"] else [] end)' "$fs" >/dev/null
      if [[ $step == receipt && $edge != before || $step == clear ]]; then
        refuse 'terminal decision' "$out/$point-no-restore.log" restore
      fi
      finish > "$out/$point-finish.json"
      jq -e '.disposition == "selected" and .current.pin == "debian-20261119-prepared.conf"' "$out/$point-finish.json" >/dev/null
      test ! -e "$top/.seedctl/pair/pending.json"
    fi
    cleanup
  done
done

# Reverse from both selected but not committed; interrupt after a reverse write.
attach
interrupted after-pin-flush activate
interrupted after-entry-flush restore
status > "$out/reverse-interrupted.json"
jq -e '.checked.pending.position == 1 and .truth.espState.entries == [] and (.truth.espState.pinFile | not)' "$out/reverse-interrupted.json" >/dev/null
restore > "$out/reverse-restored.json"
status > "$out/reverse-status.json"
jq -e '.checked.restored.position == 0 and .evidence.pair.pending == null and .checked.selected == null' "$out/reverse-status.json" >/dev/null
test -d "$top/$slot"
cleanup

# A known prefix is not enough: both directions refuse tampered bytes and third states.
attach
interrupted after-entry-flush activate
printf 'default foreign.conf\n' > "$esp/loader/loader.conf"
status > "$out/third-pin.json"
jq -e '.truth.espState.pin == "foreign.conf" and .evidence.pair.pending and .checked.pending == null' "$out/third-pin.json" >/dev/null
refuse 'third/unrecognized selector state' "$out/third-pin-finish.log" finish
refuse 'third/unrecognized selector state' "$out/third-pin-restore.log" restore
rm "$esp/loader/loader.conf"
btrfs subvolume snapshot "$top/$slot" "$top/third"
btrfs subvolume set-default "$top/third"
status > "$out/third-root.json"
jq -e '.truth.defaultRoot.path == "third" and .truth.espState.entries == ["debian-20261119-prepared.conf"] and .checked.pending == null' "$out/third-root.json" >/dev/null
refuse 'third/unrecognized selector state' "$out/third-root-finish.log" finish
refuse 'third/unrecognized selector state' "$out/third-root-restore.log" restore
btrfs subvolume set-default "$top/$slot"
printf 'foreign payload\n' > "$esp/seedctl/20261119-prepared/7.1.0-fixture/initrd-2"
refuse 'boot closure differs' "$out/third-byte-finish.log" finish
refuse 'boot closure differs' "$out/third-byte-restore.log" restore
status > "$out/third-byte.json"
jq -e '.checked.pending == null and .truth.espState.entries == ["debian-20261119-prepared.conf"] and (.truth.espState.pinFile | not)' "$out/third-byte.json" >/dev/null
cleanup

printf 'Native paired-selector SIGKILL/recovery matrix passed\n' | tee "$out/verdict.txt"
