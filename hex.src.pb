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
