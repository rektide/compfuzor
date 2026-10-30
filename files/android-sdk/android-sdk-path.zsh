# android-sdk path wiring: prepend the user SDK's bin dirs to zsh's path.
# Companion to the android-sdk-env module (phase 10) which exports
# ANDROID_HOME/ANDROID_SDK_ROOT; the fallbacks keep this module safe in
# shells that load only this one. typeset -U keeps re-sourcing idempotent.
typeset -U path PATH
_android_sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-${HOME}/Android/Sdk}}"
path=(
  "${_android_sdk}/platform-tools"
  "${_android_sdk}/cmdline-tools/latest/bin"
  "${_android_sdk}/emulator"
  $path
)
unset _android_sdk
