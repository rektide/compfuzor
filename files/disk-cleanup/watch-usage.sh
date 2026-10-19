#!/bin/bash
# Hourly / free-space sampler for disk-cleanup's watch-usage timer.
# One line per run -- ISO timestamp + `df -m /` numbers (1MiB blocks) --
# to stdout; the user service's journal is the record (query with
# journalctl --user -u disk-cleanup-main-watch-usage.service, or grep
# the unit across boots). Read-only: no deletion path, no state files.
set -euo pipefail
printf '%s %s\n' "$(date -Is)" "$(df -m --output=source,size,used,avail,pcent,target / | tail -n 1)"
