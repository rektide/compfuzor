#!/bin/bash
# Turn this run's real mkosi desktop-tree into two installable seed generations,
# and make and prove a golden image as separate, optional steps:
#   senders  every run: the read-only g1-ro and g2-ro, both boot bundles, the
#            receive receipts and the package, module and boot evidence
#   image    the golden A.raw: systemd-repart and seedctl provision from g1-ro
#   verify   the VM boot gate: a cold copy of A.raw under OVMF when there is
#            one, else a throwaway image made the same way, booted and discarded
# Each step runs again safely: complete, it does nothing; interrupted, it
# removes its own partial products and makes them again whole.
# Only the newly created, sparse run-local files are attached as devices.
set -euo pipefail
umask 077
step=${1:?senders|image|verify}
w=$(realpath -- "${2:?absolute seed-clean run directory}")
repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P)
case "$w" in */mkosi-git/var/builds/run.*) ;; *) exit 2 ;; esac
[[ $w =~ /run\.[[:alnum:]]+$ && $(findmnt -n -o FSTYPE -T "$w") == btrfs ]]
[[ $EUID == 0 ]]
if [[ $(readlink /proc/self/ns/mnt) == "$(readlink /proc/1/ns/mnt)" ]]; then
    exec unshare --mount --propagation private bash "$0" "$step" "$w"
fi
export TMPDIR=$w/tmp LC_ALL=C
[[ -f $w/inputs/resolved.txt ]] || { echo "seed-clean: no inputs/resolved.txt in $w: run prepare first" >&2; exit 2; }
# Every input was resolved at prepare time; the run's record says which were pinned.
. "$w/inputs/resolved.txt"
evidence=$w/evidence
node=$w/host-node/bin/node
family=image/desktop/amd64
g1=$w/sender/$v1-ro
g2=$w/sender/$v2-ro
seed() { "$node" "$repo/files/seedctl/cli.ts" "$@"; }
complete() { [[ -f $evidence/$1.json ]]; }
need() { complete "$1" || { echo "seed-clean: $step needs the $1 step first" >&2; exit 2; }; }
at() { date -u +%Y-%m-%dT%H:%M:%SZ; }

