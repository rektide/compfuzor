---
- hosts: all
  vars:
    TYPE: steamos-offload
    INSTANCE: main

    # Bootstrap state must not depend on either mount this deployment creates:
    # the active strategy keeps the whole subsystem (bins, env, unit masters)
    # on the home partition's offload tree, reachable before any bind is up.
    ETC_DIR: true
    ETC_LINK_BYPASS: true
    LINKS_BYPASS: true
    # Staged-bootstrap escape: the trailing ensure-backing tasks target
    # root-owned paths; a staged first generation (DIR/ETC overridden to a
    # deck-writable path) passes STEAMOS_OFFLOAD_ENSURE_BYPASS=true so the
    # play renders recover.sh without needing the backing trees yet.
    STEAMOS_OFFLOAD_ENSURE_BYPASS: false

    STEAMOS_OFFLOAD_ROOT: /home/.steamos/offload

    # --- persistence strategy varsets --------------------------------------
    # STEAMOS_OFFLOAD_STRATEGY is the active pointer; every strategy-varying
    # knob resolves through the selected varset (indirection, but each set is
    # explicitly named and switchable). Children:
    #   dir                    the subsystem DIR — install-unit.sh hardwires
    #                          unit masters at DIR/etc relative to bin/, so
    #                          masters and installers must share one DIR
    #   etc                    unit master location (normally {{DIR}}/etc)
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
    STEAMOS_OFFLOAD_STRATEGY: srv-masters-copy

    STEAMOS_OFFLOAD_VARSETS:
      srv-masters-copy:
        # the subsystem lives under /srv (Valve-offloaded: always
        # addressable, never shadowed by our own binds). Units are COPIED
        # into /etc/systemd/system — a symlink whose target sits behind
        # Valve's /srv bind can dangle during early-boot unit discovery, so
        # copy is the safe exposure; recover.sh re-copies after updates.
        dir: "{{SRVS_DIR}}/{{NAME}}"
        etc: "{{DIR}}/etc"
        systemd_install_strategy: copy
        backing_dirs:
          - "{{SRVS_DIR}}/{{NAME}}/etc"
          - "{{STEAMOS_OFFLOAD_ROOT}}/etc/opt"
          - "{{STEAMOS_OFFLOAD_ROOT}}/usr/local"
      offload-masters-links:
        # masters in the etc/opt backing tree; /etc/systemd/system exposure
        # by full-path symlinks (targets on the home partition resolve
        # before holo-offload activation). Post-bind the friendly address is
        # /etc/opt/<NAME>. Flip the pointer to re-home the subsystem.
        dir: "{{STEAMOS_OFFLOAD_ROOT}}/etc/opt/{{NAME}}"
        etc: "{{DIR}}/etc"
        systemd_install_strategy: link
        backing_dirs:
          - "{{STEAMOS_OFFLOAD_ROOT}}/etc/opt/{{NAME}}"
          - "{{STEAMOS_OFFLOAD_ROOT}}/etc/opt"
          - "{{STEAMOS_OFFLOAD_ROOT}}/usr/local"
      # etc-opt-symlink:            # unbuilt idea: /etc/opt itself becomes a
      #   dir: "{{SRVS_DIR}}/{{NAME}}"   # symlink to the offload tree (no
      #   etc: "{{DIR}}/etc"        # etc-opt bind, one less unit). Needs
      #   systemd_install_strategy: copy
      #   etc_opt_symlink: true     # exposure machinery + a recover.sh drift
      #   backing_dirs:             # check ("is /etc/opt still our
      #     - "{{STEAMOS_OFFLOAD_ROOT}}/etc/opt"   # symlink?"); usr-local
      #     - "{{STEAMOS_OFFLOAD_ROOT}}/usr/local" # stays a bind regardless
      #                              # (immutable root).

    _steamos_offload_varset: "{{STEAMOS_OFFLOAD_VARSETS[STEAMOS_OFFLOAD_STRATEGY]}}"

    DIR: "{{_steamos_offload_varset.dir}}"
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

    # Shipped next to bin/recover.sh; paths render from the active strategy
    # varset so this never drifts from the deployed layout.
    ETC_FILES:
      - name: cleanup.md
        content: |
          # cleanup — recovery-era orphans (generated; regenerate, don't edit)

          Active subsystem DIR: `{{DIR}}` (strategy:
          `{{STEAMOS_OFFLOAD_STRATEGY}}`). Run only after `bin/recover.sh`
          has both binds verified live:

              findmnt -T /usr/local -o TARGET,SOURCE
              findmnt -T /etc/opt   -o TARGET,SOURCE
              # both should show /dev/nvme0n1p8[/.steamos/offload/...] sources

          ## Remove

              # staged bootstrap copy (pre-activation recover.sh source)
              rm -rf ~/.cache/steamos-offload-stage
              # offload-masters era env-exposure links in the backing root
              # (the /srv ones are the live set)
              rm -f {{STEAMOS_OFFLOAD_ROOT}}/etc/opt/env.{{NAME}} \
                    {{STEAMOS_OFFLOAD_ROOT}}/etc/opt/env.export.{{NAME}}
              # shattered pre-update deployment (2026-10): per-instance dirs
              sudo rm -rf /srv/steamos-offload-etc-opt /srv/steamos-offload-usr-local \
                          /srv/steamos-offload-var-lib-k3s \
                          "/srv/steamos-offload-var-lib-k3s\x2dserver\x2ddecker\x2dvoodoowarez\x2dcom"
              # ... and their /srv env symlinks (explicit names: the glob would
              # catch the LIVE steamos-offload-main links)
              sudo rm -f /srv/env.steamos-offload-etc-opt /srv/env.export.steamos-offload-etc-opt \
                          /srv/env.steamos-offload-usr-local /srv/env.export.steamos-offload-usr-local \
                          /srv/env.steamos-offload-var-lib-k3s /srv/env.export.steamos-offload-var-lib-k3s \
                          "/srv/env.steamos-offload-var-lib-k3s\x2dserver\x2ddecker\x2dvoodoowarez\x2dcom" \
                          "/srv/env.export.steamos-offload-var-lib-k3s\x2dserver\x2ddecker\x2dvoodoowarez\x2dcom"

          ## Keep

              {{STEAMOS_OFFLOAD_ROOT}}/etc/opt/        # /etc/opt bind backing + seeds
              {{STEAMOS_OFFLOAD_ROOT}}/usr/local/      # /usr/local bind backing
              {{STEAMOS_OFFLOAD_ROOT}}/.seed-backup/   # install-replicate safety archive
              {{DIR}}                                  # this subsystem

          ## Verify after cleanup

              systemctl is-enabled usr-local.mount etc-opt.mount   # enabled x2
              ls -l /etc/opt/ | tail -3                            # seeds + the
                                                              # steamos-offload-main -> /srv link
              ls /srv/ | grep steamos                              # exactly: steamos-offload-main

    # Manual first-activation helper: overlay the image's /usr/local and
    # /etc/opt onto the offload backing trees before the mounts are enabled.
    # Replaced files are archived under .seed-backup/. Run once with sudo.
    BINS:
      - name: recover.sh
        basedir: false
        compose: false
        content: |
          # Post-SteamOS-update recovery AND first-boot bootstrap, one script.
          #   recover.sh              full run: remove dangling unit links,
          #                           re-ensure backing trees + wheel
          #                           group-write, re-run the mount
          #                           installers, wheel-write the freshly
          #                           bound /etc/opt, report remaining steps.
          #   recover.sh --prep-only  privileged bootstrap phase alone — safe
          #                           to run from a staged copy before the
          #                           real /srv tree exists. Idempotent; sudo.
          if [ "$(id -u)" -ne 0 ]; then
            echo "recover.sh: run with sudo" >&2
            exit 1
          fi
          prep_only=false
          if [ "$#" -gt 0 ] && [ "$1" = "--prep-only" ]; then prep_only=true; fi
          sysd=/etc/systemd/system
          echo "recover.sh: removing dangling unit links under $sysd"
          find "$sysd" -maxdepth 2 -xtype l -print -delete
          [ -e "$sysd/steamos-offload.target" ] || rm -rf "$sysd/steamos-offload.target.wants"
          systemctl daemon-reload
          echo "recover.sh: ensuring offload backing trees"
          mkdir -p {{_steamos_offload_varset.backing_dirs|join(' ')}}
          echo "recover.sh: restoring wheel group-write on compfuzor base dirs"
          chgrp wheel /srv {{_steamos_offload_varset.backing_dirs|join(' ')}}
          chmod g+w /srv {{_steamos_offload_varset.backing_dirs|join(' ')}}
          echo "recover.sh: masters dir deck-owned (generation chmods its parents)"
          chown deck:deck {{_steamos_offload_varset.dir}}
          if $prep_only; then
            echo "recover.sh: prep done; next: real generation, install-replicate.sh once, then recover.sh in full"
            exit 0
          fi
          here=$(cd "$(dirname "$0")" && pwd)
          for installer in install-mount-usr-local.sh install-mount-etc-opt.sh; do
            if [ -x "$here/$installer" ]; then
              "$here/$installer"
            else
              echo "recover.sh: missing $here/$installer (regenerate steamos-offload.srv.pb)" >&2
              exit 1
            fi
          done
          echo "recover.sh: binds restored; wheel-writing the now-bound /etc/opt"
          chgrp wheel /etc/opt
          chmod g+w /etc/opt
          echo "recover.sh: steamos-readonly status:"
          steamos-readonly status
          echo "recover.sh: remaining post-update steps (manual):"
          echo "  - /srv/steamdeck-rw-main/bin/install.sh   (root unlock + pacman keys + wheel dirs)"
          echo "  - /srv/steamdeck-pacman-main: sudo bin/install-pkgs.sh   (/usr is replaced by updates)"
          echo "  - re-apply link records for etc-homed deployments if the update dropped them"
          echo "    (e.g. kanata: bash /srv/kanata-main/bin/install-link-records.sh)"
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
            # btrfs.* xattrs cannot land on the ext4 backing (lsetxattr
          # EOPNOTSUPP aborts the whole script); skip that namespace, keep
          # the rest (security.capability, ...). rsync >= 3.1 for -x filters.
          rsync -aHAXx --numeric-ids --filter='-x btrfs.*' --backup --backup-dir="$root/.seed-backup/$ts" "/$rel/" "$root/$rel/"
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
      when: STEAMOS_OFFLOAD_ENSURE_BYPASS is deffalsy
      vars:
        _become: "{{ item|become_calc }}"

    # Front door: once the etc-opt bind is up, the subsystem is visible at
    # /etc/opt/<NAME> like everything else. The srv strategy owns this NAME
    # inside the etc/opt backing as a LINK to the /srv tree (this pair also
    # retires any superseded tree from the offload-masters strategy).
    - name: etc/opt backing — clear the name for the front-door link
      ansible.builtin.file:
        path: "{{STEAMOS_OFFLOAD_ROOT}}/etc/opt/{{NAME}}"
        state: absent
      become: "{{ _become.become }}"
      when: STEAMOS_OFFLOAD_STRATEGY == 'srv-masters-copy'
      vars:
        _become: "{{ (STEAMOS_OFFLOAD_ROOT ~ '/etc/opt/' ~ NAME)|become_calc }}"
    - name: etc/opt backing — front-door link to the subsystem
      ansible.builtin.file:
        src: "{{DIR}}"
        dest: "{{STEAMOS_OFFLOAD_ROOT}}/etc/opt/{{NAME}}"
        state: link
      become: "{{ _become.become }}"
      when: STEAMOS_OFFLOAD_STRATEGY == 'srv-masters-copy'
      vars:
        _become: "{{ (STEAMOS_OFFLOAD_ROOT ~ '/etc/opt/' ~ NAME)|become_calc }}"
