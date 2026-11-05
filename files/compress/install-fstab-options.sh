# install-fstab-options.sh -- assert the declared fstab options into /etc/fstab.
#
# The kernel-leaf idiom applied to fstab: FSTAB_OPTIONS_JSON is the
# declaration (mount -> {assert: {key: value}, remove: [key]}), and
# bin/fstab-options.ts is the processor. Spec mode applies the WHOLE
# declaration in one pass -- one read, every entry's own options against its
# own line, one atomic write that preserves the file's mode/owner -- so this
# leaf is just privilege + delegation. Multi-mount lives in the processor,
# not in a shell loop (a TSV/IFS driver here once shifted columns on an
# empty asserts field and mis-applied; that class is gone).
#
# Root required. Select an absolute capable Node before crossing sudo.

: "${FSTAB_OPTIONS_JSON:?FSTAB_OPTIONS_JSON is required (env from DIR/etc/fstab.options.json)}"

if [ "$(id -u)" -ne 0 ]; then
  _cf_misebin_select node
  exec sudo -n env \
    FSTAB_OPTIONS_JSON="$FSTAB_OPTIONS_JSON" \
    NODE_BIN="$NODE_BIN" \
    "$0" "$@"
fi

_cf_misebin node "$DIR/bin/fstab-options.ts" --fstab "${FSTAB:-/etc/fstab}" --spec "$FSTAB_OPTIONS_JSON"
echo "install-fstab-options: drift check: bin/status-fstab-options.ts"
