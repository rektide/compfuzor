#!/bin/sh
# target-sync.sh — ongoing flip-forward delivery of the built mkosi desktop
# tree to a target btrfs (e.g. a deployed USB stick).
#
# Model (2026-11-12): every sync advances a chain of READ-ONLY snapshots
# that is the transport baseline, and creates ONE writable
# root/<family>/<arch>/<datestamp>-active slot that is the live system:
#
#   host  var/replication/<name>/<datestamp>          (RO, retained, send chain)
#   target replication/<datestamp>                    (RO, received, retained)
#   target root/<family>/<arch>/<datestamp>-active    (RW snapshot of the
#                                received subvol, device config applied,
#                                fresh identity, DEFAULT SUBVOL flipped to it)
#
# Incremental send always uses the previous chain tip as parent, so each
# sync transports exactly the tree's delta; targets keep the full RO chain
# so any future delta applies. Old -active slots are rollback points and
# are never pruned automatically. Device-specific config (fstab, hostname,
# hosts, locale.conf, systemd-network dropins) rides from the CURRENT
# default subvol into each new active; identity.sh --first-boot re-freshes
# machine identity. The ESP is untouched (systemd-boot/UKI + default-subvol
# selection already carry the flip).
#
# Usage (root):
#   target-sync.sh --name LABEL --target MOUNT [--source DIR] [--date YYYYMMDD]
#                  [--config-from PATH] [--no-flip]
#   target-sync.sh --name LABEL --target MOUNT --seed SNAPSHOT
#
#   --name      per-target label under var/replication/ (host-side marker home)
#   --target    mounted btrfs TOP LEVEL (subvolid=5) of the target fs
#   --source    built tree (default: <kit>/var/output/debos-desktop-tree)
#   --seed      adopt an existing same-named RO pair (host
#               var/replication/<name>/<snapshot> + target
#               replication/<snapshot>, received_uuid must match) as the
#               chain tip; writes the marker only. For taking over a target
#               that already carries history (first marker adoption).
#
# Local mounted targets only (ssh transport is future work). Refuses
# existing names/dates — no overwrite, no prune; pick a new --date.
set -eu

die() { echo "target-sync: $*" >&2; exit 1; }
note() { echo "target-sync: $*"; }
KIT=$(cd -- "$(dirname -- "$0")/.." && pwd)
# repo checkout (files/mkosi/) vs installed kit (bin/)
[ -d "$KIT/var" ] || KIT=$(cd -- "$(dirname -- "$0")/../.." && pwd)

NAME= TARGET= SOURCE=$KIT/var/output/debos-desktop-tree DATE= SEED= CONFIG_FROM= FLIP=1
while [ $# -gt 0 ]; do
  case $1 in
    --no-flip) FLIP=0; shift; continue ;;
  esac
  val=${2:?$1 needs a value}
  case $1 in
    --name) NAME=$val ;;
    --target) TARGET=$val ;;
    --source) SOURCE=$val ;;
    --date) DATE=$val ;;
    --seed) SEED=$val ;;
    --config-from) CONFIG_FROM=$val ;;
    *) die "unknown arg: $1 (see header)" ;;
  esac
  shift 2
done
[ -n "$NAME" ] || die "--name LABEL is required"
case "$NAME" in ''|*[!A-Za-z0-9._-]*) die "bad --name '$NAME' (want [A-Za-z0-9._-])" ;; esac
case "$DATE$SEED" in *[!A-Za-z0-9._-]*) die "date/seed want [A-Za-z0-9._-]" ;; esac
[ "$(id -u)" -eq 0 ] || die "run as root (btrfs send/receive/snapshot)"
[ -n "$TARGET" ] || die "--target MOUNT is required"
mountpoint -q "$TARGET" || die "$TARGET is not a mountpoint"
[ "$(findmnt -nro FSTYPE --target "$TARGET")" = btrfs ] || die "$TARGET is not btrfs"
REPL=$TARGET/replication
R=$KIT/var/replication/$NAME
MARKER=$R/.tree-sync.last
FAMILY=${FAMILY:-superbfowle}
ARCH=${ARCH:-amd64}

uuid_of() { btrfs subvolume show "$1" | sed -n 's/^[[:space:]]*UUID:[[:space:]]*//p' | tail -1; }
recv_uuid_of() { btrfs subvolume show "$1" | sed -n 's/^[[:space:]]*Received UUID:[[:space:]]*//p'; }
fs_uuid() { findmnt -nro UUID --target "$1"; }
active_dir() { echo "$TARGET/root/$FAMILY/$ARCH"; }

[ -d "$SOURCE" ] || die "source tree not found: $SOURCE"
btrfs subvolume show "$SOURCE" >/dev/null 2>&1 || die "source is not a subvolume: $SOURCE"
mkdir -p "$R"

if [ -n "$SEED" ]; then
  [ ! -f "$MARKER" ] || die "marker exists ($MARKER); --seed is for first adoption"
  [ -d "$R/$SEED" ] || die "seed host snapshot not found: $R/$SEED"
  [ -d "$REPL/$SEED" ] || die "seed target subvol not found: $REPL/$SEED"
  h=$(uuid_of "$R/$SEED"); t=$(recv_uuid_of "$REPL/$SEED")
  [ -n "$h" ] && [ "$h" = "$t" ] || die "seed pair uuid mismatch (host $h, target received $t)"
  printf 'snapshot=%s\nuuid=%s\ntarget_fs=%s\n' "$SEED" "$h" "$(fs_uuid "$TARGET")" > "$MARKER"
  note "seeded chain tip: $SEED (uuid $h) — next sync sends a delta against it"
  exit 0
