# zimenv channel module (phase 12): pnpm's global bin dir on PATH, right
# after mise2-config (10) so it lands post-mise-activation in both shell
# modes. Sourced via the ZIM_MODULES machinery (gen_zim), not ETC_FILES.
export PNPM_HOME="${PNPM_HOME:-$HOME/.local/share/pnpm}"
case ":$PATH:" in
  *":$PNPM_HOME:"*) ;;
  *) export PATH="$PNPM_HOME:$PATH" ;;
esac
