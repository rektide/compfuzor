#!/usr/bin/env bash
# Opt-in Linux integration. Run as root in a private mount namespace; never
# accept a device argument. All writes are to newly allocated loop-backed files.
# sudo unshare --mount --propagation private bash tests/integration/seedctl-native.sh "$(node -p process.execPath)"
set -euo pipefail
umask 022
export LC_ALL=C
repo=$(cd -- "$(dirname -- "$0")/../.." && pwd -P)
node=${1:?pass the absolute path to a TS-capable Node executable}
test "$EUID" = 0
test -x "$node"
test "$#" = 1
test "$(readlink /proc/self/ns/mnt)" != "$(readlink /proc/1/ns/mnt)" || { echo 'Requires private unshare --mount namespace' >&2; exit 1; }
test "$(findmnt -n -o PROPAGATION /)" = private
for tool in btrfs mkfs.btrfs mkfs.vfat sgdisk jq losetup udevadm; do command -v "$tool" >/dev/null; done
scratch=${SEEDCTL_NATIVE_SCRATCH:-$repo/.test-agent/seedctl-primitives}
case "$(realpath -m "$scratch")" in "$repo"/.test-agent/*) ;; *) exit 2 ;; esac
mkdir -p "$scratch"
work=$(mktemp -d "$scratch/native.XXXXXX")
export TMPDIR=$work
printf 'Scratch receipts: %s\n' "$work"
declare -a mounts=() devices=() images=()
owns() { [[ $1 =~ ^/dev/loop[0-9]+$ && $(losetup -l -n --raw -O BACK-FILE "$1") == "$2" ]]; }
cleanup() {
  rc=$?
  trap - EXIT
  local released=yes
  for ((i=${#mounts[@]}-1;i>=0;i--)); do umount "${mounts[i]}" || released=no; done
  if [[ $released != yes ]]; then
    echo "Mount cleanup failed; leaving loops and backing files in $work for inspection" >&2
    exit 1
  fi
  if [[ -n ${store:-} ]]; then umount -- "$store" && rmdir -- "$store" || rc=1; fi
  for ((i=${#devices[@]}-1;i>=0;i--)); do
    if owns "${devices[i]}" "${images[i]}"; then
      losetup -d "${devices[i]}" && rm -- "${images[i]}" || rc=1
    else
      echo "Not detaching unknown backing file: ${devices[i]}" >&2; rc=1
    fi
  done
  chmod 0755 "$work"
  printf 'Native test exit: %s\n' "$rc"
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
attach() {
  device=$(losetup --find --show --nooverlap --partscan "$1")
  devices+=("$device"); images+=("$1")
  owns "$device" "$1"
}
mount_owned() {
  mount -o "$1" -- "$2" "$3"
  mounts+=("$3")
}
seed() { "$node" "$repo/files/seedctl/cli.ts" "$@"; }
repart_cli() { "$node" "$repo/files/repart/repart.ts" "$@"; }
refuse() {
  local name=$1 pattern=$2; shift 2
  if "$@" >"$work/$name.log" 2>&1; then echo "unexpected success: $name" >&2; exit 1; fi
  grep -E -- "$pattern" "$work/$name.log"
}
for name in A B; do
  file="$work/$name.img"
  truncate -s 128M "$file"
  mkfs.btrfs -q "$file"
  attach "$file"
  mkdir "$work/$name"
  mount_owned subvolid=5,compress=zstd:5 "$device" "$work/$name"
done
A="$work/A" B="$work/B"
mkdir "$B/archive" "$A/same-fs"
btrfs subvolume create "$A/build"
dd if=/dev/zero of="$A/build/common" bs=16K count=1 status=none
printf 'first generation\n' >"$A/build/old"
btrfs subvolume snapshot -r "$A/build" "$A/base"
rm "$A/build/old"
printf 'second generation\n' >"$A/build/new"
btrfs subvolume snapshot -r "$A/build" "$A/next"
btrfs subvolume snapshot -r "$A/build" "$A/unrelated"
beforeA=$(btrfs subvolume get-default "$A") beforeB=$(btrfs subvolume get-default "$B")
seed replicate --source "$A/base" --top "$B" --into archive --full --dry-run --json >"$work/preview.json"
test ! -e "$B/.seedctl" && test ! -e "$B/archive/base"
seed replicate --source "$A/base" --top "$B" --into archive --full --json >"$work/full.json"
full=$(jq -r .receiptPath "$work/full.json")
cmp "$full" "$work/full.json"
refuse collision 'already exists' seed replicate --source "$A/base" --top "$B" --into archive --full
refuse rw-source 'immutable RO' seed replicate --source "$A/build" --top "$B" --into archive --full
refuse same-fs 'must not overlap' seed replicate --source "$A/base" --top "$A" --into same-fs --full
refuse wrong-compression 'required zstd:9' seed replicate --source "$A/next" --top "$B" --into archive --compress zstd:9 --full
refuse wrong-parent 'expected a RO receive' seed replicate --source "$A/next" --top "$B" --into archive --parent "$A/unrelated" --received-parent "$B/archive/base"
ln -s archive "$B/alias"
refuse symlink-dir 'expected a safe ordinary target directory' seed replicate --source "$A/next" --top "$B" --into alias --full
rm "$B/alias"
btrfs subvolume create "$B/not-ordinary"
refuse subvolume-dir 'expected a safe ordinary target directory' seed replicate --source "$A/next" --top "$B" --into not-ordinary --full
(
  exec 8<"$B"
  flock -x 8
  refuse competing-claim 'exclusive seedctl target lock' seed replicate --source "$A/next" --top "$B" --into archive --full
)
seed replicate --source "$A/next" --top "$B" --into archive --parent "$A/base" --received-parent "$B/archive/base" --json >"$work/incremental.json"
cmp "$(jq -r .receiptPath "$work/incremental.json")" "$work/incremental.json"
diff -r "$A/base" "$B/archive/base"
diff -r "$A/next" "$B/archive/next"
mkdir "$A/resend"
seed replicate --source "$B/archive/base" --top "$A" --into resend --full --json >"$work/resend.json"
diff -r "$A/base" "$A/resend/base"
jq -e '.plan.source.uuid != .plan.source.sendUuid and .received.receivedUuid == .plan.source.sendUuid and .received.readOnly' "$work/resend.json" >/dev/null
for kind in full incremental; do
  jq -e '.received.readOnly and (.received.receivedUuid == .plan.source.sendUuid) and (.received.sendTransid == .transport.streamIdentity.transid) and (.transport.bytes > 17)' "$work/$kind.json" >/dev/null
done
test "$(jq -r .transport.bytes "$work/incremental.json")" -lt "$(jq -r .transport.bytes "$work/full.json")"
test "$(btrfs subvolume get-default "$A")" = "$beforeA"
test "$(btrfs subvolume get-default "$B")" = "$beforeB"
test ! -e "$B/image" && test ! -e "$B/efi" && test ! -e "$B/archive/base/etc/passwd"

# Bare Btrfs (no partition table or OS) accepts even a plain RO subvolume.
btrfs subvolume create "$A/plain"
printf 'plain data\n' >"$A/plain/data"
btrfs property set -ts "$A/plain" ro true
plain=(--top "$A" --from "$A/plain" --generation 20261119 --flavor fixture --arch amd64 --tag data)
plain_slot="$A/image/fixture/amd64/20261119-data"
plain_record="${plain_slot%/*}/.${plain_slot##*/}.install.json"
refuse rw-slot-source 'source must be a RO' seed slot install --top "$A" --from "$A/build" --generation 20261119 --flavor fixture --arch amd64
chmod 0777 "$A/same-fs"
mv "$A/same-fs" "$A/image"
refuse world-write-slot-parent 'owned by a trusted user' seed slot install "${plain[@]}"
mv "$A/image" "$A/same-fs"
chmod 0755 "$A/same-fs"
btrfs subvolume create "$A/image"
refuse subvol-slot-parent 'ordinary/local only' seed slot install "${plain[@]}"
btrfs subvolume delete "$A/image"
mkdir -p "${plain_slot%/*}"
btrfs subvolume snapshot -r "$A/plain" "$plain_slot-ro"
plain[3]="$plain_slot-ro"
mkdir "$plain_slot"
refuse occupied-slot 'absent slot' seed slot install "${plain[@]}"
rmdir "$plain_slot"
ln -s missing "$plain_record"
refuse occupied-slot-record 'record already exists' seed slot install "${plain[@]}"
rm "$plain_record"
seed slot install "${plain[@]}" --json >"$work/bare-slot.json"
cp "$plain_record" "$work/bare-slot-record.json"; chmod 0644 "$work/bare-slot-record.json"
jq -e '.defaultBefore == 5 and .defaultAfter == 5 and .source.readOnly and (.slot.readOnly | not) and .slot.parentUuid == .source.uuid and .slot.uuid != .source.uuid' "$work/bare-slot.json" >/dev/null
diff -r "$A/plain" "$plain_slot"
test "$(btrfs property get -ts "$A/plain" ro)" = ro=true
test "$(btrfs property get -ts "$plain_slot" ro)" = ro=false
test "$(btrfs subvolume show "$plain_slot" | awk '/Parent UUID:/ {print $3}')" = "$(btrfs subvolume show "$plain_slot-ro" | awk '$1=="UUID:" {print $2}')"
test "$(btrfs subvolume get-default "$A")" = "$beforeA"
refuse slot-replay 'record already exists' seed slot install "${plain[@]}"

