# CONFIG owns the staged fragment, including candidate shell validation.
# This leaf installs one declared native drop-in; update-grub is opt-in.
if [ "$(id -u)" -ne 0 ]; then
  _cf_misebin_select node
  exec sudo -n env NODE_BIN="$NODE_BIN" GRUB_UPDATE="${GRUB_UPDATE:-0}" "$0" "$@"
fi
_cf_misebin node "$DIR/bin/config-assemble.sh" --context canonical compress-grub
install -D -m 0644 "$DIR/etc/grub-rootflags.cfg" /etc/default/grub.d/90-compfuzor-compress.cfg
if [ "${GRUB_UPDATE:-0}" = 1 ]; then
  update-grub
else
  echo 'GRUB drop-in installed; grub.cfg is unchanged. Run with GRUB_UPDATE=1 to regenerate.' >&2
fi
