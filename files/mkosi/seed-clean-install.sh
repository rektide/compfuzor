#!/bin/bash
# Seal the existing mkosi desktop-tree as one seed generation,
# and make and prove a golden image as separate, optional steps:
#   senders  one read-only generation, with package, module and boot evidence
#   image    the golden A.raw: systemd-repart and seedctl provision from g1-ro
#   verify   the VM boot gate: a cold copy of A.raw under OVMF when there is
#            one, else a throwaway image made the same way, booted and discarded
# An interrupted seal never silently deletes a generation.
# Only the newly created, sparse run-local files are attached as devices.
set -euo pipefail
umask 077
step=${1:?senders|image|verify}
w=$(realpath -- "${2:?absolute seed-clean run directory}")
case "$w" in */mkosi-git/var/builds/run.*) ;; *) exit 2 ;; esac
repo=$w/tree
[[ $w =~ /run\.[[:alnum:]]+$ && $(findmnt -n -o FSTYPE -T "$w") == btrfs ]]
[[ $EUID == 0 ]]
[[ -f $repo/files/seedctl/cli.ts ]] || { echo 'seed-clean: missing seedctl in the run source tree; run prepare first' >&2; exit 2; }
if [[ $step != senders && $(readlink /proc/self/ns/mnt) == "$(readlink /proc/1/ns/mnt)" ]]; then
    exec unshare --mount --propagation private bash "$0" "$step" "$w"
fi
export TMPDIR=$w/tmp LC_ALL=C
[[ -f $w/inputs/resolved.txt ]] || { echo "seed-clean: no inputs/resolved.txt in $w: run prepare first" >&2; exit 2; }
# Every input was resolved and recorded at prepare time.
# shellcheck disable=SC1091
. "$w/inputs/resolved.txt"
evidence=$w/evidence
node=$w/host-node/bin/node
family=image/desktop/amd64
[[ ${v1:?missing primary version} =~ ^[0-9]{8}-([01][0-9]|2[0-3])[0-5][0-9]$ ]]
g1=$w/sender/$v1-ro
seed() { "$node" "$repo/files/seedctl/cli.ts" "$@"; }
complete() { [[ -f $evidence/$1.json ]]; }
need() { complete "$1" || { echo "seed-clean: $step needs the $1 step first" >&2; exit 2; }; }
at() { date -u +%Y-%m-%dT%H:%M:%SZ; }

inspect_boot() {
    "$node" --input-type=module - "$repo" "$1" "$v1" <<'JS'
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const [repo, root, version] = process.argv.slice(2);
const {inspectGeneration, manifest} = await import(pathToFileURL(join(repo, 'files/seedctl/boot.ts')));
console.log(JSON.stringify(manifest(await inspectGeneration(root, version, 'amd64')), null, 2));
JS
}

check_sender() {
    need senders
    [[ ! -L $g1 && ! -L $evidence/senders.json && $(btrfs property get -ts "$g1" ro) == ro=true ]]
    local boot
    boot=$(inspect_boot "$g1")
    cmp -- "$evidence/g1.boot-manifest.json" - <<< "$boot"
    python3 - "$evidence" "$v1" <<'PY'
import json, sys
from pathlib import Path
root, version = Path(sys.argv[1]), sys.argv[2]
receipt = json.loads((root / 'senders.json').read_text())
boot = json.loads((root / 'g1.boot-manifest.json').read_text())
if set(receipt) != {'schema', 'step', 'completedAt', 'g1', 'k1'} or (receipt['schema'], receipt['step'], receipt['g1'], receipt['k1']) != (1, 'senders', version, boot['kernel']):
    sys.exit('seed-clean: expected a matching single-generation receipt')
PY
    local uuid
    uuid=$(btrfs subvolume show "$g1" | awk '$1 == "UUID:" {print $2}')
    [[ $uuid =~ ^[0-9a-f-]{36}$ && $uuid == "$(awk '$1 == "UUID:" {print $2}' "$evidence/g1-ro.txt")" ]]
}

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

