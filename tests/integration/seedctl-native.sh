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
scratch="$repo/.test-agent/seedctl-primitives"
mkdir -p "$scratch"
work=$(mktemp -d "$scratch/native.XXXXXX")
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
  mount_owned subvolid=5,compress=zstd:3 "$device" "$work/$name"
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
test ! -e "$B/root" && test ! -e "$B/efi" && test ! -e "$B/.tree-sync.last" && test ! -e "$B/archive/base/etc/passwd"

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
os="$A/os" bundle="$work/bundle"
mkdir -p "$os/etc/ssh" "$os/var/lib/dbus" "$os/var/lib/systemd" "$os/var/log/journal/old" "$os/boot" \
  "$os/usr/lib/modules/7.1.0-fixture" "$os/usr/lib/systemd/boot/efi" "$bundle/loader/entries" "$bundle/test"
touch "$os/etc/passwd" "$os/etc/ssh/ssh_host_test_key" "$os/var/log/journal/old/.hidden" "$os/var/lib/systemd/random-seed"
printf '%s\n' 'copied ID' > "$os/etc/machine-id"
ln -s ../../../etc/machine-id "$os/var/lib/dbus/machine-id"
printf 'not a real kernel\n' >"$os/boot/vmlinuz-7.1.0-fixture"
cp "$os/boot/vmlinuz-7.1.0-fixture" "$bundle/test/linux"
printf 'not a real initrd\n' >"$bundle/test/initrd"
printf 'title Seedctl fixture\nversion 7.1.0-fixture\nlinux /test/linux\ninitrd /test/initrd\n' >"$bundle/loader/entries/fixture.conf"
arch=$($node -p 'process.arch === "x64" ? "amd64" : process.arch')
case "$arch" in
  amd64) root_type=4f68bce3-e8cd-4db1-96e7-fbcaf984b709; efi=x64; pe=0x8664 ;;
  arm64) root_type=b921b045-1df0-41c3-af44-4c6f280d3fae; efi=aa64; pe=0xaa64 ;;
  *) echo "Unrecognized fixture architecture: $arch" >&2; exit 1 ;;
esac
"$node" -e 'const b=Buffer.alloc(70); b.write("MZ"); b.writeUInt32LE(64,60); b.write("PE",64); b.writeUInt16LE(Number(process.argv[2]),68); require("node:fs").writeFileSync(process.argv[1],b)' "$os/usr/lib/systemd/boot/efi/systemd-boot$efi.efi" "$pe"
btrfs subvolume snapshot -r "$os" "$A/os-ro"
seed identity plan --root "$A/os-ro" --json >"$work/identity-ro.json"
jq -e '.mountReadOnly == false and .subvolumeReadOnly == true' "$work/identity-ro.json" >/dev/null
refuse ro-subvol 'target Btrfs subvolume is read-only' seed identity arm --root "$A/os-ro"
refuse id5 'Btrfs ID 5' seed identity arm --root "$A"
btrfs subvolume create "$os/var/log/journal/nested"
refuse journal-subvol 'nested Btrfs subvolume' seed identity arm --root "$os"
test -e "$os/etc/ssh/ssh_host_test_key"

file="$work/P.img"
truncate -s 208M "$file"
sgdisk -n 1:0:+1M -t 1:ef02 -n 2:0:+48M -t 2:ef00 -n 3:0:+8M -t 3:8200 -n 4:0:0 -t "4:$root_type" "$file" >/dev/null
attach "$file"
disk=$device
udevadm settle
for i in 2 3 4; do
  test -b "${disk}p$i"
  test "$(lsblk -dnro PKNAME "${disk}p$i")" = "${disk##*/}"