# Legacy repart still fills an empty prepared subvolume with each copy mode,
# snapshots a same-FS RW source, and leaves tagged slots out of latest.
for mode in copy reflink auto snapshot; do
  case "$mode" in copy) date=20261121;; reflink) date=20261122;; auto) date=20261123;; snapshot) date=20261124;; esac
  if [[ $mode != snapshot ]]; then repart_cli btrfs-prepare "$A" "$date" --flavor fixture --arch amd64 >/dev/null; fi
  rslot=$(repart_cli btrfs-install "$A" "$date" --from "$A/build" --method "$mode" --flavor fixture --arch amd64)
  diff -r "$A/build" "$rslot"
  test "$(btrfs subvolume get-default "$A")" = "$beforeA"
done
repart_cli btrfs-install "$A" 20261125-tagged --from "$A/build" --method snapshot --flavor fixture --arch amd64 >/dev/null
repart_cli btrfs-default "$A" latest --flavor fixture --arch amd64
[[ $(btrfs subvolume get-default "$A") == *' path image/fixture/amd64/20261124' ]]
btrfs subvolume set-default 5 "$A"

faults="$work/faults"
mkdir "$faults"
export REAL_BTRFS
REAL_BTRFS=$(command -v btrfs)
export FAULT_TOP="$B" FAULT_ALT="$A" FAULT_STAMP="$work/mount-changed"
cat >"$faults/btrfs" <<'EOF'
#!/bin/sh
set -eu
if [ "$1" = receive ]; then
  case "$FAULT" in
    partial)
      "$REAL_BTRFS" subvolume create "$FAULT_TOP/archive/unrelated"
      cat >/dev/null
      exit 17 ;;
    changed)
      "$REAL_BTRFS" "$@"
      mount --bind "$FAULT_ALT" "$FAULT_TOP"
      touch "$FAULT_STAMP"
      exit 0 ;;
  esac
fi
exec "$REAL_BTRFS" "$@"
EOF
chmod +x "$faults/btrfs"
export FAULT=partial
PATH="$faults:$PATH" refuse partial 'replication failed during receive and validate' seed replicate --source "$A/unrelated" --top "$B" --into archive --full
test "$(btrfs property get -ts "$B/archive/unrelated" ro)" = ro=false
failure=$(printf '%s\n' "$B"/.seedctl/replicate/*/failure.json)
test -f "$failure" && test ! -e "${failure%/*}/receipt.json"
cp "$failure" "$work/partial-failure.json"
chmod 0644 "$work/partial-failure.json"
test ! -e "$B/root" && test ! -e "$B/.tree-sync.last"
refuse partial-retry 'already exists' seed replicate --source "$A/unrelated" --top "$B" --into archive --full

btrfs subvolume snapshot -r "$A/build" "$A/changed"
export FAULT=changed
# Record the injected bind for cleanup before asserting against the failure.
if PATH="$faults:$PATH" seed replicate --source "$A/changed" --top "$B" --into archive --full >"$work/changed.log" 2>&1; then
  [[ ! -f $FAULT_STAMP ]] || mounts+=("$B")
  echo 'unexpected success under changed target mount' >&2
  exit 1
fi
test -f "$FAULT_STAMP"
mounts+=("$B")
grep -E 'stacked mounts.*Could not record failure: stacked mounts' "$work/changed.log"
umount "$B"
unset 'mounts[-1]'
test -e "$B/archive/changed" && test -z "$(grep -l '/archive/changed' "$B"/.seedctl/replicate/*/receipt.json || true)"

