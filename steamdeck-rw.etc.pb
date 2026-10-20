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
  tasks:
    - import_tasks: tasks/compfuzor.includes
