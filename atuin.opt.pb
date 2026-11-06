---
# atuin -- shell history with sync/search, VIA MISE (not a source build:
# the tool is a mise-registry binary; no rust toolchain needs to ride in
# the image). Two pieces:
#   install-atuin.sh (run: True, playbook time): ensures atuin is pinned
#     into mise2's shared global config -- conservative and
#     preserve-existing: probe the SELECTED GLOBAL config from the
#     deployment dir (a caller's project pin must not fake health), skip
#     when atuin already resolves so working declarations are never
#     rewritten, and only then `mise use -g atuin`. atuin is a plain
#     registry binary with no backend prerequisites.
#   ZIM_MODULES atuin (zimrc channel, phase 90): `atuin init zsh` AFTER
#     autosuggestions/syntax-highlighting (85) so its widgets compose
#     last; self-protecting (see files/atuin/atuin.zsh) so it is a no-op
#     when the host's zim-atuin (55) already initialized THIS shell.
- hosts: all
  vars:
    TYPE: atuin
    INSTANCE: main
    RUNTIME_FLOW_EXECUTION: true
    ZIM_MODULES:
      - name: atuin
        source: atuin.zsh
        channel: zimrc
        phase: 90
        comment: atuin shell integration, last of the widget-changers; self-protecting no-op when the host's zim-atuin (55) already initialized this shell.
    BINS:
      - name: install-atuin.sh
        run: True
        phase: packages
        bypass: [MISE]
        basedir: False
        content: |
          set -e
          export MISE_CONFIG_DIR="${MISE_CONFIG_DIR:-$HOME/.config/mise2/config}"
          # Controlled cwd: avoids the CALLER's project config overriding
          # the probe. Bounded assumption: the standard deployment DIR has
          # no mise config at or above it; an arbitrarily overridden DIR is
          # not universally guaranteed free of ancestor configs.
          cd "{{DIR}}"
          if mise which atuin >/dev/null 2>&1; then
            echo "atuin: already resolvable under MISE_CONFIG_DIR=$MISE_CONFIG_DIR (declaration preserved)"
            exit 0
          fi
          # `mise which` fails identically for UNDECLARED and
          # DECLARED-BUT-NOT-INSTALLED tools (inspected on the current
          # CLI); discriminate with the read-only listing first so an
          # existing pin whose binary is missing never falls through to
          # `mise use`, which would reset it (e.g. atuin 18.24.5 ->
          # latest). Only tool keys are followed by ':' in this JSON, so
          # the grep matches the tool under any backend alias.
          if mise ls --current --json 2>/dev/null | grep -Eq '"([^"]*:)?atuin" *:'; then
            echo "atuin: atuin is declared under MISE_CONFIG_DIR=$MISE_CONFIG_DIR but its binary is not installed; refusing to rewrite the declaration. Remedy: mise install atuin (installs the existing selection without changing config)" >&2
            exit 1
          fi
          mise use -g atuin
  tasks:
    - import_tasks: tasks/compfuzor.includes