# Real identity gates and a provision selection using fake, nonbootable payloads.
btrfs subvolume create "$A/os"
os="$A/os"
bundle="$os/boot" # Native Type-1 files ship inside the immutable generation.
seed_payload="$work/seed-payload" machine_seed="$work/seed.tar"
mkdir -p "$seed_payload/usr/local/bin"
printf '#!/bin/sh\nexit 0\n' > "$seed_payload/usr/local/bin/seedctl"
cp "$seed_payload/usr/local/bin/seedctl" "$seed_payload/usr/local/bin/mount-options"
chmod 0755 "$seed_payload/usr/local/bin/"{seedctl,mount-options}
for package in compfuzor-toolkit repart-main mount-options; do
  mkdir -p "$seed_payload/opt/$package"
  printf 'Compfuzor revision 0123456\n' > "$seed_payload/opt/$package/README.md"
done
tar -cf "$machine_seed" -C "$seed_payload" opt usr/local
seed_arg=(--machine-seed "$machine_seed")
mkdir -p "$os/etc/ssh" "$os/var/lib/dbus" "$os/var/lib/systemd" "$os/var/log/journal/old" "$os/boot" \
  "$os/usr/lib/modules/7.1.0-fixture" "$os/usr/lib/systemd/boot/efi" "$bundle/loader/entries" "$bundle/test"
touch "$os/etc/passwd" "$os/etc/ssh/ssh_host_test_key" "$os/var/log/journal/old/.hidden" "$os/var/lib/systemd/random-seed"
printf '%s\n' 'copied ID' > "$os/etc/machine-id"
ln -s ../../../etc/machine-id "$os/var/lib/dbus/machine-id"
printf 'not a real kernel\n' >"$os/boot/vmlinuz-7.1.0-fixture"
cp "$os/boot/vmlinuz-7.1.0-fixture" "$bundle/test/linux"
printf 'not a real initrd\n' >"$bundle/test/initrd"
cp -a "$bundle/test/initrd" "$bundle/test/microcode"
printf 'title Seedctl fixture\nversion 7.1.0-fixture\nlinux /test/linux\ninitrd /test/microcode\ninitrd /test/initrd\n' >"$bundle/loader/entries/fixture.conf"
arch=$($node -p 'process.arch === "x64" ? "amd64" : process.arch')
case "$arch" in
  amd64) root_type=4f68bce3-e8cd-4db1-96e7-fbcaf984b709; efi=x64; pe=0x8664 ;;
  arm64) root_type=b921b045-1df0-41c3-af44-4c6f280d3fae; efi=aa64; pe=0xaa64 ;;
  *) echo "Unrecognized fixture architecture: $arch" >&2; exit 1 ;;
esac
"$node" -e 'const b=Buffer.alloc(70); b.write("MZ"); b.writeUInt32LE(64,60); b.write("PE",64); b.writeUInt16LE(Number(process.argv[2]),68); require("node:fs").writeFileSync(process.argv[1],b)' "$os/usr/lib/systemd/boot/efi/systemd-boot$efi.efi" "$pe"
family="image/superbfowle/$arch"
native_version=20261119-native
mkdir -p "$A/$family"
os_ro="$A/$family/$native_version-ro"
btrfs subvolume snapshot -r "$os" "$os_ro"
seed identity plan --root "$os_ro" --json >"$work/identity-ro.json"
jq -e '.mountReadOnly == false and .subvolumeReadOnly == true' "$work/identity-ro.json" >/dev/null
refuse ro-subvol 'target Btrfs subvolume is read-only' seed identity arm --root "$os_ro"
refuse id5 'Btrfs ID 5' seed identity arm --root "$A"
btrfs subvolume create "$os/var/log/journal/nested"
refuse journal-subvol 'nested Btrfs subvolume' seed identity arm --root "$os"
test -e "$os/etc/ssh/ssh_host_test_key"

seed_disk() {
  local name=$1 file="$work/$1.img" i
  truncate -s 208M "$file"
  sgdisk -n 1:0:+1M -t 1:ef02 -n 2:0:+48M -t 2:ef00 -n 3:0:+8M -t 3:8200 -n 4:0:0 -t "4:$root_type" "$file" >/dev/null
  attach "$file"
  disk=$device
  udevadm settle
  owns "$disk" "$file"
  for i in 2 3 4; do
    test -b "${disk}p$i"
    test "$(lsblk -dnro PKNAME "${disk}p$i")" = "${disk##*/}"
  done
  mkfs.vfat "${disk}p2" >/dev/null
  mkswap "${disk}p3" >/dev/null
  mkfs.btrfs -q "${disk}p4"
  top="$work/$name" esp="$work/$name-esp"
  mkdir "$top" "$esp"
  mount_owned subvolid=5,compress=zstd:5 "${disk}p4" "$top"
  mount_owned umask=0077 "${disk}p2" "$esp"
}

