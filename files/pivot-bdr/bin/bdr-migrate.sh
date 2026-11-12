#!/bin/bash
# bdr-migrate.sh — live-migrate the RUNNING btrfs root onto a target disk
# with a fresh GPT (bios-grub + esp + swap + root), no reboot.
#
# The running filesystem is moved via systemd-repart BlockDeviceReplace=
# (BTRFS_IOC_DEV_REPLACE): blocks are copied, the device-id is swapped
# atomically WHILE MOUNTED, and the fs is grown to fill. The old medium
# becomes redundant the moment the replace commits — you do not unmount
# the running root; you finish the boot chain on the target and reboot
# off the old medium.
#
# DESTROYS everything on the target disk. Usage: bdr-migrate.sh [disk]
#
# Shared source: installed by pivot-bdr.srv.pb AND shipped in the mkosi
# desktop toolkit. Edit files/pivot-bdr/bin/, not any rendered copy.
set -eu

DISK="${1:-${BDR_DISK:-/dev/vda}}"
REPART="${REPART_DIR:-/opt/repart-main}"
SELF_DIR="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
TOKEN="${BDR_DATE_TOKEN:-@DATE@}"
ARCH="${BDR_ARCH:-$(case "$(uname -m)" in x86_64) echo amd64 ;; aarch64) echo arm64 ;; *) uname -m ;; esac)}"
# Default boot target: today's dated root-base subvolume. Empty/absent
# BDR_DEFAULT_SUBVOL falls back to "latest" after the copy.
DEFAULT_SUBVOL="${BDR_DEFAULT_SUBVOL:-/root/${BDR_FLAVOR:-superbfowle}/${ARCH}/${TOKEN}}"

# stamp the run-time date into any tokened template
if case "$DEFAULT_SUBVOL" in *"$TOKEN"*) true ;; *) false ;; esac; then
  DATE="${BDR_DATE:-$(date +%Y%m%d)}"
  case "$DATE" in '' | *[!0-9]*) echo "Error: bad BDR_DATE '$DATE' (want YYYYMMDD)" >&2; exit 1 ;; esac
  DEFAULT_SUBVOL="${DEFAULT_SUBVOL//$TOKEN/$DATE}"
fi
SRC="${BDR_SOURCE_MOUNT:-/}"

"$SELF_DIR/bdr-preflight.sh"

export REPART_FLAVOR="${BDR_FLAVOR:-superbfowle}"
args=(pivot "$DISK" --source "$SRC" --swap "${BDR_SWAP_SIZE:-16G}")
[ -z "${BDR_ARCH:-}" ] || args+=(--arch "$BDR_ARCH")
[ -z "${BDR_DATE:-}" ] || args+=(--date "$BDR_DATE")
DRAFT="$("$REPART/bin/repart" "${args[@]}")"
echo "draft retained at $DRAFT" >&2
[ "${BDR_CONFIRM:-}" = "$DISK" ] || { echo "Set BDR_CONFIRM=$DISK to write $DRAFT" >&2; exit 1; }
"$REPART/bin/repart" write "$DRAFT" --confirm "$DISK"

# Online BDR can't set the default subvolume; btrfs-default does it: the
# (stamped) $DEFAULT_SUBVOL if present, else newest root-base subvol, else a
# soft skip — a flat root (no dated subvols) legitimately has no default to
# flip, so failure here is a note, not an abort.
set +e
"$REPART/bin/repart" btrfs-default "$SRC" "$DEFAULT_SUBVOL" >/dev/null 2>&1
rc=$?
set -e
case $rc in
  0) : ;;
  *) "$REPART/bin/repart" btrfs-default "$SRC" latest \
        || echo "note: no root-base subvol for flavor ${BDR_FLAVOR:-superbfowle}; skipping set-default" ;;
esac

echo "Migration done; the running root now lives on $DISK." >&2
echo "Finish the boot chain on the target, then reboot off this medium:" >&2
echo "  BIOS/GPT: $SELF_DIR/bdr-grub.sh $DISK" >&2
echo "  UEFI:     populate the fresh ESP (UKIs arrived with the fs in /boot)," >&2
echo "            e.g. mount the ESP and kernel-install/bootctl from the new root" >&2
