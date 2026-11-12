#!/bin/bash
# bdr-format.sh — lay down grub-bios + esp + swap + btrfs(root/home subvol
# skeletons) on an empty target. Use for mkosi-style images or rescue-env
# formatting (NOT for the running root; that is bdr-migrate.sh).
#
# Usage: bdr-format.sh <disk-or-image>       (env: BDR_DATE=YYYYMMDD)
#
# Shared source: installed by pivot-bdr.srv.pb AND shipped in the mkosi
# desktop toolkit. Edit files/pivot-bdr/bin/, not any rendered copy.
set -eu

TARGET="${1:?usage: bdr-format.sh <disk-or-image>}"
REPART="${REPART_DIR:-/opt/repart-main}"

export REPART_FLAVOR="${BDR_FLAVOR:-superbfowle}"
args=(format "$TARGET" --swap "${BDR_SWAP_SIZE:-16G}")
[ -z "${BDR_ARCH:-}" ] || args+=(--arch "$BDR_ARCH")
[ -z "${BDR_DATE:-}" ] || args+=(--date "$BDR_DATE")
DRAFT="$("$REPART/bin/repart" "${args[@]}")"
echo "draft retained at $DRAFT" >&2
[ "${BDR_CONFIRM:-}" = "$TARGET" ] || { echo "Set BDR_CONFIRM=$TARGET to write $DRAFT" >&2; exit 1; }
"$REPART/bin/repart" write "$DRAFT" --confirm "$TARGET"
