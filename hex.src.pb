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
# CONFIGS assembles the owned settings map, NOT the app's live settings file.
# One apply path: bin/apply.sh -> assemble topics -> settings set + vocabulary.
- hosts: all
  vars:
    REPO: https://github.com/anomalyco/hex
    # Upstream default branch is dev (there is no main); the jj archive lane
    # needs it named explicitly.
    GIT_VERSION: dev
    RUST: True
    # Full override of the rust contrib's build deps (RUST_PKGS replaces
    # the [build-essential, pkg-config] default), enumerated once from the
    # repo's Cargo.lock -sys set: openssl-sys (ureq/native-tls model
    # downloader), alsa-sys (cpal audio), yeslogic-fontconfig-sys (parley
    # text), wayland-sys (winit wayland backend links libwayland-client),
    # transcribe-cpp-sys (cmake-built whisper core; g++ rides
    # build-essential, the cmake binary does not) with its default
    # TRANSCRIBE_VULKAN=ON ggml backend needing libvulkan-dev, glslc,
    # and spirv-headers (ggml-vulkan's find_package(SPIRV-Headers)).
    # Final link adds two more: libxkbcommon (the xkbcommon 0.9 crate
    # links it rather than dlopening) and libopenblas (whisper's BLAS).
    RUST_PKGS: [build-essential, pkg-config, libssl-dev, libasound2-dev, libfontconfig1-dev, libwayland-dev, cmake, libvulkan-dev, glslc, spirv-headers, libxkbcommon-dev, libopenblas-dev]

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
        # src/updater.rs: disarm the updater for this service launch.
        Environment: HEX_DISABLE_UPDATES=1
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
    # Hex 3.3/3.4's registry says available, but Feature::on_this_os restricts
    # SubtitleExport to macOS and the CLI refuses Linux writes. Keep the
    # requested true in the facet, visibly deferred rather than bypassing the
    # app's guard or pretending subtitle export is implemented on Linux.
    HEX_SETTINGS_DEFERRED_KEYS: "{{ ['labs.subtitle_export'] if ansible_system == 'Linux' else [] }}"

    # Canonical assembly only; no CONFIG_CONTEXTS receiver may publish over
    # Hex's live-rewritten ~/.local/share/hex/settings.json. Flat dotted keys
    # name CLI settings; object/array values remain whole typed JSON settings.
    CONFIG_INSTALL_OWNER: hex
    CONFIGS:
      settings.json:
        name: settings
        processor: json-deep-merge
        inputs:
          - glob: settings-facets/*.json
    ETC_DIRS: [settings-facets]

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
          # Order-independent: the install compositor may run this before
          # install-rust.sh links /usr/local/bin/hex -- fall back to the
          # repo's built binary (same build, same behavior) when the global
          # link isn't there yet.
          _hex="$GLOBAL_BINS_DIR/hex"
          [ -x "$_hex" ] || _hex="${REPO_DIR}/target/release/hex"
          for _m in ${HEX_MODELS}; do
              echo "install-models: ${_m}"
              "$_hex" model install "${_m}"
          done
      - name: apply-settings.sh
        vars: [HEX_SETTINGS_FILE]
        exec: |
          set -euo pipefail
          # Use the common CONFIGS assembler, explicitly binding its canonical
          # context so ambient consumer-context selection cannot redirect it.
          "$DIR/bin/config-assemble.sh" --context canonical settings
          _hex="$GLOBAL_BINS_DIR/hex"
          _registry="$("$_hex" settings list --json)"
          _deferred='{{HEX_SETTINGS_DEFERRED_KEYS | to_json}}'
          for _key in $(jq -r '.[]' <<<"$_deferred"); do
              echo "apply-settings: DEFERRED ${_key}: requested value is staged, but Hex does not implement this Labs feature on this OS" >&2
          done
          _desired="$(jq -c --argjson deferred "$_deferred" 'with_entries(select(.key as $key | $deferred | index($key) | not))' "$HEX_SETTINGS_FILE")"
          # Validate every non-deferred setting before mutating the first one.
          jq -e --argjson registry "$_registry" '
            type == "object" and length > 0 and
            all(to_entries[]; .key as $key |
              any($registry.settings[];
                .key == $key and .writable and .available))
          ' <<<"$_desired" >/dev/null
          # Compact entry-per-line preserves embedded tabs/newlines in objects.
          # JSON settings take whole objects/arrays, text takes unquoted strings,
          # optional null takes the CLI sentinel none; booleans accept true/false.
          _entries="$(jq -c 'to_entries[]' <<<"$_desired")"
          while IFS= read -r _entry; do
              _key="$(jq -r '.key' <<<"$_entry")"
              # Some platform-inert Labs settings list as available but reject
              # writes even to their existing false value (movable capsules on
              # Linux). Keep the explicit declaration; don't write a no-op.
              if jq -e --argjson want "$_entry" 'any(.settings[]; .key == $want.key and .value == $want.value)' <<<"$_registry" >/dev/null; then
                  echo "apply-settings: ${_key} already matches"
                  continue
              fi
              _value="$(jq -r 'if .value == null then "none" elif (.value | type) == "string" then .value else (.value | tojson) end' <<<"$_entry")"
          # Runtime evaluation: string values containing $ are shell
          # expressions evaluated HERE, at apply time -- not at playbook
          # render time. XDG dir facets use $(xdg-user-dir KEY)/... so a
          # redeployed xdg-dirs mapping reaches Hex on the next apply.sh
          # without an ansible run.
          case "$_value" in *'$'*) eval "_value=\"${_value}\"" ;; esac
              echo "apply-settings: ${_key} = ${_value}"
              "$_hex" settings set "$_key" "$_value" --json
          done <<<"$_entries"
          # A successful CLI exit alone isn't convergence (e.g. Global's name
          # is normalized). Read back non-deferred values; fail on any mismatch.
          _actual="$("$_hex" settings list --json)"
          jq -e --argjson actual "$_actual" '
            all(to_entries[]; . as $want |
              any($actual.settings[];
                .key == $want.key and .value == $want.value))
          ' <<<"$_desired" >/dev/null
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
      # Per-topic facets assemble in lexical order. Edit these declarations or
      # add a later local *.json override in ETC; never edit assembled settings.json.
      - name: settings-facets/10-capture.json
        json:
          capture.hotkey: f9
          # Runtime-resolved XDG documents dir: evaluated by apply-settings.sh
          # at apply time via xdg-user-dir, so an xdg-dirs redeploy (e.g. the
          # ~/doc mapping) reaches Hex on the next apply.sh, ansible-free.
          capture.folder: "$(xdg-user-dir DOCUMENTS)/hex"
          # Option<u32> None means keep forever (src/app_settings/capture.rs).
          capture.media_days: null
          capture.bundle_days: null
      # Installed but excluded from the *.json glob. Deliberately copy/rename
      # to 90-capture-retention-30d.json in ETC then run bin/apply.sh to opt in.
      # This expires media after 30 days, but keeps the capture bundle forever.
      - name: settings-facets/90-capture-retention-30d.json.example
        json:
          capture.media_days: 30
      - name: settings-facets/20-meetings.json
        json:
          meetings.enabled: true
          meetings.output_folder: "$(xdg-user-dir DOCUMENTS)/hex/meetings"
          # Staged request; Linux 3.3/3.4 refuses this macOS-only Labs flag.
          # apply-settings.sh explicitly reports its deferral on Linux.
          labs.subtitle_export: true
          labs.follow_live_transcript: true
          labs.meeting_notes_file: true
          labs.movable_meeting_capsules: false
          labs.expire_meeting_audio: false
      - name: settings-facets/30-dictation.json
        json:
          labs.keep_recordings: true
          labs.spoken_formatting: true
          labs.spoken_symbols: true
          labs.live_typing: true
          labs.live_text: true
      # Global's replacements run first in every app. The first app mode
      # matching a case-insensitive executable substring selects its own
      # corrections/rewrite/transformations; not an arbitrary deep merge.
      # Website modes have priority over app modes. Reapplying owns the entire
      # modes[] array; put additional modes in this facet or a later override.
      - name: settings-facets/40-output.json
        json:
          dictation_processing.default_mode:
            name: Global
            applications: []
            browser_hosts: []
            replacements:
              - {matched_phrase: cooper netties, output: kubernetes}
            transformations: []
            post_processing:
              enabled: false
              model: null
              variant: null
              deadline_seconds: 30
              prompt: Rewrite the transcript into clear, natural text while preserving the speaker's intended meaning.
      - name: settings-facets/50-term.json
        json:
          dictation_processing.modes:
            - name: term
              applications: [kitty, alacritty, foot, wezterm, gnome-terminal, konsole]
              browser_hosts: []
              replacements:
                - {matched_phrase: cooper netties, output: kubernetes}
              transformations: []
              post_processing:
                enabled: false
                model: null
                variant: null
                deadline_seconds: 30
                prompt: Rewrite the transcript into clear, natural text while preserving the speaker's intended meaning.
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
