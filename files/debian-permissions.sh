# Root-directory group access; no recursive ownership or mode changes.
group={{ debian_write_group | quote }}
mode=apply
usage() {
  cat <<'EOF'
Usage: install-permissions.sh [--dry-run | --check] [--group GROUP] [--] [DIRECTORY...]

Create missing directories, chgrp their roots to the chosen group, and chmod
g+w. Preserve existing owners and every other mode bit; never recurse.
Explicit directories replace the rendered default list. Paths must be absolute.
Symlink arguments operate on the referenced directory, as normal chgrp/chmod do.

--dry-run prints planned commands without sudo or mutations.
--check reports group/write drift (exit 0 clean, 1 drift, 2 invalid invocation).
--group overrides the rendered group (staff by default on Debian).
Apply uses sudo when not root. Group membership and sudoers are managed separately.
EOF
}
while [ "$#" -gt 0 ]; do
  case "$1" in
    --dry-run|--check)
      [ "$mode" = apply ] || { echo 'choose only one of --dry-run and --check' >&2; exit 2; }
      mode=${1#--}; shift ;;
    --group)
      [ "$#" -ge 2 ] && [ -n "$2" ] || { echo '--group needs a group name' >&2; exit 2; }
      group=$2; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    --) shift; break ;;
    -*) echo "unknown option: $1" >&2; exit 2 ;;
    *) break ;;
  esac
done
group_record=$(getent group "$group") || { echo "group does not exist: $group" >&2; exit 2; }
IFS=: read -r group_name _ group_id _ <<< "$group_record"
if [ "$#" -gt 0 ]; then
  dirs=("$@")
else
  dirs=({{ debian_write_dirs | map('quote') | join(' ') }})
fi
# Validate the entire request before changing any directory.
for dir in "${dirs[@]}"; do
  [[ $dir == /* ]] || { echo "directory must be absolute: $dir" >&2; exit 2; }
  if { [ -e "$dir" ] || [ -L "$dir" ]; } && [ ! -d "$dir" ]; then
    echo "not a directory: $dir" >&2
    exit 2
  fi
done
privilege=()
if [ "$mode" = apply ] && [ "$EUID" -ne 0 ]; then
  privilege=(sudo)
fi
rc=0
for dir in "${dirs[@]}"; do
  exists=0
  group_ok=0
  write_ok=0
  if [ -d "$dir" ]; then
    exists=1
    read -r actual_group actual_mode < <(stat -Lc '%g %a' -- "$dir")
    [ "$actual_group" = "$group_id" ] && group_ok=1
    if (( (8#$actual_mode & 0020) != 0 )); then write_ok=1; fi
  fi
  if [ "$mode" = check ]; then
    if [ "$exists$group_ok$write_ok" = 111 ]; then
      printf 'ok: %s (group=%s, group-writable)\n' "$dir" "$group_name"
    else
      printf 'drift: %s (exists=%s, group=%s, group-write=%s; expected %s + g+w)\n' "$dir" "$exists" "$group_ok" "$write_ok" "$group_name"
      rc=1
    fi
    continue
  fi
  if [ "$mode" = dry-run ]; then
    [ "$exists" -eq 1 ] || printf 'would run: install -d -- %q\n' "$dir"
    [ "$group_ok" -eq 1 ] || printf 'would run: chgrp -- %q %q\n' "$group_name" "$dir"
    [ "$write_ok" -eq 1 ] || printf 'would run: chmod g+w -- %q\n' "$dir"
    [ "$exists$group_ok$write_ok" != 111 ] || printf 'unchanged: %s\n' "$dir"
    continue
  fi
  if [ "$exists" -eq 0 ]; then
    "${privilege[@]}" install -d -- "$dir" || { rc=1; continue; }
  fi
  if [ "$group_ok" -eq 0 ]; then
    "${privilege[@]}" chgrp -- "$group_name" "$dir" || { rc=1; continue; }
  fi
  if [ "$write_ok" -eq 0 ]; then
    "${privilege[@]}" chmod g+w -- "$dir" || { rc=1; continue; }
  fi
  printf 'ok: %s (group=%s, group-writable)\n' "$dir" "$group_name"
done
exit "$rc"
