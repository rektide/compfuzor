---
# Make the SteamOS root writable and provision pacman keyrings.
# Packages live in steamdeck-pacman.etc.pb; persistence of /usr/local and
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
      # Repeatable form of the become workaround: make compfuzor base dirs
      # group-writable by wheel (deck is in wheel) so generation can run as
      # deck with -e '{"BECOME": false}'. Bootstrap note: the first-ever
      # generation of this playbook still needs the manual one-liner from
      # ~/archive/doc/deck.md (chicken-and-egg with /etc/opt itself).
      # Pass extra dirs as arguments; defaults cover etc + srv playbooks.
      - name: install-wheel.sh
        content: |
          if [ "$#" -gt 0 ]; then dirs="$*"; else dirs="/etc/opt /srv"; fi
          for dir in $dirs; do
            [ -d "$dir" ] || { echo "install-wheel.sh: skipping absent $dir"; continue; }
            sudo chgrp wheel "$dir"
            sudo chmod g+w "$dir"
            echo "install-wheel.sh: $dir is group-writable by wheel"
          done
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
