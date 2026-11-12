#!/bin/bash
# bdr-grub.sh — install grub for BIOS/GPT into the target's bios_grub
# partition (the 1MiB one the universal layout reserves). UEFI targets are
# refused: their boot chain is the ESP/UKI path, not grub-pc.
#
# Shared source: installed by pivot-bdr.srv.pb AND shipped in the mkosi
# desktop toolkit. Edit files/pivot-bdr/bin/, not any rendered copy.
set -eu

DISK="${1:-${BDR_DISK:-/dev/vda}}"
if [ ! -d /sys/firmware/efi ]; then
  grub-install --target=i386-pc --recheck "$DISK"
else
  echo "warning: system is UEFI; this helper is BIOS/GPT only" >&2
  exit 1
fi
update-grub
echo "grub installed to $DISK (BIOS/GPT)" >&2
