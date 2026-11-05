---
# Standalone receiver. Rendering never installs GRUB or changes boot state.
- hosts: all
  vars:
    TYPE: grub
    INSTANCE: main
    BINS_RUN_BYPASS: true
    GLOBAL_BINS_BYPASS: true
    MISE_BIN_PINS: {node: {check: node-typescript}}
    GRUB_DEFAULTS_DIR: /etc/default/grub.d
    GRUB_DROPIN_NAME: 90-compfuzor.cfg
    GRUB_CFG: /boot/grub/grub.cfg
    GRUB_MKCONFIG: grub-mkconfig
    GRUB_SCRIPT_CHECK: grub-script-check
    # Basic local contribution, deliberately empty by default. Providers put
    # named JSON fragments into the same receiver through config-remote.mjs.
    GRUB_SETTINGS: {}
    GRUB_KERNEL: {}
    GRUB_DEFAULT_KERNEL: {}
    GRUB_ROOTFLAGS: {}
    ETC_DIRS: [grub.d]
    ETC_FILES:
      - name: grub.d/00-local.json
        json:
          settings: "{{GRUB_SETTINGS}}"
          kernel: "{{GRUB_KERNEL}}"
          default_kernel: "{{GRUB_DEFAULT_KERNEL}}"
          rootflags: "{{GRUB_ROOTFLAGS}}"
    CONFIG_CONTEXT: canonical
    CONFIG_CONTEXTS_BYPASS: true
    CONFIG_INSTALL_OWNER: grub
    CONFIGS:
      grub-defaults.cfg:
        name: grub
        processor: {command: process-grub.sh}
        validate: 'sh -n "$CONFIG_CANDIDATE"'
        inputs:
          - glob: grub.d/*.json
            name: contributions
            remote: true
    ENV:
      GRUB_CFG: "{{GRUB_CFG}}"
      GRUB_MKCONFIG: "{{GRUB_MKCONFIG}}"
      GRUB_SCRIPT_CHECK: "{{GRUB_SCRIPT_CHECK}}"
      GRUB_DROPIN_PATH: "{{GRUB_DEFAULTS_DIR}}/{{GRUB_DROPIN_NAME}}"
    ENV_LIST: [GRUB_CFG, GRUB_MKCONFIG, GRUB_SCRIPT_CHECK]
    STATUSES:
      - {name: status-grub.sh, exit2: error}
    BINS:
      - name: assemble.ts
        raw: true
      - name: process-grub.sh
        deployment_rooted: true
        helpers: &mise_node [{name: misebin, args: {tools: {node: {check: node-typescript}}}}]
        compose: false
      - name: assemble-grub.sh
        deployment_rooted: true
        helpers: *mise_node
        compose: false
      - name: install-grub.sh
        deployment_rooted: true
        helpers: *mise_node
      - name: apply-grub.sh
        deployment_rooted: true
        helpers: *mise_node
      - name: status-grub.sh
        deployment_rooted: true
        helpers: *mise_node
    README: |
      # GRUB configuration receiver

      Toolkit only; it never installs a bootloader, changes firmware boot
      order, or reboots. No host-name assumptions or Btrfs dependency.

          bash bin/assemble-grub.sh       # stage and validate the selected inputs
          sudo bash bin/install.sh       # publish our one native defaults drop-in
          sudo bash bin/apply.sh         # regenerate/check/replace existing grub.cfg
          bash bin/status.sh             # installed defaults, not proof of a boot

      Contributions: bin/config-remote.mjs put contributions PRODUCER.json NAME.json
      Registration rebuilds staged canonical output only. Enable/disable/remove
      remain explicit receiver operations. Other /etc/default/grub.d files stay.
      Guide: ~/src/compfuzor/doc/grub/README.md.
  tasks:
    - name: Validate GRUB receiver destinations
      ansible.builtin.assert:
        that:
          - GRUB_DEFAULTS_DIR is match('^/')
          - GRUB_CFG is match('^/')
          - GRUB_DROPIN_NAME is match('^[a-zA-Z0-9_-]+\.cfg$')
    - import_tasks: tasks/compfuzor.includes
