#!/bin/bash
# status-qemu.sh — on-demand report for one qemu.sh rehearsal run.
# Distinguishes: live (QEMU process is OURS and running), exited (final exit
# status recorded), stale (pid dead without a record, or pid reused), broken
# (incomplete launch), no-run. A clean QEMU exit is NEVER reported as guest
# boot success: the only guest verdict is the deployment layer's probe
# markers in the serial log, and only the USB_BOOT_CHECK_FAILURES line is a
# verdict — an end marker alone is not.
#
# Receipts that exist but are unreadable by this user are reported as
# exactly that; they are never treated as absent evidence.
#
# usage:
#   status-qemu.sh --name NAME [--state-dir DIR] [--lines N] [--check]
#
# options:
#   --name NAME       run name under the state dir (required)
#   --state-dir DIR   as for qemu.sh (required from a source checkout)
#   --lines N         log tail length (default 15)
#   --check           exit with the state's code instead of always 0:
#                     0 live, 3 no-run, 4 exited, 5 stale/broken, 2 usage

set -euo pipefail
QEMU_LIB_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=qemu-lib.sh
. "$QEMU_LIB_DIR/qemu-lib.sh"

usage() { sed -n '2,/^$/p' "$0" | sed 's/^# \{0,1\}//' >&2; exit "${1:-2}"; }

NAME="" OPT_STATE="" LINES=15 CHECK=0
while [ "$#" -gt 0 ]; do
  case "$1" in
    --name)      NAME=${2:?}; shift ;;
    --state-dir) OPT_STATE=${2:?}; shift ;;
    --lines)     LINES=${2:?}; shift ;;
    --check)     CHECK=1 ;;
    -h|--help)   usage 0 ;;
    *)           qemu_die "unknown arg: $1 (try --help)" ;;
  esac
  shift
done
[ -n "$NAME" ] || usage

STATE_DIR=$OPT_STATE
if [ -z "$STATE_DIR" ]; then
  STATE_DIR=$(qemu_default_state_dir) \
    || qemu_die "no --state-dir and no kit var/ here (source checkout?) — pass --state-dir DIR"
fi
RUN="$STATE_DIR/$NAME"
STATE=broken; RC=5; DETAIL=""

if [ ! -e "$RUN" ]; then
  STATE=no-run; RC=3
elif [ -f "$RUN/exit.status" ]; then
  STATE=exited; RC=4
elif [ ! -f "$RUN/pid" ]; then
  STATE=broken; RC=5; DETAIL="no pid file and no exit status"
elif [ ! -r "$RUN/pid" ]; then
  STATE=broken; RC=5; DETAIL="pid file exists but is NOT READABLE by this user (rerun as owner/root)"
else
  read -r QPID < "$RUN/pid"
  case "$QPID" in ''|*[!0-9]*) STATE=broken; RC=5; DETAIL="pid file malformed: '$QPID'" ;; esac
  if [ -z "$DETAIL" ]; then
    if ! [ -d "/proc/$QPID" ]; then
      STATE=stale; RC=5; DETAIL="pid $QPID gone without an exit record (SIGKILL / host reboot?)"
    else
      LIVE_ST=$(qemu_proc_starttime "$QPID") || { STATE=stale; RC=5; DETAIL="pid $QPID vanished mid-check"; }
      if [ -z "$DETAIL" ]; then
        REC_ST=$(qemu_env_get "$RUN/run.env" pid_starttime || true)
        CMDLINE=$(tr '\0' ' ' < "/proc/$QPID/cmdline" 2>/dev/null || true)
        if [ -n "$REC_ST" ] && [ "$LIVE_ST" != "$REC_ST" ]; then
          STATE=stale; RC=5; DETAIL="pid $QPID was reused by an unrelated process (starttime mismatch)"
        elif [[ "$CMDLINE" != *"$RUN/qmp.sock"* ]]; then
          STATE=stale; RC=5; DETAIL="pid $QPID is not this run's QEMU (argv mismatch)"
        else
          STATE=live; RC=0
          [ -n "$REC_ST" ] || DETAIL="identity partially verified (run.env lacks pid_starttime)"
        fi
      fi
    fi
  fi
fi

echo "state: $STATE"
[ -n "$DETAIL" ] && echo "detail: $DETAIL"
echo "run: $RUN"

# receipt lines (missing vs unreadable are different things)
env_line() { # KEY LABEL
  local v
  if v=$(qemu_env_get "$RUN/run.env" "$1" 2>/dev/null); then
    echo "$2: $v"
  elif [ -e "$RUN/run.env" ]; then
    echo "$2: (run.env exists but is NOT READABLE by this user — rerun as owner/root)"
  else
    echo "$2: (no run.env)"
  fi
}
env_line target target
env_line accel accel
env_line started started
if [ "$STATE" = exited ] && [ -e "$RUN/exit.status" ]; then
  if [ -r "$RUN/exit.status" ]; then
    sed 's/^/exit /' "$RUN/exit.status"
  else
    echo "exit status: exists but NOT READABLE by this user (rerun as owner/root)"
  fi
fi

if [ "$STATE" = live ]; then
  if VM=$(qemu_qmp_query_status "$RUN/qmp.sock" 2>/dev/null); then
    echo "vm status: $VM"
  else
    echo "vm status: qmp no answer (socket absent or silent >2s; QEMU may be starting)"
  fi
fi

tail_say() { # PATH LABEL
  if [ -r "$1" ]; then
    echo "--- $2 (last $LINES) ---"
    tail -n "$LINES" "$1"
  elif [ -e "$1" ]; then
    echo "--- $2: exists but NOT READABLE by this user ---"
  else
    echo "--- $2: absent ---"
  fi
}
tail_say "$RUN/serial.log" "serial.log"
tail_say "$RUN/qemu.log" "qemu.log"
qemu_probe_summary "$RUN/serial.log"

if [ "$CHECK" = 1 ]; then
  exit "$RC"
fi
exit 0
