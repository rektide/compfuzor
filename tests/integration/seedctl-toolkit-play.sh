#!/bin/bash
# Opt-in playground. Root only in a private mount namespace. No device inputs.
set -euo pipefail
umask 022
export LC_ALL=C PATH=/usr/sbin:/usr/bin:/sbin:/bin
repo=$(cd -- "$(dirname -- "$0")/../.." && pwd -P)
scratch=$repo/.test-agent/seedctl-toolkit0
baseline=$repo/.test-agent/seedctl-baseline0/baseline/20261202-ro
if [[ $# != 3 || $EUID != 0 ]]; then
    echo 'usage: sudo unshare --mount --propagation private bash seedctl-toolkit-play.sh run STAGE NEXT-VERSION' >&2
    echo '   or: sudo unshare --mount --propagation private bash seedctl-toolkit-play.sh replay RUN VERSION' >&2
    exit 2
fi
[[ $(readlink /proc/self/ns/mnt) != "$(readlink /proc/1/ns/mnt)" && $(findmnt -no PROPAGATION /) == private ]]
[[ $(realpath -e -- "$scratch") == "$scratch" && $(btrfs property get -ts "$baseline" ro) == ro=true ]]
action=$1
input=$(realpath -e -- "$2")
version=$3
valid_version() { [[ $1 =~ ^[0-9]{8}-([01][0-9]|2[0-3])[0-5][0-9]$ ]]; }
valid_version "$version"
[[ $(dirname -- "$input") == "$scratch" ]]
case "$action" in
    run) [[ ${input##*/} == stage.* ]]; run=$(mktemp -d "$scratch/run.XXXXXX") ;;
    replay) [[ ${input##*/} == run.* ]]; run=$input ;;
    *) exit 2 ;;
esac
exec 9<"$run"
flock -xn 9 || { echo "Toolkit run is busy: $run" >&2; exit 1; }
image=$run/receiver.btrfs
top=$run/top
into=toolkit/amd64
loop=
mounted=false
owns_loop() {
    [[ $loop =~ ^/dev/loop[0-9]+$ && $(losetup -l -n --raw -O BACK-FILE "$loop") == "$image" ]]
}
cleanup() {
    rc=$?
    if $mounted && ! umount -- "$top"; then
        echo "Unmount failed; leaving $loop attached to $image" >&2
        exit 1
    fi
    if [[ -n $loop ]]; then
        if owns_loop; then losetup -d "$loop" || rc=1
        else echo "Not detaching unverified backing file for $loop" >&2; rc=1; fi
    fi
    if [[ $action == run ]]; then chmod 0755 "$run" || rc=1; fi
    exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
attach() {
    [[ -f $image && ! -L $image ]]
    [[ -z $(losetup -j "$image") ]] || { echo "Already attached: $image" >&2; exit 1; }
    loop=$(losetup --find --show --nooverlap "$@" -- "$image")
    owns_loop
    udevadm settle
}
mount_top() {
    mount -o "subvolid=5,$1" -- "$loop" "$top"
    mounted=true
}
guest() {
    local received=$top/$into/$version-ro
    [[ $(btrfs property get -ts "$received" ro) == ro=true ]]
    systemd-nspawn --quiet --directory="$baseline" --read-only --settings=no \
        --private-users=no --private-network --register=no --resolv-conf=off --timezone=off \
        --bind-ro="$received:/run/seed-toolkit" --console=pipe \
        /usr/bin/env -i HOME=/root PATH=/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C /bin/sh -s -- "$version" <<'GUEST'
set -eu
cd /
k=/run/seed-toolkit
test "$(systemd-detect-virt --container)" = systemd-nspawn
if command -v node || command -v seedctl; then echo 'unexpected tool on guest PATH' >&2; exit 1; fi
for p in /run/compfuzor /opt/compfuzor /opt/compfuzor-toolkit; do test ! -e "$p"; done
findmnt -n -o TARGET,OPTIONS --mountpoint "$k"
findmnt -n -o OPTIONS --mountpoint "$k" | grep -qE '(^|,)ro(,|$)'
if touch "$k/.probe" 2>/dev/null; then echo 'toolkit unexpectedly writable' >&2; exit 1; fi
jq -e --arg v "$1" '.kind == "toolkit" and .version == $v' "$k/seed-release.json" >/dev/null
v=$("$k/runtime/bin/node" --version)
test "$v" = "$(jq -r .runtime.version "$k/seed-release.json")"
printf 'Guest: systemd-nspawn, toolkit version %s, private Node %s\n' "$1" "$v"

# Simulate an OS-owned entry-point symlink, only in ephemeral /run.
ln -s "$k/bin/seedctl" /run/seedctl-link
mkdir -p /run/seedctl-offline/etc /run/seedctl-offline/var
printf 'root:x:0:0:root:/root:/bin/sh\n' > /run/seedctl-offline/etc/passwd
printf 'toolkit-probe\n' > /run/seedctl-offline/etc/hostname
/run/seedctl-link firstboot plan --root /run/seedctl-offline --include hostname --json > /run/plan.json
jq -e '.entries[] | select(.id == "hostname" and .status == "would-remove")' /run/plan.json
/run/seedctl-link firstboot reset --root /run/seedctl-offline --include hostname --json > /run/reset.json
jq -e '.entries[] | select(.id == "hostname" and .status == "removed")' /run/reset.json
test ! -e /run/seedctl-offline/etc/hostname
GUEST
}

if [[ $action == replay ]]; then
    attach --read-only
    mount_top ro
    guest
    exit
fi

first=$(jq -er '.version' "$input/seed-release.json")
valid_version "$first"
[[ $first < $version ]]
echo "Retained artifacts: $run"
mkdir -p "$run/sender/$into" "$top"
sender=$run/sender/$into
work=$run/writable
k1=$sender/$first-ro
k2=$sender/$version-ro
btrfs subvolume create "$work"
cp -a --reflink=auto --no-preserve=ownership -- "$input/." "$work/"
chmod 0755 "$work"
btrfs subvolume snapshot -r "$work" "$k1"
btrfs subvolume delete "$work"
btrfs subvolume snapshot "$k1" "$work"
# Keep exact runtime extents; only the generation label changes in this delta probe.
jq --arg v "$version" '.version = $v' "$work/seed-release.json" > "$work/seed-release.json.new"
mv -- "$work/seed-release.json.new" "$work/seed-release.json"
btrfs subvolume snapshot -r "$work" "$k2"
btrfs subvolume delete "$work"
sync -f "$sender"

(set -o noclobber; : > "$image")
truncate -s 512M -- "$image"
mkfs.btrfs -q -- "$image"
attach
mount_top compress=zstd:5
mkdir -p "$top/$into"
args=(--top "$top" --into "$into" --compress zstd:5 --json)
received1=$top/$into/$first-ro
received2=$top/$into/$version-ro
"$k1/bin/seedctl" replicate "${args[@]}" --source "$k1" --full --dry-run > "$run/full-plan.json"
test ! -e "$top/.seedctl"
test ! -e "$received1"
"$k1/bin/seedctl" replicate "${args[@]}" --source "$k1" --full > "$run/full.json"
# The received tool is already usable on the host; use it for its successor.
"$received1/bin/seedctl" replicate "${args[@]}" --source "$k2" --parent "$k1" \
    --received-parent "$received1" > "$run/delta.json"
for receipt in "$run/full.json" "$run/delta.json"; do
    cmp "$receipt" "$(jq -r .receiptPath "$receipt")"
    jq -e '. as $r | .transport.protocol == 2 and .transport.encoding == "plain" and
        .transport.bytes > 0 and .received.readOnly and .plan.source.fs.uuid != .received.fs.uuid and
        .received.receivedUuid == .plan.source.sendUuid and
        .received.sendTransid == .transport.streamIdentity.transid and
        (.plan.mode == "full" or (.transport.streamIdentity.parent.uuid == .plan.parent.sendUuid and
            .transport.streamIdentity.parent.transid == .plan.receivedParent.sendTransid))' "$receipt" >/dev/null
done
if "$received1/bin/seedctl" replicate "${args[@]}" --source "$k1" --full > "$run/collision.log" 2>&1; then
    echo 'receive unexpectedly replaced an existing toolkit' >&2; exit 1
fi
grep -F 'receive destination already exists' "$run/collision.log"
diff -qr -- "$k1" "$received1"
diff -qr -- "$k2" "$received2"
du -sb -- "$k1" "$k2" "$received1" "$received2" > "$run/apparent.tsv"
stat --format='%s %n' -- "$k1/runtime/bin/node" >> "$run/apparent.tsv"
btrfs filesystem du --raw -s "$k1" "$k2" "$received1" "$received2" > "$run/extents.txt"

# Close the writable receiver mount and use the image as a standalone input.
umount -- "$top"
mounted=false
owns_loop
losetup -d "$loop"
loop=
attach --read-only
mount_top ro
guest | tee "$run/guest.log"
