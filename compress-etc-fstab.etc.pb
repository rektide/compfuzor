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
        level: "5"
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
    COMPRESS_GRUB_RECEIVER: /etc/opt/grub-main
    KERNEL_PARAMS: "{{ ['rootflags=' ~ COMPRESS_ROOTFLAGS] if COMPRESS_BOOTLOADER == 'systemd-boot' else [] }}"
    FSTAB_OPTIONS: >-
      {%- set result = {} -%}
      {%- for mount in COMPRESS_MOUNTS -%}
      {%- set options = ['compress=' ~ COMPRESS] + (['subvol=' ~ COMPRESS_ROOT_SUBVOL] if mount == '/' else []) -%}
      {%- set _ = result.update({mount: {'assert': options}}) -%}
      {%- endfor -%}
      {{ result }}
    FSTAB_UNINSTALL: >-
      {%- set result = {} -%}
      {%- for mount in COMPRESS_MOUNTS -%}
      {%- set _ = result.update({mount: {'remove': ['compress']}}) -%}
      {%- endfor -%}
      {{ result }}

    MISE_BIN_PINS: {node: {check: node-typescript}}
    # Generation is staging only; no install, remount, or boot regeneration.
    BINS_RUN_BYPASS: true
    GLOBAL_BINS_BYPASS: true
    ETC_FILES:
      - name: fstab.options.json
        content: "{{ FSTAB_OPTIONS | to_nice_json }}"
      - name: fstab.uninstall.json
        content: "{{ FSTAB_UNINSTALL | to_nice_json }}"
      - name: grub-contribution.json
        json:
          rootflags:
            remove: [ro, subvolid]
            set: {rw: true, compress: "{{COMPRESS}}", subvol: "{{COMPRESS_ROOT_SUBVOL}}"}
    ENV:
      COMPRESS_ALGO: "{{COMPRESS_ALGO}}"
      ZSTD_LEVEL: "{{ZSTD_LEVEL}}"
      COMPRESS: "{{COMPRESS}}"
      GRUB_RECEIVER_DIR: "{{COMPRESS_GRUB_RECEIVER}}"
    ENV_LIST: [COMPRESS_ALGO, ZSTD_LEVEL, COMPRESS]

    # GRUB itself is owned by grub.etc.pb. Only a selected GRUB policy joins
    # the contributor registration leaf to install.sh; current hosts do not.
    BINS:
      - name: mount-options.ts
        src: ../mount-options/mount-options.ts
        raw: true
      - name: main.ts
        src: ../mount-options/main.ts
        raw: true
      - name: options.ts
        src: ../mount-options/options.ts
        raw: true
      - name: install-compression.sh
        helpers: &mise_node [{name: misebin, args: {tools: {node: {check: node-typescript}}}}]
      - name: uninstall-compression.sh
        helpers: *mise_node
      - name: apply-compression.sh
        helpers: *mise_node
      - name: status-compression.sh
        helpers: *mise_node
      - name: install-grub-contribution.sh
        deployment_rooted: true
        compose: "{{ COMPRESS_BOOTLOADER == 'grub' }}"
        helpers: *mise_node
    STATUSES: [{name: status-compression.sh, exit2: error}]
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

      For GRUB, first render grub.etc.pb as the receiver. Compression install
      registers grub-contribution.json with it, staging only. The GRUB
      receiver's install/apply actions own publication and menu regeneration.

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
