# apply-fstab-options.sh -- live remount carrying the declared asserted options.
#
# The apply sibling of install-fstab-options.sh: what install writes into
# /etc/fstab takes effect at the next mount; this leaf puts the asserted
# options on the RUNNING mounts without a reboot:
#
#   mount -o remount,<asserts> <mount>
#
# btrfs remount merges options, so this only ADDS/updates the asserted keys
# -- it never drops other mount options. A remount cannot un-set an option,
# so declared remove-keys are reported but not applied live; the next mount
# (or reboot) lands them. Automounted targets may simply be down; unmounted
# and non-btrfs mounts are skipped with a note (the declaration here is
# btrfs-flavored: compress=zstd:N).
#
# Root required (mount(8)); re-execs under sudo -n like the install leaf.

: "${FSTAB_OPTIONS_JSON:?FSTAB_OPTIONS_JSON is required (env from DIR/etc/fstab.options.json)}"

if [ "$(id -u)" -ne 0 ]; then
  exec sudo -n env FSTAB_OPTIONS_JSON="$FSTAB_OPTIONS_JSON" "$0" "$@"
fi

_applied=0
_skipped=0

while IFS=$'\t' read -r _mount _asserts _removes; do
  [ -n "$_mount" ] || continue
  [ -n "$_asserts" ] || { echo "apply-fstab-options: $_mount: nothing asserted, nothing to remount"; continue; }
  if ! findmnt --mountpoint "$_mount" >/dev/null 2>&1; then
    echo "apply-fstab-options: skip $_mount (not mounted; options land on next mount)"
    _skipped=$(( _skipped + 1 ))
    continue
  fi
  # Stacked targets (systemd automount) report one row per layer: autofs then
  # the real fs. The LAST row is the backing filesystem we mean to remount.
  _fstype="$(findmnt -n -o FSTYPE --mountpoint "$_mount" | tail -n 1)"
  if [ "$_fstype" != btrfs ]; then
    echo "apply-fstab-options: skip $_mount ($_fstype, not btrfs)"
    _skipped=$(( _skipped + 1 ))
    continue
  fi
  # Remount by the RESOLVED source, not the fstab spec: mount(8) resolves a
  # bare `remount <mount>` through fstab, and a stale spec there (this box:
  # `/` says PARTLABEL=darkstar but the partition has no PARTLABEL, only the
  # fs LABEL) fails with "can't find". findmnt's SOURCE is already resolved.
  _src="$(findmnt -n -o SOURCE --mountpoint "$_mount" | tail -n 1)"
  if mount -o "remount,$_asserts" "$_src" "$_mount"; then
    echo "apply-fstab-options: remounted $_mount with $_asserts"
    _applied=$(( _applied + 1 ))
  else
    echo "apply-fstab-options: FAILED to remount $_mount with $_asserts" >&2
    exit 1
  fi
  if [ -n "$_removes" ]; then
    echo "apply-fstab-options: note: remove-keys ($_removes) cannot be unset by remount; effective on next mount" >&2
  fi
done < <(jq -r '
  to_entries
  | map([.key,
         ((.value.assert // {}) | to_entries | map("\(.key)=\(.value|tostring)") | join(",")),
         ((.value.remove // []) | map(tostring) | join(","))])
  | .[]
  | @tsv
' "$FSTAB_OPTIONS_JSON")

echo "apply-fstab-options: $_applied remounted, $_skipped skipped"
echo "apply-fstab-options: root-mount options chosen at boot (rootflags) still need a reboot"
