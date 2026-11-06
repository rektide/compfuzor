# Probe a fresh normal shell, not the installer's inherited MISE_CONFIG_DIR.
# This catches a rendered/advertised contribution that was never imported: a
# matching inherited variable alone cannot mask a missing selection. With the
# canonical default root (mise's own native default) the root equality is
# satisfied by fallback as well as by import, so custom-root renders carry the
# discrimination and npm.package_manager remains the operative settings check.
if ! command -v zsh >/dev/null 2>&1; then
  echo "mise zsh: zsh is missing from PATH; cannot verify activation" >&2
  exit 1
fi
cd "$HOME"
env -u MISE_CONFIG_DIR -u COMPFUZOR_EMERGENCY zsh -c '
  expected=$1
  actual=${MISE_CONFIG_DIR:-${XDG_CONFIG_HOME:-$HOME/.config}/mise}
  if [[ ${actual:A} != ${expected:A} ]]; then
    print -u2 -r -- "mise zsh: config mismatch: expected $expected; fresh shell selected $actual"
    print -u2 -r -- "mise zsh: import this deployment with ZIM_HOST_DIR=<chosen-host> $3/bin/install-zim-user.sh"
    exit 1
  fi
  if ! command -v mise >/dev/null 2>&1; then
    print -u2 -- "mise zsh: mise is missing from the fresh shell PATH"
    exit 1
  fi
  manager=$(mise settings get npm.package_manager) || exit 1
  if [[ $manager != $2 ]]; then
    print -u2 -r -- "mise zsh: npm.package_manager is $manager; expected $2; rerun $3/bin/install-user.sh with the chosen ZIM_HOST_DIR"
    exit 1
  fi
  print -r -- "mise zsh: ok: config=$actual; npm.package_manager=$manager"
' mise-shell-status "${MISE_CONFIG_DIR:-{{mise_config_dir}}}" "${MISE_NPM_PACKAGE_MANAGER:-{{mise_npm_package_manager}}}" "{{DIR}}"
