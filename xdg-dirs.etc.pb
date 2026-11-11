---
# XDG user directories: one declaration point, two receivers, PARTIAL scope.
#
# The declared layer is vars/xdg.yaml ($HOME-relative names, only the keys
# it names). The install lane rewrites exactly those managed lines in
# ~/.config/user-dirs.dirs and preserves every other key the live file has
# (other standard dirs, nonstandard extras); it keeps enabled=False so
# xdg-user-dirs-update never churns the managed file, and mkdirs the
# managed dirs. /etc/xdg/user-dirs.defaults carries the same managed keys
# as new-account defaults (copy; static by design).
#
# Staged migration: vars/xdg.preferred.yaml is shipped as xdg.preferred.yaml,
# NOT activated. vars/xdg.legacy.yaml lists every historical spelling. Review
# bin/migrate-dirs.sh (dry run), explicitly run it with --apply, then copy
# vars/xdg.preferred.yaml over vars/xdg.yaml, redeploy, then explicitly run
# bin/install-user.sh to publish the user config. Old-name compat
# symlinks keep pre-activation XDG values and absolute paths resolving. Rerun
# consumers' apply lanes last. Deployment never runs the migration itself.
#
# Runtime split: this playbook is the one render-time owner of the values;
# consumers evaluate $(xdg-user-dir KEY) in their apply lanes at run time,
# so they follow a redeploy here without an ansible run (hex is the
# precedent).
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
      - name: xdg.preferred.yaml
        content: "{{ lookup('file', '../../vars/xdg.preferred.yaml') }}"
      - name: xdg.legacy.yaml
        content: "{{ lookup('file', '../../vars/xdg.legacy.yaml') }}"
      # Compile the two YAML declarations once; runtime needs only Python's
      # standard library and never reads the active user-dirs.dirs values.
      - name: migrate-dirs.json
        content: >-
          {{ {'targets': (lookup('file', '../../vars/xdg.preferred.yaml') | from_yaml).XDG_DIRS_NAMES,
              'legacy': (lookup('file', '../../vars/xdg.legacy.yaml') | from_yaml).XDG_DIRS_LEGACY} | to_nice_json }}
      - name: migrate-dirs.py
        content: "{{ lookup('file', '../../files/xdg-dirs/migrate-dirs.py') }}"
      # Managed entries only -- the partial declared set. The install lane
      # merges these into the live file; unmanaged keys are preserved.
      - name: user-dirs.dirs
        content: |
          {% for _key in XDG_DIRS_NAMES | sort %}
          XDG_{{_key}}_DIR="$HOME/{{XDG_DIRS_NAMES[_key]}}"
          {% endfor %}
      - name: user-dirs.defaults
        content: |
          # Managed by compfuzor (xdg-dirs.etc.pb); new-account defaults for
          # the declared keys only. Format: KEY=$HOME-relative path
          # (user-dirs.defaults(5)).
          {% for _key in XDG_DIRS_NAMES | sort %}
          {{_key}}={{XDG_DIRS_NAMES[_key]}}
          {% endfor %}
    BINS:
      # Manual only: no run/args/become, no install/apply action membership.
      - name: migrate-dirs.sh
        scope: user
        vars: [ETC]
        exec: |
          exec python3 "$ETC/migrate-dirs.py" --map "$ETC/migrate-dirs.json" "$@"
      - name: install-dirs-user.sh
        scope: user
        vars: [ETC]
        exec: |
          set -e
          _xdg_config="${XDG_CONFIG_HOME:-$HOME/.config}"
          _live="$_xdg_config/user-dirs.dirs"
          mkdir -p "$_xdg_config"
          _managed="$(sed -n 's/^\(XDG_[A-Z]*_DIR\)=.*/\1/p' "$ETC/user-dirs.dirs")"
          _pattern="$(sed 's/^/^/;s/$/=/' <<<"$_managed" | paste -sd '|' -)"
          {
              printf '# Managed by compfuzor (xdg-dirs.etc.pb); edit vars/xdg.yaml, not this file.\n'
              printf '# enabled=False: xdg-user-dirs-update makes no changes to this file.\n'
              printf '# Unmanaged keys below are preserved from the prior live file.\n'
              printf 'enabled=False\n'
              if [ -f "$_live" ]; then
                  grep -vE "$_pattern" "$_live" | grep -vE '^(enabled=|#)' || true
              fi
              grep '^XDG_' "$ETC/user-dirs.dirs"
          } > "$_live.new"
          mv "$_live.new" "$_live"
          # enabled=False opts out of xdg-user-dirs-update's dir creation;
          # create every managed dir (mkdir -p follows doc->Documents-style
          # symlinks onto stock dirs).
          while IFS= read -r _rel; do
              mkdir -p "$HOME/$_rel"
          done < <(sed -n 's/^XDG_[A-Z]*_DIR="\$HOME\/\([^"]*\)"$/\1/p' "$_live")
      - name: install-defaults.sh
        become: true
        vars: [ETC]
        exec: |
          set -e
          install -Dm644 "$ETC/user-dirs.defaults" /etc/xdg/user-dirs.defaults
  tasks:
    - import_tasks: tasks/compfuzor.includes
