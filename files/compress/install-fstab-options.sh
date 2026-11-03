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
# Root required; re-execs itself under sudo -n when run as a mortal (same
# posture as install-kernel-params.sh). NODE_BIN passes the invoking user's
# node through the sudo boundary for mise-shim machines; /usr/bin/node (v26,
# native TS) is the fallback.

: "${FSTAB_OPTIONS_JSON:?FSTAB_OPTIONS_JSON is required (env from DIR/etc/fstab.options.json)}"

if [ "$(id -u)" -ne 0 ]; then
  _node_bin="$(command -v node || true)"
  exec sudo -n env \
    FSTAB_OPTIONS_JSON="$FSTAB_OPTIONS_JSON" \
    NODE_BIN="${_node_bin:-}" \
    "$0" "$@"
fi

# Node resolution order: NODE_BIN pass-through, then the sudo INVOKING
# user's mise installs (SUDO_USER; Debian's /usr/bin/node is v24 on
# nanomachine and cannot run TypeScript), then PATH, then /usr/bin/node.
NODE="${NODE_BIN:-}"
if [ -z "$NODE" ] || [ ! -x "$NODE" ]; then
  for _cand in /home/"${SUDO_USER:-$(id -un)}"/.local/share/mise/installs/node/*/bin/node; do
    [ -x "$_cand" ] && NODE="$_cand"
  done
fi
[ -x "$NODE" ] || NODE="$(command -v node || true)"
[ -x "$NODE" ] || NODE="/usr/bin/node"

"$NODE" "$DIR/bin/fstab-options.ts" --fstab "${FSTAB:-/etc/fstab}" --spec "$FSTAB_OPTIONS_JSON"
echo "install-fstab-options: drift check: bin/status-fstab-options.ts"
