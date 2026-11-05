---
# rio.etc.pb -- Rio terminal configuration.
#
# Terminal-CONFIG lane of the fonts effort: references a font FAMILY BY NAME
# from FONTS_CATALOG (vars/fonts.yaml); font files arrive via packages or,
# on the SteamOS deck, sidepkg sysext instances (verified live inside
# flatpaked rio through /run/host/fonts, 2026-11-05).
#
# Placement follows the niri.etc.pb precedent (user-local material under
# ${XDG_DATA_HOME:-~/.local/share}/compfuzor/etc/rio, receiver under
# ~/.config/rio). config.toml is a plain rendered ETC_FILES template -- no
# CONFIG assembly: one font selection, nothing to compose (the [fonts]
# family shorthand overwrites every slot per rio's docs).
#
# Delivery (Pattern A): install-user.sh links etc/config.toml into
# ~/.config/rio/config.toml (a pre-existing live config is archived as
# config.toml.pre-compfuzor first -- loud, not lossy); install-flatpak.sh
# does the same into ~/.var/app/com.rioterm.Rio/config/rio/ when flatpak and
# the app exist, skipping loudly otherwise. Native first, flatpak second.
- hosts: all
  vars:
    TYPE: rio
    NAME: rio
    PREFIX_DIR: "{{ ansible_env.XDG_DATA_HOME | default(ansible_env.HOME ~ '/.local/share', true) }}/compfuzor/etc"
    ETC: "{{DIR}}"
    FONT_ALIAS: iosevka-term
    FONTS: ["{{FONT_ALIAS}}"]
    RIO_FONT_SIZE: 20
    PKGS: "{{ FONTS | fonts_pkgs('deb') }}"
    ARCH_PKGS: "{{ FONTS | fonts_pkgs('arch') }}"
    ETC_FILES:
      - name: config.toml
        content: |
          # font family from FONTS_CATALOG alias "{{FONT_ALIAS}}" (vars/fonts.yaml)
          [fonts]
          family = "{{ FONT_ALIAS | fonts_family }}"
          size = {{RIO_FONT_SIZE}}
    BINS:
      - name: install-user.sh
        deployment_rooted: True
        content: |
          # Native receiver. Run me before install-flatpak.sh.
          RIO_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/rio"
          RIO_CONFIG="$RIO_DIR/config.toml"
          mkdir -p "$RIO_DIR"
          if [ -e "$RIO_CONFIG" ] && [ ! -L "$RIO_CONFIG" ]; then
            echo "rio: archiving pre-existing live config as config.toml.pre-compfuzor" >&2
            mv -v "$RIO_CONFIG" "$RIO_DIR/config.toml.pre-compfuzor"
          fi
          ln -sfnv "$DIR/etc/config.toml" "$RIO_CONFIG"
      - name: install-flatpak.sh
        deployment_rooted: True
        content: |
          # Flatpak receiver, second to the native install. Skips loudly when
          # flatpak or the app is absent (workhorse has no flatpak; the deck
          # runs com.rioterm.Rio).
          FLATPAK_ID="${RIO_FLATPAK_ID:-com.rioterm.Rio}"
          if ! command -v flatpak >/dev/null 2>&1; then
            echo "rio: flatpak not found; skipping flatpak config install" >&2
            exit 0
          fi
          if ! flatpak info "$FLATPAK_ID" >/dev/null 2>&1; then
            echo "rio: flatpak app $FLATPAK_ID not installed; skipping" >&2
            exit 0
          fi
          RIO_DIR="$HOME/.var/app/$FLATPAK_ID/config/rio"
          RIO_CONFIG="$RIO_DIR/config.toml"
          mkdir -p "$RIO_DIR"
          if [ -e "$RIO_CONFIG" ] && [ ! -L "$RIO_CONFIG" ]; then
            echo "rio: archiving pre-existing flatpak config as config.toml.pre-compfuzor" >&2
            mv -v "$RIO_CONFIG" "$RIO_DIR/config.toml.pre-compfuzor"
          fi
          ln -sfnv "$DIR/etc/config.toml" "$RIO_CONFIG"
    README: |
      # {{NAME}} — Rio terminal configuration

      Terminal-config deployment: font FAMILY by name only (FONTS_CATALOG,
      vars/fonts.yaml). `etc/config.toml` sets `[fonts] family` (the root
      shorthand overwriting every slot) and `size`.

      ## Install

          bin/install-user.sh          # native: ~/.config/rio/config.toml
          bin/install-flatpak.sh       # flatpak: ~/.var/app/com.rioterm.Rio/config/rio/

      Both archive a pre-existing live config as `config.toml.pre-compfuzor`
      before linking. Native first, flatpak second.

      Render knobs: `-e FONT_ALIAS=proggy` (family), `-e RIO_FONT_SIZE=20`.
  tasks:
    - import_tasks: tasks/compfuzor.includes
