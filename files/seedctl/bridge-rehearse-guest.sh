#!/bin/bash
# This runs from a volatile systemd credential, not a provisioned guest service.
set -euo pipefail
umask 077
candidate=$1 run=$2
phase=setup
exec >/dev/null 2>&1
udevadm settle
exec 3>/dev/virtio-ports/org.compfuzor.seedctl.bridge
work=$(mktemp -d /run/seedctl-bridge.XXXXXX)
top=$work/top esp=$work/esp
finish() {
  local rc=$?
  if (( rc != 0 )); then printf 'SEEDCTL-BRIDGE %s FAIL %s\n' "$run" "$phase" >&3; fi
  mountpoint -q "$esp" && umount "$esp" || :
  mountpoint -q "$top" && umount "$top" || :
  systemctl --no-block poweroff
}
trap finish EXIT
systemctl -q is-active multi-user.target
mkdir "$top" "$esp"
systemctl start efi.mount
root=$(findmnt -n -o SOURCE -T /)
mount -t btrfs -o ro,subvolid=5,noatime -- "${root%%\[*}" "$top"
mount --bind /efi "$esp"
mount -o remount,bind,ro "$esp"
phase=probe
/usr/local/bin/seedctl update bridge-probe --top "$top" --esp "$esp" \
  --candidate "$candidate" --run "$run" > "$work/proof.json"
phase=unmount
umount "$esp" "$top"
phase=report
printf 'SEEDCTL-BRIDGE %s BEGIN\n' "$run" >&3
cat -- "$work/proof.json" >&3
printf 'SEEDCTL-BRIDGE %s PASS\n' "$run" >&3
