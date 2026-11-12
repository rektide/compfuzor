#!/bin/bash
# qemu.sh — UEFI rehearsal launcher for a raw disk image or a physical device.
# Runs QEMU in the FOREGROUND with writes diverted to an ephemeral overlay
# (snapshot=on): the target's on-disk bytes are never modified by a run.
# Each run gets a durable, named state directory holding its own OVMF vars,
# serial and QEMU logs, QMP unix socket, pid, and final exit status. Nothing
# is pruned automatically; run dirs live until deliberately removed.
#
# The launcher refuses a device target that is mounted (itself or ANY
# partition, matched by device number so btrfs aliases cannot hide) or active
# swap. Image files are checked for loop-backed mounts when losetup exists.
# It never mounts, unmounts, activates slots, or injects probes — deployment
# concerns belong to the caller.
#
# usage:
#   qemu.sh --target /dev/disk/by-id/<usb-id> [options]      # physical device
#   qemu.sh --target /path/image.raw [options]               # raw disk image
#
# options:
#   --target PATH        block device (any path) or raw image file (required)
#   --name NAME          run name; default "<target>-<UTC timestamp>"
#   --state-dir DIR      durable state root (required from a source checkout;
#                        installed kits default to <kit>/var/qemu)
#   --memory SIZE        guest RAM (default 4G)
#   --cpu CPU            guest CPU (default: host with KVM, max with TCG)
#   --smp N              guest vCPUs (default 2)
#   --kvm auto|on|off    KVM policy (default auto; on requires /dev/kvm)
#   --machine NAME       QEMU machine (default q35)
#   --timeout SECONDS    stop QEMU after N seconds (default 0 = no timeout)
#   --firmware-code F    OVMF code pflash (default: auto-discovered pair)
#   --firmware-vars F    OVMF vars TEMPLATE; copied privately per run
#   --no-network         omit the default user-mode virtio NIC
#   --extra ARG          append ARG verbatim to the QEMU argv (repeatable)
#
# env:
#   QEMU_BIN             QEMU binary (default qemu-system-x86_64; test seam)
#
# run directory contents: run.env (receipt), pid, exit.status (final code),
# ovmf-vars.fd, serial.log, qemu.log, qmp.sock. Companion status-qemu.sh
# reports a run on demand. A nonempty run dir is refused — pick a new name
# or move it aside yourself; there is no auto-prune.

set -euo pipefail
QEMU_LIB_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=qemu-lib.sh
. "$QEMU_LIB_DIR/qemu-lib.sh"

usage() { sed -n '2,/^$/p' "$0" | sed 's/^# \{0,1\}//' >&2; exit "${1:-2}"; }

TARGET="" NAME="" OPT_STATE="" MEMORY=4G CPU="" SMP=2 KVM_MODE=auto
MACHINE=q35 TIMEOUT=0 FW_CODE_OPT="" FW_VARS_OPT="" NO_NETWORK=0
EXTRA=()
while [ "$#" -gt 0 ]; do
  case "$1" in
    --target)         TARGET=${2:?--target needs a PATH}; shift ;;
    --name)           NAME=${2:?}; shift ;;
    --state-dir)      OPT_STATE=${2:?}; shift ;;
    --memory)         MEMORY=${2:?}; shift ;;
    --cpu)            CPU=${2:?}; shift ;;
    --smp)            SMP=${2:?}; shift ;;
    --kvm)            KVM_MODE=${2:?}; shift ;;
    --machine)        MACHINE=${2:?}; shift ;;
    --timeout)        TIMEOUT=${2:?}; shift ;;
    --firmware-code)  FW_CODE_OPT=${2:?}; shift ;;
    --firmware-vars)  FW_VARS_OPT=${2:?}; shift ;;
    --no-network)     NO_NETWORK=1 ;;
    --extra)          EXTRA+=("${2:?}"); shift ;;
    -h|--help)        usage 0 ;;
    *)                qemu_die "unknown arg: $1 (try --help)" ;;
  esac
  shift
