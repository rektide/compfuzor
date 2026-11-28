# Compare the rendered declarations with disk configuration, not active mounts.
_cf_misebin node "$DIR/bin/mount-options.ts" status --fstab "${FSTAB:-/etc/fstab}" --spec "$DIR/etc/fstab.options.json" "$@"
