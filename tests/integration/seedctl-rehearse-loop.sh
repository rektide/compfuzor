#!/usr/bin/env bash
# Disposable block-source admission tests. Never accepts a caller's device path.
set -euo pipefail
umask 077
[[ $EUID -ne 0 ]] || { echo 'run as an unprivileged account with sudo for loop setup' >&2; exit 1; }
repo=$(cd -- "$(dirname -- "$0")/../.." && pwd -P)
cd "$repo"
mkdir -p .test-agent/seed-rehearse-overlay
run=$(mktemp -d "$repo/.test-agent/seed-rehearse-overlay/negative.XXXXXX")
mkdir "$run/work"
loop= duplicate= link_dir=
cleanup() {
  if [[ -n $link_dir ]]; then sudo -n rm -f -- "$link_dir/whole" "$link_dir/partition"; sudo -n rmdir -- "$link_dir"; fi
  if [[ -n $duplicate ]]; then sudo -n losetup --detach "$duplicate"; fi
  if [[ -n $loop ]]; then
    sudo -n setfacl -x "u:$EUID" -- "$loop" 2>/dev/null || true
    sudo -n losetup --detach "$loop"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
gpt=731c46e5-cf84-46fa-808c-5a9fdbcce2aa
wrong=2d22b182-9b90-434b-9696-2a318a2c021b
truncate -s 16M "$run/blank.raw"
printf 'label: gpt\nlabel-id: %s\n\nstart=2048, size=4096\n' "$gpt" | sfdisk "$run/blank.raw" > "$run/sfdisk.log"
loop=$(sudo -n losetup --find --show --read-only --partscan "$run/blank.raw")
[[ $loop =~ ^/dev/loop[0-9]+$ ]]
udevadm settle
link_dir=$(sudo -n mktemp -d /dev/seed-rehearse-test.XXXXXX)
sudo -n chmod 0711 -- "$link_dir"
sudo -n ln -s -- "$loop" "$link_dir/whole"
refuse() {
  local label=$1 expected=$2; shift 2
  if node files/seedctl/cli.ts update rehearse "$@" --candidate "$gpt" --work-dir "$run/work" > "$run/$label.out" 2> "$run/$label.err"; then
    echo "unexpected pass: $label" >&2; return 1
  fi
  grep -q -- "$expected" "$run/$label.err"
  [[ ! -s $run/$label.out && -z $(ls -A -- "$run/work") ]]
  printf 'PASS %s\n' "$label"
}
refuse no-grant 'needs narrow read-only access' --disk "$link_dir/whole" --confirm "$gpt"
sudo -n setfacl -n -m "u:$EUID:r--" -- "$loop"
refuse wrong-gpt 'source GPT differs' --disk "$link_dir/whole" --confirm "$wrong"
refuse partition 'not a supported whole disk' --disk "${loop}p1" --confirm "$gpt"
refuse attached-image 'detach the source image' --image "$run/blank.raw" --confirm "$gpt"

# Hold the partition open exclusively in a separate process, no host mount,
# and keep the claim alive until the unprivileged command has refused.
coproc BUSY { sudo -n python3 -c 'import os,sys; fd=os.open(sys.argv[1],os.O_RDONLY|os.O_EXCL); print("ready",flush=True); sys.stdin.read()' "${loop}p1"; }
read -r -t 10 -u "${BUSY[0]}" ready
[[ $ready == ready ]]
busy_pid=$BUSY_PID; busy_stdin=${BUSY[1]}
refuse busy-partition 'could not acquire exclusive whole-disk claim' --disk "$link_dir/whole" --confirm "$gpt"
exec {busy_stdin}>&-
wait "$busy_pid"

cp --sparse=always -- "$run/blank.raw" "$run/duplicate.raw"
duplicate=$(sudo -n losetup --find --show --read-only --partscan "$run/duplicate.raw")
udevadm settle
refuse duplicate-gpt 'another block attachment aliases' --disk "$link_dir/whole" --confirm "$gpt"
sudo -n losetup --detach "$duplicate"
duplicate=
udevadm settle

# Exercise the actual stable alias path, kernel RO and late alias revalidation.
sudo -n ln -s -- "${loop}p1" "$link_dir/partition"
LOOP_ALIAS="$link_dir/whole" GPT="$gpt" TEST_WORK="$run/work" node --input-type=module - <<'JS'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { openBridgeSource } from './files/seedctl/bridge-source.ts'
const exec = promisify(execFile), disk = process.env.LOOP_ALIAS
const s = await openBridgeSource({ disk, uid: process.getuid(), confirm: process.env.GPT, wd: process.env.TEST_WORK,
  signal: new AbortController().signal, run: async (tool, args, cwd, timeout, signal) => (await exec(tool, args, { cwd, timeout: timeout * 1000, signal })).stdout })
try {
  const canonical = await readlink(s.pinned)
  assert.match(canonical, /^\/dev\/loop\d+$/)
  await s.stable()
  await exec('sudo', ['-n', 'mv', '-Tf', join(dirname(disk), 'partition'), disk])
  await assert.rejects(s.stable(), /not a supported whole disk/)
  assert.equal(await readlink(s.pinned), canonical)
} finally { await s.close() }
JS
printf 'PASS pinned-alias-change\n%s\n' "$run"
