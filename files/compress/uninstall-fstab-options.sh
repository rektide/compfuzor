# uninstall-fstab-options.sh -- strip the declared fstab options back out.
#
# Rough parity with install-fstab-options.sh: the same FSTAB_OPTIONS_JSON
# declaration drives teardown, but every asserted key is REMOVED (plus the
# remove list, already supposed to be absent -- stripping is a no-op there).
# The declaration file itself stays; uninstalling options is deliberate, not
# a reason to forget what was asserted. Re-execs under sudo -n like install.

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
  _keys=()
  if [ -n "$_asserts" ]; then
    IFS=',' read -ra _av <<<"$_asserts"
    for _a in "${_av[@]}"; do _keys+=("${_a%%=*}"); done
  fi
  if [ -n "$_removes" ]; then
    IFS=',' read -ra _rv <<<"$_removes"
    for _r in "${_rv[@]}"; do _keys+=("$_r"); done
  fi
  [ "${{'{#'}}_keys[@]}" -gt 0 ] || continue
  _opts=()
  for _k in "${_keys[@]}"; do _opts+=(--remove "$_k"); done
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
  echo "uninstall-fstab-options: $FSTAB had nothing declared left"
else
  cp -- "$_cur" "$FSTAB"
  echo "uninstall-fstab-options: $FSTAB declared options stripped"
fi
