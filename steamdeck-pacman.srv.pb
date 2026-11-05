---
# Install packages via pacman. Requires steamdeck-rw.srv.pb to have been run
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
      # ghostty/uv: via their own compfuzor playbooks (ghostty.src.pb,
      #   uv.opt.pb), not pacman.
      # interception-tools/caps2esc: dropped — the /srv interception-tools
      #   deployment owns that whole stack.
      # plymouth: dropped — SteamOS base-image component; pacman would just
      #   churn the OS's own copy.
      # systemd: dropped — the remembered reason was SteamOS omitting man
      #   pages; reinstalling for docs risks version skew with the holo
      #   image. Do it as a deliberate one-off from the holo repo if wanted.
      - zsh
      - tmux
      - htop
      - neovim
      - vim-ansible
      - ripgrep
      - fd
      - sshpass
      - pkgconfig
      - irssi
      - mosh
      # NOTE: font packages deliberately NOT here. ttf-iosevkaterm-nerd
      # alone is ~1.0 GiB installed (full variant family) and / is a 5 GB
      # update-wiped partition — fonts belong in the sidepkg/confext lane
      # on the offload partition (see sidepkg.opt.pb and the confext
      # rebase quest), not in /usr.
      # mise likewise left this lane 2026-11-05: delivered as the
      # sysext-mise extension (portable, update-surviving /usr/bin/mise
      # via systemd-sysext merge); pacman cannot write a merged /usr, so
      # keeping mise here would break install-pkgs.sh while merged.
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
