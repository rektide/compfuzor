#!/bin/bash
# Turn this run's real mkosi desktop-tree into two installable seed generations.
# Only the newly created, sparse A.raw/receive.raw are attached as devices.
set -euo pipefail
umask 077
w=$(realpath -- "${1:?absolute seed-clean run directory}")
repo=$(cd -- "$(dirname -- "$0")/../.." && pwd -P)
case "$w" in */mkosi-git/var/builds/run.*) ;; *) exit 2 ;; esac
[[ $w =~ /run\.[[:alnum:]]+$ && $(findmnt -n -o FSTYPE -T "$w") == btrfs ]]
[[ $EUID == 0 ]]
if [[ $(readlink /proc/self/ns/mnt) == "$(readlink /proc/1/ns/mnt)" ]]; then
    exec unshare --mount --propagation private bash "$0" "$w"
fi
export TMPDIR=$w/tmp LC_ALL=C
# Every input was resolved at prepare time; the run's record says which were pinned.
. "$w/inputs/resolved.txt"
node_version=$node
node=$w/host-node/bin/node
root=$w/src/mkosi-git/var/output/mkosi-desktop-tree
seed() { "$node" "$repo/files/seedctl/cli.ts" "$@"; }
# The second kernel's version, path and digest were read from the signed index at prepare time.
read -r k2 k2_version g2path g2sha < "$w/inputs/g2.txt"
k2=${k2#linux-image-}
g2deb=$w/inputs/${g2path##*/}
entry2=debian-$k2.conf
printf '%s  %s\n' "$g2sha" "$g2deb" | sha256sum --check
# G1's kernel is whatever this tree built: read it from its own Type-1 entry.
mapfile -t input_entries < <(printf '%s\n' "$root"/boot/loader/entries/*+deb14-amd64.conf)
test "${#input_entries[@]}" -eq 1
in=${input_entries[0]}
linux=$(awk '$1=="linux"{print $2}' "$in")
mapfile -t initrds < <(awk '$1=="initrd"{print $2}' "$in")
[[ ${#initrds[@]} -ge 2 && ${initrds[-1]} == */kernel-modules.initrd ]]
k1=$(awk '$1=="version"{print $2}' "$in")
[[ $k1 =~ ^[0-9][0-9A-Za-z.+-]*\+deb14-amd64$ ]]
entry1=debian-$k1.conf
test -f "$root/usr/lib/modules/$k1/modules.dep"
test -d "$root/var/lib/dpkg"
test -z "$(btrfs subvolume list -o "$root")"
# Match root-owned install metadata under the toolkit before either snapshot.
runtime=$root/opt/compfuzor-toolkit/mise/installs/node/$node_version
test -f "$runtime/bin/node"
cmp -- "$runtime/bin/node" "$node"
chown -hR 0:0 -- "$runtime"
mkdir -- "$w/sender" "$w/bundle-g1" "$w/bundle-g2" "$w/evidence"
g1=$w/sender/g1-ro
g2=$w/sender/g2-ro

# Read the native mkosi Type-1 entry. Preserve initrd order. G2 incorporates
# the same generic userspace/microcode, but its module overlay is rebuilt
# from the installed G2 package; no build-host /boot/modules are consulted.
for generation in g1 g2; do
    case "$generation" in g1) kernel=$k1 ;; g2) kernel=$k2 ;; esac
    b=$w/bundle-$generation
    d=$b/debian/$kernel
    mkdir -p -- "$d" "$b/loader/entries"
    {
        printf 'title Debian desktop seed %s\nversion %s\narchitecture x64\nsort-key debian\n' "$generation" "$kernel"
        printf 'linux /debian/%s/linux\n' "$kernel"
        for initrd in "${initrds[@]}"; do
            name=${initrd##*/}
            printf 'initrd /debian/%s/%s\n' "$kernel" "$name"
            if [[ $generation == g1 || $name != kernel-modules.initrd ]]; then
                install -m 0644 -- "$root/boot$initrd" "$d/$name"
            fi
        done
    } > "$b/loader/entries/debian-$kernel.conf"
done
install -m 0644 -- "$root/boot$linux" "$w/bundle-g1/debian/$k1/linux"

# Conventional root never uses the cross-disk image's mount UUIDs. Its
# immutable package tree is shared between sibling snapshots.
btrfs subvolume snapshot -r "$root" "$g1"
btrfs subvolume snapshot "$root" "$g2"
install -m 0644 -- "$g2deb" "$g2/var/tmp/g2.deb"
unshare --net env TMPDIR=/tmp DEBIAN_FRONTEND=noninteractive INITRD=No chroot "$g2" dpkg --install /var/tmp/g2.deb
rm -- "$g2/var/tmp/g2.deb"
install -m 0644 -- "$g2/boot/vmlinuz-$k2" "$w/bundle-g2/debian/$k2/linux"

overlay=$(mktemp -d "$w/tmp/g2-modules.XXXXXX")
mkdir -p -- "$overlay/usr/lib/modules"
cp -a --reflink=auto "$g2/usr/lib/modules/$k2" "$overlay/usr/lib/modules/"
# Never include distribution /boot symlinks, header/source symlinks, or
# unrelated host data in the overlay. /lib is already a symlink in mkosi's cpio.
for path in build source vmlinuz System.map config; do
    if [[ -e $overlay/usr/lib/modules/$k2/$path || -L $overlay/usr/lib/modules/$k2/$path ]]; then
        rm -- "$overlay/usr/lib/modules/$k2/$path"
    fi
done
(cd -- "$overlay"; find usr -print0 | sort -z | cpio --quiet --null -o -H newc | zstd -q -3) \
    > "$w/bundle-g2/debian/$k2/kernel-modules.initrd"
btrfs property set -ts "$g2" ro true
sync -f "$w/sender"

for dir in "$g1" "$g2"; do
    name=${dir##*/}
    test "$(btrfs property get -ts "$dir" ro)" = ro=true
    btrfs subvolume show "$dir" > "$w/evidence/$name.txt"
    dpkg-query --admindir="$dir/var/lib/dpkg" -W -f='${db:Status-Abbrev}\t${Package}\t${Architecture}\t${Version}\n' \
        | awk -F '\t' '$1 ~ /^ii/ {print $2 "\t" $3 "\t" $4}' | sort > "$w/evidence/$name.packages.tsv"
done
test "$(sed -nE 's/^[[:space:]]*Parent UUID:[[:space:]]*//p' "$w/evidence/g1-ro.txt")" = \
    "$(sed -nE 's/^[[:space:]]*Parent UUID:[[:space:]]*//p' "$w/evidence/g2-ro.txt")"

for row in "g1 $k1" "g2 $k2"; do
    read -r gen kernel <<< "$row"
    bundle=$w/bundle-$gen
    dir=$w/sender/$gen-ro
    "$node" --input-type=module - "$repo" "$dir" "$bundle" "debian-$kernel.conf" <<'JS' > "$w/evidence/$gen.boot-manifest.json"
import {pathToFileURL} from 'node:url';
const [repo, root, bundle, entry] = process.argv.slice(2);
const {inspectBundle, manifest} = await import(pathToFileURL(`${repo}/files/seedctl/boot.ts`));
console.log(JSON.stringify(manifest(await inspectBundle(root, bundle, entry, 'amd64')), null, 2));
JS
    for input in "${initrds[@]}"; do
        part=${input##*/}
        lsinitramfs "$bundle/debian/$kernel/$part" > "$w/evidence/$gen.$part.contents.txt"
    done
    awk -v k="/modules/$kernel/" 'index($0,k) && /\/btrfs\.ko([.].*)?$/{fs=1} index($0,k) && /\/nvme\.ko([.].*)?$/{disk=1} END{exit !(fs && disk)}' \
        "$w/evidence/$gen.kernel-modules.initrd.contents.txt"
    grep -q 'systemd-gpt-auto-generator$' "$w/evidence/$gen."*.contents.txt
done
"$node" --input-type=module - "$repo" "$g2" "$w/bundle-g1" "$entry1" <<'JS' > "$w/evidence/g2-old-boot-manifest.json"
import {pathToFileURL} from 'node:url';
const [repo, root, bundle, entry] = process.argv.slice(2);
const {inspectBundle, manifest} = await import(pathToFileURL(`${repo}/files/seedctl/boot.ts`));
console.log(JSON.stringify(manifest(await inspectBundle(root, bundle, entry, 'amd64')), null, 2));
JS
cmp -- "$w/evidence/g1.boot-manifest.json" "$w/evidence/g2-old-boot-manifest.json"
for kernel in "$k1" "$k2"; do
    test -f "$g2/usr/lib/modules/$kernel/modules.dep"
    (cd -- "$g2"; find "usr/lib/modules/$kernel" -type f -print0 | sort -z | xargs -0 sha256sum) \
        > "$w/evidence/modules-$kernel.sha256"
done
(cd -- "$g1"; sha256sum --check "$w/evidence/modules-$k1.sha256") > "$w/evidence/g1-modules-check.log"
(cd -- "$g2"; sha256sum --check "$w/evidence/modules-$k2.sha256") > "$w/evidence/g2-modules-check.log"

declare -a loops=() images=() mounts=()
cleanup() {
    local rc=$? i failed=0
    for ((i=${#mounts[@]}-1;i>=0;i--)); do umount -- "${mounts[i]}" || failed=1; done
    for ((i=${#loops[@]}-1;i>=0;i--)); do
        if [[ $(losetup -l -n --raw -O BACK-FILE "${loops[i]}") == "${images[i]}" ]]; then
            losetup --detach "${loops[i]}" || failed=1
        else
            failed=1
        fi
    done
    exit "$((rc != 0 ? rc : failed))"
}
trap cleanup EXIT
mnt() { mkdir -- "$3"; mount -o "$1" -- "$2" "$3"; mounts+=("$3"); }
attach() {
    local image=$1
    shift
    [[ -f $image && ! -L $image && $(stat -c %h "$image") == 1 ]]
    loop=$(losetup --find --show --nooverlap "$@" "$image")
    loops+=("$loop"); images+=("$image")
    udevadm settle
}
set -o noclobber
: > "$w/receive.raw"
truncate -s 24G "$w/receive.raw"
mkfs.btrfs --nodiscard -q "$w/receive.raw"
attach "$w/receive.raw"
receive=$w/receive-top
mnt subvolid=5,compress=zstd:3,noatime "$loop" "$receive"
mkdir -- "$receive/replication"
seed replicate --source "$g1" --top "$receive" --into replication --full --json > "$w/evidence/full-receive.json"
seed replicate --source "$g2" --top "$receive" --into replication --parent "$g1" \
    --received-parent "$receive/replication/g1-ro" --json > "$w/evidence/incremental-receive.json"
btrfs subvolume show "$receive/replication/g2-ro" > "$w/evidence/received-g2-ro.txt"
(cd -- "$receive/replication/g2-ro"; sha256sum --check "$w/evidence/modules-$k1.sha256" "$w/evidence/modules-$k2.sha256") \
    > "$w/evidence/received-g2-modules-check.log"

# Fixed seed layout definitions, applied ONLY to a new regular sparse file.
# The 32-GiB logical size leaves room for the full desktop and later updates.
defs=$w/seed-definitions
mkdir -- "$defs"
cp -- "$repo/files/repart/defs/universal.d/00-grub.conf" "$repo/files/repart/defs/seed.d/"*.conf "$defs/"
sed 's/@SWAP@/6G/g' "$repo/files/repart/defs/universal.d/20-swap.conf" > "$defs/20-swap.conf"
: > "$w/A.raw"
truncate -s 32G "$w/A.raw"
# A fresh seed for each run. Without one, repart takes this host's machine ID
# as the seed, so every golden image built here shares its GPT disk id, its
# partition ids and its file system UUIDs, and two cannot be attached at
# once. The seed is recorded before it is used.
repart_seed=$(cat /proc/sys/kernel/random/uuid)
[[ $repart_seed =~ ^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$ ]]
printf '%s\n' "$repart_seed" > "$w/inputs/repart-seed"
systemd-repart --offline=yes --empty=force --dry-run=no --seed="$repart_seed" --architecture=x86-64 --definitions="$defs" --json=short "$w/A.raw" \
    > "$w/evidence/A.layout.json"
attach "$w/A.raw" --partscan
disk=$loop
top=$w/A-top esp=$w/A-esp
mnt subvolid=5,compress=zstd:3,noatime "${disk}p4" "$top"
mnt umask=0077 "${disk}p2" "$esp"
common=(--disk "$disk" --top "$top" --esp "$esp")
args=("${common[@]}" --source "$g1" --boot "$w/bundle-g1" --entry "$entry1" --generation "$date" --flavor desktop --tag clean)
seed plan "${args[@]}" --json > "$w/evidence/A.plan.json"
seed provision "${args[@]}" --confirm "$(lsblk -dn -o PTUUID "$disk")" --json > "$w/evidence/A.provision.json"
seed status "${common[@]}" --json > "$w/evidence/A.status.json"
cp -- "$top/.seedctl/pair/current.json" "$w/evidence/A.pair.json"
btrfs subvolume show "$top/replication/g1-ro" > "$w/evidence/A-retained-g1-ro.txt"
lsblk -Jpo NAME,TYPE,FSTYPE,UUID,PARTUUID,PARTTYPE,PTUUID "$disk" > "$w/evidence/A.partitions.json"
sync -f "$top"
sync -f "$esp"
