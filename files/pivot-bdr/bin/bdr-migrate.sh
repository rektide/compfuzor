#!/bin/bash
# bdr-migrate.sh — live-migrate the RUNNING btrfs root onto a target disk
# with a fresh GPT (bios-grub + esp + swap + root), no reboot.
#
# The running filesystem is moved via systemd-repart BlockDeviceReplace=
# (BTRFS_IOC_DEV_REPLACE): blocks are copied, the device-id is swapped
# atomically WHILE MOUNTED, and the fs is grown to fill. The root mount and
# ordinary open file handles do NOT pin the old medium once the replace
# commits — see the release pass below and
# .design/pivot-bdr/handles0.gpt61s.md for the kernel-level inventory.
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

"$SELF_DIR/bdr-preflight.sh" "$DISK"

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

# Release pass (post-write, best-effort, narrated): drain source-partition
# swap and unmount source-backed filesystems so the old medium can be let
# go. Holders that survive are REPORTED, never forced — no blanket unit
# stops, and an fd scan is evidence, not proof of zero references.
SRCDEV="$(btrfs filesystem show "$SRC" | awk '/devid/{print $NF; exit}')"
pk="$(lsblk -no PKNAME "$SRCDEV" 2>/dev/null || true)"
SRCDISK="/dev/${pk:-$(basename "$SRCDEV")}"

# Fresh swap arrived with the target layout; activating it gives the
# drained source swap somewhere to go. Next boot would do this anyway.
lsblk -nrpo NAME,FSTYPE "$DISK" 2>/dev/null | awk '$2 == "swap" {print $1}' | while read -r sw; do
  if swapon "$sw" 2>/dev/null; then
    echo "note: activated target swap $sw" >&2
  else
    echo "note: could not activate target swap $sw (next boot will)" >&2
  fi
done

# Drain source swap. This can take a while: swapoff copies in-use pages back
# into memory (and onto the target swap above, if it activated).
while read -r swapdev swtype _size _used _prio; do
  [ "$swtype" = "partition" ] || continue
  case "$swapdev" in
    "$SRCDISK"*)
      if swapoff "$swapdev" 2>/dev/null; then
        echo "note: drained source swap $swapdev" >&2
      else
        echo "note: could not drain $swapdev; busy swap keeps the old medium claimed" >&2
      fi
      ;;
  esac
done < /proc/swaps

# Unmount source-backed filesystems (ESP etc.). The root mount itself needs
# no release: after the replace committed it lives on $DISK.
lsblk -nrpo NAME,MOUNTPOINTS "$SRCDISK" 2>/dev/null | awk 'NF==2 && $2 != "/" {print $2}' | while read -r mnt; do
  if umount "$mnt" 2>/dev/null; then
    echo "note: unmounted $mnt" >&2
  else
    echo "note: $mnt still mounted; a holder keeps it (see handles0.gpt61s.md)" >&2
  fi
done

left=0
if lsblk -nrpo NAME,MOUNTPOINTS "$SRCDISK" 2>/dev/null | awk 'NF==2 && $2 != "/"' | grep -q .; then
  left=1
fi
if awk -v d="$SRCDISK" '$2 == "partition" && index($1, d) == 1' /proc/swaps | grep -q .; then
  left=1
fi
fds="$(find /proc/[0-9]*/fd -lname "${SRCDISK}*" 2>/dev/null | wc -l)"
if [ "$fds" -gt 0 ]; then
  left=1
fi

echo "moved:      yes — the running fs lives on $DISK" >&2
if [ "$left" = 0 ]; then
  echo "releasable: no source references found; the old medium can be retired" >&2
else
  echo "releasable: holders remain on $SRCDISK (swap/mounts/fds noted above); inspect before unplugging" >&2
fi
echo "boot-ready: BIOS/GPT → $SELF_DIR/bdr-grub.sh $DISK" >&2
echo "            UEFI → populate the fresh ESP (UKIs are in the moved /boot)" >&2
