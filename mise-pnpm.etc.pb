---
# mise-pnpm -- pnpm provisioned BY mise, with the Zim/env context that makes
# PNPM_HOME (+ PATH) real in interactive shells, non-interactive shells, and
# non-login execs (provision install lanes) alike.
#
#   ZIM_MODULES (zimenv channel, phase 26 -- after zim-mise activation (20)
#     and user-bin (25)): export PNPM_HOME + APPEND its bin dirs. Appended,
#     never prepended: pnpm add -g cmd-shims must not shadow deployment or
#     user bins. Landing after activation is honest about ordering -- mise's
#     hook recomputes (precmd/chpwd) preserve live PATH entries they do not
#     manage, so appended dirs survive both interactive hook churn and the
#     non-interactive shims mode (which never rewrites PATH).
#   ENV/ENV_LIST: the same vars as env files (EnvironmentFile consumers).
#   bin/pnpm (global): an mise-exec wrapper -- non-login execs (nspawn
#     install lanes, cron) have no zim context, so pnpm must be on the
#     system PATH; the wrapper keeps a single source of truth (mise's
#     install) instead of a second corepack shim.
#
# This replaces the provision runner's ad-hoc PNPM_HOME/PATH injection:
# once proven in-machine, etc/provision/<machine> lists mise-pnpm.etc.pb
# after mise.opt.pb and the runner's PNPM_ENV block retires.
- hosts: all
  vars:
    TYPE: mise-pnpm
    INSTANCE: main
    RUNTIME_FLOW_EXECUTION: true
    # Shared mise config root with the house mise setup: `mise use -g pnpm`
    # lands in the same global config mise.opt.pb activates, so shells see
    # one toolset. Explicit caller MISE_CONFIG_DIR wins at every consumer.
    mise_config_dir: "${XDG_CONFIG_HOME:-$HOME/.config}/mise"
    ENV:
      PNPM_HOME: "$HOME/.local/share/pnpm"
      MISE_CONFIG_DIR: "{{mise_config_dir}}"
    ENV_LIST:
      - PNPM_HOME
      - MISE_CONFIG_DIR
    ZIM_MODULES:
      - name: mise-pnpm
        source: mise-pnpm.zsh
        channel: zimenv
        phase: 26
        comment: PNPM_HOME + appended bin dirs, after mise activation (20) and user-bin (25); appends survive hook recomputes in both shell modes.
    BINS:
      # Runs at PLAYBOOK time (not an install lane): later playbooks'
      # build bins call `mise exec -- pnpm` and mise's PATH fallback must
      # never be exercised -- the /usr/local/bin/pnpm wrapper is on PATH.
      # Conservative and preserve-existing: probe the SELECTED GLOBAL
      # config from the deployment dir (a caller's project pin must not
      # fake health); skip entirely when pnpm already resolves so working
      # declarations and pins (npm:pnpm backend, node selection) are never
      # rewritten; when missing, bootstrap the operator's npm:pnpm backend
      # -- never bare `pnpm` (registry-resolved to a win32 asset on this
      # host class) and never an implicit node pin. The npm backend needs a
      # usable node/npm; that absence fails loudly instead.
      - name: install-pnpm.sh
        run: True
        phase: packages
        bypass: [MISE]
        content: |
          set -e
          export MISE_CONFIG_DIR="${MISE_CONFIG_DIR:-{{mise_config_dir}}}"
          # Controlled cwd: avoids the CALLER's project config overriding
          # the probe. Bounded assumption: the standard deployment DIR has
          # no mise config at or above it; an arbitrarily overridden DIR is
          # not universally guaranteed free of ancestor configs.
          cd "{{DIR}}"
          if mise which pnpm >/dev/null 2>&1; then
            echo "mise-pnpm: pnpm already resolvable under MISE_CONFIG_DIR=$MISE_CONFIG_DIR (declaration preserved)"
            exit 0
          fi
          # `mise which` fails identically for UNDECLARED and
          # DECLARED-BUT-NOT-INSTALLED tools (inspected on the current
          # CLI: mise ls --current <key> --json is [] in the first case
          # and carries installed:false in the second). Discriminate with
          # the read-only listing before touching anything: an existing
          # selection whose binary is missing must never fall through to
          # `mise use`, which would reset the operator's pin/backend
          # (e.g. npm:pnpm 12.7.0 -> latest). A missing declaration is
          # distinct from a FAILED observation: the inventory is captured
          # (no producer pipe -- under pipefail a grep -q early exit can
          # SIGPIPE mise ls and reject a legitimate match), mise ls
          # failure or empty output exits nonzero instead of reading as
          # "undeclared", and mise ls stderr passes through unswallowed.
          if ! inventory="$(mise ls --current --json)"; then
            echo "mise-pnpm: failed to inspect the selected config under MISE_CONFIG_DIR=$MISE_CONFIG_DIR (mise ls exited nonzero); refusing to guess whether pnpm is declared -- no declaration was changed" >&2
            exit 1
          fi
          if [ -z "$inventory" ]; then
            echo "mise-pnpm: mise ls returned no inventory under MISE_CONFIG_DIR=$MISE_CONFIG_DIR; refusing to guess whether pnpm is declared -- no declaration was changed" >&2
            exit 1
          fi
          # Name-shape heuristic qualified to the inspected inventory:
          # matches the tool key exactly as observed for this
          # deployment's commissioned paths (`pnpm`, `npm:pnpm`) and
          # backend-qualified keys of the same inspected `backend:tool`
          # shape; it is not a semantic alias resolver. Only tool keys
          # are followed by ':' in this JSON.
          if grep -Eq '"([^"]*:)?pnpm" *:' <<<"$inventory"; then
            echo "mise-pnpm: pnpm is declared under MISE_CONFIG_DIR=$MISE_CONFIG_DIR but its binary is not installed; refusing to rewrite the declaration. Remedy: mise install <declared pnpm name> (e.g. mise install npm:pnpm) installs the existing selection without changing config" >&2
            exit 1
          fi
          if ! mise which npm >/dev/null 2>&1; then
            # Fresh-machine bootstrap: when NOTHING has declared node yet
            # there is no operator pin to preserve, so declare node here
            # and continue (the in-machine provision lane hits exactly
            # this: mise.opt.pb installs mise but no tools, and this bin
            # runs at playbook time, before any tool-declaring playbook).
            # A DECLARED-but-uninstalled node skips this and keeps the
            # refusal below -- the existing selection must not be reset.
            if ! grep -Eq '"([^"]*:)?node" *:' <<<"$inventory"; then
              echo "mise-pnpm: node is not declared under MISE_CONFIG_DIR=$MISE_CONFIG_DIR (fresh machine); declaring node"
              mise use -g node || {
                echo "mise-pnpm: fresh-machine node bootstrap failed (mise use -g node); no declaration was left half-written that pnpm depends on -- fix node, then rerun" >&2
                exit 1
              }
            fi
            if ! mise which npm >/dev/null 2>&1; then
              echo "mise-pnpm: pnpm is not declared and npm is not resolvable under MISE_CONFIG_DIR=$MISE_CONFIG_DIR; node is declared but not installed -- run mise install node (preserves the declaration), then rerun" >&2
              exit 1
            fi
          fi
          mise use -g npm:pnpm
      # System-visible pnpm for non-login execs: one wrapper, mise stays
      # the single source of truth (no parallel corepack shim). Resolves
      # the REAL tool binary and execs it; `mise exec -- pnpm` here would
      # PATH-fallback to this very wrapper and exec-loop forever when
      # pnpm is not an installed tool (observed: same pid, ~250 hops/s,
      # hours of spin). `mise which` does not PATH-fallback (it errors),
      # but the resolved self path and the global symlink name are both
      # refused so a future fallback cannot loop. Absent tool fails
      # loudly instead.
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
          export MISE_CONFIG_DIR="${MISE_CONFIG_DIR:-{{mise_config_dir}}}"
          export PNPM_HOME="${PNPM_HOME:-$HOME/.local/share/pnpm}"
          # Self-sufficient since the provision runner retired its env
          # injection: pnpm global ops demand PNPM_HOME's bin dirs ON PATH
          # (ERR_PNPM_GLOBAL_BIN_DIR_NOT_IN_PATH; pnpm >= 12 uses
          # $PNPM_HOME/bin, older layouts PNPM_HOME itself). /usr/local/bin
          # stays ahead: pnpm add -g cmd-shims must not shadow deployment
          # bins.
          case ":$PATH:" in *":$PNPM_HOME/bin:"*) ;; *) export PATH="$PATH:$PNPM_HOME/bin" ;; esac
          case ":$PATH:" in *":$PNPM_HOME:"*) ;; *) export PATH="$PATH:$PNPM_HOME" ;; esac
          self="$(readlink -f "$0")"
          pnpm_bin="$(mise which pnpm 2>/dev/null)" || pnpm_bin=""
          if [ -z "$pnpm_bin" ] || [ ! -x "$pnpm_bin" ] || [ "$pnpm_bin" = "/usr/local/bin/pnpm" ] || [ "$pnpm_bin" = "$self" ]; then
              echo "mise-pnpm: pnpm is not installed as a mise tool under MISE_CONFIG_DIR=$MISE_CONFIG_DIR (run: mise use -g npm:pnpm)" >&2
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
          export MISE_CONFIG_DIR="${MISE_CONFIG_DIR:-{{mise_config_dir}}}"
          self="$(readlink -f "$0")"
          npm_bin="$(mise which npm 2>/dev/null)" || npm_bin=""
          if [ -z "$npm_bin" ] || [ ! -e "$npm_bin" ] || [ "$npm_bin" = "/usr/local/bin/npm" ] || [ "$npm_bin" = "$self" ]; then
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
          export MISE_CONFIG_DIR="${MISE_CONFIG_DIR:-{{mise_config_dir}}}"
          self="$(readlink -f "$0")"
          npx_bin="$(mise which npx 2>/dev/null)" || npx_bin=""
          if [ -z "$npx_bin" ] || [ ! -e "$npx_bin" ] || [ "$npx_bin" = "/usr/local/bin/npx" ] || [ "$npx_bin" = "$self" ]; then
              echo "mise-pnpm: npx is not available under MISE_CONFIG_DIR=$MISE_CONFIG_DIR (install node via mise first)" >&2
              exit 127
          fi
          exec "$npx_bin" "$@"
  tasks:
    - import_tasks: tasks/compfuzor.includes