seed_disk Q
qbefore=$(btrfs subvolume get-default "$top")
same_selectors() {
  test "$(btrfs subvolume get-default "$top")" = "$qbefore"
  test ! -e "$esp/loader/loader.conf" && test -z "$(find "$esp" -name '*.conf' -print)"
}
mkdir -p "$top/$family"
seed replicate --source "$os_ro" --top "$top" --into "$family" --full --json >"$work/prepared-receive.json"
make_slot() {
  local tag=$1
  ro="$top/$family/20261119-$tag-ro"
  if [[ ! -e $ro ]]; then btrfs subvolume snapshot -r "$top/$family/$native_version-ro" "$ro"; fi
  seed slot install --top "$top" --from "$ro" --generation 20261119 --flavor superbfowle --arch "$arch" --tag "$tag" --json >"$work/$tag-slot.json"
  slot=$(jq -r .path "$work/$tag-slot.json")
  rec=$(jq -r .recordPath "$work/$tag-slot.json")
  uuid=$(jq -r .slot.uuid "$work/$tag-slot.json")
  phase="$top/.seedctl/prepared/$uuid"
  cfg=(seed slot configure --disk "$disk" --top "$top" --esp "$esp" --slot "$slot" --profile seed-first-install "${seed_arg[@]}" --json)
  stage=(seed boot stage --disk "$disk" --top "$top" --esp "$esp" --slot "$slot" --json)
  same_selectors
}
make_slot wrong
btrfs subvolume snapshot "$ro" "${slot}-substitute"
mv "$slot" "${slot}-original"
mv "${slot}-substitute" "$slot"
refuse substituted 'slot or local RO parent changed' "${cfg[@]}"
test ! -e "$phase"

make_slot safety
cp -p "$rec" "$work/safety-real-record.json"
printf '{"version":1,"status":"complete","method":"copy"}\n' >"$rec"
refuse method 'not a completed standalone seed snapshot install' "${cfg[@]}"
rm "$rec"
ln -s "$work/safety-real-record.json" "$rec"
refuse record-alias 'untrusted record' "${cfg[@]}"
rm "$rec"
cp -p "$work/safety-real-record.json" "$rec"
mv "$ro" "$ro-moved"
refuse moved-parent 'ENOENT|no such file' "${cfg[@]}"
mv "$ro-moved" "$ro"
btrfs subvolume set-default "$slot"
refuse selected-slot 'unselected Btrfs default ID 5' "${cfg[@]}"
btrfs subvolume set-default 5 "$top"
mkdir -p "$esp/loader/entries"
touch "$esp/loader/entries/PUBLISHED.CONF"
refuse published-entry 'published loader entry or pin' "${cfg[@]}"
rm "$esp/loader/entries/PUBLISHED.CONF"
rmdir "$esp/loader/entries" "$esp/loader"
(
  exec 8<"$top"
  flock -x 8
  refuse configure-locked 'exclusive seedctl target lock' "${cfg[@]}"
)
test ! -e "$phase" && test ! -e "$slot/efi"

ro="$top/$family/20261119-unsafe-config-ro"
btrfs subvolume snapshot "$top/$family/$native_version-ro" "$ro"
install -d -m 0777 "$ro/etc/systemd"
btrfs property set -ts "$ro" ro true
make_slot unsafe-config
refuse unsafe-config-parent 'unsafe config directory' "${cfg[@]}"
test ! -e "$phase" && test ! -e "$slot/efi" && test ! -e "$slot/etc/fstab"
cmp "$slot/etc/machine-id" "$ro/etc/machine-id"

make_slot changed-kernel
"${cfg[@]}" >"$work/changed-kernel-configure.json"
printf 'different kernel\n' >"$slot/boot/vmlinuz-7.1.0-fixture"
refuse changed-kernel 'staged linux bytes do not match the image kernel' "${stage[@]}"
test ! -e "$phase/stage" && test -z "$(ls -A "$esp")"

# Interrupt configure after the slot edits, before readback completion.
export REAL_SYNC
REAL_SYNC=$(command -v sync)
cat >"$faults/sync" <<'EOF'
#!/bin/sh
set -eu
if [ "$3" = "$STOP_PATH" ]; then
  case "$STOP_KIND" in
    kill) kill -KILL "$PPID" ;;
    fail) exit 73 ;;
    replaced) mount --bind "$FAULT_ALT" "$STOP_PATH"; touch "$CHANGE_STAMP" ;;
  esac
fi
exec "$REAL_SYNC" "$@"
EOF
chmod +x "$faults/sync"
make_slot changed-mount
export CHANGE_STAMP="$work/configure-mount-changed"
if STOP_KIND=replaced STOP_PATH="$top" PATH="$faults:$PATH" "${cfg[@]}" >"$work/configure-mount-changed.log" 2>&1; then
  [[ ! -f $CHANGE_STAMP ]] || mounts+=("$top")
  exit 1
fi
test -f "$CHANGE_STAMP"
mounts+=("$top")
grep -E 'configure failed: stacked mounts|configure failed: target mount changed' "$work/configure-mount-changed.log"
umount "$top"; unset 'mounts[-1]'
test -f "$phase/configure/intent.json" && test ! -e "$phase/configure/complete.json"
test ! -e "$slot/efi" && cmp "$slot/etc/machine-id" "$ro/etc/machine-id"
same_selectors

make_slot interrupted
if STOP_KIND=kill STOP_PATH="$slot" PATH="$faults:$PATH" "${cfg[@]}" >"$work/configure-killed.log" 2>&1; then exit 1; else test "$?" = 137; fi
test -f "$phase/configure/intent.json" && test ! -e "$phase/configure/complete.json"
cp "$phase/configure/intent.json" "$work/interrupted-configure-intent.json"; chmod 0644 "$work/interrupted-configure-intent.json"
grep -qx uninitialized "$slot/etc/machine-id"
refuse configure-interrupted-retry 'phase already claimed' "${cfg[@]}"
refuse stage-after-interrupted 'missing or untrusted record.*configure/complete.json' "${stage[@]}"
same_selectors

make_slot prepared
cmp "$slot/etc/machine-id" "$ro/etc/machine-id"
test ! -e "$slot/efi" && test -z "$(ls -A "$esp")"
"${cfg[@]}" >"$work/prepared-configure.json"
same_selectors
test -z "$(ls -A "$esp")"
grep -qx uninitialized "$slot/etc/machine-id"
grep -qx 'copied ID' "$ro/etc/machine-id"
test -e "$ro/etc/ssh/ssh_host_test_key" && test ! -e "$slot/etc/ssh/ssh_host_test_key"
test -f "$ro/var/log/journal/old/.hidden" && test -z "$(ls -A "$slot/var/log/journal")"
test "$(readlink "$slot/etc/systemd/system/xfs_healer@-.service")" = /dev/null
test -d "$slot/efi" && test ! -e "$ro/efi"
grep -F "PARTUUID=$(lsblk -dnro PARTUUID "${disk}p4") / btrfs" "$slot/etc/fstab"
grep -F "PARTUUID=$(lsblk -dnro PARTUUID "${disk}p3") none swap" "$slot/etc/fstab"
# The persistent mounts are unit files with enablement symlinks, not fstab entries.
! grep -q " /efi " "$slot/etc/fstab"
for unit in run-machine.mount opt.mount srv.mount var-local.mount etc-opt.mount usr-local.mount home.mount var-lib-systemd-home.mount efi.mount efi.automount; do
  test -f "$slot/etc/systemd/system/$unit"
