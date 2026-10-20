---
# Install packages via pacman. Requires steamdeck-rw.etc.pb to have been run
# (steamos-readonly disable + pacman-key). Note: SteamOS updates replace /usr
# wholesale; re-run bin/install-pkgs.sh after each system update.
- hosts: all
  vars:
    TYPE: steamdeck-pacman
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