done
mkfs.vfat "${disk}p2" >/dev/null
mkswap "${disk}p3" >/dev/null
mkfs.btrfs -q "${disk}p4"
top="$work/P" esp="$work/esp" bin="$work/bin"
mkdir "$top" "$esp" "$bin"
mount_owned subvolid=5,compress=zstd:3 "${disk}p4" "$top"
mount_owned umask=0077 "${disk}p2" "$esp"
cat >"$bin/repart" <<EOF
#!/bin/sh
exec "$node" "$repo/files/repart/repart.ts" "\$@"
EOF
chmod +x "$bin/repart"
export PATH="$bin:$PATH"
opts=(--disk "$disk" --top "$top" --esp "$esp" --source "$A/os-ro" --boot "$bundle" --entry fixture.conf --generation 20261119 --tag native --arch "$arch")
seed plan "${opts[@]}" --json >"$work/install-plan.json"
gpt=$(jq -r .target.diskUuid "$work/install-plan.json")
refuse wrong-confirm 'does not match' seed provision "${opts[@]}" --confirm 00000000-0000-0000-0000-000000000000
test -z "$(ls -A "$top")" && test -z "$(ls -A "$esp")"
seed provision "${opts[@]}" --confirm "$gpt" --json >"$work/provision.json"
slot="$top/$(jq -r .current.slot "$work/provision.json")"
jq -e '.version == 1 and .bootTest == "not run" and (.received.receivedUuid == .plan.source.sendUuid) and (.transport.bytes > 17)' "$work/provision.json" >/dev/null
grep -qx 'uninitialized' "$slot/etc/machine-id"
grep -qx 'copied ID' "$A/os-ro/etc/machine-id"
test ! -e "$slot/etc/ssh/ssh_host_test_key" && test -z "$(ls -A "$slot/var/log/journal")"
test -e "$A/os-ro/etc/ssh/ssh_host_test_key" && test ! -e "$top/.seedctl"
grep -qx 'default fixture.conf' "$esp/loader/loader.conf"
test ! -e "$top/.seedctl-first-install/pending.json"
test "$(btrfs subvolume get-default "$top" | awk '{print $2}')" = "$(jq -r .current.rootId "$work/provision.json")"
refuse refused-retry 'first-install state already exists' seed provision "${opts[@]}" --confirm "$gpt"

# A compatible real caller uses the new arm spelling, while its existing
# adoption, incremental transport, config policy and no-flip stay separate.
btrfs subvolume delete "$os/var/log/journal/nested"
kit="$work/host-kit"
mkdir -p "$kit/bin" "$A/host-var/replication/fixture"
ln -s "$A/host-var" "$kit/var"
printf '{"type":"commonjs"}\n' >"$kit/package.json"
cp "$repo/files/mkosi/target-sync.ts" "$kit/bin/target-sync.ts"
cat >"$kit/bin/seedctl" <<EOF
#!/bin/sh
exec "$node" "$repo/files/seedctl/cli.ts" "\$@"
EOF
chmod +x "$kit/bin/seedctl"
mv "$A/os-ro" "$A/host-var/replication/fixture/os-ro"
beforeP=$(btrfs subvolume get-default "$top")
ARCH=$arch "$node" "$kit/bin/target-sync.ts" --name fixture --target "$top" --seed os-ro >"$work/target-sync.log"
ARCH=$arch "$node" "$kit/bin/target-sync.ts" --name fixture --target "$top" --source "$os" \
  --date 20261120 --config-from "$slot" --no-flip >>"$work/target-sync.log"
updated="$top/root/superbfowle/$arch/20261120-active"
grep -qx uninitialized "$updated/etc/machine-id"
cmp "$slot/etc/fstab" "$updated/etc/fstab"
test ! -e "$updated/etc/ssh/ssh_host_test_key"
test "$(btrfs subvolume get-default "$top")" = "$beforeP"
grep -qx 'default fixture.conf' "$esp/loader/loader.conf"
grep -qx snapshot=20261120 "$kit/var/replication/fixture/.tree-sync.last"
echo 'PASS full, sibling incremental, re-send, refusal gates, offline identity, selected-pair provision (not booted), and legacy no-flip caller'
