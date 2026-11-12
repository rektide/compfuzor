#!/bin/bash
# bdr-preflight.sh — read-only gate + holder inventory before a BDR migration.
#
# Usage: bdr-preflight.sh [TARGET]
#   TARGET is the disk about to receive the migration (bdr-migrate.sh passes
#   it); used only to refuse source/target overlap. Nothing is modified.
#
# Hard failures — the replace cannot proceed:
#   - an active swapfile on the source btrfs (btrfs replace fails ETXTBSY)
#   - TARGET is the device or disk backing the source (migrating onto
#     ourselves would destroy the running fs)
#
# Advisory inventory — these do not block the replace, but they pin the OLD
# medium after it commits (blocking clean release): source-partition swap,
# source-backed mounts, a loop-backed source image, raw fds on the source
# device nodes. bdr-migrate.sh drains what it can post-write.
#
# Kernel-level reasoning and the full reference inventory:
#   .design/pivot-bdr/handles0.gpt61s.md (compfuzor checkout)
#
# Shared source: installed by pivot-bdr.srv.pb AND shipped in the mkosi
# desktop toolkit. Edit files/pivot-bdr/bin/, not any rendered copy.
set -eu

SRC="${BDR_SOURCE_MOUNT:-/}"
REPART="${REPART_DIR:-/opt/repart-main}"
TARGET="${1:-}"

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

SRCDEV="$(btrfs filesystem show "$SRC" | awk '/devid/{print $NF; exit}')"
# Whole-disk btrfs has no PKNAME; then the device IS the disk.
pk="$(lsblk -no PKNAME "$SRCDEV" 2>/dev/null || true)"
SRCDISK="/dev/${pk:-$(basename "$SRCDEV")}"
echo "source device: $SRCDEV (disk $SRCDISK)" >&2

# Hard fail: swapfile active on the source filesystem. btrfs replace needs
# to rewrite what the swapfile pins; it fails ETXTBSY.
while read -r swapdev swtype _size _used _prio; do
  [ "$swtype" = "file" ] || continue
  resolved="$(readlink -f "$swapdev" 2>/dev/null || echo "$swapdev")"
  case "$resolved" in
    "$SRC"|"$SRC"/*)
      echo "Error: active swapfile $resolved on the source blocks btrfs replace (ETXTBSY); swapoff it first" >&2
      exit 1
      ;;
  esac
done < /proc/swaps

# Hard fail: the target is the source itself — writing it would destroy the
# running filesystem mid-copy.
if [ -n "$TARGET" ]; then
  tb="$(basename "$TARGET")"
  if [ "$tb" = "$(basename "$SRCDEV")" ] || [ "$tb" = "$(basename "$SRCDISK")" ]; then
    echo "Error: target $TARGET is the source ($SRCDEV / disk $SRCDISK); BDR needs a different disk" >&2
    exit 1
  fi
fi

# Advisory: source-partition swap (drained post-write by bdr-migrate.sh).
while read -r swapdev swtype _size _used _prio; do
  [ "$swtype" = "partition" ] || continue
  case "$swapdev" in
    "$SRCDISK"*) echo "  note: source swap partition active: $swapdev (drained post-write)" >&2 ;;
  esac
done < /proc/swaps

# Advisory: non-root mounts backed by the source disk (unmounted post-write).
lsblk -nrpo NAME,MOUNTPOINTS "$SRCDISK" 2>/dev/null | awk 'NF==2 && $2 != "/" {print $1, $2}' \
  | while read -r dev mnt; do
      echo "  note: source-backed mount: $mnt ($dev)" >&2
    done

# Advisory: loop-backed source — the backing file is the real pin.
case "$SRCDISK" in
  /dev/loop*)
    back="$(losetup -no BACK-FILE "$SRCDISK" 2>/dev/null || true)"
    [ -z "$back" ] || echo "  note: source is loop $(basename "$SRCDISK") backed by $back; that file pins release" >&2
    ;;
esac

# Advisory: raw fds held open on the source disk's device nodes. This scan
# finds path-referencing holders; it is evidence, not proof of zero refs.
fds="$(find /proc/[0-9]*/fd -lname "${SRCDISK}*" 2>/dev/null | wc -l)"
if [ "$fds" -gt 0 ]; then
  echo "  note: $fds raw fd(s) open on $SRCDISK device nodes" >&2
fi

echo "preflight OK: $SRC is single-device btrfs, repart $ver present" >&2
