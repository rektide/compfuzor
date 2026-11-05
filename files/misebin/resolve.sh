# Shared by target-side pin discovery and the generated misebin helper.
# No installation, no shell evaluation of arguments, no changes to PATH.
_cf_misebin_probe() {
  local candidate="$1" check="$2" resolved
  [ -x "$candidate" ] || return 1
  resolved="$(readlink -f -- "$candidate")" || return 1
  # A shim is still HOME-sensitive even after readlink. Ask mise for its
  # selected installation instead; never pin the shim itself.
  case "$candidate:$resolved" in */shims/*) return 1 ;; esac
  case "$check" in
    executable) ;;
    node-typescript)
      "$resolved" -e 'if (!process.features.typescript) process.exit(1)' >/dev/null 2>&1 || return 1 ;;
    *) printf 'misebin: unknown check: %s\n' "$check" >&2; return 1 ;;
  esac
  printf '%s\n' "$resolved"
}

_cf_misebin_resolve() {
  local tool="$1" check="${2:-executable}" key pin user home candidate resolved mise
  [[ "$tool" =~ ^[a-zA-Z][a-zA-Z0-9_-]*$ ]] || { echo 'misebin: invalid tool name' >&2; return 1; }
  case "$check" in executable) ;; node-typescript) [ "$tool" = node ] || return 1 ;; *) echo 'misebin: unknown check' >&2; return 1 ;; esac
  key="${tool^^}_BIN"; key="${key//-/_}"
  pin="${!key:-}"
  if [ -n "$pin" ]; then
    if [[ "$pin" = /* ]] && resolved="$(_cf_misebin_probe "$pin" "$check")"; then
      printf '%s\n' "$resolved"; return 0
    fi
    printf 'misebin: %s=%s is not a usable %s (%s); override the pin or re-render.\n' "$key" "$pin" "$tool" "$check" >&2
    return 1
  fi
  user="${SUDO_USER:-$(id -un)}"
  home="$(getent passwd "$user" | cut -d: -f6)" || return 1
  mise="$(command -v mise || true)"
  [ -x "$mise" ] || mise="$home/.local/bin/mise"
  if [ -x "$mise" ]; then
    if [ "$(id -u)" = 0 ] && [ "$user" != root ]; then
      # Consult the user's selection as that user, not root reading/executing
      # foreign mise configuration. In normal operation the render pin wins.
      candidate="$(runuser -u "$user" -- "$mise" which "$tool" 2>/dev/null || true)"
    else
      candidate="$("$mise" which "$tool" 2>/dev/null || true)"
    fi
    if [ -n "$candidate" ] && resolved="$(_cf_misebin_probe "$candidate" "$check")"; then
      printf '%s\n' "$resolved"; return 0
    fi
  fi
  candidate="$(command -v "$tool" || true)"
  if [ -n "$candidate" ] && resolved="$(_cf_misebin_probe "$candidate" "$check")"; then
    printf '%s\n' "$resolved"; return 0
  fi
  # Last-resort installed-version discovery, not an imitation of mise's
  # project selection. Explicit pins work with nonstandard mise layouts.
  while IFS= read -r candidate; do
    if resolved="$(_cf_misebin_probe "$candidate" "$check")"; then
      printf '%s\n' "$resolved"; return 0
    fi
  done < <(
    shopt -s nullglob
    for candidate in "$home"/.local/share/mise/installs/"$tool"/*/bin/"$tool"; do printf '%s\n' "$candidate"; done | LC_ALL=C sort -Vr
  )
  printf 'misebin: no usable %s (%s) for %s; set %s explicitly.\n' "$tool" "$check" "$user" "$key" >&2
  return 1
}
