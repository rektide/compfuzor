# mise-languages -- the machine's language toolsets, declared through mise.
#
# The image bakes no language runtimes: node, rust (and whatever else joins
# MISE_LANGUAGES below) are mise declarations in the machine-global config
# (MISE_CONFIG_DIR), so zim-activated shells, non-login execs (provision
# lanes append the shims dir to PATH), and operators all resolve ONE
# toolset. Deployment-local .tool-versions pins (build-mise.sh lanes)
# remain per-deployment overlays for reproducible builds; this playbook
# owns the interactive/default toolset only.
#
# Ordering in provision lists: after mise.opt.pb (the binary must exist),
# before mise-pnpm.etc.pb (whose npm:pnpm declaration wants node resolvable
# -- with node declared here, mise-pnpm's fresh-machine bootstrap stays a
# no-op fallback) and before every source build.
#
# Guards mirror mise-pnpm's install-pnpm.sh: an existing declaration of a
# tool with a DIFFERENT requested pin is left untouched (operator authority
# over the machine config); ours (re)affirms when missing or already equal.
# COMPFUZOR_MISE_LANGUAGES_FORCE=1 overrides a differing pin for one run.
- hosts: all
  vars:
    TYPE: mise-languages
    INSTANCE: main
    # tool -> mise version spec (mise use -g syntax). Data, not code:
    # add python/go/etc. here and rerun; nothing else changes.
    MISE_LANGUAGES:
      node: "24"
      rust: "1"
    mise_config_dir: "${XDG_CONFIG_HOME:-$HOME/.config}/mise"
    BINS:
      - name: install-languages.sh
        run: True
        phase: packages
        content: |
          set -e
          export MISE_CONFIG_DIR="${MISE_CONFIG_DIR:-{{mise_config_dir}}}"
          # Controlled cwd: the CALLER's project config must not shadow the
          # machine config being declared here (same bounded assumption as
          # install-pnpm.sh: no mise config at or above the deployment DIR).
          cd "{{DIR}}"
          if ! command -v mise >/dev/null 2>&1; then
            echo "mise-languages: mise is not on PATH; run mise.opt.pb first" >&2
            exit 1
          fi
          # Same inventory discipline as install-pnpm.sh: capture once, fail
          # closed on mise errors or an empty read (never guess "undeclared").
          if ! inventory="$(mise ls --current --json)"; then
            echo "mise-languages: mise ls failed; no declaration was changed" >&2
            exit 1
          fi
          if [ -z "$inventory" ]; then
            echo "mise-languages: mise ls returned no inventory; no declaration was changed" >&2
            exit 1
          fi
          force="${COMPFUZOR_MISE_LANGUAGES_FORCE:-}"
          case "${force,,}" in 1|true|yes|on) force=1 ;; *) force=0 ;; esac
          status=0
          {% for tool, ver in MISE_LANGUAGES.items() %}
          tool="{{ tool }}"
          want="{{ ver }}"
          have="$(printf '%s' "$inventory" | jq -r --arg t "$tool" '.[$t].requested // .[$t].version // empty' 2>/dev/null || true)"
          if [ -n "$have" ] && [ "$have" != "$want" ] && [ "$force" -ne 1 ]; then
            echo "mise-languages: $tool is declared as '$have' (operator pin?); leaving it alone. Rerun with COMPFUZOR_MISE_LANGUAGES_FORCE=1 to enforce '$want'." >&2
            status=1
            continue
          fi
          echo "mise-languages: declaring $tool@$want under MISE_CONFIG_DIR=$MISE_CONFIG_DIR"
          mise use -g "${tool}@${want}"
          {% endfor %}
          exit "$status"
    README: |
      # mise-languages-main

      Declares the machine's language toolsets (node, rust, ...) in mise's
      global config and installs them. The image deliberately bakes no
      language runtimes; this is the declaration point for the default
      toolset.

      - `bin/install-languages.sh` -- data-driven from the playbook's
        MISE_LANGUAGES map: `mise use -g <tool>@<spec>` per entry, skipped
        loudly when a differing pin already exists (force:
        COMPFUZOR_MISE_LANGUAGES_FORCE=1).
      - Provision lists place this right after mise.opt.pb, before
        mise-pnpm.etc.pb and any source build.
      - Deployment-local .tool-versions pins still override per-build; this
        playbook owns the interactive/default toolset.
