---
# Make the SteamOS root writable and provision pacman keyrings.
# Packages live in steamdeck-pacman.etc.pb; persistence of /usr/local and
# /etc/opt across SteamOS updates is steamos-offload.srv.pb.
- hosts: all
  vars:
    TYPE: steamdeck-rw
    INSTANCE: main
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
