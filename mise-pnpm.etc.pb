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
    BINS:
      # Runs at PLAYBOOK time (not an install lane): later playbooks'
      # build bins call `mise exec -- pnpm` and mise's PATH fallback must
      # never be exercised -- the /usr/local/bin/pnpm wrapper is on PATH.
      - name: install-pnpm.sh
        run: True
        phase: packages
        bypass: [MISE]
        basedir: False
        content: |
          set -e
          export MISE_CONFIG_DIR="${MISE_CONFIG_DIR:-{{mise2_config_dir}}}"
          mise use -g pnpm
          # Pin node globally too: `mise which` is project-aware, so
          # npm/npx (bundled with node) only resolve inside a node-pinned
          # tree unless the global config carries the pin. Non-login
          # execs run from anywhere; the wrappers depend on this.
          # (mise wants tool@version; bare "nodejs 26" is registry-parsed
          # as tool "26" and fails.)
          mise use -g nodejs@26
      # System-visible pnpm for non-login execs: one wrapper, mise stays
      # the single source of truth (no parallel corepack shim). Resolves
      # the REAL tool binary and execs it; `mise exec -- pnpm` here would
      # PATH-fallback to this very wrapper and exec-loop forever when
      # pnpm is not an installed tool (observed: same pid, ~250 hops/s,
      # hours of spin). Absent tool fails loudly instead.
      - name: pnpm
        global: True
        compose: False
        # basedir False is load-bearing: the bin preface otherwise cds to
        # $DIR before the body runs, and pnpm resolves its PROJECT from
        # cwd -- every `pnpm i`/`pnpm run` through the wrapper would act
        # on the mise-pnpm deployment dir instead of the caller's repo.
        basedir: False
        content: |
          #!/bin/sh
          export MISE_CONFIG_DIR="${MISE_CONFIG_DIR:-$HOME/.config/mise2/config}"
          export PNPM_HOME="${PNPM_HOME:-$HOME/.local/share/pnpm}"
          # Self-sufficient since the provision runner retired its env
          # injection: pnpm global ops demand PNPM_HOME's bin dirs ON PATH
          # (ERR_PNPM_GLOBAL_BIN_DIR_NOT_IN_PATH; pnpm >= 12 uses
          # $PNPM_HOME/bin, older layouts PNPM_HOME itself). /usr/local/bin
          # stays ahead: pnpm add -g cmd-shims must not shadow deployment
          # bins.
          case ":$PATH:" in *":$PNPM_HOME/bin:"*) ;; *) export PATH="$PATH:$PNPM_HOME/bin" ;; esac
          case ":$PATH:" in *":$PNPM_HOME:"*) ;; *) export PATH="$PATH:$PNPM_HOME" ;; esac
          pnpm_bin="$(mise which pnpm 2>/dev/null)" || pnpm_bin=""
          if [ -z "$pnpm_bin" ] || [ "$pnpm_bin" = "/usr/local/bin/pnpm" ] || [ ! -x "$pnpm_bin" ]; then
              echo "mise-pnpm: pnpm is not installed as a mise tool under MISE_CONFIG_DIR=$MISE_CONFIG_DIR (run: mise use -g pnpm)" >&2
              exit 127
          fi
          exec "$pnpm_bin" "$@"
      # npm/npx travel with mise's node installs (bundled); build systems
      # (cmake/ninja steps, pnpm cmd-shims) exec them bare, so they must
      # be system-visible for non-login execs. Same resolve-and-exec shape
      # and the same basedir False cwd guarantee as pnpm.
      - name: npm
        global: True
        compose: False
        basedir: False
        content: |
          #!/bin/sh
          export MISE_CONFIG_DIR="${MISE_CONFIG_DIR:-$HOME/.config/mise2/config}"
          npm_bin="$(mise which npm 2>/dev/null)" || npm_bin=""
          if [ -z "$npm_bin" ] || [ "$npm_bin" = "/usr/local/bin/npm" ] || [ ! -e "$npm_bin" ]; then
              echo "mise-pnpm: npm is not available under MISE_CONFIG_DIR=$MISE_CONFIG_DIR (install node via mise first)" >&2
              exit 127
          fi
          exec "$npm_bin" "$@"
      - name: npx
        global: True
        compose: False
        basedir: False
        content: |
          #!/bin/sh
          export MISE_CONFIG_DIR="${MISE_CONFIG_DIR:-$HOME/.config/mise2/config}"
          npx_bin="$(mise which npx 2>/dev/null)" || npx_bin=""
          if [ -z "$npx_bin" ] || [ "$npx_bin" = "/usr/local/bin/npx" ] || [ ! -e "$npx_bin" ]; then
              echo "mise-pnpm: npx is not available under MISE_CONFIG_DIR=$MISE_CONFIG_DIR (install node via mise first)" >&2
              exit 127
          fi
          exec "$npx_bin" "$@"
  tasks:
    - import_tasks: tasks/compfuzor.includes
