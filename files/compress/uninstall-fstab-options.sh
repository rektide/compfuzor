# uninstall-fstab-options.sh -- strip the declared fstab options back out.
#
# Teardown uses --reverse: asserted keys become removes, except keys in
# keep_on_uninstall (root's subvol selector must remain). The
# declaration file itself stays; uninstalling options is deliberate, not a
# reason to forget what was asserted. Root required; re-execs under sudo -n
# like the install leaf.

: "${FSTAB_OPTIONS_JSON:?FSTAB_OPTIONS_JSON is required (env from DIR/etc/fstab.options.json)}"

if [ "$(id -u)" -ne 0 ]; then
  _cf_misebin_select node
  exec sudo -n env \
    FSTAB_OPTIONS_JSON="$FSTAB_OPTIONS_JSON" \
    NODE_BIN="$NODE_BIN" \
    "$0" "$@"
fi

_cf_misebin node "$DIR/bin/fstab-options.ts" --fstab "${FSTAB:-/etc/fstab}" --spec "$FSTAB_OPTIONS_JSON" --reverse
echo "uninstall-fstab-options: drift check: bin/status-fstab-options.ts"
