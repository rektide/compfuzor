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
    # add python/go/etc. here and rerun; nothing else changes. Versions
    # default from the house declarations in vars/common.yaml
    # (NODEJS_VERSION, RUST_VERSION, ...) -- one source of truth, and
    # -e NODEJS_VERSION=… style overrides flow through unchanged.
    MISE_LANGUAGES:
      node: "{{ NODEJS_VERSION }}"
      rust: "{{ RUST_VERSION }}"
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
          # Declaration record: what THIS playbook last declared. It answers
          # the guard's real question -- a differing pin is an OPERATOR
          # override only when we never declared that tool (no record);
          # when our own record exists, a changed `want` is policy
          # evolution (house version bump) and updates cleanly.
          record="{{DIR}}/etc/declared.json"
          mkdir -p "$(dirname "$record")"
          [ -f "$record" ] || printf '{}\n' >"$record"
          status=0
          declare -A owned=()
          {% for tool, ver in MISE_LANGUAGES.items() %}
          tool="{{ tool }}"
          want="{{ ver }}"
          have="$(printf '%s' "$inventory" | jq -r --arg t "$tool" '.[$t].requested // .[$t].version // empty' 2>/dev/null || true)"
          prior="$(jq -r --arg t "$tool" '.[$t] // empty' "$record" 2>/dev/null || true)"
          if [ -n "$have" ] && [ "$have" != "$want" ] && [ -z "$prior" ] && [ "$force" -ne 1 ]; then
            echo "mise-languages: $tool is declared as '$have' with no record of ours (operator pin?); leaving it alone. Rerun with COMPFUZOR_MISE_LANGUAGES_FORCE=1 to enforce '$want'." >&2
            continue
          fi
          echo "mise-languages: declaring $tool@$want under MISE_CONFIG_DIR=$MISE_CONFIG_DIR"
          if mise use -g "${tool}@${want}"; then
            owned["$tool"]="$want"
          else
            echo "mise-languages: declaring $tool@$want failed; earlier declarations stand" >&2
            status=1
          fi
          {% endfor %}
          # Rewrite the record from the tools we own right now (skipped
          # tools stay absent -- they remain operator-owned).
          if [ "${{'{#'}}owned[@]}" -gt 0 ]; then
            : >"$record.tmp"
            printf '{\n' >>"$record.tmp"
            first=1
            for t in "${!owned[@]}"; do
              [ "$first" -eq 1 ] || printf ',\n' >>"$record.tmp"
              printf '  "%s": "%s"' "$t" "${owned[$t]}" >>"$record.tmp"
              first=0
            done
            printf '\n}\n' >>"$record.tmp"
            mv -f "$record.tmp" "$record"
          fi
          exit "$status"
    README: |
      # mise-languages-main

      Declares the machine's language toolsets (node, rust, ...) in mise's
      global config and installs them. The image deliberately bakes no
      language runtimes; this is the declaration point for the default
      toolset.

      - `bin/install-languages.sh` -- data-driven from the playbook's
        MISE_LANGUAGES map (versions default from the house declarations
        in vars/common.yaml: NODEJS_VERSION, RUST_VERSION, ...):
        `mise use -g <tool>@<spec>` per entry. A differing existing pin
        is skipped as an operator override ONLY when the deployment's
        declaration record (etc/declared.json) shows we never declared
        that tool; when our record exists, a changed spec is policy
        evolution and updates cleanly. Force:
        COMPFUZOR_MISE_LANGUAGES_FORCE=1.
      - Provision lists place this right after mise.opt.pb, before
        mise-pnpm.etc.pb and any source build.
      - Deployment-local .tool-versions pins still override per-build; this
        playbook owns the interactive/default toolset.
  tasks:
    - import_tasks: tasks/compfuzor.includes