declare -a loops=() images=() mounts=()
# Release what this step attached. Each device is detached only while it is
# still backed by the file it was attached for.
teardown() {
    local i failed=0
    for ((i=${#mounts[@]}-1;i>=0;i--)); do umount -- "${mounts[i]}" || failed=1; unset "mounts[i]"; done
    for ((i=${#loops[@]}-1;i>=0;i--)); do
        if [[ $(losetup -l -n --raw -O BACK-FILE "${loops[i]}") == "${images[i]}" ]]; then
            losetup --detach "${loops[i]}" || failed=1
        else
            failed=1
        fi
        unset "loops[i]" "images[i]"
    done
    return "$failed"
}
trap 'teardown || exit 1' EXIT
mnt() { mkdir -- "$3"; mount -o "$1" -- "$2" "$3"; mounts+=("$3"); }
attach() {
    local image=$1
    shift
    [[ -f $image && ! -L $image && $(stat -c %h "$image") == 1 ]]
    loop=$(losetup --find --show --nooverlap "$@" "$image")
    loops+=("$loop"); images+=("$image")
    udevadm settle
}
# A step that was killed can leave its loop attached. The file is this run's
# own: it is released when nothing mounts the device, and the step refuses
# rather than pull a device from under a mount.
release() {
    local image=$1 loop
    [[ -e $image ]] || return 0
    for loop in $(losetup -j "$image" -n -O NAME); do
        if [[ -n $(lsblk -nro MOUNTPOINTS "$loop" | sed '/^$/d') ]]; then
            echo "seed-clean: $loop, backed by $image, is mounted: unmount it first" >&2; exit 1
        fi
        losetup --detach "$loop"
    done
}

# Make a bootable disk from g1-ro and bundle-g1: systemd-repart applies the
# fixed seed layout definitions to a new regular sparse file, and seedctl
# provisions G1 into it. $1 is the image, $2 the directory for its definitions
# and mounts, $3 the directory for its receipts, $4 the repart seed. The
# 32-GiB logical size leaves room for the full desktop and later updates. The
# devices this attaches stay in the step's arrays for its teardown.
make_image() {
    local image=$1 work=$2 out=$3 seed_value=$4 defs=$2/seed-definitions
    mkdir -- "$defs"
    cp -- "$repo/files/repart/defs/universal.d/00-grub.conf" "$repo/files/repart/defs/seed.d/"*.conf "$defs/"
    sed 's/@SWAP@/6G/g' "$repo/files/repart/defs/universal.d/20-swap.conf" > "$defs/20-swap.conf"
    : > "$image"
    truncate -s 32G "$image"
    systemd-repart --offline=yes --empty=force --dry-run=no --seed="$seed_value" --architecture=x86-64 --definitions="$defs" --json=short "$image" \
        > "$out/A.layout.json"
    attach "$image" --partscan
    local disk=$loop top=$work/A-top esp=$work/A-esp
    mnt subvolid=5,compress=zstd:3,noatime "${disk}p4" "$top"
    mnt umask=0077 "${disk}p2" "$esp"
    local common=(--disk "$disk" --top "$top" --esp "$esp")
    # Plan and provision name the same source, boot payload and machine seed.
    local args=("${common[@]}" --source "$g1" --boot "$w/bundle-g1" --entry "$entry1" --machine-seed "$w/inputs/machine-seed.tar" \
        --generation "${v1%-*}" --flavor desktop --tag "${v1#*-}")
    seed plan "${args[@]}" --json > "$out/A.plan.json"
    seed provision "${args[@]}" --confirm "$(lsblk -dn -o PTUUID "$disk")" --json > "$out/A.provision.json"
    seed status "${common[@]}" --json > "$out/A.status.json"
    cp -- "$top/.seedctl/pair/current.json" "$out/A.pair.json"
    btrfs subvolume show "$top/$family/$v1-ro" > "$out/A-retained-g1-ro.txt"
    lsblk -Jpo NAME,TYPE,FSTYPE,UUID,PARTUUID,PARTTYPE,PTUUID "$disk" > "$out/A.partitions.json"
    sync -f "$top"
    sync -f "$esp"
}

if complete senders; then
    # What the senders made; each value was checked when it was recorded.
    eval "$(python3 - "$evidence/senders.json" <<'PY'
import json, sys
for key, value in json.load(open(sys.argv[1])).items():
    if key in ("k1", "k2", "entry1", "entry2"):
        print(f"{key}={value}")
PY
)"
fi

case "$step" in
    senders)
    if complete senders; then
        echo "seed-clean: the senders of $w are made; remove evidence/senders.json to make them again"; exit 0
    fi
    # An interrupted attempt left partial products. They are this step's own,
    # and are made again whole: nothing downstream reads them before the receipt.
    [[ ! -d $g2 ]] || btrfs subvolume delete -- "$g2" >/dev/null
    [[ ! -d $g1 ]] || btrfs subvolume delete -- "$g1" >/dev/null
    release "$w/receive.raw"
    rm -f -- "$w/receive.raw"
    rm -rf -- "$w/bundle-g1" "$w/bundle-g2"
    [[ ! -d $w/receive-top ]] || rmdir -- "$w/receive-top"
    mkdir -p -- "$w/sender" "$w/evidence"
    root=$w/src/mkosi-git/var/output/mkosi-desktop-tree
    # The second kernel's version, path and digest were read from the signed index at prepare time.
    read -r k2 k2_version g2path g2sha < "$w/inputs/g2.txt"
    [[ $k2 =~ ^linux-image-[0-9][0-9A-Za-z.+-]*\+deb13-amd64$ ]]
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
    # Debian's skeleton includes empty FHS directories and the conventional
    # man -> share/man link below /usr/local. Drop only that exact generated
    # link and empty descendants; refuse any actual shadowed content.
    if [[ -L $root/usr/local/man && $(readlink -- "$root/usr/local/man") == share/man ]]; then
        unlink -- "$root/usr/local/man"
    fi
    for tree in opt srv var/local etc/opt usr/local home var/lib/systemd/home; do
        [[ ! -d $root/$tree || -L $root/$tree ]] || find "$root/$tree" -mindepth 1 -type d -empty -delete
    done
    "$node" --input-type=module - "$repo" "$root" <<'JS'
import {pathToFileURL} from 'node:url';
const [repo, root] = process.argv.slice(2);
const {validateImage} = await import(pathToFileURL(`${repo}/files/seedctl/seed-profile.ts`));
await validateImage(root);
JS
    mkdir -- "$w/bundle-g1" "$w/bundle-g2"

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
    unshare --net env TMPDIR=/var/lib/dpkg DEBIAN_FRONTEND=noninteractive INITRD=No chroot "$g2" dpkg --install /var/tmp/g2.deb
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
        case "$dir" in "$g1") name=g1-ro ;; "$g2") name=g2-ro ;; esac
        test "$(btrfs property get -ts "$dir" ro)" = ro=true
        btrfs subvolume show "$dir" > "$evidence/$name.txt"
        dpkg-query --admindir="$dir/var/lib/dpkg" -W -f='${db:Status-Abbrev}\t${Package}\t${Architecture}\t${Version}\n' \
            | awk -F '\t' '$1 ~ /^ii/ {print $2 "\t" $3 "\t" $4}' | sort > "$evidence/$name.packages.tsv"
    done
    parent=$(sed -nE 's/^[[:space:]]*Parent UUID:[[:space:]]*//p' "$evidence/g1-ro.txt")
    test "$parent" = "$(sed -nE 's/^[[:space:]]*Parent UUID:[[:space:]]*//p' "$evidence/g2-ro.txt")"

    for row in "g1 $k1" "g2 $k2"; do
        read -r gen kernel <<< "$row"
        bundle=$w/bundle-$gen
        dir=${!gen}
        "$node" --input-type=module - "$repo" "$dir" "$bundle" "debian-$kernel.conf" <<'JS' > "$evidence/$gen.boot-manifest.json"
import {pathToFileURL} from 'node:url';
const [repo, root, bundle, entry] = process.argv.slice(2);
const {inspectBundle, manifest} = await import(pathToFileURL(`${repo}/files/seedctl/boot.ts`));
console.log(JSON.stringify(manifest(await inspectBundle(root, bundle, entry, 'amd64')), null, 2));
JS
        for input in "${initrds[@]}"; do
            part=${input##*/}
            lsinitramfs "$bundle/debian/$kernel/$part" > "$evidence/$gen.$part.contents.txt"
        done
        awk -v k="/modules/$kernel/" 'index($0,k) && /\/btrfs\.ko([.].*)?$/{fs=1} index($0,k) && /\/nvme\.ko([.].*)?$/{disk=1} END{exit !(fs && disk)}' \
            "$evidence/$gen.kernel-modules.initrd.contents.txt"
        grep -q 'systemd-gpt-auto-generator$' "$evidence/$gen."*.contents.txt
    done
    "$node" --input-type=module - "$repo" "$g2" "$w/bundle-g1" "$entry1" <<'JS' > "$evidence/g2-old-boot-manifest.json"
import {pathToFileURL} from 'node:url';
const [repo, root, bundle, entry] = process.argv.slice(2);
const {inspectBundle, manifest} = await import(pathToFileURL(`${repo}/files/seedctl/boot.ts`));
console.log(JSON.stringify(manifest(await inspectBundle(root, bundle, entry, 'amd64')), null, 2));
JS
    cmp -- "$evidence/g1.boot-manifest.json" "$evidence/g2-old-boot-manifest.json"
    for kernel in "$k1" "$k2"; do
        test -f "$g2/usr/lib/modules/$kernel/modules.dep"
        (cd -- "$g2"; find "usr/lib/modules/$kernel" -type f -print0 | sort -z | xargs -0 sha256sum) \
            > "$evidence/modules-$kernel.sha256"
    done
    (cd -- "$g1"; sha256sum --check "$evidence/modules-$k1.sha256") > "$evidence/g1-modules-check.log"
    (cd -- "$g2"; sha256sum --check "$evidence/modules-$k2.sha256") > "$evidence/g2-modules-check.log"

    set -o noclobber
    : > "$w/receive.raw"
    truncate -s 24G "$w/receive.raw"
    mkfs.btrfs --nodiscard -q "$w/receive.raw"
    attach "$w/receive.raw"
    receive=$w/receive-top
    mnt subvolid=5,compress=zstd:3,noatime "$loop" "$receive"
    mkdir -p -- "$receive/$family"
    seed replicate --source "$g1" --top "$receive" --into "$family" --full --json > "$evidence/full-receive.json"
    seed replicate --source "$g2" --top "$receive" --into "$family" --parent "$g1" \
        --received-parent "$receive/$family/$v1-ro" --json > "$evidence/incremental-receive.json"
    btrfs subvolume show "$receive/$family/$v2-ro" > "$evidence/received-g2-ro.txt"
    (cd -- "$receive/$family/$v2-ro"; sha256sum --check "$evidence/modules-$k1.sha256" "$evidence/modules-$k2.sha256") \
        > "$evidence/received-g2-modules-check.log"
    teardown
    # The receipt is written last, with nothing attached: it is what the other steps require.
    printf '{"schema":1,"step":"senders","completedAt":"%s","k1":"%s","k2":"%s","entry1":"%s","entry2":"%s","parentUuid":"%s","g1":"%s","g2":"%s"}\n' \
        "$(at)" "$k1" "$k2" "$entry1" "$entry2" "$parent" "$v1" "$v2" > "$evidence/senders.json"
    ;;
    image)
    need senders
    if complete image; then
        echo "seed-clean: $w/A.raw is made; remove it and evidence/image.json to make it again"; exit 0
    fi
    # A fresh seed for each run. Without one, repart takes this host's machine ID
    # as the seed, so every golden image built here shares its GPT disk id, its
    # partition ids and its file system UUIDs, and two cannot be attached at
    # once. The seed is drawn and recorded before it is used, and a second
    # attempt after a failure keeps it.
    if [[ ! -s $w/inputs/repart-seed ]]; then
        printf '%s\n' "$(cat /proc/sys/kernel/random/uuid)" > "$w/inputs/repart-seed"
    fi
    repart_seed=$(cat -- "$w/inputs/repart-seed")
    [[ $repart_seed =~ ^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$ ]]
    release "$w/A.raw"
    rm -f -- "$w/A.raw" "$evidence/"A.*.json "$evidence/A-retained-g1-ro.txt"
    rm -rf -- "$w/seed-definitions"
    [[ ! -d $w/A-top ]] || rmdir -- "$w/A-top"
    [[ ! -d $w/A-esp ]] || rmdir -- "$w/A-esp"
    make_image "$w/A.raw" "$w" "$evidence" "$repart_seed"
    teardown
    python3 - "$w" "$evidence/image.json" "$repart_seed" <<'PY'
import datetime, json, sys
from pathlib import Path
w, out, seed = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3]
pair = json.loads((w / "evidence/A.pair.json").read_text())["intent"]
gpt, = {d["ptuuid"] for d in json.loads((w / "evidence/A.partitions.json").read_text())["blockdevices"]}
assert gpt == pair["target"]["diskUuid"], (gpt, pair["target"])
out.write_text(json.dumps({"schema": 1, "step": "image", "completedAt": datetime.datetime.now(datetime.UTC).isoformat(timespec="seconds"),
                           "repartSeed": seed, "diskUuid": gpt, "rootId": pair["slot"]["id"], "rootUuid": pair["slot"]["uuid"],
                           "slot": pair["slotPath"], "kernel": pair["boot"]["kernel"], "entry": pair["boot"]["id"],
                           "bytes": (w / "A.raw").stat().st_size}, indent=2, sort_keys=True) + "\n")
PY
    ;;
    verify)
    need senders
    # The harness refuses root and copies its input itself: it gets a cold
    # reflink copy it can read, in a directory of its own.
    user=${SUDO_USER:?verify runs through sudo -n, from the ordinary account that owns the run}
    work=$w/verify/$(date -u +%Y%m%dT%H%M%SZ).$$
    mkdir -p -- "$w/verify"
    chown "$user" "$w/verify"; chmod 0700 "$w/verify"
    mkdir -- "$work"
    chown "$user" "$work"; chmod 0700 "$work"
    if complete image; then
        [[ -z $(losetup -j "$w/A.raw" -n -O NAME) ]] || { echo "seed-clean: A.raw is attached to a loop; detach it first" >&2; exit 1; }
        cp --reflink=auto -- "$w/A.raw" "$work/cold.raw"
        subject=A.raw
        source=$evidence
    else
        # No golden image: the gate makes a throwaway from the same sender and
        # bundle, with a seed of its own, and discards it after the boot.
        repart_seed=$(cat /proc/sys/kernel/random/uuid)
        printf '%s\n' "$repart_seed" > "$work/repart-seed"
        mkdir -- "$work/image" "$work/image/evidence"
        make_image "$work/throwaway.raw" "$work/image" "$work/image/evidence" "$repart_seed"
        teardown
        cp --reflink=auto -- "$work/throwaway.raw" "$work/cold.raw"
        subject=throwaway
        source=$work/image/evidence
    fi
    chown "$user" "$work/cold.raw"
    # What the guest must report: the pair recorded when the image was made.
    python3 - "$source" "$work/expect-a.json" <<'PY'
