# zimenv channel module (phase 26): export PNPM_HOME and APPEND pnpm's
# global bin dirs, after mise activation (20) and user-bin (25). Appended,
# never prepended: pnpm add -g cmd-shims must not shadow compfuzor's
# deployment bins at /usr/local/bin or the account's user bins -- presence,
# not priority, is what pnpm's ERR_PNPM_GLOBAL_BIN_DIR_NOT_IN_PATH check
# needs (pnpm >= 12 uses $PNPM_HOME/bin; older tooling still resolves
# $PNPM_HOME itself). Landing after activation is about honest ordering,
# not survival: mise's precmd/chpwd hook recomputes preserve live PATH
# entries they do not manage, and non-interactive shims mode never
# rewrites PATH. Sourced via the ZIM_MODULES machinery (gen_zim) in both
# shell modes -- the zimenv channel rides .zshenv.
export PNPM_HOME="${PNPM_HOME:-$HOME/.local/share/pnpm}"
for _cf_pnpm_dir in "$PNPM_HOME/bin" "$PNPM_HOME"; do
  case ":$PATH:" in
    *":${_cf_pnpm_dir}:"*) ;;
    *) export PATH="$PATH:${_cf_pnpm_dir}" ;;
  esac
done
unset _cf_pnpm_dir
