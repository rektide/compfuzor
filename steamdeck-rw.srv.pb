---
# Make the SteamOS root writable and provision pacman keyrings.
# Packages live in steamdeck-pacman.srv.pb; persistence of /usr/local and
# /etc/opt across SteamOS updates is steamos-offload.srv.pb.
- hosts: all
  vars:
    TYPE: steamdeck-rw
    INSTANCE: main
    # Srv-homed by design: the whole subsystem lives under /srv
    # (Valve-offloaded, survives OS swaps, zero bind dependency) —
    # generation AND execution work with the etc-opt bind down.
    # /etc/opt/<NAME> is exposure only: a link created by the trailing tasks.
    ETC: "{{DIR}}/etc"
    ETC_DIR: true
    ETC_LINK_BYPASS: true
    LINKS_BYPASS: true
    # The etc-opt bind's backing tree (see steamos-offload.srv.pb); writing
    # here rather than /etc/opt stays correct even when the bind is down.
    ETC_OPT_BACKING: /home/.steamos/offload/etc/opt
    BINS:
      - name: install.sh
        content: |
          sudo steamos-readonly disable
          sudo pacman-key --init
          sudo pacman-key --populate archlinux
          sudo pacman-key --populate holo
      # Repeatable form of the become workaround: create missing declared
      # base dirs and make each directory root group-writable by wheel
      # (deck is in wheel) so generation can run as deck with
      # -e '{"BECOME": false}'. Bootstrap note: the first-ever generation of
      # this playbook still needs the manual one-liner from
      # ~/archive/doc/deck.md (chicken-and-egg with /etc/opt itself).
      # Manual helper by design: compose:false keeps it out of the root
      # install.sh compositor (the pacman/unlock action must not wheel
      # directories as a side effect), run:false keeps rendering from ever
      # executing it — rendering only writes the script. sudo stays
      # per-invocation and interactive; no passwordless sudo required.
      # Roots only, never recursive; explicit argv override is whitespace-
      # safe. See the script's --help for what this does and does not grant.
      - name: install-wheel.sh
        compose: false
        run: false
        content: |
          # install-wheel.sh — create missing declared compfuzor base dirs
          # and make each directory root group-writable by wheel (deck is in
          # wheel), so playbook generation can run as deck with
          # -e '{"BECOME": false}' instead of passwordless sudo. Manually
          # invoked; nothing composes or runs it automatically.
          usage() {
            cat <<'EOF'
          Usage: install-wheel.sh [DIRECTORY...]

          Creates missing declared directories, then makes each directory root
          (and only the root — never recursive) group-writable by wheel:
          chgrp wheel + chmod g+w. Owner and all other mode bits are
          preserved. Idempotent; re-running is safe.

          Default directories (precisely these):
            /etc/opt /opt /srv /usr/local/bin /etc/systemd/system
            /etc/udev/rules.d /etc/sysusers.d /etc/kanata

          Notes:
          - Symlinks (e.g. /etc/opt/<NAME> -> /srv/<NAME>) need no chmod:
            permission checks resolve to the target directory, which this
            script covers.
          - This grants NO sysusers/udevadm/systemctl privileges — no user
            creation, no udev reload, no service management, nothing executed
            as root. It only grants write access to these directories, which
            is root-equivalent power over system configuration; the operator
            explicitly requested that tradeoff.
          EOF
          }
          case "${1-}" in
            -h|--help) usage; exit 0 ;;
          esac
          # Whitespace-safe: array defaults, quoted expansions, argv override.
          if [ "$#" -gt 0 ]; then
            dirs=("$@")
          else
            dirs=(
              /etc/opt
              /opt
              /srv
              /usr/local/bin
              /etc/systemd/system
              /etc/udev/rules.d
              /etc/sysusers.d
              /etc/kanata
            )
          fi
          rc=0
          for dir in "${dirs[@]}"; do
            if [ ! -d "$dir" ]; then
              sudo install -d -- "$dir" || { echo "install-wheel.sh: cannot create $dir" >&2; rc=1; continue; }
            fi
            sudo chgrp wheel -- "$dir" || { echo "install-wheel.sh: cannot chgrp $dir" >&2; rc=1; continue; }
            sudo chmod g+w -- "$dir" || { echo "install-wheel.sh: cannot chmod $dir" >&2; rc=1; continue; }
            echo "install-wheel.sh: $dir is group-writable by wheel"
          done
          exit "$rc"
  tasks:
    - import_tasks: tasks/compfuzor.includes

    # Front door into /etc/opt (bind-visible exposure of the /srv home).
    # The absent step retires any pre-relocation tree on the backing.
    - name: etc/opt exposure — clear the name
      ansible.builtin.file:
        path: "{{ETC_OPT_BACKING}}/{{NAME}}"
        state: absent
      become: "{{ _become.become }}"
      vars:
        _become: "{{ (ETC_OPT_BACKING ~ '/' ~ NAME)|become_calc }}"
    - name: etc/opt exposure — link to the /srv home
      ansible.builtin.file:
        src: "{{DIR}}"
        dest: "{{ETC_OPT_BACKING}}/{{NAME}}"
        state: link
      become: "{{ _become.become }}"
      vars:
        _become: "{{ (ETC_OPT_BACKING ~ '/' ~ NAME)|become_calc }}"