done
[ -n "$TARGET" ] || usage
case "$KVM_MODE" in auto|on|off) ;; *) qemu_die "--kvm wants auto|on|off" ;; esac
QEMU_BIN=${QEMU_BIN:-qemu-system-x86_64}
command -v "$QEMU_BIN" >/dev/null 2>&1 || qemu_die "QEMU binary not found: $QEMU_BIN"

# state dir (before target resolution: checkout runs fail fast on this)
STATE_DIR=$OPT_STATE
if [ -z "$STATE_DIR" ]; then
  STATE_DIR=$(qemu_default_state_dir) \
    || qemu_die "no --state-dir and no kit var/ here (source checkout?) — pass --state-dir DIR"
fi

# target resolution and quiescence
if [ ! -e "$TARGET" ]; then
  qemu_die "target not found: $TARGET"
fi
if [ -b "$TARGET" ]; then
  MODE=device; RESOLVED=$(readlink -f "$TARGET")
elif [ -f "$TARGET" ]; then
  MODE=image; RESOLVED=$(readlink -f "$TARGET")
else
  qemu_die "target is neither a block device nor a regular file: $TARGET"
fi
if [ "$MODE" = device ]; then
  qemu_assert_device_quiescent "$RESOLVED"
else
  qemu_assert_image_quiescent "$RESOLVED"
fi

# run dir: fresh or empty only — no auto-prune, no reuse
if [ -z "$NAME" ]; then
  NAME=$(basename "$RESOLVED")
  NAME=${NAME//[^A-Za-z0-9._-]/-}
  NAME="$NAME-$(date -u +%Y%m%d-%H%M%S)"
fi
case "$NAME" in
  *[!A-Za-z0-9._-]*|[!A-Za-z0-9]*) qemu_die "bad --name '$NAME' (want [A-Za-z0-9._-], no leading dot/dash)" ;;
esac
RUN="$STATE_DIR/$NAME"
if [ -e "$RUN" ]; then
  if [ -d "$RUN" ] && [ -z "$(ls -A "$RUN" 2>/dev/null)" ]; then
    : # empty dir is fine to claim
  else
    qemu_die "run dir exists and is not empty (no auto-prune): $RUN — choose a new --name or move it aside"
  fi
fi
mkdir -p "$RUN"

# firmware: discovered pair, or explicit code/vars template; vars copied
# privately per run
if [ -n "$FW_CODE_OPT" ] && [ -n "$FW_VARS_OPT" ]; then
  FW_CODE=$FW_CODE_OPT; FW_VARS=$FW_VARS_OPT
elif [ -n "$FW_CODE_OPT" ] || [ -n "$FW_VARS_OPT" ]; then
  qemu_die "give BOTH --firmware-code and --firmware-vars (or neither, for auto-discovery)"
else
  FW_PAIR=$(qemu_find_firmware)
  FW_CODE=$(sed -n 1p <<<"$FW_PAIR")
  FW_VARS=$(sed -n 2p <<<"$FW_PAIR")
fi
[ -f "$FW_CODE" ] || qemu_die "firmware code not found: $FW_CODE"
[ -f "$FW_VARS" ] || qemu_die "firmware vars not found: $FW_VARS"
cp -- "$FW_VARS" "$RUN/ovmf-vars.fd"

# acceleration
ACCEL_WORD=tcg
ACCEL_ARGS=(-accel tcg,thread=multi)
case "$KVM_MODE" in
  on)  [ -w /dev/kvm ] || qemu_die "--kvm on but /dev/kvm is not writable"
       ACCEL_WORD=kvm; ACCEL_ARGS=(-accel kvm) ;;
  auto) if [ -w /dev/kvm ]; then ACCEL_WORD=kvm; ACCEL_ARGS=(-accel kvm)
       else qemu_note "no /dev/kvm — using TCG (slow; patience)"; fi ;;
  off) : ;;
esac
CPU=${CPU:-$([ "$ACCEL_WORD" = kvm ] && echo host || echo max)}