# Make a bootable disk from the first generation: systemd-repart applies the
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
    mnt subvolid=5,compress=zstd:5,noatime "${disk}p4" "$top"
    mnt umask=0077 "${disk}p2" "$esp"
    local common=(--disk "$disk" --top "$top" --esp "$esp")
    local args=("${common[@]}" --source "$g1" --machine-seed "$w/inputs/machine-seed.tar" \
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

case "$step" in
    senders)
    if complete senders; then
        check_sender
        printf '%s\n' "$g1"
        exit 0
    fi
    [[ ! -e $g1 && ! -L $g1 ]] || { echo "seed-clean: incomplete seal at $g1; inspect it, do not overwrite it" >&2; exit 2; }
    mkdir -p -- "$w/sender" "$w/evidence"
    root=$w/src/mkosi-git/var/output/mkosi-desktop-tree
    # Previous builds may retain multiple kernels. Select the newest Forky
    # native entry by Debian version and leave earlier kernels themselves in /boot.
    in='' k1=''
    shopt -s nullglob
    input_entries=("$root"/boot/loader/entries/*.conf)
    shopt -u nullglob
    for conf in "${input_entries[@]}"; do
        test -f "$conf" && test ! -L "$conf"
        kernel=$(awk '$1=="version"{print $2}' "$conf")
        [[ $kernel =~ ^[0-9][0-9A-Za-z.+-]*\+deb1[34]-amd64$ ]] || { echo "unexpected native entry: $conf" >&2; exit 2; }
        [[ $kernel == *+deb14-amd64 ]] || continue
        if [[ -z $in ]] || dpkg --compare-versions "$kernel" gt "$k1"; then in=$conf k1=$kernel; fi
    done
    test -n "$in"
    for conf in "${input_entries[@]}"; do [[ $conf == "$in" ]] || rm -- "$conf"; done
    mapfile -t initrds < <(awk '$1=="initrd"{print $2}' "$in")
    [[ ${#initrds[@]} -ge 2 && ${initrds[-1]} == */kernel-modules.initrd ]]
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
    # Inspect before taking the snapshot; bind the recorded closure to the RO copy.
    boot=$(inspect_boot "$root")
    btrfs subvolume snapshot -r "$root" "$g1"
    [[ $(btrfs property get -ts "$g1" ro) == ro=true ]]
    inspect_boot "$g1" > "$evidence/g1.boot-manifest.json"
    cmp -- "$evidence/g1.boot-manifest.json" - <<< "$boot"
    sync -f "$w/sender"
    btrfs subvolume show "$g1" > "$evidence/g1-ro.txt"
    dpkg-query --admindir="$g1/var/lib/dpkg" -W -f='${db:Status-Abbrev}\t${Package}\t${Architecture}\t${Version}\n' \
        | awk -F '\t' '$1 ~ /^ii/ {print $2 "\t" $3 "\t" $4}' | sort > "$evidence/g1-ro.packages.tsv"
    for input in "${initrds[@]}"; do
        lsinitramfs "$g1/boot$input" > "$evidence/g1.${input##*/}.contents.txt"
    done
    awk -v k="/modules/$k1/" 'index($0,k) && /\/btrfs\.ko([.].*)?$/{fs=1} index($0,k) && /\/nvme\.ko([.].*)?$/{disk=1} END{exit !(fs && disk)}' \
        "$evidence/g1.kernel-modules.initrd.contents.txt"
    grep -q 'systemd-gpt-auto-generator$' "$evidence/g1."*.contents.txt
    (cd -- "$g1"; find "usr/lib/modules/$k1" -type f -print0 | sort -z | xargs -0 sha256sum) \
        > "$evidence/modules-$k1.sha256"
    printf '{"schema":1,"step":"senders","completedAt":"%s","k1":"%s","g1":"%s"}\n' \
        "$(at)" "$k1" "$v1" > "$evidence/senders.json.new"
    sync -f "$evidence"
    mv -T -- "$evidence/senders.json.new" "$evidence/senders.json"
    sync -f "$evidence"
    ;;
    image)
    check_sender
    if complete image; then
        [[ -f $w/A.raw && ! -L $w/A.raw ]] || { echo 'seed-clean: image receipt has no matching A.raw' >&2; exit 2; }
        echo "seed-clean: $w/A.raw is made"; exit 0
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
    check_sender
    # The harness refuses root and copies its input itself: it gets a cold
    # reflink copy it can read, in a directory of its own.
    user=${SUDO_USER:?verify runs through sudo -n, from the ordinary account that owns the run}
    work=$w/verify/$(date -u +%Y%m%dT%H%M%SZ).$$
    mkdir -p -- "$w/verify"
    chown "$user" "$w/verify"; chmod 0700 "$w/verify"
    mkdir -- "$work"
    chown "$user" "$work"; chmod 0700 "$work"
    if complete image; then
        [[ -f $w/A.raw && ! -L $w/A.raw ]] || { echo 'seed-clean: image receipt has no matching A.raw' >&2; exit 2; }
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
    # Captured logs are owned by the enclosing stage, not opened by the guest runner.
    # shellcheck disable=SC2024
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
