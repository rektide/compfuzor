---
- hosts: all
  vars:
    TYPE: kanata-caps
    INSTANCE: main
    KANATA_CAPS_TAP_TIMEOUT: 100
    KANATA_CAPS_HOLD_TIMEOUT: 100
    # /etc/opt/kanata-caps-main must stay daemon-traversable (the _kanata
    # receiver reads this donor tree through its ETC walk), like every other
    # kanata receiver playbook.
    ETC_PROP:
      mode: "0755"
    ETC_FILES:
      # basemap stanza: bytes are donor-owned (banner + one base-form mapping;
      # raw action, no defalias needed).
      - name: 10-caps.base.kbd
        mode: "0644"
        content: |
          ;; kanata-caps-main: Caps tap Escape / hold left Control
          caps (tap-hold {{KANATA_CAPS_TAP_TIMEOUT}} {{KANATA_CAPS_HOLD_TIMEOUT}} esc lctl)
    BINS:
      - name: install-kanata.sh
        compose: false
        basedir: false
        run: false
        content: |
          set -eu
          HOST=${1:?usage: install-kanata.sh HOST_DEPLOYMENT_DIR}
          exec "$HOST/bin/config-remote.mjs" put kanata/basemap {{ (ETC ~ '/10-caps.base.kbd') | quote }}
    README: |
      # Kanata Caps contribution

      Render independently, then explicitly register with a main receiver:
      `bin/install-kanata.sh /srv/kanata-main`.
      Run with permission to update that receiver (normally `sudo` for a system
      deployment); this script does not escalate privileges automatically.
      CONFIG validates/reassembles the native keymap, retaining disabled state.
      This does not install a binary, provision input access, or restart a daemon.
      See doc/input/kanata.md in the compfuzor checkout for installation/migration.
  tasks:
    - import_tasks: tasks/compfuzor.includes
