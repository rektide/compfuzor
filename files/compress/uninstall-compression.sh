# Refuse to roll back root selection: this declaration removes only compression.
if [ "$(id -u)" -ne 0 ]; then
  _cf_misebin_select node
  exec sudo -n env FSTAB="${FSTAB:-/etc/fstab}" NODE_BIN="$NODE_BIN" "$0" "$@"
fi

_cf_misebin node "$DIR/bin/mount-options.ts" edit --fstab "${FSTAB:-/etc/fstab}" --spec "$DIR/etc/fstab.uninstall.json"
