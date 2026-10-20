---
- hosts: all
  vars:
    TYPE: steamos-offload
    INSTANCE: main

    # Bootstrap state must not depend on either mount this deployment creates;
    # /srv is already a native SteamOS offload mount. Bins/env (the installers,
    # recover.sh) live under DIR on /srv; unit MASTERS live wherever the active
    # strategy varset below says.
    ETC_DIR: true
    ETC_LINK_BYPASS: true
    LINKS_BYPASS: true

    STEAMOS_OFFLOAD_ROOT: /home/.steamos/offload

    # --- persistence strategy varsets --------------------------------------
    # STEAMOS_OFFLOAD_STRATEGY is the active pointer; every strategy-varying
    # knob resolves through the selected varset (indirection, but each set is
    # explicitly named and switchable). Children:
    #   etc                    where unit masters live
    #   systemd_install_strategy  how /etc/systemd/system is exposed:
    #                          'link' = symlink to masters (masters must sit
    #                          on a path mounted before unit load — the home
    #                          partition qualifies; a link back into /srv
    #                          behind its own offload bind can dangle during
    #                          early-boot unit discovery);
    #                          'copy' = expendable copies re-created by the
    #                          installers / recover.sh
    #   backing_dirs           paths that must pre-exist deck-writable:
    #                          bootstrapped once with sudo, re-ensured by
    #                          recover.sh after updates
    STEAMOS_OFFLOAD_STRATEGY: offload-masters-links

    STEAMOS_OFFLOAD_VARSETS:
      offload-masters-links:
        etc: "{{STEAMOS_OFFLOAD_ROOT}}/systemd/{{NAME}}/etc"
        systemd_install_strategy: link
        backing_dirs:
          - "{{STEAMOS_OFFLOAD_ROOT}}/systemd/{{NAME}}/etc"
          - "{{STEAMOS_OFFLOAD_ROOT}}/etc/opt"
          - "{{STEAMOS_OFFLOAD_ROOT}}/usr/local"
      # srv-masters-copy:
      #   etc: "{{DIR}}/etc"
      #   systemd_install_strategy: copy
      #   backing_dirs:
      #     - "{{STEAMOS_OFFLOAD_ROOT}}/etc/opt"
      #     - "{{STEAMOS_OFFLOAD_ROOT}}/usr/local"
      # etc-opt-symlink:            # unbuilt idea: /etc/opt itself becomes a
      #   etc: "{{DIR}}/etc"        # symlink to the offload tree (no etc-opt
      #   systemd_install_strategy: copy
      #   etc_opt_symlink: true     # bind, one less unit). Needs exposure
      #   backing_dirs:             # machinery + a recover.sh drift check
      #     - "{{STEAMOS_OFFLOAD_ROOT}}/etc/opt"   # ("is /etc/opt still our
      #     - "{{STEAMOS_OFFLOAD_ROOT}}/usr/local" #  symlink?"); usr-local
      #                              # stays a bind regardless (immutable root).

    _steamos_offload_varset: "{{STEAMOS_OFFLOAD_VARSETS[STEAMOS_OFFLOAD_STRATEGY]}}"

    ETC: "{{_steamos_offload_varset.etc}}"
    SYSTEMD_INSTALL_STRATEGY: "{{_steamos_offload_varset.systemd_install_strategy}}"

    # Plain bind mounts, mirroring Valve's own opt.mount/srv.mount.
    SYSTEMD_ROOTS:
      - STEAMOS_OFFLOAD_USR_LOCAL
      - STEAMOS_OFFLOAD_ETC_OPT

    STEAMOS_OFFLOAD_USR_LOCAL:
      SYSTEMD_MOUNT: usr-local
      SYSTEMD_UNITS:
        Description: Persistent SteamOS /usr/local
        ConditionPathExists: "{{STEAMOS_OFFLOAD_ROOT}}/usr/local"
      SYSTEMD_MOUNTS:
        What: "{{STEAMOS_OFFLOAD_ROOT}}/usr/local"
        Where: /usr/local
        Type: none
        Options: bind
      SYSTEMD_INSTALLS:
        WantedBy: holo-offload.target

    STEAMOS_OFFLOAD_ETC_OPT:
      SYSTEMD_MOUNT: etc-opt
      SYSTEMD_UNITS:
        Description: Persistent SteamOS /etc/opt
        ConditionPathExists: "{{STEAMOS_OFFLOAD_ROOT}}/etc/opt"
      SYSTEMD_MOUNTS:
        What: "{{STEAMOS_OFFLOAD_ROOT}}/etc/opt"
        Where: /etc/opt
        Type: none
        Options: bind
      SYSTEMD_INSTALLS:
        WantedBy: holo-offload.target

    # Manual first-activation helper: overlay the image's /usr/local and
    # /etc/opt onto the offload backing trees before the mounts are enabled.
    # Replaced files are archived under .seed-backup/. Run once with sudo.
    BINS:
      - name: recover.sh
        basedir: false
        compose: false
        content: |
          # Post-SteamOS-update recovery: restore the offload binds and
          # compfuzor base-dir permissions. Idempotent; run with sudo after
          # any OS update (or whenever the binds look down). Records under
          # /srv and the offload backing survive updates; dropped /etc/opt
          # trees and /etc/systemd/system exposures are re-created from here.
          if [ "$(id -u)" -ne 0 ]; then
            echo "recover.sh: run with sudo" >&2
            exit 1
          fi
          sysd=/etc/systemd/system
          echo "recover.sh: removing dangling unit links under $sysd"
          find "$sysd" -maxdepth 2 -xtype l -print -delete
          [ -e "$sysd/steamos-offload.target" ] || rm -rf "$sysd/steamos-offload.target.wants"
          systemctl daemon-reload
          echo "recover.sh: ensuring offload backing trees"
          mkdir -p {{_steamos_offload_varset.backing_dirs|join(' ')}}
          echo "recover.sh: restoring wheel group-write on compfuzor base dirs"
          chgrp wheel /srv /etc/opt {{_steamos_offload_varset.backing_dirs|join(' ')}}
          chmod g+w /srv /etc/opt {{_steamos_offload_varset.backing_dirs|join(' ')}}
          here=$(cd "$(dirname "$0")" && pwd)
          for installer in install-mount-usr-local.sh install-mount-etc-opt.sh; do
            if [ -x "$here/$installer" ]; then
              "$here/$installer"
            else
              echo "recover.sh: missing $here/$installer (regenerate steamos-offload.srv.pb)" >&2
              exit 1
            fi
          done
          echo "recover.sh: binds restored. steamos-readonly status:"
          steamos-readonly status
          echo "recover.sh: remaining post-update steps (manual):"
          echo "  - regenerate etc-type playbooks (steamdeck-rw, steamdeck-pacman, ...) and re-run their bin/install*.sh"
          echo "  - reinstall /usr packages (bin/install-pkgs.sh) -- /usr is replaced by updates"
      - name: install-replicate.sh
        basedir: false
        compose: false
        content: |
          if [ "$(id -u)" -ne 0 ]; then
            echo "install-replicate.sh: run with sudo, before the mounts are enabled" >&2
            exit 1
          fi
          root={{STEAMOS_OFFLOAD_ROOT}}
          mkdir -p "$root/usr/local" "$root/etc/opt"
          ts=$(date -u +%Y%m%dT%H%M%SZ)
          for rel in usr/local etc/opt; do
            if mountpoint -q "/$rel"; then
              echo "install-replicate.sh: /$rel is mounted; skipping"
              continue
            fi
            echo "install-replicate.sh: /$rel -> $root/$rel"
            rsync -aHAXx --numeric-ids --backup --backup-dir="$root/.seed-backup/$ts" "/$rel/" "$root/$rel/"
          done
          echo "install-replicate.sh: done; replaced files (if any) archived under $root/.seed-backup/$ts"
  tasks:
    - import_tasks: tasks/compfuzor.includes

    # Bind sources live on the persistent home partition. usr/local already
    # holds the pre-update tree; etc/opt and the unit-master tree are created
    # on first run (bootstrap mkdirs them deck-writable). The mounts'
    # ConditionPathExists keeps boot ordering safe if a source is absent.
    - name: ensure offload backing trees (per active strategy)
      ansible.builtin.file:
        path: "{{item}}"
        state: directory
      loop: "{{_steamos_offload_varset.backing_dirs}}"
      become: "{{ _become.become }}"
      vars:
        _become: "{{ item|become_calc }}"
