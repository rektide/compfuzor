#!/bin/bash
# Only fresh local scratch images; namespaces and loops belong to each invocation.
set -euo pipefail
umask 077
action=${1:?setup|g1|prepare|bridge|select|g2|rollback|g1-again|delta|faults}
w=$(realpath "$2")
repo=$(cd "$(dirname "$0")/../.." && pwd)
node=${NODE_BIN:-node}
case "$w" in "$repo"/.test-agent/seedctl-update/*) ;; *) echo 'Use private scratch under .test-agent/seedctl-update' >&2; exit 2 ;; esac
image() { [ -f "$1" ] && [ ! -L "$1" ]; }
case "$action" in
bridge)
  image "$w/target.raw"
  mkdir -m 0700 "$w/rehearsal"
  "$node" "$repo/files/seedctl/cli.ts" update rehearse --image "$w/target.raw" \
    --confirm "$(jq -er .binding.target.diskUuid "$w/ready-g2.json")" \
    --candidate "$(jq -er .binding.candidate "$w/ready-g2.json")" --work-dir "$w/rehearsal" > "$w/rehearse.json"
  cp -- "$(jq -er .receipt "$w/rehearse.json")" "$w/bridge.json"
  exit
  ;;
g1|g2|g1-again)
  img=target.raw
  image "$w/$img"
  ovmf=${OVMF_DIR:-/usr/share/OVMF}
  cp "$ovmf/OVMF_VARS_4M.fd" "$w/$action-vars.fd"
  args=(-machine q35 -accel tcg,thread=multi -cpu max -smp 4 -m 4G -nic none -display none -monitor none -no-reboot
    -drive if=pflash,format=raw,readonly=on,file="$ovmf/OVMF_CODE_4M.fd"
    -drive if=pflash,format=raw,file="$w/$action-vars.fd"
    -device nvme,drive=dest,serial=SEEDCTL4-NVME -drive id=dest,if=none,format=raw,cache=writeback,file="$w/$img"
    -serial file:"$w/$action-serial.log")
  printf '%q ' qemu-system-x86_64 "${args[@]}" > "$w/$action-qemu.argv"
  timeout 600 qemu-system-x86_64 "${args[@]}"
  grep -q "SEED4_PASS=$action" "$w/$action-serial.log"
  grep -q 'SEED4_EXIT=0' "$w/$action-serial.log"
  exit
  ;;
esac
if [ "${SEED4_NAMESPACE:-}" != private ]; then
  exec env SEED4_NAMESPACE=private unshare --mount --propagation private bash "$0" "$@"
fi
[ "$(id -u)" = 0 ]
declare -a devs=() imgs=() mps=()
cleanup() {
  local rc=$? err=0 i
  for ((i=${#mps[@]}-1;i>=0;i--)); do umount "${mps[i]}" || err=1; done
  for ((i=${#devs[@]}-1;i>=0;i--)); do
    if [ "$(losetup -l -n --raw -O BACK-FILE "${devs[i]}")" = "${imgs[i]}" ]; then losetup -d "${devs[i]}" || err=1; fi
  done
  exit "$((rc != 0 ? rc : err))"
}
trap cleanup EXIT
attach() { image "$1"; d=$(losetup --find --show --nooverlap --partscan "$1"); devs+=("$d"); imgs+=("$1"); udevadm settle; }
mnt() { mkdir -p "$3"; mount -o "$1" -- "$2" "$3"; mps+=("$3"); }
seed() { "$node" "$repo/files/seedctl/cli.ts" "$@"; }
target() {
  attach "$w/$1.raw"
  t=$d top="$w/t-top" esp="$w/t-esp"
  mnt subvolid=5,compress=zstd:3,noatime "${t}p4" "$top"
  mnt umask=0077 "${t}p2" "$esp"
  common=(--disk "$t" --top "$top" --esp "$esp")
  handles=("${common[@]}" --confirm "$(lsblk -dn -o PTUUID "$t")")
}
sender() {
  attach "$w/sender.raw"
  s="$w/s-top" sp="$w/s-esp"
  mnt subvolid=5,compress=zstd:3,noatime "${d}p4" "$s"
  mnt ro,umask=0077 "${d}p2" "$sp"
  parent="$s/$(jq -er .intent.parentPath "$s/.seedctl/pair/current.json")"
}
guest() { install -D -m 0755 "$repo/tests/integration/seedctl-update-guest.sh" "$1/usr/lib/seedctl/seedctl-e-guest"; }
k2=${SEED4_KERNEL:-7.1.0-debplus.1}
case "$action" in
  setup)
    fixture=$(realpath "${3:?E fixture directory}")
    [ ! -e "$w/sender.raw" ] && [ ! -e "$w/target.raw" ]
    cp --reflink=always "$fixture/A.raw" "$w/sender.raw"
    cp --reflink=always "$fixture/B-recheck.raw" "$w/target.raw"
    target target
    g1="$top/$(jq -er .intent.slotPath "$top/.seedctl/pair/current.json")"
    guest "$g1"
    printf 'seed-four\n' > "$g1/etc/hostname"
    printf '127.0.0.1 localhost\n127.0.1.1 seed-four\n' > "$g1/etc/hosts"
    printf 'LANG=C.UTF-8\n' > "$g1/etc/locale.conf"
    chmod 644 "$g1/etc/hostname" "$g1/etc/hosts" "$g1/etc/locale.conf"
    install -d -m 0755 "$g1/etc/systemd/network" "$g1/var/lib/dbus"
    printf '[Match]\nName=fixture0\n[Network]\nDHCP=no\n' > "$g1/etc/systemd/network/10-seed-four.network"
    chmod 644 "$g1/etc/systemd/network/10-seed-four.network"
    ln -sfn /etc/machine-id "$g1/var/lib/dbus/machine-id"
    if [ ! -e "$g1/etc/ssh/ssh_host_ed25519_key" ]; then ssh-keygen -q -t ed25519 -N '' -C '' -f "$g1/etc/ssh/ssh_host_ed25519_key"; fi
    # G1's real systemd creates or retains its credential.secret at boot.
    sender
    k1=$(jq -er .intent.boot.kernel "$s/.seedctl/pair/current.json")
    bootentry="$parent/boot/loader/entries/$(basename "$(find "$parent/boot/loader/entries" -name '*.conf' -print -quit)")"
    readarray -t generic < <(awk '$1=="initrd"{print $2}' "$bootentry")
    [ "${#generic[@]}" -ge 2 ]
    btrfs subvolume snapshot "$parent" "$s/g2-build"
    g2="$s/g2-build"; guest "$g2"
    install -m 0644 "/boot/vmlinuz-$k2" "$g2/boot/vmlinuz-$k2"
    cp -a -- "/usr/lib/modules/$k2" "$g2/usr/lib/modules/"
    # Rebuild the proven generic G1 systemd initramfs around a distinct kernel
    # and its real modules. Reuse generic userspace, not the host's initramfs.
    mkdir "$w/initrd"
    unmkinitramfs "$parent/boot${generic[-2]}" "$w/initrd"
    main="$w/initrd/main"; [ -d "$main/usr" ] || main="$w/initrd"
    for base in usr/lib/modules lib/modules; do
      if [ -d "$main/$base/$k1" ]; then rm -r -- "$main/$base/$k1"; fi
    done
    install -d "$main/usr/lib/modules"
    cp -a "$g2/usr/lib/modules/$k2" "$main/usr/lib/modules/"
    depmod -b "$main" "$k2"
    (cd "$main"; find . -print0 | LC_ALL=C sort -z | cpio -o --null -H newc --quiet | zstd -q -3) > "$g2/boot/seedctl-fixture.initrd"
    rm -- "$g2/boot/loader/entries/${bootentry##*/}"
    printf 'title Debian seed generation 2\nversion %s\nsort-key debian\nlinux /vmlinuz-%s\ninitrd /seedctl-fixture.initrd\n' "$k2" "$k2" > "$g2/boot/loader/entries/generation-two.conf"
    btrfs subvolume snapshot -r "$g2" "$s/20261129-0900-ro"
    ;;
  prepare)
    target target; sender
    seed update receive "${handles[@]}" --source "$s/20261129-0900-ro" --parent "$parent" > "$w/received-g2.json"
    seed update prepare "${handles[@]}" --slot 20261129-0900 > "$w/ready-g2.json"
    seed status "${common[@]}" --json > "$w/ready-status.json"
    # Detach original before cloning; device UUIDs are deliberately identical.
    ;;
  select)
    [ ! -e "$w/forward-fixture.raw" ]
    cp --reflink=always "$w/target.raw" "$w/forward-fixture.raw"
    target target
    seed update select "${handles[@]}" --candidate "$(jq -er .binding.candidate "$w/ready-g2.json")" --proof "$w/bridge.json" --policy ovmf-rehearsed-v2 > "$w/forward.json"
    seed status "${common[@]}" --json > "$w/forward-status.json"
    ;;
  rollback)
    [ ! -e "$w/rollback-fixture.raw" ]
    cp --reflink=always "$w/target.raw" "$w/rollback-fixture.raw"
    target target
    seed update rollback "${handles[@]}" > "$w/rollback.json"
    seed status "${common[@]}" --json > "$w/rollback-status.json"
    ;;
  delta)
    target target; sender
    btrfs subvolume snapshot "$s/20261129-0900-ro" "$s/g3-build"
    printf 'tiny G3 delta\n' > "$s/g3-build/etc/seed-four-next"
    btrfs subvolume snapshot -r "$s/g3-build" "$s/20261129-0901-ro"
    seed update receive "${handles[@]}" --source "$s/20261129-0901-ro" --parent "$s/20261129-0900-ro" > "$w/received-g3.json"
    jq -e --slurpfile g2 "$w/received-g2.json" '.receipt.plan.receivedParent.uuid == $g2[0].received.parent.uuid and .receipt.transport.streamIdentity.parent.uuid == $g2[0].receipt.transport.streamIdentity.uuid' "$w/received-g3.json" >/dev/null
    seed status "${common[@]}" --json > "$w/final-status.json"
    ;;
  faults)
    for row in 'forward missing-old' 'forward full-esp' 'forward drift' 'forward after-root-flush finish 1' \
      'forward after-pin-stage-flush restore 2' 'forward after-receipt-flush finish 3' \
      'rollback missing-old' 'rollback missing-bridge' 'rollback full-esp' 'rollback after-pin-flush restore 1' \
      'rollback after-root-flush finish 2' 'rollback after-pin-flush third 1'; do
      read -r direction point recovery pos <<< "$row"
      scratch=$(mktemp -d "$w/fault-$direction-$point.XXXXXX")
      cp --reflink=always "$w/$direction-fixture.raw" "$scratch/test.raw"
      SEED4_NAMESPACE=new "$0" fault-case "$scratch" "$w" "$direction" "$point" "$recovery" "$pos" > "$scratch/verdict.log" 2>&1
      grep -q SEED4_FAULT_PASS "$scratch/verdict.log"
      cat "$scratch/verdict.log"
    done
    ;;
  fault-case)
    original=$3 direction=$4 point=$5 recovery=$6 pos=$7
    target test
    id=$(jq -er .binding.candidate "$original/ready-g2.json")
    select=(update select "${handles[@]}" --candidate "$id" --proof "$original/bridge.json" --policy ovmf-rehearsed-v2)
    rollback=(update rollback "${handles[@]}")
    args=("${select[@]}")
    [ "$direction" != rollback ] || args=("${rollback[@]}")
    selectors() { btrfs subvolume get-default "$top" | awk '{ print $2 }'; sha256sum "$esp/loader/loader.conf"; }
    before=$(selectors)
    old_file=$(jq -er '.binding.old.boot.artifacts[0].path' "$original/ready-g2.json")
    case "$point" in
      missing-old|missing-bridge|full-esp|drift)
        pattern='endpoint|artifact|ENOENT'
        if [ "$point" = missing-old ]; then rm -- "$esp/$old_file"; fi
        if [ "$point" = missing-bridge ]; then
          candidate=$(jq -er .binding.next.slotPath "$original/ready-g2.json")
          old_modules=$(jq -er .binding.old.boot.image.modules "$original/ready-g2.json")
          mv -- "$top/$candidate/$old_modules" "$top/$candidate/$old_modules.missing"
          sync -f "$top"
        fi
        if [ "$point" = drift ]; then
          candidate=$(jq -er .binding.next.slotPath "$original/ready-g2.json")
          printf 'ordinary cold candidate write\n' > "$top/$candidate/usr/local/share/seed4-modified"
          sync -f "$top"
          pattern='drift|modified'
        fi
        if [ "$point" = full-esp ]; then
          f=$(stat -f -c '%S' "$esp"); n=$(stat -f -c '%a' "$esp")
          dd if=/dev/zero of="$esp/test-full.bin" bs=1048576 count="$((n*f/1048576-1))" status=none
          n=$(stat -f -c '%a' "$esp")
          dd if=/dev/zero of="$esp/test-full-tail.bin" bs="$f" count="$((n-4))" status=none
          pattern='insufficient peak ESP'
        fi
        if seed "${args[@]}" > "$w/refusal.log" 2>&1; then exit 41; fi
        grep -Eq "$pattern" "$w/refusal.log"
        [ "$before" = "$(selectors)" ] && [ ! -e "$top/.seedctl/pair/pending.json" ]
        ;;
      *)
        set +e
        REPO="$repo" TOP="$top" ESP="$esp" DISK="$t" CONFIRM="${handles[-1]}" READY="$original/ready-g2.json" \
          PROOF="$original/bridge.json" POINT="$point" DIRECTION="$direction" "$node" --input-type=module - <<'JS' > "$w/kill.log" 2>&1
