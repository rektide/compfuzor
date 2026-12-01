#!/bin/bash
set -eu

usage() {
    cat <<'EOF'
Usage: apply.sh [--scheduler {mq-deadline|none|kyber|bfq}] [--dry-run] [DEVICE ...]
With no DEVICE arguments, select all whole nvme*n* and sd* disks.
DEVICE can be a kernel disk name, /dev path, or /dev/disk/by-id symlink.
The deployed scheduler.conf sets the default, otherwise use mq-deadline.
Run as root to make changes. This command does not change persistent policy.
EOF
}

scheduler=
dry_run=false
while (($#)); do
    case $1 in
        --scheduler|-s)
            if [[ -z ${2:-} ]]; then usage >&2; exit 2; fi
            scheduler=$2
            shift 2 ;;
        --dry-run|-n) dry_run=true; shift ;;
        --help|-h) usage; exit 0 ;;
        --) shift; break ;;
        -*) printf 'Unknown option: %s\n' "$1" >&2; exit 2 ;;
        *) break ;;
    esac
done

if [[ -z $scheduler ]]; then
    config=$(dirname -- "$(realpath -- "$0")")/scheduler.conf
    if [[ -f $config ]]; then
        scheduler=$(cat -- "$config")
    else
        scheduler=mq-deadline
    fi
fi
case $scheduler in
    mq-deadline|none|kyber|bfq) ;;
    *) printf 'Invalid scheduler: %s\n' "$scheduler" >&2; exit 2 ;;
esac
if ! $dry_run && ((EUID != 0)); then
    printf '%s\n' 'Run as root to apply the scheduler, or use --dry-run.' >&2
    exit 1
fi

disks=()
if (($#)); then
    # Resolve and validate every explicit target before touching any queue.
    for arg in "$@"; do
        disk=$arg
        if [[ $arg == /dev/* ]]; then
            if ! disk=$(realpath -e -- "$arg") || [[ $disk != /dev/* || ! -b $disk ]]; then
                printf 'Not a block device: %s\n' "$arg" >&2
                exit 2
            fi
            disk=${disk##*/}
        fi
        if [[ ! $disk =~ ^[[:alnum:]_][[:alnum:]_.!+-]*$ || ! -f /sys/block/$disk/queue/scheduler ]]; then
            printf 'Not a whole disk with a scheduler queue: %s\n' "$arg" >&2
            exit 2
        fi
        disks+=("$disk")
    done
else
    shopt -s nullglob
    for path in /sys/block/nvme[0-9]*n[0-9]* /sys/block/sd[a-z]*; do
        [[ -f $path/queue/scheduler ]] && disks+=("${path##*/}")
    done
fi

status=0
for disk in "${disks[@]}"; do
    attr=/sys/block/$disk/queue/scheduler
    if ! IFS= read -r current < "$attr"; then
        printf '%s: cannot read scheduler\n' "$disk" >&2
        status=1
    elif [[ $current == *"[$scheduler]"* ]]; then
        printf '%s: already %s\n' "$disk" "$scheduler"
    elif $dry_run; then
        printf '%s: would set %s (currently %s)\n' "$disk" "$scheduler" "$current"
    # The kernel can autoload scheduler modules on write, so do not reject a
    # choice just because it is not in the initial list of loaded schedulers.
    elif printf '%s\n' "$scheduler" > "$attr" &&
        IFS= read -r applied < "$attr" && [[ $applied == *"[$scheduler]"* ]]; then
        printf '%s: %s -> %s\n' "$disk" "$current" "$scheduler"
    else
        printf '%s: could not activate %s (was %s)\n' "$disk" "$scheduler" "$current" >&2
        status=1
    fi
done
exit "$status"
