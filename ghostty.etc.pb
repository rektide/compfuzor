---
# ghostty.etc.pb -- Ghostty terminal configuration.
#
# Terminal-CONFIG lane of the fonts effort: this deployment references font
# FAMILIES BY NAME only. Font files arrive separately -- Debian/Arch packages
# through the FONTS catalog below, or on the SteamOS deck the sidepkg sysext
# instances (sidepkg.opt.pb; IosevkaTerm full family + Hack Mono). Nothing
# here installs font files.
#
# Placement follows the niri.etc.pb precedent: etc-typed material stays
# user-local under ${XDG_DATA_HOME:-~/.local/share}/compfuzor/etc/ghostty
# (PREFIX_DIR + ETC "{{DIR}}"); the receiver stays ~/.config/ghostty. Render
# with -e PREFIX_DIR=/etc/opt for shared material instead.
#
# CONFIG assembles etc/ghostty.conf from the config.d pieces with the
# block-in-file
# processor (the Zim host playbooks' config shape): 10-fonts.conf selects the family
# from FONT_ALIAS through FONTS_CATALOG (fonts_family resolves the Mono family
# where one exists), 20-window.conf carries size/padding. Window defaults are
# preserved from the deck's hand-written ghostty config (font-size 20,
# window-padding-x 6); workhorse's surviving dumps
# (~/.config/ghostty/config-1763154082) also record theme = chance-of-storm
# and a 42x172 window -- adopt those per-render with -e GHOSTTY_THEME=... /
# GHOSTTY_WINDOW_HEIGHT / GHOSTTY_WINDOW_WIDTH; they stay unset by default so
# the deck's look does not silently change. No validate hook: the deck
# assembles without a ghostty binary installed.
#
# Delivery (Pattern A, kitty.user.pb/mako idiom): install-user.sh links
# etc/ghostty.conf into ~/.config/ghostty/config (a pre-existing live config is
# archived as config.pre-compfuzor first -- loud, not lossy);
# install-flatpak.sh does the same into a flatpaked ghostty's config dir when
# flatpak and the app exist, skipping loudly otherwise. Native first,
# flatpak second.
- hosts: all
  vars:
    TYPE: ghostty
    NAME: ghostty
    PREFIX_DIR: "{{ ansible_env.XDG_DATA_HOME | default(ansible_env.HOME ~ '/.local/share', true) }}/compfuzor/etc"
    ETC: "{{DIR}}"
    # terminal font selection: FONTS_CATALOG alias -> family + packages
    FONT_ALIAS: iosevka-term
    FONTS: ["{{FONT_ALIAS}}"]
    # window piece defaults from the deck's surviving ghostty config
    GHOSTTY_FONT_SIZE: 20
    GHOSTTY_WINDOW_PADDING_X: 6
    #GHOSTTY_THEME: chance-of-storm
    #GHOSTTY_WINDOW_HEIGHT: 42
    #GHOSTTY_WINDOW_WIDTH: 172
    # join separator for the window piece (Jinja string literals do not
    # process \n escapes; YAML double quotes do)
    GHOSTTY_NL: "\n"
    PKGS: "{{ FONTS | fonts_pkgs('deb') }}"
    ARCH_PKGS: "{{ FONTS | fonts_pkgs('arch') }}"
    ETC_FILES:
      - name: config.d/10-fonts.conf
        content: |
          # family from FONTS_CATALOG alias "{{FONT_ALIAS}}" (vars/fonts.yaml)
          font-family = "{{ FONT_ALIAS | fonts_family }}"
      - name: config.d/20-window.conf
        # (block kept newline-terminated: block-in-file drops a final
        # unterminated line from the assembled block)
        content: |
          {{ (['font-size = ' ~ GHOSTTY_FONT_SIZE,
               'window-padding-x = ' ~ GHOSTTY_WINDOW_PADDING_X]
             + (['theme = ' ~ GHOSTTY_THEME] if GHOSTTY_THEME is defined else [])
             + (['window-height = ' ~ GHOSTTY_WINDOW_HEIGHT] if GHOSTTY_WINDOW_HEIGHT is defined else [])
             + (['window-width = ' ~ GHOSTTY_WINDOW_WIDTH] if GHOSTTY_WINDOW_WIDTH is defined else [])) | join(GHOSTTY_NL) }}
    CONFIGS:
      # output is etc/ghostty.conf (NOT "config": etc/config/ is the CONFIG
      # machinery's spec directory; the receiver link name below stays config)
      ghostty.conf:
        processor: block-in-file
        inputs:
          - glob: config.d/*.conf
            name: ghostty
    CONFIG_CONTEXTS:
      user:
        scope: user
        root: config
        subpath: ghostty
    BINS:
      - name: install-user.sh
        deployment_rooted: True
        content: |
          # Canonical assembly first (idempotent; also covers renders that
          # skipped the bins lane, e.g. deck BINS_RUN_BYPASS renders), then
          # the native link install. Run me before install-flatpak.sh.
          "$DIR/bin/config-assemble.sh" --context canonical ghostty
          GHOSTTY_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/ghostty"
          GHOSTTY_CONFIG="$GHOSTTY_DIR/config"
          mkdir -p "$GHOSTTY_DIR"
          if [ -e "$GHOSTTY_CONFIG" ] && [ ! -L "$GHOSTTY_CONFIG" ]; then
            echo "ghostty: archiving pre-existing live config as config.pre-compfuzor" >&2
            mv -v "$GHOSTTY_CONFIG" "$GHOSTTY_DIR/config.pre-compfuzor"
          fi
          ln -sfnv "$DIR/etc/ghostty.conf" "$GHOSTTY_CONFIG"
      - name: install-flatpak.sh
        deployment_rooted: True
        content: |
          # Flatpak receiver, second to the native install. Skips loudly when
          # flatpak or the app is absent (workhorse has no flatpak; the deck
          # ghostty is not flatpaked today either).
          FLATPAK_ID="${GHOSTTY_FLATPAK_ID:-com.mitchellh.ghostty}"
          if ! command -v flatpak >/dev/null 2>&1; then
            echo "ghostty: flatpak not found; skipping flatpak config install" >&2
            exit 0
          fi
          if ! flatpak info "$FLATPAK_ID" >/dev/null 2>&1; then
            echo "ghostty: flatpak app $FLATPAK_ID not installed; skipping" >&2
            exit 0
          fi
          "$DIR/bin/config-assemble.sh" --context canonical ghostty
          GHOSTTY_DIR="$HOME/.var/app/$FLATPAK_ID/config/ghostty"
          GHOSTTY_CONFIG="$GHOSTTY_DIR/config"
          mkdir -p "$GHOSTTY_DIR"
          if [ -e "$GHOSTTY_CONFIG" ] && [ ! -L "$GHOSTTY_CONFIG" ]; then
            echo "ghostty: archiving pre-existing flatpak config as config.pre-compfuzor" >&2
            mv -v "$GHOSTTY_CONFIG" "$GHOSTTY_DIR/config.pre-compfuzor"
          fi
          ln -sfnv "$DIR/etc/ghostty.conf" "$GHOSTTY_CONFIG"
    README: |
      # {{NAME}} — Ghostty terminal configuration

      Terminal-config deployment: font FAMILIES by name only (FONTS_CATALOG,
      vars/fonts.yaml). Font files come from packages (PKGS/ARCH_PKGS render
      lanes) or, on the SteamOS deck, sidepkg sysext instances.

      Material: `config.d/10-fonts.conf` (family from FONT_ALIAS) and
      `config.d/20-window.conf` (size/padding), assembled by CONFIG
      (block-in-file) into `etc/ghostty.conf`.

      ## Install

          bin/install-user.sh          # native: ~/.config/ghostty/config
          bin/install-flatpak.sh       # flatpak receiver (skips loudly if absent)

      Both archive a pre-existing live config as `config.pre-compfuzor` before
      linking. Native first, flatpak second.

      Render knobs: `-e FONT_ALIAS=proggy` (family), `-e GHOSTTY_FONT_SIZE=20`,
      `-e GHOSTTY_WINDOW_PADDING_X=6`, optional `-e GHOSTTY_THEME=...`,
      `-e GHOSTTY_WINDOW_HEIGHT=..`, `-e GHOSTTY_WINDOW_WIDTH=..`.

      `install-*.sh` need node, jq and `block-in-file` on PATH at invocation
      time (config-assemble); on the deck prefix PATH with the mise node bin
      dir when invoking over a non-login shell.
  tasks:
    - import_tasks: tasks/compfuzor.includes
