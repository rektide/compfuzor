#!/bin/bash
# qemu-lib.sh — shared runtime sourced by qemu.sh (UEFI rehearsal launcher)
# and status-qemu.sh (on-demand run reporter). Never executed directly.
# Conventions: die/note to stderr, exit 1 on operator-visible failure; no
# automatic pruning or cleanup of anything, ever.
#
# Evidence rule (learned the hard way): a path that exists but is unreadable
# by the current user is NOT the same as a path that does not exist. Reads
# below distinguish the two, and so must callers printing receipts.

qemu_die()  { printf 'qemu: error: %s\n' "$*" >&2; exit 1; }
qemu_note() { printf 'qemu: %s\n' "$*" >&2; }

# Durable state root. Default: <kit-root>/var/qemu when the script lives in
# an installed kit's bin/ and that kit has a var/ dir (mkosi kits grow one on
# first build). Source-checkout runs have no such var/ and must pass
# --state-dir explicitly. Echoes the path, or returns 1.
qemu_default_state_dir() {
  [ "${QEMU_LIB_DIR##*/}" = bin ] || return 1
  local root="${QEMU_LIB_DIR%/*}"
  [ -d "$root/var" ] || return 1
  printf '%s\n' "$root/var/qemu"
}

# key=value reader for run.env / exit.status. Echoes the first VALUE for KEY,
# returns 1 when the file is absent. Callers check readability themselves.
qemu_env_get() { # FILE KEY
  local f=$1 k=$2 line
  [ -r "$f" ] || return 1
  while IFS= read -r line; do
    case $line in
      "$k="*) printf '%s\n' "${line#*=}"; return 0 ;;
    esac
  done < "$f"
  return 1
}

# Block nodes of a device target (the node itself plus partitions), with
# device numbers: "<path> <maj:min>" lines, decimal. lsblk reads sysfs, so no
# /dev node permissions are needed.
qemu_target_nodes() { # $1 = block device path
  lsblk -nrpo NAME,MAJ:MIN "$1" 2>/dev/null
}

# "maj:min" (decimal) of a node, via stat major/minor (%t/%T are hex).
# Returns 1 for non-device paths (regular files stat as 0:0) and stat errors.
qemu_stat_majmin() { # $1 = path
  local maj min
  maj=$(stat -c '%t' "$1" 2>/dev/null) || return 1
  min=$(stat -c '%T' "$1" 2>/dev/null) || return 1
  [ "$maj$min" != 00 ] || return 1
  printf '%d:%d\n' "$((16#$maj))" "$((16#$min))"
}

