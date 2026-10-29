# zimenv channel module (phase 12): pnpm's global bin dirs on PATH, right
# after mise2-config (10) so it lands post-mise-activation in both shell
# modes. Sourced via the ZIM_MODULES machinery (gen_zim), not ETC_FILES.
# pnpm >= 12 uses $PNPM_HOME/bin as the global bin dir (ERR_PNPM_GLOBAL_BIN_DIR_
# NOT_IN_PATH); older tooling still resolves $PNPM_HOME itself, so both go on.
export PNPM_HOME="${PNPM_HOME:-$HOME/.local/share/pnpm}"
for _cf_pnpm_dir in "$PNPM_HOME/bin" "$PNPM_HOME"; do
  case ":$PATH:" in
    *":${_cf_pnpm_dir}:"*) ;;
    *) export PATH="${_cf_pnpm_dir}:$PATH" ;;
  esac
done
unset _cf_pnpm_dir