import json, sys
from pathlib import Path
source, out = Path(sys.argv[1]), Path(sys.argv[2])
pair = json.loads((source / "A.pair.json").read_text())["intent"]
out.write_text(json.dumps({"diskGpt": pair["target"]["diskUuid"], "rootId": pair["slot"]["id"],
                           "rootUuid": pair["slot"]["uuid"], "slot": pair["slotPath"], "kernel": pair["boot"]["kernel"],
                           "entry": pair["boot"]["id"], "selection": "first", "fsUuid": pair["target"]["root"]["uuid"],
                           "espPartUuid": pair["target"]["esp"]["partuuid"]}, indent=2) + "\n")
PY
    chown "$user" "$work/expect-a.json"
    echo "seed-clean: booting a copy of $subject under OVMF; the proof directory is under $work" >&2
    if ! sudo -n -u "$user" -- env PATH=/usr/sbin:/usr/bin:/sbin:/bin \
            HOME="$(getent passwd "$user" | cut -d: -f6)" \
            python3 "$repo/tests/integration/seedctl-guest-proof.py" probe --evidence clean-build --work-dir "$work" \
                --b "$work/cold.raw" --b-serial SEED-PROOF-A --label a-g1 --expect "$work/expect-a.json" \
            > "$work/run.out" 2> "$work/run.err"; then
        echo "seed-clean: the boot gate refused; everything is left under $work: $(tail -n 1 "$work/run.err")" >&2
        exit 1
    fi
    python3 - "$work" "$subject" "$w/A.raw" "$evidence/verify.json" <<'PY'
