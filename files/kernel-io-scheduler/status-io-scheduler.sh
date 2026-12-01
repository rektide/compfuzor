#!/bin/bash
set -eu

config=$(dirname -- "$(realpath -- "$0")")/../scheduler.conf
expected=mq-deadline
if [[ -e $config ]]; then
    if ! expected=$(cat -- "$config"); then exit 2; fi
fi
case $expected in
    mq-deadline|none|kyber|bfq) ;;
    *) printf 'Invalid configured scheduler: %s\n' "$expected" >&2; exit 2 ;;
esac

rc=0
shopt -s nullglob
printf 'Configured scheduler: %s\n' "$expected"
printf '%-14s %-14s %-8s %s\n' DEVICE ACTIVE STATE AVAILABLE
for disk in /sys/block/nvme[0-9]*n[0-9]* /sys/block/sd[a-z]*; do
    attr=$disk/queue/scheduler
    [[ -f $attr ]] || continue
    if ! IFS= read -r available < "$attr" || [[ ! $available =~ \[([^]]+)\] ]]; then
        printf '%s: could not read active scheduler\n' "${disk##*/}" >&2
        rc=2
        continue
    fi
    active=${BASH_REMATCH[1]}
    state=ok
    if [[ $active != "$expected" ]]; then
        state=drift
        if ((rc == 0)); then rc=1; fi
    fi
    printf '%-14s %-14s %-8s %s\n' "${disk##*/}" "$active" "$state" "$available"
done
exit "$rc"