fi

[ -f "$MARKER" ] || die "no marker for '$NAME' (first sync on a target with history: adopt it via --seed; otherwise --seed a fresh full receive)"
PARENT=$(sed -n 's/^snapshot=//p' "$MARKER")
PARENT_UUID=$(sed -n 's/^uuid=//p' "$MARKER")
TARGET_FS=$(sed -n 's/^target_fs=//p' "$MARKER")
[ -n "$PARENT" ] && [ -n "$PARENT_UUID" ] && [ -n "$TARGET_FS" ] || die "marker unreadable: $MARKER"
[ "$(fs_uuid "$TARGET")" = "$TARGET_FS" ] || die "target fs UUID changed (marker: $TARGET_FS, now $(fs_uuid "$TARGET")) — wrong disk or reformat; fix deliberately"
[ -d "$R/$PARENT" ] || die "chain tip host snapshot missing: $R/$PARENT"
[ -d "$REPL/$PARENT" ] || die "chain tip target subvol missing: $REPL/$PARENT (delta receive needs the full chain present)"
[ "$(recv_uuid_of "$REPL/$PARENT")" = "$PARENT_UUID" ] || die "chain tip uuid mismatch on target — re-verify before trusting the chain"

DATE=${DATE:-$(date +%Y%m%d)}
case "$DATE" in *[!0-9]*) die "bad --date '$DATE' (want YYYYMMDD)" ;; esac
[ ! -e "$R/$DATE" ] || die "host snapshot exists: $R/$DATE (pick a new --date)"
[ ! -e "$REPL/$DATE" ] || die "target received subvol exists: $REPL/$DATE"
ACTIVE=$(active_dir)/$DATE-active
[ ! -e "$ACTIVE" ] || die "active slot exists: $ACTIVE"

note "RO snapshot $SOURCE -> $R/$DATE"
btrfs subvolume snapshot -r "$SOURCE" "$R/$DATE"
NEW_UUID=$(uuid_of "$R/$DATE")

note "incremental send -p $PARENT $DATE -> $REPL/$DATE"
cleanup_partial() { btrfs subvolume delete "$REPL/$DATE" 2>/dev/null || true; btrfs subvolume delete "$R/$DATE"; }
if ! btrfs send -p "$R/$PARENT" "$R/$DATE" | btrfs receive "$REPL"; then
  cleanup_partial
  die "send/receive failed — partial artifacts removed (host snapshot + target partial)"
fi
[ "$(recv_uuid_of "$REPL/$DATE")" = "$NEW_UUID" ] || { cleanup_partial; die "received uuid mismatch"; }

note "active slot: $ACTIVE (RW snapshot of the received subvol)"
mkdir -p "$(active_dir)"
btrfs subvolume snapshot "$REPL/$DATE" "$ACTIVE"

# device config rides from the CURRENT default subvol (the live system)
DEF=$(btrfs subvolume get-default "$TARGET" | sed -n 's/^ID [0-9]* gen [0-9]* top level [0-9]* path //p')
[ "$DEF" = "<FS_TREE>" ] && DEF=
CFG_SRC=$TARGET/$DEF
[ -n "$CONFIG_FROM" ] && CFG_SRC=$CONFIG_FROM
if [ -z "$DEF" ] && [ -z "$CONFIG_FROM" ]; then
  die "target has no default subvol and no --config-from — supply device config explicitly for a first active"
fi
note "device config from: $CFG_SRC"
for f in fstab hostname hosts locale.conf; do
  [ -f "$CFG_SRC/etc/$f" ] && cp -a "$CFG_SRC/etc/$f" "$ACTIVE/etc/$f"
done
if [ -d "$CFG_SRC/etc/systemd/network" ]; then
  mkdir -p "$ACTIVE/etc/systemd/network"
  cp -a "$CFG_SRC/etc/systemd/network/." "$ACTIVE/etc/systemd/network/"
fi

IDENT=$KIT/bin/identity.sh; [ -x "$IDENT" ] || IDENT=$KIT/files/mkosi/identity.sh
[ -x "$IDENT" ] || die "identity.sh not found in kit"
"$IDENT" --first-boot --root "$ACTIVE"

if [ "$FLIP" = 1 ]; then
  note "flip default subvol -> $DATE-active"
  btrfs subvolume set-default "$ACTIVE"
else
  note "--no-flip: default unchanged ($DEF); flip later with: btrfs subvolume set-default $ACTIVE"
fi

printf 'snapshot=%s\nuuid=%s\ntarget_fs=%s\n' "$DATE" "$NEW_UUID" "$(fs_uuid "$TARGET")" > "$MARKER"
printf '{\n  "date": "%s",\n  "received_uuid": "%s",\n  "parent": "%s",\n  "config_from": "%s",\n  "flipped": %s,\n  "synced": "%s"\n}\n' \
  "$DATE" "$NEW_UUID" "$PARENT" "$CFG_SRC" "$([ "$FLIP" = 1 ] && echo true || echo false)" "$(date -u +%FT%TZ)" \
  > "$(active_dir)/.$DATE-active.sync.json"
sync
note "done: $DATE (chain tip advanced; RO chain and prior -active slots retained)"