import datetime, json, sys
from pathlib import Path
work, subject, golden, out = Path(sys.argv[1]), sys.argv[2], sys.argv[3], Path(sys.argv[4])
proof = Path((work / "run.out").read_text().strip().splitlines()[-1])
verdict = json.loads((proof / "verdict.json").read_text())
record = {"schema": 1, "step": "verify", "subject": subject, "result": verdict["result"], "boot": verdict["boot"],
          "run": verdict["run"], "observed": verdict["observed"], "proofDirectory": str(proof),
          "at": datetime.datetime.now(datetime.UTC).isoformat(timespec="seconds")}
if subject == "A.raw":  # bound to the exact image that was booted
    status = Path(golden).stat()
    record["image"] = {"path": golden, "bytes": status.st_size, "mtimeNs": status.st_mtime_ns}
else:
    record["repartSeed"] = (work / "repart-seed").read_text().strip()
# The copies were the gate's means, not its evidence: the verdict and logs stay.
for discarded in (work / "cold.raw", proof / "B.raw", work / "throwaway.raw"):
    discarded.unlink(missing_ok=True)
record["discarded"] = ["cold.raw", "B.raw"] + (["throwaway.raw"] if subject != "A.raw" else [])
out.write_text(json.dumps(record, indent=2, sort_keys=True) + "\n")
print(f"seed-clean: PASS, {subject} booted {verdict['observed']['slot']} on {verdict['observed']['kernel']}; {out}")
PY
    ;;
*) exit 2 ;;
esac
