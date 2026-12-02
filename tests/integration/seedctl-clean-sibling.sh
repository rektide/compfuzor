#!/bin/bash
# An explicit test on a sealed run, not a build or publication stage.
set -euo pipefail
umask 077
export LC_ALL=C
[[ $# == 5 ]] || { echo 'usage: seedctl-clean-sibling.sh RUN SCRATCH_PARENT InRelease Packages.xz KERNEL.deb' >&2; exit 2; }
[[ $EUID == 0 ]]
if [[ $(readlink /proc/self/ns/mnt) == "$(readlink /proc/1/ns/mnt)" ]]; then
    exec unshare --mount --propagation private bash "$0" "$@"
fi
[[ $(findmnt -n -o PROPAGATION --mountpoint /) == private ]]
run=$(realpath -e -- "$1")
store=$(realpath -e -- "$2")
[[ $run =~ /mkosi-git/var/builds/run\.[[:alnum:]]+$ && $store != "$run" && $store != "$run/"* ]]
root=$run/src/mkosi-git/var/output/mkosi-desktop-tree
repo=$run/tree
node=$run/host-node/bin/node
checks=$repo/tests/integration/seedctl-clean-sibling.py
[[ $(findmnt -n -o FSTYPE -T "$store") == btrfs ]]
fs=$(findmnt -n -o UUID -T "$store")
[[ -n $fs && $(findmnt -n -o UUID -T "$root") == "$fs" ]]

mapfile -t details < <(python3 - "$run" <<'PY'
from datetime import datetime, timedelta
import json, re, sys
from pathlib import Path
receipt = json.loads((Path(sys.argv[1]) / 'evidence/senders.json').read_text())
v, k = receipt['g1'], receipt['k1']
if (receipt['schema'], receipt['step']) != (1, 'senders') or not re.fullmatch(r'[0-9]{8}-[0-9]{4}', v) or not re.fullmatch(r'[0-9][0-9A-Za-z.+-]*\+deb14-amd64', k):
    sys.exit('expected a sealed Forky generation')
next_minute = (datetime.strptime(v, '%Y%m%d-%H%M') + timedelta(minutes=1)).strftime('%Y%m%d-%H%M')
print(v, k, next_minute, sep='\n')
PY
)
[[ ${#details[@]} == 3 ]]
v1=${details[0]} k1=${details[1]} v2=${details[2]}
g1=$run/sender/$v1-ro
[[ ! -L $g1 && $(btrfs property get -ts "$g1" ro) == ro=true ]]
uuid() { btrfs subvolume show "$1" | awk '$1 == "UUID:" { print $2 }'; }
parent() { btrfs subvolume show "$1" | awk '$1 == "Parent" && $2 == "UUID:" { print $3 }'; }
root_uuid=$(uuid "$root")
[[ $root_uuid =~ ^[0-9a-f-]{36}$ && $(parent "$g1") == "$root_uuid" ]]
[[ -z $(btrfs subvolume list -o "$root") ]]
(cd -- "$root"; sha256sum --check --status "$run/evidence/modules-$k1.sha256")
inspect_boot() {
    "$node" --input-type=module - "$repo" "$1" "$2" <<'JS'
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const [repo, root, version] = process.argv.slice(2);
const {inspectGeneration, manifest} = await import(pathToFileURL(join(repo, 'files/seedctl/boot.ts')));
const bundle = await inspectGeneration(root, version, 'amd64');
console.log(JSON.stringify(manifest(bundle), null, 2));
JS
}
boot=$(inspect_boot "$root" "$v1")
cmp -- "$run/evidence/g1.boot-manifest.json" - <<< "$boot"
boot=$(inspect_boot "$g1" "$v1")
cmp -- "$run/evidence/g1.boot-manifest.json" - <<< "$boot"

scratch=$(mktemp -d "$store/seedctl-clean-sibling.XXXXXX")
echo "seedctl-clean-sibling: evidence under $scratch" >&2
export TMPDIR=$scratch
for path in "$3" "$4" "$5"; do [[ -f $path && ! -L $path ]]; done
cp -- "$3" "$scratch/InRelease"
cp -- "$4" "$scratch/Packages.xz"
cp -- "$5" "$scratch/kernel.deb"
python3 "$checks" kernel "$scratch/InRelease" "$scratch/Packages.xz" "$scratch/kernel.deb" > "$scratch/kernel.tsv"
IFS=$'\t' read -r package arch _ < "$scratch/kernel.tsv"
k2=${package#linux-image-}
[[ $k2 != "$k1" && $arch == amd64 ]]

g2=$scratch/$v2-ro
btrfs subvolume snapshot "$root" "$g2"
[[ $(parent "$g2") == "$root_uuid" ]]
# Capture the copied entry before the second kernel's postinst can add entries.
shopt -s nullglob
entries=("$g2"/boot/loader/entries/*.conf)
[[ ${#entries[@]} == 1 ]]
mapfile -t initrds < <(awk '$1 == "initrd" {print $2}' "${entries[0]}")
[[ ${#initrds[@]} -ge 2 && ${initrds[-1]} == */kernel-modules.initrd ]]
test ! -e "$g2/var/tmp/seedctl-test-kernel.deb" && test ! -L "$g2/var/tmp/seedctl-test-kernel.deb"
install -m 0644 -- "$scratch/kernel.deb" "$g2/var/tmp/seedctl-test-kernel.deb"
unshare --net env TMPDIR=/var/lib/dpkg DEBIAN_FRONTEND=noninteractive INITRD=No chroot "$g2" dpkg --install /var/tmp/seedctl-test-kernel.deb
rm -- "$g2/var/tmp/seedctl-test-kernel.deb"

# Reuse G1's generic initrds; replace only the selected kernel/module layer.
overlay=$scratch/modules
mkdir -p -- "$overlay/usr/lib/modules"
cp -a --reflink=auto "$g2/usr/lib/modules/$k2" "$overlay/usr/lib/modules/"
for path in build source vmlinuz System.map config; do rm -f -- "$overlay/usr/lib/modules/$k2/$path"; done
g2overlay=/seedctl-kernel-modules-$k2.initrd
(cd -- "$overlay"; find usr -print0 | sort -z | cpio --quiet --null -o -H newc | zstd -q -3) > "$g2/boot$g2overlay"
for entry in "$g2"/boot/loader/entries/*.conf; do rm -- "$entry"; done
{
    printf 'title Debian desktop seed\nversion %s\narchitecture x64\nlinux /vmlinuz-%s\n' "$k2" "$k2"
    for initrd in "${initrds[@]:0:${#initrds[@]}-1}"; do printf 'initrd %s\n' "$initrd"; done
    printf 'initrd %s\n' "$g2overlay"
} > "$g2/boot/loader/entries/debian-$k2.conf"
inspect_boot "$g2" "$v2" > "$scratch/g2.boot-manifest.json"
btrfs property set -ts "$g2" ro true
[[ $(btrfs property get -ts "$g2" ro) == ro=true ]]
for initrd in "${initrds[@]:0:${#initrds[@]}-1}" "$g2overlay"; do
    lsinitramfs "$g2/boot$initrd" > "$scratch/${initrd##*/}.contents.txt"
done
awk -v k="/modules/$k2/" 'index($0,k) && /\/btrfs\.ko([.].*)?$/{fs=1} index($0,k) && /\/nvme\.ko([.].*)?$/{disk=1} END{exit !(fs && disk)}' \
    "$scratch/${g2overlay##*/}.contents.txt"
grep -q 'systemd-gpt-auto-generator$' "$scratch/"*.contents.txt
cmp -- "$g1/boot/vmlinuz-$k1" "$g2/boot/vmlinuz-$k1"
python3 - "$run/evidence/g1.boot-manifest.json" "$scratch/g2.boot-manifest.json" <<'PY'
import json, sys
from pathlib import Path
left, right = (json.loads(Path(p).read_text()) for p in sys.argv[1:])
def loaders(bundle):
    return {f['path']: f['sha256'] for f in bundle['artifacts'] if f['path'].lower().endswith('.efi')}
if not loaders(left) or loaders(left) != loaders(right):
    sys.exit('the two generations do not share the same EFI loaders')
PY
(cd -- "$g2"; sha256sum --check --status "$run/evidence/modules-$k1.sha256")
[[ -f $g2/usr/lib/modules/$k2/modules.dep ]]
(cd -- "$g2"; find "usr/lib/modules/$k2" -type f -print0 | sort -z | xargs -0 sha256sum) > "$scratch/modules-$k2.sha256"
dpkg-query --admindir="$g2/var/lib/dpkg" -W -f='${db:Status-Abbrev}\t${Package}\t${Architecture}\t${Version}\n' \
    | awk -F '\t' '$1 ~ /^ii/ {print $2 "\t" $3 "\t" $4}' | sort > "$scratch/g2.packages.tsv"
python3 "$checks" compare "$scratch" "$repo" "$g2" "$run/evidence/g1-ro.packages.tsv"

# The test creates and owns one sparse receiver. Never attach a caller's raw file.
image=$scratch/receive.raw receive=$scratch/receive-top
truncate -s 24G "$image"
mkfs.btrfs --nodiscard -q "$image"
mkdir "$receive"
loop=$(losetup --find --show --nooverlap "$image")
cleanup() {
    [[ $(losetup -l -n --raw -O BACK-FILE "$loop") == "$image" ]] || return 1
    if mountpoint -q "$receive"; then
        [[ $(findmnt -n -o SOURCE --mountpoint "$receive") == "$loop" ]] || return 1
        umount -- "$receive" || return
    fi
    losetup --detach "$loop"
}
trap 'cleanup || exit 1' EXIT
udevadm settle
mount -t btrfs -o subvolid=5,compress=zstd:5,noatime -- "$loop" "$receive"
family=image/desktop/amd64
mkdir -p -- "$receive/$family"
seed() { "$node" "$repo/files/seedctl/cli.ts" "$@"; }
seed replicate --source "$g1" --top "$receive" --into "$family" --full --json > "$scratch/full-receive.json"
seed replicate --source "$g2" --top "$receive" --into "$family" --parent "$g1" \
    --received-parent "$receive/$family/$v1-ro" --json > "$scratch/incremental-receive.json"
python3 "$checks" receive "$scratch/full-receive.json" "$scratch/incremental-receive.json"
(cd -- "$receive/$family/$v2-ro"; sha256sum --check --status "$run/evidence/modules-$k1.sha256" "$scratch/modules-$k2.sha256")
trap - EXIT
cleanup
printf '%s\n' "$scratch"
