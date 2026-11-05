# Explicit activation of the selected installed GRUB defaults. No grub-install,
# EFI changes, disk writes outside grub.cfg/backup, or reboot.
if [ "$(id -u)" -ne 0 ]; then
  _cf_misebin_select node
  exec sudo -n env NODE_BIN="$NODE_BIN" "$0" "$@"
fi
# Refuse applying with stale/uninstalled receiver defaults. Foreign native
# defaults remain grub-mkconfig's responsibility, not overwritten by CONFIG.
"$DIR/bin/status-grub.sh"
: "${GRUB_CFG:?GRUB_CFG is required}"
[ -f "$GRUB_CFG" ] && [ ! -L "$GRUB_CFG" ] || {
  echo 'grub: GRUB_CFG must name an existing regular grub.cfg (not a symlink); this toolkit does not bootstrap a bootloader.' >&2
  exit 1
}
command -v "$GRUB_MKCONFIG" >/dev/null
command -v "$GRUB_SCRIPT_CHECK" >/dev/null
_candidate="$(mktemp "${GRUB_CFG}.compfuzor-candidate.XXXXXX")"
trap 'rm -f -- "$_candidate" "${_candidate}.new"' EXIT
"$GRUB_MKCONFIG" -o "$_candidate"
"$GRUB_SCRIPT_CHECK" "$_candidate"
if cmp -s -- "$GRUB_CFG" "$_candidate"; then
  echo 'grub: generated configuration is unchanged'
  exit 0
fi
# Keep one no-clobber predecessor per successful change, never auto-prune.
_backup="$(mktemp "${GRUB_CFG}.compfuzor-backup.XXXXXX")"
cp -p -- "$GRUB_CFG" "$_backup"
chown --reference="$GRUB_CFG" "$_candidate"
chmod --reference="$GRUB_CFG" "$_candidate"
mv -f -- "$_candidate" "$GRUB_CFG"
printf 'grub: replaced %s; previous configuration retained at %s. No reboot performed.\n' "$GRUB_CFG" "$_backup"
