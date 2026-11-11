---
# XDG user directories: one declaration point, two receivers.
#
# The declared layer is vars/xdg.yaml ($HOME-relative names). This deploys it
# as ~/.config/user-dirs.dirs (user receiver, enabled=False so
# xdg-user-dirs-update never churns or re-adds keys to the managed file) and
# /etc/xdg/user-dirs.defaults (defaults for NEW accounts; copy, not a link --
# the file is static by design). The install lane mkdirs every declared dir:
# with enabled=False, xdg-user-dirs-update no longer creates them itself.
#
# Consumers do not couple to this playbook: observed dirs are ambient in
# every play (XDG_DOCUMENTS_DIR & friends, vars_base). Migrate a dir by
# editing vars/xdg.yaml, deploying here, and rerunning consumer apply lanes.
#
# Consolidates the retired xdg-dirs.user.pb (imported a vars_xdg.tasks that
# no longer exists; templated files/_env's export format into
# user-dirs.dirs) and the old LINKS env->user-dirs.defaults system half.
- hosts: all
  vars_files:
    - vars/xdg.yaml
  vars:
    TYPE: xdg-dirs
    INSTANCE: main
    # ENV opt-in (empty mapping content): the artifact compiler materializes
    # env.export unconditionally, and fs_env's re-render of a deployment with
    # no ENV declared at all hits a template error.
    ENV: True
    ETC_FILES:
      - name: user-dirs.dirs
        content: |
          # Managed by compfuzor (xdg-dirs.etc.pb); edit vars/xdg.yaml, not this file.
          # enabled=False: xdg-user-dirs-update makes no changes to this file.
          enabled=False
          {% for _key in XDG_DIRS_NAMES | sort %}
          XDG_{{_key}}_DIR="$HOME/{{XDG_DIRS_NAMES[_key]}}"
          {% endfor %}
          {% for _key in XDG_DIRS_EXTRA_NAMES | sort %}
          XDG_{{_key}}_DIR="$HOME/{{XDG_DIRS_EXTRA_NAMES[_key]}}"
          {% endfor %}
      - name: user-dirs.defaults
        content: |
          # Managed by compfuzor (xdg-dirs.etc.pb); defaults for new accounts.
          # Format: KEY=$HOME-relative path (user-dirs.defaults(5)).
          {% for _key in XDG_DIRS_NAMES | sort %}
          {{_key}}={{XDG_DIRS_NAMES[_key]}}
          {% endfor %}
    BINS:
      - name: install-dirs-user.sh
        scope: user
        vars: [ETC]
        exec: |
          set -e
          _xdg_config="${XDG_CONFIG_HOME:-$HOME/.config}"
          install -Dm644 "$ETC/user-dirs.dirs" "$_xdg_config/user-dirs.dirs"
          # enabled=False opts out of xdg-user-dirs-update's dir creation;
          # create every declared dir (standard and extras) ourselves.
          while IFS= read -r _rel; do
              mkdir -p "$HOME/$_rel"
          done < <(sed -n 's/^XDG_[A-Z]*_DIR="\$HOME\/\([^"]*\)"$/\1/p' "$_xdg_config/user-dirs.dirs")
      - name: install-defaults.sh
        become: true
        vars: [ETC]
        exec: |
          set -e
          install -Dm644 "$ETC/user-dirs.defaults" /etc/xdg/user-dirs.defaults
  tasks:
    - import_tasks: tasks/compfuzor.includes
