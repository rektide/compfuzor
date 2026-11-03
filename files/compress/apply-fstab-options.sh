# apply-fstab-options.sh -- live remount carrying the declared asserted options.
#
# The apply sibling of install-fstab-options.sh: what install writes into
# /etc/fstab takes effect at the next mount; this leaf puts the asserted
# options on the RUNNING mounts without a reboot:
#
#   mount -o remount,<asserts> <source> <mount>
#
# Rows come from the processor's --plan (mount + asserts straight from the
# declaration -- no jq/IFS parsing here), then:
#   - systemd automounts report stacked findmnt rows (autofs then the real
#     fs); the LAST row is the backing filesystem we mean to remount.
#   - remount passes the RESOLVED source, not the fstab spec: mount(8)
#     resolves a bare `remount <mount>` through fstab, and a stale or
#     malformed spec there (this box's `/` line carried one until 2026-11-03)
#     fails the whole remount.
#   - btrfs remount merges options, so this only ADDS/updates asserted keys;
#     a remount cannot un-set an option, so declared remove-keys land on the
#     next mount (automount expiry or reboot), noted per row.
#   - unmounted and non-btrfs mounts are skipped with a note.
#
# Root required (mount(8)); re-execs under sudo -n like the install leaf.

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

_applied=0
_skipped=0

while IFS=$'\t' read -r _mount _asserts; do
  [ -n "$_mount" ] || continue
  if ! findmnt --mountpoint "$_mount" >/dev/null 2>&1; then
    echo "apply-fstab-options: skip $_mount (not mounted; options land on next mount)"
    _skipped=$(( _skipped + 1 ))
    continue
  fi
  _fstype="$(findmnt -n -o FSTYPE --mountpoint "$_mount" | tail -n 1)"
  if [ "$_fstype" != btrfs ]; then
    echo "apply-fstab-options: skip $_mount ($_fstype, not btrfs)"
    _skipped=$(( _skipped + 1 ))
    continue
  fi
  _src="$(findmnt -n -o SOURCE --mountpoint "$_mount" | tail -n 1)"
  if mount -o "remount,$_asserts" "$_src" "$_mount"; then
    echo "apply-fstab-options: remounted $_mount with $_asserts"
    _applied=$(( _applied + 1 ))
  else
    echo "apply-fstab-options: FAILED to remount $_mount with $_asserts" >&2
    exit 1
  fi
done < <("$NODE" "$DIR/bin/fstab-options.ts" --spec "$FSTAB_OPTIONS_JSON" --plan)

echo "apply-fstab-options: $_applied remounted, $_skipped skipped"
echo "apply-fstab-options: root-mount options chosen at boot (rootflags) still need a reboot"
