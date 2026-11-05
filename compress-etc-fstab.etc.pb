---
- hosts: all
  vars:
    TYPE: compress
    INSTANCE: etc-fstab
    # These are observed machine policies, not bootloader auto-detection.
    # Nano's active systemd-boot entry was verified with bootctl on Nov 5;
    # its leftover /boot/grub/grub.cfg did NOT mean GRUB was booting it.
    COMPRESS_HOSTS:
      workhorse:
        level: "7"
        bootloader: systemd-boot
        root_subvol: /root
        mounts: [/, /mnt/darkstar, /mnt/alchemical]
      nanomachine:
        level: "5"
        bootloader: systemd-boot
        root_subvol: /root/default/voodoowarez/amd64
        mounts: [/, /mnt/bitblaster, /mnt/keepstar]
    COMPRESS_HOST: "{{ COMPRESS_HOSTS[ansible_hostname] | mandatory }}"
    # Environment or -e overrides at RENDER time. ENV exports the selected
    # policy for inspection; changing env.export alone does not rebuild JSON.
    COMPRESS_ALGO: "{{ lookup('env', 'COMPRESS_ALGO') | default('zstd', true) }}"
    ZSTD_LEVEL: "{{ lookup('env', 'ZSTD_LEVEL') | default(COMPRESS_HOST.level, true) }}"
    COMPRESS: "{{ COMPRESS_ALGO ~ ':' ~ ZSTD_LEVEL if COMPRESS_ALGO == 'zstd' else COMPRESS_ALGO }}"
    COMPRESS_BOOTLOADER: "{{ COMPRESS_HOST.bootloader }}"
    COMPRESS_ROOT_SUBVOL: "{{ COMPRESS_HOST.root_subvol }}"
    COMPRESS_MOUNTS: "{{ COMPRESS_HOST.mounts }}"
    COMPRESS_ROOTFLAGS: "rw,compress={{COMPRESS}},subvol={{COMPRESS_ROOT_SUBVOL}}"
    KERNEL_PARAMS: "{{ ['rootflags=' ~ COMPRESS_ROOTFLAGS] if COMPRESS_BOOTLOADER == 'systemd-boot' else [] }}"
    FSTAB_OPTIONS: >-
      {%- set result = {} -%}
      {%- for mount in COMPRESS_MOUNTS -%}
      {%- set options = {'compress': COMPRESS} -%}
      {%- if mount == '/' -%}{%- set _ = options.update({'subvol': COMPRESS_ROOT_SUBVOL}) -%}{%- endif -%}
      {%- set _ = result.update({mount: {'assert': options, 'keep_on_uninstall': ['subvol'] if mount == '/' else []}}) -%}
      {%- endfor -%}
      {{ result }}

    MISE_BIN_PINS: {node: {check: node-typescript}}
    # Generation is staging only; no install, remount, or boot regeneration.
    BINS_RUN_BYPASS: true
    GLOBAL_BINS_BYPASS: true
    ETC_FILES:
      - name: fstab.options.json
        content: "{{ FSTAB_OPTIONS | to_nice_json }}"
      - name: rootflags.input.cfg
        content: "{{ lookup('template', 'files/compress/rootflags.cfg.j2') }}"
    ENV:
      FSTAB_OPTIONS_JSON: "{{ DIR }}/etc/fstab.options.json"
      COMPRESS_ALGO: "{{COMPRESS_ALGO}}"
      ZSTD_LEVEL: "{{ZSTD_LEVEL}}"
      COMPRESS: "{{COMPRESS}}"
    ENV_LIST: [FSTAB_OPTIONS_JSON, COMPRESS_ALGO, ZSTD_LEVEL, COMPRESS]

    # CONFIG owns assembly/validation of the GRUB fragment. It stages inside
    # the deployment, never into /etc/default/grub.d during generation.
    CONFIG_CONTEXT: canonical
    CONFIG_CONTEXTS_BYPASS: true
    CONFIG_INSTALL_OWNER: compress
    CONFIGS: "{{ _compress_grub_configs if COMPRESS_BOOTLOADER == 'grub' else {} }}"
    _compress_grub_configs:
      grub-rootflags.cfg:
        name: compress-grub
        processor: concat
        validate: 'sh -n "$CONFIG_CANDIDATE"'
        inputs:
          - file: rootflags.input.cfg
    BINS: "{{ _compress_bins + (_compress_grub_bins if COMPRESS_BOOTLOADER == 'grub' else []) }}"
    _compress_bins:
      - name: fstab-options.ts
        raw: true
      - name: status-fstab-options.ts
        raw: true
      - name: install-fstab-options.sh
        helpers: &mise_node [{name: misebin, args: {tools: {node: {check: node-typescript}}}}]
      - name: uninstall-fstab-options.sh
        helpers: *mise_node
      - name: apply-fstab-options.sh
        helpers: *mise_node
    _compress_grub_bins:
      - name: install-grub-compress.sh
        helpers: *mise_node
    STATUSES: [status-fstab-options.ts]
    README: |
      # compress-etc-fstab

      Maintained guide: ~/src/compfuzor/doc/compress/README.md.

      Selected policy: {{COMPRESS}}; bootloader: {{COMPRESS_BOOTLOADER}};
      root subvolume: {{COMPRESS_ROOT_SUBVOL}}.
      Mounts: {{COMPRESS_MOUNTS | join(', ')}}.

      Generation only stages artifacts. Run explicitly:

          sudo bash bin/install.sh
          sudo bash bin/apply.sh
          bash bin/status.sh

      For systemd-boot, opt in to BLS regeneration after checking the cmdline:

          sudo KERNEL_INSTALL=1 bash bin/install-kernel-bls.sh

      For GRUB, CONFIG stages and validates grub-rootflags.cfg; install copies
      it to /etc/default/grub.d/90-compfuzor-compress.cfg. To regenerate:

          sudo GRUB_UPDATE=1 bash bin/install-grub-compress.sh

      Neither regeneration reboots. /proc/cmdline remains the old boot's
      immutable arguments until reboot, even after live compression changes.

      NODE_BIN in env.export pins a capability-checked real executable on
      THIS machine. It survives sudo PATH/HOME changes. Re-render if removed.

  tasks:
    - name: Validate compression and boot policy
      ansible.builtin.assert:
        that:
          - COMPRESS_ALGO in ['zstd', 'lzo', 'zlib']
          - COMPRESS_ALGO != 'zstd' or (ZSTD_LEVEL | string is match('^(?:[1-9]|1[0-5])$'))
          - COMPRESS_BOOTLOADER in ['systemd-boot', 'grub', 'none']
          - COMPRESS_ROOT_SUBVOL is match('^/[^,\s]+$')
    - import_tasks: tasks/compfuzor.includes
