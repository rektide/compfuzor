set -euo pipefail
if [ "$#" -ne 3 ] || [ "$3" != --confirm-wuuk-y0510 ]; then
  echo "Usage: $0 sc401ai|sc4336p /private/path/stock-wuuk.bin --confirm-wuuk-y0510" >&2
  exit 2
fi
sensor="$1"
case "$sensor" in sc401ai|sc4336p) ;; *) echo "Confirm sc401ai or sc4336p before flashing." >&2; exit 2 ;; esac
tool="${WUUK_DFU_BIN:-}"
[ -n "$tool" ] || tool={{ WUUK_DFU_BIN | quote }}
backup="$(realpath -e -- "$2")"
image="$DIR/images/thingino-wuuk_y0510_t31x_${sensor}_ssv6158.bin"
if [ "$backup" -ef "$image" ]; then
  echo "The stock backup must be separate from the image being flashed." >&2
  exit 1
fi
for file in "$backup" "$image"; do
  [ -f "$file" ] && [ "$(stat -c %s -- "$file")" -eq 16777216 ] || { echo "Missing or incomplete 16 MiB file: $file" >&2; exit 1; }
  # Check the intended file, not arbitrary paths named in an edited checksum sidecar.
  if [ ! -s "$file.sha256" ] || ! read -r digest _ < "$file.sha256"; then
    echo "Missing or unreadable checksum: $file.sha256" >&2
    exit 1
  fi
  [[ "$digest" =~ ^[[:xdigit:]]{64}$ ]] || { echo "Invalid checksum: $file.sha256" >&2; exit 1; }
  printf '%s  %s\n' "$digest" "$file" | sha256sum --check --status
done
echo "Writing $sensor image to DFU index ${WUUK_DFU_DEVICE:-0}; backup: $backup" >&2
exec "$tool" -i "${WUUK_DFU_DEVICE:-0}" -w "$image" --verify
