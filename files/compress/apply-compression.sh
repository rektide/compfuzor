# apply-compression.sh -- explicit live Btrfs remount for this host policy.
#
# The apply sibling of install-compression.sh: what install writes into
# /etc/fstab takes effect at the next mount; this leaf puts the asserted
# options on the RUNNING mounts without a reboot:
#
#   mount -o remount,<asserts> <source> <mount>
#
# Rows come from the mount-options plan (mount + validated assertions), then:
#   - systemd automounts report stacked findmnt rows (autofs then the real
#     fs); the LAST row is the backing filesystem we mean to remount.
#   - remount passes the RESOLVED source, not the fstab spec: mount(8)
#     resolves a bare `remount <mount>` through fstab, and a stale or
#     malformed spec there (this box's `/` line carried one until 2026-11-03)
#     fails the whole remount.
#   - only asserts are applied live. Removal requires option-specific
#     inverses (e.g. compress=none), not a generic key deletion.
#   - compression is filesystem-wide, shared across subvolume mounts.
#   - unmounted and non-btrfs mounts are skipped with a note.
#
# Root required (mount(8)); re-execs under sudo -n like the install leaf.

if [ "$(id -u)" -ne 0 ]; then
  _cf_misebin_select node
  exec sudo -n env \
    FSTAB="${FSTAB:-/etc/fstab}" \
    NODE_BIN="$NODE_BIN" \
    "$0" "$@"
fi

_applied=0
_skipped=0

# Capture first: a failing process substitution used to look like an empty,
# successful plan. Validation must complete before any remount begins.
_plan="$(_cf_misebin node "$DIR/bin/mount-options.ts" plan --fstab "${FSTAB:-/etc/fstab}" --spec "$DIR/etc/fstab.options.json" --json | \
  _cf_misebin node --input-type=module -e '
    let plan = "";
    for await (const chunk of process.stdin.setEncoding("utf8")) plan += chunk;
    for (const row of JSON.parse(plan).rows) {
      if (row.assert.length) console.log(`${row.target}\t${row.assert.join(",")}`);
    }
  ')"
if [ -z "$_plan" ]; then
  echo "apply-compression: no asserted options to apply"
  exit 0
fi
while IFS=$'\t' read -r _mount _asserts; do
  [ -n "$_mount" ] || continue
  if ! findmnt --mountpoint "$_mount" >/dev/null 2>&1; then
    echo "apply-compression: skip $_mount (not mounted; options land on next mount if installed)"
    _skipped=$(( _skipped + 1 ))
    continue
  fi
  _fstype="$(findmnt -n -o FSTYPE --mountpoint "$_mount" | tail -n 1)"
  if [ "$_fstype" != btrfs ]; then
    echo "apply-compression: skip $_mount ($_fstype, not btrfs)"
    _skipped=$(( _skipped + 1 ))
    continue
  fi
  _src="$(findmnt -n -o SOURCE --nofsroot --mountpoint "$_mount" | tail -n 1)"
  if mount -o "remount,$_asserts" "$_src" "$_mount"; then
    echo "apply-compression: remounted $_mount with $_asserts"
    _applied=$(( _applied + 1 ))
  else
    echo "apply-compression: FAILED to remount $_mount with $_asserts" >&2
    exit 1
  fi
done <<<"$_plan"

echo "apply-compression: $_applied remounted, $_skipped skipped"
echo "apply-compression: boot cmdline changes require loader regeneration and reboot"
