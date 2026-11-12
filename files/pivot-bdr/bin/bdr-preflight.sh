#!/bin/bash
# bdr-preflight.sh — confirm the running root is migratable by BDR:
# single-device btrfs, repart toolkit present, systemd-repart >= 261
# (first release with BlockDeviceReplace=).
#
# Shared source: installed by pivot-bdr.srv.pb AND shipped in the mkosi
# desktop toolkit (mkosi.toolkit) so a live-transferring desktop can
# migrate itself onto the internal disk. Edit files/pivot-bdr/bin/, not
# any rendered copy.
set -eu

SRC="${BDR_SOURCE_MOUNT:-/}"
REPART="${REPART_DIR:-/opt/repart-main}"

[ -x "$REPART/bin/repart" ] || {
  echo "Error: repart toolkit missing at $REPART (run repart.opt.pb)" >&2
  exit 1
}

if ! stat -f -c %T "$SRC" | grep -q btrfs; then
  echo "Error: $SRC is not btrfs (BlockDeviceReplace= is btrfs-only)" >&2
  exit 1
fi

ndev="$(btrfs filesystem show "$SRC" 2>/dev/null | grep -c 'devid')"
if [ "$ndev" != "1" ]; then
  echo "Error: $SRC btrfs has $ndev devices; BDR needs exactly 1" >&2
  exit 1
fi

ver="$(systemd-repart --version | awk 'NR==1{print $2}')"
[ "$ver" -ge 261 ] || { echo "Error: systemd-repart $ver < 261" >&2; exit 1; }
echo "preflight OK: $SRC is single-device btrfs, repart $ver present" >&2
echo "source device: $(btrfs filesystem show "$SRC" | awk '/devid/{print $NF}')"
