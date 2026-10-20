set -euo pipefail
if [ "$#" -ne 1 ]; then
  echo "Usage: $0 /private/path/stock-wuuk.bin" >&2
  exit 2
fi
tool="${WUUK_DFU_BIN:-}"
[ -n "$tool" ] || tool={{ WUUK_DFU_BIN | quote }}
backup="$(realpath -m -- "$1")"
[ ! -e "$backup" ] && [ ! -L "$backup" ] && [ ! -e "$backup.sha256" ] && [ ! -L "$backup.sha256" ] || { echo "Refusing to overwrite a backup or checksum." >&2; exit 1; }
umask 077
temporary="$(mktemp "$(dirname -- "$backup")/.wuuk-backup.XXXXXX")"
trap 'rm -f -- "$temporary"' EXIT
"$tool" -i "${WUUK_DFU_DEVICE:-0}" -r "$temporary"
[ "$(stat -c %s -- "$temporary")" -eq 16777216 ] || { echo "Backup is not 16 MiB; not accepting it as a complete Y0510 backup." >&2; exit 1; }
# Hard-link publication fails rather than replacing a concurrently created backup.
ln -T -- "$temporary" "$backup"
(set -o noclobber; sha256sum -- "$backup" > "$backup.sha256")
printf 'Saved %s and its checksum. Keep both private and off-device.\n' "$backup"
