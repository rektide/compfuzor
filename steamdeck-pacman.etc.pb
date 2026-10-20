---
# Install packages via pacman. Requires steamdeck-rw.etc.pb to have been run
# (steamos-readonly disable + pacman-key). Note: SteamOS updates replace /usr
# wholesale; re-run bin/install-pkgs.sh after each system update.
- hosts: all
  vars:
    TYPE: steamdeck-pacman
    INSTANCE: main
    ETC_FILES:
      - name: packages.txt
        content: |
          {%for package in packages%}{{package}} {%endfor%}
    packages:
      - ghostty
      - zsh
      - tmux
      - htop
      - neovim
      - vim-ansible
      - interception-tools
      - interception-caps2esc
      - uv
      - ripgrep
      - fd
      - sshpass
      - mise
      - pkgconfig
      - irssi
      - plymouth
      - systemd
    BINS:
      - name: install-pkgs.sh
        content: |
          sudo pacman -S $(cat etc/packages.txt)
  tasks:
    - import_tasks: tasks/compfuzor.includes
