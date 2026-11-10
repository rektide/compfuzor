---
# Hex -- anomalyco/hex, local voice dictation (hold a key, speak, it pastes).
# Rust workspace; the RUST subsystem cargo-builds --release and links the
# `hex` bin into GLOBAL_BINS_DIR.
#
# Service: our own hex.service user unit mirroring upstream's contract
# (packaging/hex.service): Type=notify, PartOf=graphical-session.target,
# launcher-written session.env. The unit name must be exactly `hex.service`
# -- `hex`/`hex start` detects the loaded user unit and starts it instead of
# becoming Hex itself. Activation stays with the session (WantedBy) or an
# explicit `hex start`; nothing is auto-started at deploy.
#
# Models: install-models.sh (install lane) downloads HEX_MODELS via
# `hex model install`, which on Linux downloads with Hex stopped.
#
# Drop-in config: Hex owns ~/.local/share/hex/settings.json and rewrites it
# live, so there is no safe file-level drop-in at the receiver. The declared
# source of truth is this deployment's ETC; the apply lane converges through
# Hex's own control CLI (settings set / vocabulary add), which is the only
# safe writer. Removal is deliberate (`hex vocabulary remove`), never pruned.
- hosts: all
  vars:
    REPO: https://github.com/anomalyco/hex
    # Upstream default branch is dev (there is no main); the jj archive lane
    # needs it named explicitly.
    GIT_VERSION: dev
    RUST: True

    # Inspired by DESKTOP's desktop-file-install lane, but Hex needs both
    # Exec lines (including Quit) bound to our binary and a hicolor icon name.
    # Keep the staged launcher authoritative, not Hex's first-run fallback.
    # Login ownership/verification: design/hex-desktop/draft0.gpt61sol.md.
    PKGS: [desktop-file-utils]

    # Stable producer identity, independent of NAME=hex-git. Install just this
    # leaf after rendering: bin/install-keybindings.sh (no cargo-install lane).
    # Consumer adoption: ~/.local/share/compfuzor/etc/umbriel/bin/install.mjs.
    KEYBINDING_PRODUCER: hex
    KEYBINDING_TARGETS: [umbriel]
    KEYBINDING_ACTIONS:
      hex-dictation-start:
        exec: [hex, dictation, start]
      hex-dictation-stop:
        exec: [hex, dictation, stop]
      hex-dictation-toggle:
        exec: [hex, dictation, toggle]
      hex-paste-last:
        exec: [hex, paste-last]
      hex-annotate-toggle:
        exec: [hex, annotate, toggle]
    KEYBINDINGS:
      # HOLD set: the same chord must start on press and stop on release.
      # Umbriel has no configurable release action today. Ship both identities
      # unbound, NOT a press-only start that could leave recording locked on.
      # Titles carry this limitation into the packaged YAML declarations.
      hex-dictation-hold-press:
        action: hex-dictation-start
        keys: []
        title: "Hex hold: press starts (unbound; Umbriel lacks release bindings)"
      hex-dictation-hold-release:
        action: hex-dictation-stop
        keys: []
        title: "Hex hold: release stops (unbound; needs consumer release support)"
      # TOGGLE set: desktop-owned, separate from Hex's Alt+Space hold listener.
      # Never repeat a toggle while the key is held.
      hex-dictation-toggle:
        action: hex-dictation-toggle
        keys: [Ctrl+Alt+D]
        title: "Hex: toggle dictation"
        umbriel:
          options: {repeat: false}
      # Already owned by Hex internally (Ctrl+Alt+V and capture.hotkey=F9).
      # Declare reusable actions but reserve no second desktop chord.
      hex-paste-last:
        action: hex-paste-last
        keys: []
        title: "Hex: paste last (use internal Ctrl+Alt+V)"
      hex-annotate-toggle:
        action: hex-annotate-toggle
        keys: []
        title: "Hex: toggle Annotate (use internal F9)"

    SYSTEMD_SCOPE: user
    SYSTEMD_INSTALL: user
    # Link + enable only; the graphical session or `hex start` activates.
    SYSTEMD_START: false
    SYSTEMD_ROOTS:
      - hexService
    hexService:
      SYSTEMD_SERVICE: hex
      SYSTEMD_UNITS:
        Description: Hex background dictation
        Documentation: https://github.com/anomalyco/hex
        PartOf: graphical-session.target
        After: graphical-session.target
        StartLimitIntervalSec: 60
        StartLimitBurst: 5
      SYSTEMD_SERVICES:
        Type: notify
        NotifyAccess: main
        ExecStart: "{{GLOBAL_BINS_DIR}}/hex service"
        # Hex's launcher-written session env (optional file; hex service
        # adopts the user manager's display when absent). Deliberately
        # overrides the ENV-triggered -{{DIR}}/env default: RUST_* build
        # knobs do not belong in the dictation daemon's environment.
        EnvironmentFile: -%h/.local/share/hex/session.env
        Restart: on-failure
        RestartSec: 3
        TimeoutStopSec: 30
        UMask: "0077"
      SYSTEMD_INSTALLS:
        WantedBy: graphical-session.target

    # Speech models install-models.sh downloads (space-separated; override
    # ad hoc with HEX_MODELS="a b" bin/install-models.sh). Catalog ids via
    # `hex model list`; default model is the pinned parakeet_unified_en.
    HEX_MODELS: parakeet_unified_en
    HEX_VOCABULARY_FILE: "{{ETC}}/vocabulary.json"
    HEX_SETTINGS_FILE: "{{ETC}}/settings.json"

    BINS:
      # Run standalone: bin/install-desktop-user.sh. Also joins install-user.sh.
      # No XDG autostart: the enabled graphical-session user unit owns login
      # startup. Leave any app/portal-managed autostart entry alone; Hex's
      # Launch at login toggle controls that entry, not systemd enablement.
      - name: install-desktop-user.sh
        scope: user
        vars: [ETC]
        exec: |
          set -e
          _data="${XDG_DATA_HOME:-$HOME/.local/share}"
          desktop-file-validate "$ETC/anomaly.hex.desktop"
          _icons=("$REPO_DIR"/packaging/linux/icons/hicolor/*/apps/anomaly.hex.png)
          [ -f "${_icons[0]:-}" ] || { echo "install-desktop: no Hex hicolor icons in $REPO_DIR" >&2; exit 1; }
          for _icon in "${_icons[@]}"; do
              _relative="${_icon#"$REPO_DIR/packaging/linux/icons/hicolor/"}"
              install -Dm644 "$_icon" "$_data/icons/hicolor/$_relative"
          done
          desktop-file-install --mode=0644 --dir="$_data/applications" "$ETC/anomaly.hex.desktop"
          update-desktop-database "$_data/applications"
          # Like Hex's own icon installer: invalidate readers via theme mtime.
          # Do not rebuild/repair a shared cache containing other apps' icons.
          touch "$_data/icons/hicolor"
      - name: install-models.sh
        vars: [HEX_MODELS]
        exec: |
          set -e
          for _m in ${HEX_MODELS}; do
              echo "install-models: ${_m}"
              "$GLOBAL_BINS_DIR/hex" model install "${_m}"
          done
      - name: apply-settings.sh
        vars: [HEX_SETTINGS_FILE]
        exec: |
          set -e
          [ -s "$HEX_SETTINGS_FILE" ] || { echo "apply-settings: no facet at $HEX_SETTINGS_FILE" >&2; exit 0; }
          while IFS=$'\t' read -r _key _value; do
              case "$_value" in
                  true) _value=on ;;
                  false) _value=off ;;
              esac
              echo "apply-settings: ${_key} = ${_value}"
              "$GLOBAL_BINS_DIR/hex" settings set "$_key" "$_value"
          done < <(jq -r 'to_entries[] | "\(.key)\t\(.value | tojson)"' "$HEX_SETTINGS_FILE")
      - name: apply-vocabulary.sh
        vars: [HEX_VOCABULARY_FILE]
        exec: |
          set -e
          [ -s "$HEX_VOCABULARY_FILE" ] || { echo "apply-vocabulary: no terms at $HEX_VOCABULARY_FILE" >&2; exit 0; }
          "$GLOBAL_BINS_DIR/hex" status >/dev/null 2>&1 || {
              echo "apply-vocabulary: Hex is not running; vocabulary is a control command -- run \`hex start\` first" >&2
              exit 3
          }
          while IFS=$'\t' read -r _term _spellings; do
              if [ -n "$_spellings" ]; then
                  echo "apply-vocabulary: ${_term} (sounds like: ${_spellings})"
                  "$GLOBAL_BINS_DIR/hex" vocabulary add "$_term" --sounds-like "$_spellings"
              else
                  echo "apply-vocabulary: ${_term}"
                  "$GLOBAL_BINS_DIR/hex" vocabulary add "$_term"
              fi
          done < <(jq -r '.terms[] | [(.term // error("term missing")), ((.sounds_like // []) | join(","))] | @tsv' "$HEX_VOCABULARY_FILE")

    ETC_FILES:
      # Mirrors packaging/anomaly.hex.desktop, including its app-id/window
      # identity and Quit action. Deliberately not X-Hex-Managed: Hex must not
      # rewrite this compfuzor-owned entry. No source-checkout path or PATH
      # lookup in Exec (notably ~/.cargo/bin/hex from cargo install).
      - name: anomaly.hex.desktop
        content: |
          [Desktop Entry]
          Type=Application
          Name=Hex
          Comment=Local voice dictation
          Exec="{{GLOBAL_BINS_DIR}}/hex"
          Icon=anomaly.hex
          Terminal=false
          Categories=Utility;Accessibility;
          StartupNotify=true
          StartupWMClass=anomaly.hex
          Actions=quit;
          X-Compfuzor-Managed=true

          [Desktop Action quit]
          Name=Quit Hex
          Exec="{{GLOBAL_BINS_DIR}}/hex" quit
      # Desired settings facets: flat map of dotted setting key -> value.
      # Applied by apply-settings.sh through `hex settings set`; booleans
      # render on/off. Values are single settings-set tokens -- array/object
      # settings are not covered yet. Edit here, not settings.json.
      # `content` not `json:` -- an empty json mapping is falsy and the
      # ETC writer would fall through to a files/<type>/ template lookup.
      - name: settings.json
        content: '{}'
      # Custom dictionary for transcription: each term plus optional
      # "sounds like" spellings a transcript may show instead. Applied by
      # apply-vocabulary.sh through `hex vocabulary add` (additive converge;
      # remove deliberately with `hex vocabulary remove <term>`).
      - name: vocabulary.json
        json:
          terms:
            - term: rektide
              sounds_like:
                - reck tide
                - wreck tide
  tasks:
    - import_tasks: tasks/compfuzor.includes
