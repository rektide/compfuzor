# Registration is staging, not bootloader activation. The receiver owns
# publication of its native defaults and regeneration of grub.cfg.
if [ {{ COMPRESS_BOOTLOADER | quote }} != grub ]; then
  echo 'compression: GRUB contribution inactive for this bootloader'
  exit 0
fi
: "${GRUB_RECEIVER_DIR:?GRUB_RECEIVER_DIR is required}"
[ -f "$GRUB_RECEIVER_DIR/etc/config.spec.json" ] || {
  echo 'compression: render grub.etc.pb first, or set COMPRESS_GRUB_RECEIVER to the intended receiver.' >&2
  exit 1
}
_cf_misebin_select node
env DIR="$GRUB_RECEIVER_DIR" "$NODE_BIN" "$GRUB_RECEIVER_DIR/bin/config-remote.mjs" put contributions \
  "$DIR/etc/grub-contribution.json" "50-${NAME}.json"
