---
- hosts: all
  vars:
    TYPE: pw-ulimit
    INSTANCE: main
    ETC_FILES:
      - name: limit-nofile.conf
        content: |
          [Service]
          # combine-stream fd leak killed combine_sink at the 1024 soft limit
          # (2026-11-08, see pw-combine.etc.pb). 64k headroom over a ~330 fd
          # baseline. pipewire.service only: that daemon hosts the combine
          # module; pipewire-pulse/wireplumber have not shown the leak.
          LimitNOFILE=65536
    BINS:
      - name: install-user.sh
        exec: |
          dest="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/pipewire.service.d"
          mkdir -p "$dest"
          ln -sf ${ETC}/limit-nofile.conf "$dest/"
          systemctl --user daemon-reload
          echo "drop-in installed; takes effect on next pipewire restart:"
          echo "  systemctl --user restart pipewire pipewire-pulse wireplumber"
    ENV:
      ETC: "{{ETC}}"
  tasks:
    - import_tasks: tasks/compfuzor.includes
