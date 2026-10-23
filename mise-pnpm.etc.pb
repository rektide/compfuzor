---
# mise-pnpm -- pnpm provisioned BY mise, with the Zim/env context that makes
# PNPM_HOME (+ PATH) real in interactive shells, non-interactive shells, and
# non-login execs (provision install lanes) alike.
#
#   ZIM_MODULES (zimenv channel, phase 12 -- right after mise2-config's 10):
#     export PNPM_HOME + PATH prepend, so every zim-hosted shell agrees.
#   ENV/ENV_LIST: the same vars as env files (EnvironmentFile consumers).
#   bin/pnpm (global): an mise-exec wrapper -- non-login execs (nspawn
#     install lanes, cron) have no zim context, so pnpm must be on the
#     system PATH; the wrapper keeps a single source of truth (mise's
#     install) instead of a second corepack shim.
#
# This replaces the provision runner's ad-hoc PNPM_HOME/PATH injection:
# once proven in-machine, etc/provision/<machine> lists mise-pnpm.etc.pb
# after mise2.opt.pb and the runner's PNPM_ENV block retires.
- hosts: all
  vars:
    TYPE: mise-pnpm
    INSTANCE: main
    RUNTIME_FLOW_EXECUTION: true
    # Shared mise config root with mise2: `mise use -g pnpm` lands in the
    # same global config the house mise2 setup activates, so shells see one
    # toolset.
    mise2_config_dir: "$HOME/.config/mise2/config"
    ENV:
      PNPM_HOME: "$HOME/.local/share/pnpm"
      MISE_CONFIG_DIR: "{{mise2_config_dir}}"
    ENV_LIST:
      - PNPM_HOME
      - MISE_CONFIG_DIR
    ZIM_MODULES:
      - name: mise-pnpm
        source: mise-pnpm.zsh
        channel: zimenv
        phase: 12
        comment: PNPM_HOME + PATH entry, right after mise2-config (10) so it lands post-mise-activation in both shell modes.
    ETC_FILES:
      - name: mise-pnpm.zsh
        content: |
          # zimenv channel module (phase 12): pnpm's global bin dir on PATH.
          export PNPM_HOME="${PNPM_HOME:-$HOME/.local/share/pnpm}"
          case ":$PATH:" in
            *":$PNPM_HOME:"*) ;;
            *) export PATH="$PNPM_HOME:$PATH" ;;
          esac
    BINS:
      - name: install-pnpm.sh
        action: install
        basedir: False
        content: |
          set -e
          export MISE_CONFIG_DIR="${MISE_CONFIG_DIR:-{{mise2_config_dir}}}"
          mise use -g pnpm
      # System-visible pnpm for non-login execs: one wrapper, mise stays
      # the single source of truth (no parallel corepack shim).
      - name: pnpm
        global: True
        compose: False
        content: |
          #!/bin/sh
          export MISE_CONFIG_DIR="${MISE_CONFIG_DIR:-$HOME/.config/mise2/config}"
          exec mise exec -- pnpm "$@"
  tasks:
    - import_tasks: tasks/compfuzor.includes
