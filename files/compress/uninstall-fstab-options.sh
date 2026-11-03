# uninstall-fstab-options.sh -- strip the declared fstab options back out.
#
# Teardown is the same spec pass run --reverse: every asserted key becomes a
# remove (the remove list stays removed -- it was never wanted). The
# declaration file itself stays; uninstalling options is deliberate, not a
# reason to forget what was asserted. Root required; re-execs under sudo -n
# like the install leaf.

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

"$NODE" "$DIR/bin/fstab-options.ts" --fstab "${FSTAB:-/etc/fstab}" --spec "$FSTAB_OPTIONS_JSON" --reverse
echo "uninstall-fstab-options: drift check: bin/status-fstab-options.ts"
