---
# kitty.etc.pb -- Kitty terminal configuration.
#
# Converted from kitty.user.pb; retiring the .user.pb filename was filename
# consolidation, not system-first placement -- the recorded niri.etc.pb
# rename precedent. Material stays user-local under
# ${XDG_DATA_HOME:-~/.local/share}/compfuzor/etc/kitty (PREFIX_DIR +
# ETC "{{DIR}}"), receiver ~/.config/kitty. No kitty-user deployment exists
# on workhorse (checked 2026-11-03; /opt/kitty-user absent), so nothing to
# migrate.
#
# Terminal-CONFIG lane of the fonts effort: font FAMILIES BY NAME only, from
# FONTS_CATALOG (vars/fonts.yaml). The drop-in carries font_family from
# FONT_ALIAS (last-wins over kitty's own BEGIN_KITTY_FONTS managed block --
# the appended include applies after earlier settings in kitty.conf) plus the
# symbol_map pointing at the catalog's symbols family (Symbols Nerd Font
# Mono). FONTS adds the symbols alias so the package lanes install what the
# symbol_map references.
#
# Conversion fixes over kitty.user.pb: the drop-in is a *.conf (the old
# nerdfonts.include never matched the globinclude *.conf hook), and the hook
# block is namespaced through block-in-file -n "${NAME:-kitty-user}" (the
# old --names= spelling was a silent no-op; markers came out un-namespaced).
#
# Include only the managed font drop-in. A root-level globinclude *.conf
# includes kitty.conf itself, repeats explicit includes (e.g. rc.conf), and
# activates unrelated files (e.g. test-listen.conf). Kitty reports these
# duplicate includes as configuration errors, not harmless duplicates.
#
# Delivery (Pattern A): install-user.sh links the drop-in into
# ~/.config/kitty/ and manages the explicit include in kitty.conf via
# block-in-file (additive; no archiving needed -- no existing text is
# replaced). install-flatpak.sh does the same into a flatpaked kitty's
# config dir, skipping loudly when flatpak/app absent (no official kitty
# flatpak exists today; set KITTY_FLATPAK_ID for a community one). Native
# first, flatpak second.
- hosts: all
  vars:
    TYPE: kitty
    NAME: kitty
    PREFIX_DIR: "{{ ansible_env.XDG_DATA_HOME | default(ansible_env.HOME ~ '/.local/share', true) }}/compfuzor/etc"
    ETC: "{{DIR}}"
    # terminal font selection: FONTS_CATALOG alias -> family + packages.
    # symbols rides along: the symbol_map references its family.
    FONT_ALIAS: iosevka-term
    FONTS: ["{{FONT_ALIAS}}", "symbols"]
    PKGS: "{{ FONTS | fonts_pkgs('deb') }}"
    ARCH_PKGS: "{{ FONTS | fonts_pkgs('arch') }}"
    ETC_FILES:
      - name: conf.d/50-fonts.conf
        content: |
          # font selection from FONTS_CATALOG alias "{{FONT_ALIAS}}" (vars/fonts.yaml)
          # last-wins over kitty's BEGIN_KITTY_FONTS managed block
          font_family {{ FONT_ALIAS | fonts_family }}
          bold_font auto
          italic_font auto
          bold_italic_font auto
          # nerd glyph fallback: the catalog's symbols family
          symbol_map U+e000-U+e00a,U+ea60-U+ebeb,U+e0a0-U+e0c8,U+e0ca,U+e0cc-U+e0d4,U+e200-U+e2a9,U+e300-U+e3e3,U+e5fa-U+e6b1,U+e700-U+e7c5,U+f000-U+f2e0,U+f300-U+f372,U+f400-U+f532,U+f0001-U+f1af0 {{ 'symbols' | fonts_family }}
    BINS:
      - name: install-user.sh
        deployment_rooted: True
        content: |
          # Native receiver: link the font drop-in, then include only that file.
          # A root-level *.conf glob would include kitty.conf itself and unrelated
          # user config. Manage the hook with block-in-file (idempotent, additive).
          KITTY_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/kitty"
          KITTY_CONF="$KITTY_DIR/kitty.conf"
          mkdir -p "$KITTY_DIR"
          ln -sfnv "$DIR/etc/conf.d/50-fonts.conf" "$KITTY_DIR/50-fonts.conf"
          printf 'include 50-fonts.conf\n' | block-in-file -n "${NAME:-kitty-user}" -C true -i - -o "$KITTY_CONF"
      - name: install-flatpak.sh
        deployment_rooted: True
        content: |
          # Flatpak receiver, second to the native install. Skips loudly when
          # flatpak or the app is absent (no official kitty flatpak today).
          FLATPAK_ID="${KITTY_FLATPAK_ID:-net.kovidgoyal.kitty}"
          if ! command -v flatpak >/dev/null 2>&1; then
            echo "kitty: flatpak not found; skipping flatpak config install" >&2
            exit 0
          fi
          if ! flatpak info "$FLATPAK_ID" >/dev/null 2>&1; then
            echo "kitty: flatpak app $FLATPAK_ID not installed; skipping" >&2
            exit 0
          fi
          KITTY_DIR="$HOME/.var/app/$FLATPAK_ID/config/kitty"
          KITTY_CONF="$KITTY_DIR/kitty.conf"
          mkdir -p "$KITTY_DIR"
          ln -sfnv "$DIR/etc/conf.d/50-fonts.conf" "$KITTY_DIR/50-fonts.conf"
          printf 'include 50-fonts.conf\n' | block-in-file -n "${NAME:-kitty-user}" -C true -i - -o "$KITTY_CONF"
    README: |
      # {{NAME}} — Kitty terminal configuration

      Terminal-config deployment: font FAMILIES by name only (FONTS_CATALOG,
      vars/fonts.yaml). `etc/conf.d/50-fonts.conf` carries font_family from
      FONT_ALIAS (last-wins over kitty's BEGIN_KITTY_FONTS block once
      included) and the symbol_map onto the symbols catalog family.

      ## Install

          bin/install-user.sh          # native: ~/.config/kitty/
          bin/install-flatpak.sh       # flatpak receiver (skips loudly if absent)

      install-user.sh links the drop-in as ~/.config/kitty/50-fonts.conf and
      appends a block-in-file-managed `include 50-fonts.conf` hook to kitty.conf
      (only the managed block is replaced on reruns; user settings are preserved).
      The explicit include avoids loading kitty.conf recursively or activating
      unrelated *.conf files in kitty's config dir.

      Render knobs: `-e FONT_ALIAS=proggy` (family + package selection);
      `FONTS` gains the symbols alias automatically for the symbol_map.
  tasks:
    - import_tasks: tasks/compfuzor.includes
