#!/usr/bin/env bash
# Read-only audio inventory. Run on donor after booting Linux; redirect stdout
# to a file. No mixer, module, power, codec, or firmware settings are changed.
set -u

section() { printf '\n## %s\n' "$1"; }
optional() {
  if command -v "$1" >/dev/null 2>&1; then
    "$@" 2>&1 || printf 'Diagnostic unavailable (exit %s): %s\n' "$?" "$*"
  else
    printf 'Command not installed: %s\n' "$1"
  fi
}

section 'Kernel'
uname -a
section 'Machine identity (no serial numbers)'
for field in sys_vendor product_name product_version board_name bios_version; do
  path="/sys/class/dmi/id/$field"
  [[ -r "$path" ]] && printf '%s: %s\n' "$field" "$(< "$path")"
done
section 'Audio PCI hardware and driver'
optional lspci -nnk -s 00:1f.3
section 'ALSA cards and playback hardware'
for path in /proc/asound/cards /proc/asound/pcm; do
  [[ -r "$path" ]] && cat "$path"
done
optional aplay -l
section 'HDA codec state'
shopt -s nullglob
for path in /proc/asound/card*/codec\#*; do
  printf '\n### %s\n' "$path"
  cat "$path"
done
section 'Mixer state (read only)'
for card in /proc/asound/card[0-9]*; do
  [[ -d "$card" ]] || continue
  optional amixer -c "${card##*card}" contents
done
section 'Loaded audio modules'
optional lsmod | grep -Ei 'snd|sound|sof|avs' || true
section 'Selected module parameters'
for path in /sys/module/snd_intel_dspcfg/parameters/dsp_driver \
            /sys/module/snd_hda_intel/parameters/model \
            /sys/module/snd_hda_intel/parameters/power_save \
            /sys/module/snd_sof_intel_hda_common/parameters/hda_model; do
  [[ -r "$path" ]] && printf '%s: %s\n' "$path" "$(< "$path")"
done
section 'PipeWire device routing'
optional wpctl status
section 'Audio kernel diagnostics (may require sudo to read)'
if command -v dmesg >/dev/null 2>&1; then
  dmesg 2>&1 | grep -Ei 'snd|sof|avs|hda|audio|realtek|firmware|permission|not permitted' || true
fi
