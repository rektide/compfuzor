---
# atuin -- shell history with sync/search, VIA MISE (not a source build:
# the tool is a mise-registry binary; no rust toolchain needs to ride in
# the image). Two pieces:
#   install-atuin.sh (run: True, playbook time): pins atuin into mise2's
#     shared global config, so every mise-activated shell resolves it.
#   ZIM_MODULES atuin (zimrc channel, phase 90): `atuin init zsh` AFTER
#     autosuggestions/syntax-highlighting (85) so its widgets compose
#     last; guarded so shells work before/without the tool.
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
        comment: atuin shell integration, last of the widget-changers (after syntax highlighting at 85).
    BINS:
      - name: install-atuin.sh
        run: True
        phase: packages
        bypass: [MISE]
        basedir: False
        content: |
          set -e
          export MISE_CONFIG_DIR="${MISE_CONFIG_DIR:-$HOME/.config/mise2/config}"
          mise use -g atuin
  tasks:
    - import_tasks: tasks/compfuzor.includes
