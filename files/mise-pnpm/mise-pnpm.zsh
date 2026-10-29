# zimenv channel module (phase 12): pnpm's global bin dirs join PATH, right
# after mise2-config (10) so it lands post-mise-activation in both shell
# modes. Sourced via the ZIM_MODULES machinery (gen_zim), not ETC_FILES.
# pnpm >= 12 uses $PNPM_HOME/bin as the global bin dir (ERR_PNPM_GLOBAL_BIN_
# DIR_NOT_IN_PATH); older tooling still resolves $PNPM_HOME itself. They
# APPEND: pnpm add -g cmd-shims (npx tsx ...) must not shadow compfuzor's
# deployment bins at /usr/local/bin -- presence, not priority, is what
# pnpm's check needs.
export PNPM_HOME="${PNPM_HOME:-$HOME/.local/share/pnpm}"
for _cf_pnpm_dir in "$PNPM_HOME/bin" "$PNPM_HOME"; do
  case ":$PATH:" in
    *":${_cf_pnpm_dir}:"*) ;;
    *) export PATH="$PATH:${_cf_pnpm_dir}" ;;
  esac
done
unset _cf_pnpm_dir