const env = process.env
const { withUpdate } = await import(`${env.REPO}/files/seedctl/update.ts`)
const { writePair, bridgeReceipt, updateReady } = await import(`${env.REPO}/files/seedctl/pair.ts`)
const { readFile } = await import('node:fs/promises')
const ready = updateReady(Object.fromEntries(Object.entries(JSON.parse(await readFile(env.READY))).filter(([k]) => ['version','kind','binding','slotGeneration'].includes(k))))
const proof = bridgeReceipt(JSON.parse(await readFile(env.PROOF)))
const handles = { top: env.TOP, esp: env.ESP, disk: env.DISK, confirm: env.CONFIRM }
await withUpdate(handles, s => {
  const fault = point => { if (point === env.POINT) process.kill(process.pid, 'SIGKILL') }
  return env.DIRECTION === 'rollback' ? writePair(s, { rollback: true }, fault) : writePair(s, { forward: { ready, proof } }, fault)
})
JS
        rc=$?
        set -e
        [ "$rc" = 137 ]
        seed status "${common[@]}" --json > "$w/pending.json"
        jq -e --arg dir "$direction" --argjson pos "$pos" '.evidence.pair.switching.direction == $dir and .update.pending.position == $pos' "$w/pending.json" >/dev/null
        if [ "$recovery" = third ]; then
          printf 'timeout 1\ndefault outsider.conf\n' > "$esp/loader/loader.conf"
          before=$(selectors)
          for decision in finish restore; do
            if seed recover "$decision" "${handles[@]}" > "$w/third-$decision.log" 2>&1; then exit 42; fi
            grep -q 'third/unrecognized loader pin' "$w/third-$decision.log"
          done
          [ "$before" = "$(selectors)" ] && [ -f "$top/.seedctl/pair/pending.json" ]
        else
          if [ "$point" = after-receipt-flush ]; then
            if seed recover restore "${handles[@]}" > "$w/terminal-refusal.log" 2>&1; then exit 43; fi
            grep -q 'terminal decision' "$w/terminal-refusal.log"
          fi
          seed recover "$recovery" "${handles[@]}" --json > "$w/recovered.json"
          seed status "${common[@]}" --json > "$w/recovered-status.json"
          [ ! -e "$top/.seedctl/pair/pending.json" ]
          jq -e '.checked.selected.selectorsMatch == true' "$w/recovered-status.json" >/dev/null
          if [ "$recovery" = restore ]; then [ "$before" = "$(selectors)" ]; fi
        fi
        ;;
    esac
    echo "SEED4_FAULT_PASS=$direction:$point:$recovery"
    ;;
  *) exit 2 ;;
esac