done
grep -q "What=/dev/disk/by-partuuid/$(lsblk -dnro PARTUUID "${disk}p4")" "$slot/etc/systemd/system/run-machine.mount"
grep -q "Options=subvol=home/superbfowle/$arch/20261119-changed-kernel," "$slot/etc/systemd/system/home.mount"
grep -q "Options=subvol=homed/superbfowle/$arch/20261119-changed-kernel," "$slot/etc/systemd/system/var-lib-systemd-home.mount"
grep -q "What=/dev/disk/by-partuuid/$(lsblk -dnro PARTUUID "${disk}p2")" "$slot/etc/systemd/system/efi.mount"
grep -q "What=/run/machine/opt" "$slot/etc/systemd/system/opt.mount"
for unit in opt.mount srv.mount var-local.mount etc-opt.mount home.mount var-lib-systemd-home.mount efi.automount; do
  test "$(readlink "$slot/etc/systemd/system/local-fs.target.requires/$unit")" = "../$unit"
done
# The state sub-volumes the units mount were laid out beside the slot.
for volume in {machine,home,homed}/superbfowle/"$arch"/20261119-changed-kernel; do
  btrfs subvolume show "$top/$volume" >/dev/null
done
test -d "$top/machine/superbfowle/$arch/current/opt" && test -d "$top/machine/superbfowle/$arch/current/var/local" && test -d "$top/machine/superbfowle/$arch/current/etc/opt"
refuse configure-twice 'phase already claimed' "${cfg[@]}"
touch "$esp/dirty"
refuse dirty-esp 'ESP is not blank' "${stage[@]}"
test ! -e "$phase/stage"
rm "$esp/dirty"
# The next phase consumes persistent IDs and relative paths, not a held mount.
old_mount_ids=$(findmnt -n -M "$top" -o ID),$(findmnt -n -M "$esp" -o ID)
old_top=$top
umount "$esp"; unset 'mounts[-1]'
umount "$top"; unset 'mounts[-1]'
top="$work/Q-remounted" esp="$work/Q-esp-remounted"
mkdir "$top" "$esp"
slot="$top/${slot#"$old_top"/}" phase="$top/${phase#"$old_top"/}"
stage=(seed boot stage --disk "$disk" --top "$top" --esp "$esp" --slot "$slot" --json)
mount_owned subvolid=5,compress=zstd:5 "${disk}p4" "$top"
mount_owned umask=0077 "${disk}p2" "$esp"
new_mount_ids=$(findmnt -n -M "$top" -o ID),$(findmnt -n -M "$esp" -o ID)
printf '%s -> %s\n' "$old_mount_ids" "$new_mount_ids" >"$work/prepared-mount-ids.txt"
"${stage[@]}" >"$work/ready.json"
same_selectors
jq -e --arg uuid "$uuid" '.kind == "seed-candidate-ready" and .slotUuid == $uuid and .binding.slot.parentUuid == .binding.source.uuid and .bootTest == "not run" and (.id | startswith("ready-v1-"))' "$work/ready.json" >/dev/null
while read -r path bytes hash; do
  test "$(stat -c %s "$esp/$path")" = "$bytes"
  test "$(sha256sum "$esp/$path" | cut -d ' ' -f1)" = "$hash"
done < <(jq -r '.staged.files[] | [.path, .bytes, .sha256] | @tsv' "$work/ready.json")
grep -qx 'version 20261119-prepared' "$esp/$(jq -r .staged.temporaryEntry "$work/ready.json")"
test -z "$(find "$esp/loader/entries" -iname '*.conf' -print)"
refuse stage-twice 'phase already claimed' "${stage[@]}"
seed status --disk "$disk" --top "$top" --esp "$esp" --json >"$work/status-prepared.json"
jq -e '.truth.defaultRoot.id == 5 and .truth.espState.pinKind == "absent" and (.evidence.prepared | any(.checked)) and .checked.boot == "unknown"' "$work/status-prepared.json" >/dev/null
# Copy the C-ready image while detached. Only one clone of an epoch is ever attached.
candidate=$(jq -r .id "$work/ready.json")
umount "$esp"; unset 'mounts[-1]'; umount "$top"; unset 'mounts[-1]'
owns "$disk" "$work/Q.img"; losetup -d "$disk"; unset 'devices[-1]' 'images[-1]'
udevadm settle
cp --reflink=auto "$work/Q.img" "$work/pair-ready.img"
attach "$work/Q.img"; disk=$device; udevadm settle
mount_owned subvolid=5,compress=zstd:5 "${disk}p4" "$top"
mount_owned umask=0077 "${disk}p2" "$esp"
confirm=$(lsblk -dnro PTUUID "$disk")
activate=(seed activate --candidate "$candidate" --disk "$disk" --top "$top" --esp "$esp" --confirm "$confirm" --json)
refuse candidate-wrong-id 'does not name exactly one' seed activate --candidate "ready-v1-$(printf '%064d' 0)" --disk "$disk" --top "$top" --esp "$esp" --confirm "$confirm"
tmpentry="$esp/$(jq -r .staged.temporaryEntry "$work/ready.json")"
cp "$tmpentry" "$work/expected.entry"
printf '\n# drift\n' >>"$tmpentry"
refuse candidate-drift 'ready record/intent differs' "${activate[@]}"
cp "$work/expected.entry" "$tmpentry"
same_selectors
"${activate[@]}" >"$work/activate.json"
jq -e '.disposition == "selected" and .current.pin == "debian-20261119-prepared.conf" and .bootTest == "not run"' "$work/activate.json" >/dev/null
umount "$esp"; unset 'mounts[-1]'; umount "$top"; unset 'mounts[-1]'
owns "$disk" "$work/Q.img"; losetup -d "$disk"; unset 'devices[-1]' 'images[-1]'; udevadm settle
rm "$work/Q.img"
bash "$repo/tests/integration/seedctl-pair-faults.sh" "$node" "$work"
rm "$work/pair-ready.img"