QEMU_ARGS=(
  -machine "$MACHINE"
  "${ACCEL_ARGS[@]}"
  -cpu "$CPU" -smp "$SMP" -m "$MEMORY"
  -drive "if=pflash,format=raw,readonly=on,file=$FW_CODE"
  -drive "if=pflash,format=raw,file=$RUN/ovmf-vars.fd"
  -device qemu-xhci,id=xhci
  -device usb-storage,bus=xhci.0,drive=rehearsal,removable=on
  -drive "id=rehearsal,if=none,format=raw,file=$RESOLVED,snapshot=on"
  -display none
  -serial "file:$RUN/serial.log"
  -qmp "unix:$RUN/qmp.sock,server=on,wait=off"
  -monitor none
  -no-reboot
)
[ "$NO_NETWORK" = 0 ] && QEMU_ARGS+=(-nic user,model=virtio-net-pci)
[ ${#EXTRA[@]} -gt 0 ] && QEMU_ARGS+=("${EXTRA[@]}")

# receipt BEFORE launch: identity survives even an instant death
{
  echo "name=$NAME"
  echo "state_dir=$STATE_DIR"
  echo "run_dir=$RUN"
  echo "target=$TARGET"
  echo "resolved=$RESOLVED"
  echo "mode=$MODE"
  echo "qemu_bin=$QEMU_BIN"
  echo "accel=$ACCEL_WORD"
  echo "started=$(date -u +%FT%TZ)"
  echo "timeout=$TIMEOUT"
  echo "argv=$(printf '%q ' "$QEMU_BIN" "${QEMU_ARGS[@]}")"
} > "$RUN/run.env"

: > "$RUN/serial.log"
: > "$RUN/qemu.log"

# foreground launch (the calling tool owns lifecycle/backgrounding); the pid
# is QEMU's own, or timeout(1)'s when --timeout wraps it — both carry the
# run's qmp.sock path in their argv, which status-qemu.sh checks.
if [ "$TIMEOUT" -gt 0 ]; then
  set -- timeout --signal=TERM --kill-after=30 "$TIMEOUT" "$QEMU_BIN" "${QEMU_ARGS[@]}"
else
  set -- "$QEMU_BIN" "${QEMU_ARGS[@]}"
fi
FINAL_RC=pending
qemu_finish() {
  local rc=$FINAL_RC
  [ "$rc" = pending ] && rc=signaled
  {
    printf 'code=%s\n' "$rc"
    if [ "$TIMEOUT" -gt 0 ] && [ "$rc" = 124 ]; then
      printf 'timed_out=yes\n'
    fi
    printf 'ended=%s\n' "$(date -u +%FT%TZ)"
  } > "$RUN/exit.status"
  qemu_note "run '$NAME' ended: code=$rc — see status-qemu.sh"
}
trap 'qemu_finish' EXIT
# A forwarded signal must JOIN the child before any receipt is written: an
# interrupted wait can return while QEMU (or the timeout(1) wrapper) still
# runs, and status-qemu.sh must never be able to say "exited" while the
# owned process lives. Block until it exits (KILL after a 30s grace period,
# mirroring timeout(1) --kill-after), then reap it.
qemu_signal() {
  local deadline raw state
  if [ -z "${QPID:-}" ]; then
    qemu_note "signal before launch — aborting run"
    exit 143  # EXIT trap writes the receipt
  fi
  kill -TERM "$QPID" 2>/dev/null || true
  deadline=$(( $(date +%s) + 30 ))
  while :; do
    raw=$(cat "/proc/$QPID/stat" 2>/dev/null) || break  # gone (reaped)
    [ -n "$raw" ] || break
    raw=${raw#*) }
    set -- $raw
    [ "$#" -ge 1 ] || break
    state=$1
    [ "$state" = Z ] && break  # exited; wait reaps instantly
    if [ "$(date +%s)" -ge "$deadline" ]; then
      qemu_note "child ignored TERM for 30s — SIGKILL"
      kill -KILL "$QPID" 2>/dev/null || true
      break
    fi
    sleep 0.2
  done
  wait "$QPID" 2>/dev/null || true
}
trap 'qemu_signal' TERM INT

"$@" >"$RUN/qemu.log" 2>&1 &
QPID=$!
echo "$QPID" > "$RUN/pid"
printf 'pid_starttime=%s\n' "$(qemu_proc_starttime "$QPID")" >> "$RUN/run.env"

wait "$QPID" || FINAL_RC=$?
[ "$FINAL_RC" = pending ] && FINAL_RC=0
exit "$FINAL_RC"