# Refuse a device target that has ANY mount among itself or its descendants.
# Two passes, because btrfs lies by omission:
#   1. direct matches: mounts whose SOURCE (device-number compared, so
#      /dev/sdX and by-id aliases are the same thing) is a target node;
#   2. multi-device btrfs membership: a mount's SOURCE names only ONE
#      member, so resolve each mounted btrfs through
#      /sys/fs/btrfs/<fsid>/devices/*/dev and refuse EVERY member of a
#      mounted filesystem (QEMU_BTRFS_SYSFS overrides the sysfs root for
#      tests). Also refuses active swap on any target node.
# Prints each offending mount/swap/membership to stderr; exits 1.
qemu_assert_device_quiescent() { # $1 = resolved device path
  local dev=$1 node devno src tgt fs sw bad=0 d fsid member
  local -A want=() flagged=() btrfs_member_fsid=() mounted_members=()
  while read -r node devno; do
    [ -n "$devno" ] || continue
    want[$devno]=$node
  done < <(qemu_target_nodes "$dev")
  if [ ${#want[@]} -eq 0 ]; then
    qemu_die "cannot enumerate block nodes for $dev"
  fi
  # pass 1: direct mounts (strip btrfs [/subvol] suffixes from sources)
  while read -r src tgt fs; do
    src=${src%%\[*}
    [ -e "$src" ] || continue
    devno=$(qemu_stat_majmin "$src") || continue
    if [ -n "${want[$devno]:-}" ]; then
      printf 'qemu: error: %s is mounted at %s (%s); unmount before rehearsal\n' \
        "${want[$devno]}" "$tgt" "$fs" >&2
      flagged[$devno]=1; bad=1
    fi
  done < <(findmnt -rn -o SOURCE,TARGET,FSTYPE)
  while read -r sw _type _size _used _prio; do
    [ -e "$sw" ] || continue
    devno=$(qemu_stat_majmin "$sw") || continue
    if [ -n "${want[$devno]:-}" ]; then
      printf 'qemu: error: %s is active swap; swapoff before rehearsal\n' "${want[$devno]}" >&2
      flagged[$devno]=1; bad=1
    fi
  done < <(tail -n +2 /proc/swaps)
  # pass 2: membership of mounted multi-device btrfs filesystems
  local sysfs_root=${QEMU_BTRFS_SYSFS:-/sys/fs/btrfs}
  for d in "$sysfs_root"/*/devices/*/dev; do
    [ -r "$d" ] || continue
    member=$(cat "$d" 2>/dev/null) || continue
    [ -n "$member" ] || continue
    # layout: <sysfs_root>/<fsid>/devices/<name>/dev — first path component
    # after the root is the fsid (dirname-nesting is off-by-one prone)
    fsid=${d#"$sysfs_root"/}
    fsid=${fsid%%/*}
    btrfs_member_fsid[$member]=$fsid
  done
  while read -r src tgt fs; do
    [ "$fs" = btrfs ] || continue
    src=${src%%\[*}
    [ -e "$src" ] || continue
    devno=$(qemu_stat_majmin "$src") || continue
    fsid=${btrfs_member_fsid[$devno]:-}
    [ -n "$fsid" ] || continue
    for d in "$sysfs_root"/"$fsid"/devices/*/dev; do
      [ -r "$d" ] || continue
      member=$(cat "$d" 2>/dev/null) || continue
      [ -n "$member" ] || continue
      mounted_members[$member]=$tgt
    done
  done < <(findmnt -rn -o SOURCE,TARGET,FSTYPE)
  for devno in "${!want[@]}"; do
    if [ -z "${flagged[$devno]:-}" ] && [ -n "${mounted_members[$devno]:-}" ]; then
      printf 'qemu: error: %s is a member of a mounted multi-device btrfs (filesystem also mounted via %s); unmount before rehearsal\n' \
        "${want[$devno]}" "${mounted_members[$devno]}" >&2
      bad=1
    fi
  done
  [ "$bad" -eq 0 ] || exit 1
}

# Image-file quiescence: if the image is loop-backed, its loop device (and
# partitions) must not be mounted or active swap. Requires losetup(8); when
# absent, notes the documented limit and continues (QEMU's own image locking
# still refuses an in-use image at launch).
qemu_assert_image_quiescent() { # $1 = resolved image path
  local img=$1 loops raw_lp lp
  command -v losetup >/dev/null 2>&1 || {
    qemu_note "losetup absent: cannot verify loop-backed mounts for $img (documented limit)"
    return 0
  }
  loops=$(losetup -nO NAME --associated "$img" 2>/dev/null || true)
  raw_lp=$(losetup -j "$img" 2>/dev/null | cut -d: -f1 || true)
  loops=$(printf '%s\n%s\n' "$loops" "$raw_lp" | sed '/^$/d' | sort -u)
  [ -n "$loops" ] || return 0
  for lp in $loops; do
    [ -b "$lp" ] || continue
    qemu_assert_device_quiescent "$lp"
  done
  qemu_note "image $img is loop-backed (${loops//$'\n'/ }); quiescent"
}

# First matching OVMF firmware pair. Echoes "CODE" then "VARS" (two lines).
qemu_find_firmware() {
  local code_vars=(
    /usr/share/OVMF/OVMF_CODE_4M.fd        /usr/share/OVMF/OVMF_VARS_4M.fd
    /usr/share/ovmf/OVMF_CODE.fd           /usr/share/ovmf/OVMF_VARS.fd
    /usr/share/edk2/x64/OVMF_CODE.4m.fd    /usr/share/edk2/x64/OVMF_VARS.4m.fd
    /usr/share/qemu/OVMF_CODE.fd           /usr/share/qemu/OVMF_VARS.fd
  )
  local i
  for i in 0 2 4 6; do
    if [ -f "${code_vars[$i]}" ] && [ -f "${code_vars[$((i+1))]}" ]; then
      printf '%s\n%s\n' "${code_vars[$i]}" "${code_vars[$((i+1))]}"
      return 0
    fi
  done
  qemu_die "no OVMF firmware pair found (tried ${code_vars[*]}) — pass --firmware-code/--firmware-vars"
}

# Process start time (jiffies since boot) for pid identity; field 22 of
# /proc/PID/stat, counted after stripping "pid (comm) ". Returns 1 if gone.
# NOTE: after `set -- $raw`, positional 20 needs braces: "$20" parses as
# "${2}0" and silently yields ppid-with-a-zero instead of the start time.
qemu_proc_starttime() { # $1 = pid
  local raw
  raw=$(cat "/proc/$1/stat" 2>/dev/null) || return 1
  raw=${raw#*) }
  set -- $raw
  [ "$#" -ge 20 ] || return 1
  printf '%s\n' "${20}"
}

# QMP query-status over the run's unix socket (python3 stdlib only; skips
# asynchronous events). Echoes the status word, e.g. "running". Non-zero exit
# when the socket is absent or does not answer within 2s.
qemu_qmp_query_status() { # $1 = socket path
  python3 - "$1" <<'PY'
import json, socket, sys
try:
    s = socket.socket(socket.AF_UNIX)
    s.settimeout(2.0)
    s.connect(sys.argv[1])
except OSError:
    sys.exit(2)
f = s.makefile("rw", encoding="utf-8", newline="\n")
def recv():
    while True:
        line = f.readline()
        if not line:
            sys.exit(3)
        msg = json.loads(line)
        if "event" in msg:
            continue
        return msg
recv()  # greeting
for cmd in ("qmp_capabilities", "query-status"):
    f.write(json.dumps({"execute": cmd}) + "\n")
    f.flush()
    reply = recv()
    if cmd == "query-status":
        print(reply.get("return", {}).get("status", "unknown"))
PY
}

# Guest boot-probe summary from a serial log. Real guest serial arrives with
# CRLF line endings, so all matching below is CR-tolerant. Recognized
# convention (written by the deployment layer's in-guest probe, never by
# this kit):
#   USB_BOOT_PROBE_BEGIN
#   USB_BOOT_CHECK_FAILURES=<n>
#   USB_BOOT_PROBE_END
# Verdict comes ONLY from the USB_BOOT_CHECK_FAILURES line; the end marker
# alone is NOT a pass (a run has reached the greeter with a failing probe).
# Echoes one human line. A log that exists but is unreadable is reported as
# exactly that — never as "no evidence".
qemu_probe_summary() { # $1 = serial log path
  local log=$1 f
  if [ ! -e "$log" ]; then
    echo "guest boot probe: no serial log"
    return 0
  fi
  if [ ! -r "$log" ]; then
    echo "guest boot probe: serial log exists but is NOT READABLE by this user (rerun as owner/root)"
    return 0
  fi
  if grep -q '^USB_BOOT_PROBE_END' "$log"; then
    f=$(tr -d '\r' < "$log" | sed -n 's/^USB_BOOT_CHECK_FAILURES=\([0-9][0-9]*\)$/\1/p' | tail -n 1)
    if [ -z "$f" ]; then
      echo "guest boot probe: VERDICT UNKNOWN (end marker but no USB_BOOT_CHECK_FAILURES line)"
    elif [ "$f" = 0 ]; then
      echo "guest boot probe: PASSED (failures=0)"
    else
      echo "guest boot probe: FAILED (failures=$f)"
    fi
  elif grep -q '^USB_BOOT_PROBE_BEGIN' "$log"; then
    echo "guest boot probe: started, no end marker yet"
  else
    echo "guest boot probe: no markers (guest boot success unverified)"
  fi
}
