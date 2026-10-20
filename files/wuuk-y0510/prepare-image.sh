# Stage a supplied Aperto full-flash image; never choose a sensor or release implicitly.
set -euo pipefail
if [ "$#" -ne 3 ]; then
  echo "Usage: $0 sc401ai|sc4336p IMAGE_PATH_OR_HTTPS_URL SHA256" >&2
  exit 2
fi
sensor="$1"
case "$sensor" in sc401ai|sc4336p) ;; *) echo "Confirm sc401ai or sc4336p; sensor auto-detection is not available." >&2; exit 2 ;; esac
source_image="$2"
digest="$3"
[[ "$digest" =~ ^[[:xdigit:]]{64}$ ]] || { echo "An explicit 64-digit SHA-256 is required." >&2; exit 2; }
profile="wuuk_y0510_t31x_${sensor}_ssv6158"
mkdir -p -- "$DIR/images"
image="$DIR/images/thingino-$profile.bin"
temporary="$(mktemp "$DIR/images/.$profile.XXXXXX")"
trap 'rm -f -- "$temporary"' EXIT
case "$source_image" in
  https://*) curl --fail --location --proto '=https' --proto-redir '=https' --max-filesize 16777216 --output "$temporary" -- "$source_image" ;;
  *://*) echo "Only local paths and HTTPS image URLs are accepted." >&2; exit 2 ;;
  *) cp -- "$source_image" "$temporary" ;;
esac
printf '%s  %s\n' "$digest" "$temporary" | sha256sum --check --status
[ "$(stat -c %s -- "$temporary")" -eq 16777216 ] || { echo "Expected a 16 MiB full-flash Y0510 image, not a partition/update image." >&2; exit 1; }
mv -- "$temporary" "$image"
sha256sum -- "$image" > "$image.sha256"
printf 'Staged %s. No camera was accessed.\n' "$image"