seed_disk R
mkdir -p "$top/$family"
seed replicate --source "$os_ro" --top "$top" --into "$family" --full --json >"$work/fault-receive.json"
make_slot partial-stage
"${cfg[@]}" >"$work/fault-configure.json"
STOP_KIND=fail STOP_PATH="$esp" PATH="$faults:$PATH" refuse stage-sync-failure 'stage failed: sync.*73|stage failed: sync.*Command failed' "${stage[@]}"
test -f "$phase/stage/intent.json" && test -f "$phase/stage/failure.json" && test ! -e "$phase/stage/complete.json"
test -f "$esp/EFI/BOOT/BOOT${efi^^}.EFI"
same_selectors
refuse partial-stage-retry 'phase already claimed' "${stage[@]}"
cp "$phase/stage/"{intent,failure}.json "$work/"
chmod 0644 "$work/"{intent,failure}.json

seed_disk P
opts=(--disk "$disk" --top "$top" --esp "$esp" --source "$os_ro" --generation 20261119 --tag native --arch "$arch" "${seed_arg[@]}")
seed plan "${opts[@]}" --json >"$work/install-plan.json"
ln -s -- "$os_ro" "$work/floating-ro"
floating=("${opts[@]}"); floating[7]="$work/floating-ro"
seed plan "${floating[@]}" --json >"$work/install-plan-floating.json"
test "$(jq -r .source.uuid "$work/install-plan.json")" = "$(jq -r .source.uuid "$work/install-plan-floating.json")"
# The plan store refuses user-owned ancestors even when the leaf is root
# owned. Keep its bytes in scratch and give them a private trusted mount name.
store_data=$(mktemp -d "$work/store.XXXXXX")
store=$(mktemp -d /run/seedctl-native.XXXXXX)
mount -o bind -- "$store_data" "$store"
printf '%s\n' "$store" > "$work/store-path"
seed plan "${opts[@]}" --save --store "$store" --json >"$work/install-saved.json"
id=$(jq -r .saved.id "$work/install-saved.json")
record=$(jq -r .saved.path "$work/install-saved.json")
cp "$record" "$work/install-canonical.json"; chmod 0644 "$work/install-canonical.json"
gpt=$(jq -r .target.diskUuid "$work/install-plan.json")
refuse wrong-confirm 'must match GPT disk UUID' seed provision "${opts[@]}" --confirm 00000000-0000-0000-0000-000000000000
test -z "$(ls -A "$top")" && test -z "$(ls -A "$esp")"
attachblock=$disk
old_mount_ids=$(findmnt -n -M "$top" -o ID),$(findmnt -n -M "$esp" -o ID)
umount "$esp"; unset 'mounts[-1]'; umount "$top"; unset 'mounts[-1]'
image="$work/P.img"
owns "$disk" "$image"; losetup -d "$disk"; unset 'devices[-1]' 'images[-1]'
udevadm settle
seed plan show "$id" --store "$store" >"$work/install-show-disconnected.json"
seed status --disk "$disk" --json > "$work/status-disconnected.json"
jq -e '.disk == null and .truth.defaultRoot == null' "$work/status-disconnected.json" >/dev/null
# Occupy the old number so the same backing file returns with a different device number.
truncate -s 48M "$work/filler.img"; attach "$work/filler.img"
attach "$image"; disk=$device; test "$disk" != "$attachblock"
udevadm settle
top="$work/P-returned" esp="$work/P-returned-esp"
mkdir "$top" "$esp"
mount_owned subvolid=5,compress=zstd:5 "${disk}p4" "$top"
mount_owned umask=0077 "${disk}p2" "$esp"
printf '%s %s -> %s %s\n' "$attachblock" "$old_mount_ids" "$disk" "$(findmnt -n -M "$top" -o ID),$(findmnt -n -M "$esp" -o ID)" >"$work/reattachment.txt"
alias=/dev/block/$(lsblk -dnro MAJ:MIN "$disk")
opts=(--disk "$alias" --top "$top" --esp "$esp" --source "$os_ro" --generation 20261119 --tag native --arch "$arch" "${seed_arg[@]}")
seed plan "${opts[@]}" --save --store "$store" --json >"$work/install-resaved.json"
test "$(jq -r .saved.id "$work/install-resaved.json")" = "$id"
apply=(seed provision --plan "$id" --store "$store" --confirm "$gpt" --disk "$alias" --top "$top" --esp "$esp" --source "$os_ro" "${seed_arg[@]}")
printf ' ' >>"$record"
refuse edited-plan 'digest mismatch' "${apply[@]}"
cat "$work/install-canonical.json" >"$record"
chmod 0660 "$record"
refuse writable-plan 'unsafe or oversized host record' "${apply[@]}"
chmod 0600 "$record"
cp "$machine_seed" "$work/machine-seed.expected"
printf 'different archive\n' >>"$machine_seed"
refuse changed-machine-input 'saved plan machineSeed binding changed' "${apply[@]}"
cp "$work/machine-seed.expected" "$machine_seed"
touch "$top/drift"
refuse dirty-destination 'not blank' "${apply[@]}"
rm "$top/drift"
mkdir "$work/busy"; mount --bind "$top" "$work/busy"; mounts+=("$work/busy")
refuse busy-destination 'additional mount|busy' "${apply[@]}"
umount "$work/busy"; unset 'mounts[-1]'
(
  exec 8<"$top"
  flock -x 8
  refuse saved-lock 'exclusive seedctl target lock' "${apply[@]}"
)
# A byte-for-byte replacement has the same GPT/part/FS UUIDs, not the same backing file.
umount "$esp"; unset 'mounts[-1]'; umount "$top"; unset 'mounts[-1]'
owns "$disk" "$image"; losetup -d "$disk"; unset 'devices[-1]' 'images[-1]'; udevadm settle
cp --reflink=auto "$image" "$work/copy.img"
attach "$work/copy.img"; copydisk=$device; udevadm settle
mount_owned subvolid=5,compress=zstd:5 "${copydisk}p4" "$top"
mount_owned umask=0077 "${copydisk}p2" "$esp"
refuse whole-disk-replacement 'target binding changed' seed provision --plan "$id" --store "$store" --confirm "$gpt" --disk "$copydisk" --top "$top" --esp "$esp" --source "$os_ro" "${seed_arg[@]}"
test -z "$(ls -A "$top")" && test -z "$(ls -A "$esp")"
umount "$esp"; unset 'mounts[-1]'; umount "$top"; unset 'mounts[-1]'
attach "$image"; disk=$device; udevadm settle
seed status --disk "$disk" --json >"$work/status-duplicate.json"
jq -e '.disk.identity == null and (.notes | any(contains("duplicate GPT")))' "$work/status-duplicate.json" >/dev/null
owns "$copydisk" "$work/copy.img"; losetup -d "$copydisk"; udevadm settle
# Remove the already released device from the cleanup registry.
idx=$((${#devices[@]}-2)); devices[$idx]=$disk; images[$idx]=$image; unset 'devices[-1]' 'images[-1]'; rm -- "$work/copy.img"
mount_owned subvolid=5,compress=zstd:5 "${disk}p4" "$top"
mount_owned umask=0077 "${disk}p2" "$esp"
alias=/dev/block/$(lsblk -dnro MAJ:MIN "$disk")
opts=(--disk "$alias" --top "$top" --esp "$esp" --source "$os_ro" --generation 20261119 --tag native --arch "$arch" "${seed_arg[@]}")
relocate() {
  local phase=$1
  umount "$esp"; unset 'mounts[-1]'; umount "$top"; unset 'mounts[-1]'
  top="$work/P-$phase-top" esp="$work/P-$phase-esp"
  mkdir "$top" "$esp"
  mount_owned subvolid=5,compress=zstd:5 "${disk}p4" "$top"
  mount_owned umask=0077 "${disk}p2" "$esp"
  apply=(seed provision --plan "$id" --store "$store" --confirm "$gpt" --disk "$alias" --top "$top" --esp "$esp" --source "$os_ro" "${seed_arg[@]}")
}
apply=(seed provision --plan "$id" --store "$store" --confirm "$gpt" --disk "$alias" --top "$top" --esp "$esp" --source "$os_ro" "${seed_arg[@]}")
"${apply[@]}" --until received --json >"$work/received.json"
same_selectors
test ! -e "$top/$family/$native_version" && test -z "$(ls -A "$esp")"
relocate after-received
ack="$store/plans/$(jq -r .attempt "$work/received.json")-received.stop.json"
mv "$ack" "$ack.hidden"
refuse unacknowledged-stop 'no matching host acknowledgment' "${apply[@]}" --until ready
mv "$ack.hidden" "$ack"
mv "$top/$family/$native_version-ro" "$top/$family/original"
btrfs subvolume snapshot -r "$top/$family/original" "$top/$family/$native_version-ro"
refuse wrong-receive 'expected a RO receive|retained receive differs' "${apply[@]}" --until ready
btrfs subvolume delete "$top/$family/$native_version-ro"
mv "$top/$family/original" "$top/$family/$native_version-ro"
cp "$top/.seedctl/install/checkpoint.json" "$work/received-checkpoint.json"
printf '{"version":1,"phase":"working"}\n' > "$top/.seedctl/install/checkpoint.json"
refuse in-flight-attempt 'not deliberately stopped' "${apply[@]}" --until ready
cp "$work/received-checkpoint.json" "$top/.seedctl/install/checkpoint.json"
"${apply[@]}" --until ready --json >"$work/install-ready.json"
same_selectors
relocate after-ready
initrd=$esp/seedctl/$native_version/7.1.0-fixture/initrd-2
cp "$initrd" "$work/staged-initrd.expected"
printf 'bad initrd\n' > "$initrd"
refuse changed-ready-payload 'boot closure differs|artifact changed' "${apply[@]}" --until selected
cp "$work/staged-initrd.expected" "$initrd"
"${apply[@]}" --until selected --json >"$work/provision.json"
test "$(jq -r .attempt "$work/received.json")" = "$(jq -r .attempt "$work/provision.json")"
test "$(jq -r .attempt "$work/install-ready.json")" = "$(jq -r .attempt "$work/provision.json")"
slot="$top/$(jq -r .current.slot "$work/provision.json")"
jq -e --arg sender "$(jq -r .saved.intent.source.sendUuid "$work/install-saved.json")" '.phase == "selected" and .bootTest == "not run" and (.received.receivedUuid == $sender) and (.transport.bytes > 17)' "$work/provision.json" >/dev/null
grep -qx 'uninitialized' "$slot/etc/machine-id"
grep -qx 'copied ID' "$os_ro/etc/machine-id"
test ! -e "$slot/etc/ssh/ssh_host_test_key" && test -z "$(ls -A "$slot/var/log/journal")"
test -e "$os_ro/etc/ssh/ssh_host_test_key"
grep -qx 'default debian-20261119-native.conf' "$esp/loader/loader.conf"
test ! -e "$top/.seedctl/pair/pending.json"
test "$(btrfs subvolume get-default "$top" | awk '{print $2}')" = "$(jq -r .current.rootId "$work/provision.json")"
refuse refused-retry 'pair state already exists' "${apply[@]}"
seed status --disk "$disk" --top "$top" --esp "$esp" --json >"$work/status-selected.json"
jq -e '.checked.selected.selectorsMatch and .checked.boot == "unknown" and (.evidence.pair.current.intent.origin.id | startswith("install-v1-"))' "$work/status-selected.json" >/dev/null
cp "$esp/loader/loader.conf" "$work/pin.expected"
printf 'default other.conf\n' >"$esp/loader/loader.conf"
seed status --disk "$disk" --top "$top" --esp "$esp" --json >"$work/status-drift.json"
jq -e '.truth.espState.pin == "other.conf" and .checked.selected == null' "$work/status-drift.json" >/dev/null
cp "$work/pin.expected" "$esp/loader/loader.conf"
cat >"$work/retain-check.mjs" <<'JS'
import assert from 'node:assert/strict'
const [repo, disk, top, esp, slot] = process.argv.slice(2)
const { observeDisk, seedParts } = await import(`${repo}/files/seedctl/disk.ts`)
const { mountedPart, targetStatus } = await import(`${repo}/files/seedctl/target-status.ts`)
const { resolveRetained } = await import(`${repo}/files/seedctl/discover.ts`)
const d = await observeDisk(disk), parts = seedParts(d)
const t = await mountedPart(top, parts.root, 'btrfs'), e = await mountedPart(esp, parts.esp, 'vfat')
const checked = (await targetStatus({ disk, top, esp })).checked.selected
// Only EFI/actual-boot observations are supplied. Readback, lineage and ambiguity use actual filesystems.
const running = { disk: d, root: { ...t, root: `/${slot}` }, fs: parts.root.uuid.toLowerCase(), id: checked.slot.id,
  entry: 'debian-20261119-native.conf', kernel: '7.1.0-fixture', esp: parts.esp.partuuid.toLowerCase() }
if (process.env.DUPLICATE_PARENT) {
  await assert.rejects(resolveRetained(running, t, e), /ambiguous matching retained parent.*RO candidates/)
  console.log('Refused two retained receives of the same stream UUID')
} else {
  const selected = await resolveRetained(running, t, e)
  assert.equal(selected.binding.retained, `${slot}-ro`)
  console.log(JSON.stringify(selected))
}
JS
retain=("$node" "$work/retain-check.mjs" "$repo" "$disk" "$top" "$esp" "${slot#"$top"/}")
"${retain[@]}" >"$work/retain-ok.json"
mkdir "$top/other-receive"
btrfs send --proto 2 "$os_ro" | btrfs receive -m "$top" "$top/other-receive"
DUPLICATE_PARENT=1 "${retain[@]}" >"$work/retain-ambiguous.log"
btrfs subvolume delete "$top/other-receive/$native_version-ro"; rmdir "$top/other-receive"

# Exercise the same managed operations as CLI; only boot-specific observations
# are injected, because this source has deliberately nonbootable fixture bytes.
p_disk=$disk p_top=$top p_esp=$esp
seed_disk S
umount "$esp"; unset 'mounts[-1]'; umount "$top"; unset 'mounts[-1]'
export NS_ORIGIN; NS_ORIGIN=$(stat -Lc %i /proc/self/ns/mnt)
cat >"$work/managed-check.mjs" <<'JS'
import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
const [repo, donor, top, esp, slot, target, store] = process.argv.slice(2)
const { observeDisk, seedParts } = await import(`${repo}/files/seedctl/disk.ts`)
const { mounts } = await import(`${repo}/files/seedctl/devices.ts`)
const { mountedPart, targetStatus } = await import(`${repo}/files/seedctl/target-status.ts`)
const { previewManaged, provisionManaged } = await import(`${repo}/files/seedctl/managed.ts`)
const d = await observeDisk(donor), parts = seedParts(d)
const t = await mountedPart(top, parts.root, 'btrfs'), e = await mountedPart(esp, parts.esp, 'vfat')
const v = (await targetStatus({ disk: donor, top, esp })).checked.selected
const observer = async () => ({ disk: d, root: { ...t, root: `/${slot}` }, fs: parts.root.uuid.toLowerCase(), id: v.slot.id,
  entry: 'debian-20261119-native.conf', kernel: '7.1.0-fixture', esp: parts.esp.partuuid.toLowerCase() })
const before = await mounts(), temp = (await readdir('/run')).filter(n => n.startsWith('seedctl-mount-')).sort()
const ns = process.env.NS_ORIGIN
const run = async () => previewManaged(ns, { action: 'inspect', disk: target, store }, observer)
const a = await run(), b = await run()
assert.ok(a.mountsReleased && b.mountsReleased && a.saved.intent.method === 'live')
assert.equal(a.saved.id, b.saved.id)
assert.notEqual(a.plan.target.rootMount.path, b.plan.target.rootMount.path)
assert.deepEqual(await mounts(), before)
const stages = []
for (const until of ['received', 'ready', 'selected']) {
  const s = await provisionManaged(ns, { id: a.saved.id, confirm: a.saved.intent.target.gpt, store, until }, observer)
  assert.equal(s.phase, until)
  assert.ok(s.mountsReleased)
  assert.deepEqual(await mounts(), before)
  assert.deepEqual((await readdir('/run')).filter(n => n.startsWith('seedctl-mount-')).sort(), temp)
  stages.push(s)
}
const applied = stages[2]
assert.ok(stages.every(s => s.attempt === applied.attempt))
assert.equal(applied.planId, a.saved.id)
assert.ok(applied.mountsReleased && applied.current.pin === 'debian-20261119-native.conf' && applied.bootTest === 'not run')
assert.deepEqual(await mounts(), before)
assert.deepEqual((await readdir('/run')).filter(n => n.startsWith('seedctl-mount-')).sort(), temp)
console.log(JSON.stringify({ preview: a, reappliedPreview: b, stages, applied }, null, 2))
JS
unshare --mount --propagation private "$node" "$work/managed-check.mjs" "$repo" "$p_disk" "$p_top" "$p_esp" "${slot#"$p_top"/}" "$disk" "$store" >"$work/managed.json"
disk=$p_disk top=$p_top esp=$p_esp
machine_dir="$top/machine/superbfowle/$arch"
printf 'local drift\n' > "$machine_dir/current/srv/local-drift"
old_package=$(btrfs inspect-internal rootid "$machine_dir/current/opt/repart-main")
seed machine install --top "$top" --esp "$esp" --disk "$disk" --confirm "$gpt" --version 20261120-0900 "${seed_arg[@]}" > "$work/rotated-machine.json"
test "$(readlink "$machine_dir/current")" = 20261120-0900
test "$(btrfs inspect-internal rootid "$machine_dir/current/opt/repart-main")" != "$old_package"
grep -qx 'local drift' "$machine_dir/current/srv/local-drift"
seed status --disk "$disk" --top "$top" --esp "$esp" --json | jq -e '.checked.selected.selectorsMatch' >/dev/null

echo 'PASS native replication, bare-Btrfs slot and repart methods, standalone activation, paired selector faults, bound saved stops, and current pair (not booted)'
