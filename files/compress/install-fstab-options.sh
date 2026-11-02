# install-fstab-options.sh -- assert the declared fstab options into /etc/fstab.
#
# The kernel-leaf idiom applied to fstab: FSTAB_OPTIONS_JSON is the
# declaration (mount -> {assert: {key: value}, remove: [key]}), and
# bin/fstab-options.ts is the processor. jq flattens each entry into one
# TSV row (mount, comma-joined asserts, comma-joined removes); the TS is
# invoked per mount, chained through a temp fstab, and the final content is
# copied into place only when it differs -- cp into the existing file keeps
# its mode/owner (root:adm 664 here).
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

FSTAB="${FSTAB:-/etc/fstab}"
NODE="${NODE_BIN:-}"
[ -x "$NODE" ] || NODE="$(command -v node || true)"
[ -x "$NODE" ] || NODE="/usr/bin/node"

_work="$(mktemp)"
trap 'rm -f "$_work"' EXIT
_cur="$FSTAB"

while IFS=$'\t' read -r _mount _asserts _removes; do
  [ -n "$_mount" ] || continue
  _opts=()
  if [ -n "$_asserts" ]; then
    IFS=',' read -ra _av <<<"$_asserts"
    for _a in "${_av[@]}"; do _opts+=(--assert "$_a"); done
  fi
  if [ -n "$_removes" ]; then
    IFS=',' read -ra _rv <<<"$_removes"
    for _r in "${_rv[@]}"; do _opts+=(--remove "$_r"); done
  fi
  [ "${{'{#'}}_opts[@]}" -gt 0 ] || continue
  "$NODE" "$DIR/bin/fstab-options.ts" --fstab "$_cur" --out "$_work" --mount "$_mount" "${_opts[@]}"
  _cur="$_work"
done < <(jq -r '
  to_entries
  | map([.key,
         ((.value.assert // {}) | to_entries | map("\(.key)=\(.value|tostring)") | join(",")),
         ((.value.remove // []) | map(tostring) | join(","))])
  | .[]
  | @tsv
' "$FSTAB_OPTIONS_JSON")

if cmp -s "$_cur" "$FSTAB"; then
  echo "install-fstab-options: $FSTAB already satisfies the declaration"
else
  cp -- "$_cur" "$FSTAB"
  echo "install-fstab-options: $FSTAB updated"
fi
echo "install-fstab-options: drift check: bin/status-fstab-options.ts"
