# Compare native output against a fresh candidate from the ONE canonical input
# tree. No input-copy reconciliation or claimed proof of a successful reboot.
_candidate="$(mktemp)"
trap 'rm -f -- "$_candidate"' EXIT
_cf_misebin node "$DIR/bin/config-assemble.sh" --context canonical --stdout grub > "$_candidate"
if cmp -s -- "$_candidate" "$GRUB_DROPIN_PATH"; then
  echo 'grub defaults: OK'
else
  echo 'grub defaults: DRIFT (missing or stale native drop-in)'
  exit 1
fi
