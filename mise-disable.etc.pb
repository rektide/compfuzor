---
# mise-disable -- the tools mise leaves alone, declared through mise.
#
# `mise use -g <tool>@system` is on its way out ("deprecated
# [system_tool_version]: @system is deprecated, use MISE_DISABLE_TOOLS
# instead"). Its successor is mise's `disable_tools` setting in the
# machine-global config (MISE_CONFIG_DIR) -- the MISE_DISABLE_TOOLS list, in
# mise's own words "Tools defined in mise.toml that should be ignored". mise
# then drops the tool outright (no install, no shim, no "not installed"
# warning) and whatever the operator provides outside mise (a source build,
# a distro package, cargo) resolves by ordinary PATH search.
#
# This playbook is the aggregator for that list: add a tool to
# MISE_DISABLE_TOOLS and rerun; nothing else changes. First entry: jj.
#
# Behavior inspected on mise 2026.9.18 (recheck when mise moves; the bin
# verifies its own writes regardless):
#   - @system still RUNS when a binary is on PATH; with none it fails "No
#     executable found for configured tool".
#   - The shim of a tool mise has INSTALLED outlives its pin: mise shims
#     every installed tool. Undeclared, that shim passes through to whatever
#     is on PATH behind it, and errors "not a valid shim" when nothing is.
#   - `mise unset` removes ENV entries, not tools. The tool form is
#     `mise use -g --remove <tool>`: an exact key match (`jj` leaves
#     `npm:jjui`), it prints `removed:` on a no-match too, and it leaves the
#     file byte-identical there -- only a re-read proves a pin is gone.
#   - `mise settings set disable_tools 'a,b'` writes the whole array in one
#     edit; a JSON-shaped value is comma-split into garbage. `settings` edits
#     do not reshim (only `mise use` does).
#   - A reshim (`mise reshim`, or `mise use` on its own) rebuilds the shim
#     set from EVERY INSTALLED tool -- declared in a config or not -- and
#     nothing else, so where it runs does not matter (mise src/shims.rs:
#     get_desired_shims -> list_installed_versions). It drops the shims of a
#     tool it fails to see as installed and adds one for a tool it newly can.
#     A disabled tool is not shimmed, however installed: its next reshim
#     drops that shim for good.
#   - an exported MISE_DISABLE_TOOLS outranks the file for `settings get`.
#
# Ordering in provision lists: after mise.opt.pb (the binary must exist).
# The tool itself may be provided before or after -- a missing binary is
# reported at the end of the run, never fatal to the declaration.
#
# Guards mirror mise-languages' install-languages.sh and mise-pnpm's
# install-pnpm.sh: the machine config is the operator's. A `system` pin on a
# tool named here is the deprecated form of this very claim and is migrated;
# any other pin is the opposite intent and stops the run before any write.
# COMPFUZOR_MISE_DISABLE_FORCE=1 removes such a pin for one run.
- hosts: all
  vars:
    TYPE: mise-disable
    INSTANCE: main
    # The claim: tools mise ignores. Data, not code. A registry tool name
    # (`jj`) or `backend:tool` (`npm:prettier`, `ubi:Owner/repo`); the
    # grammar is asserted below because the list is rendered into the bin.
    MISE_DISABLE_TOOLS:
      - jj
    # No dots: mise's `config get tools.<name>` reads a dotted key path.
    # No leading `-`: the entry is passed to mise as a value.
    _mise_disable_entry: '[A-Za-z0-9_][-A-Za-z0-9_]*(?::[A-Za-z0-9_/][-A-Za-z0-9_/]*)?\Z'
    # Shared mise config root with the house mise setup: the one config
    # mise.opt.pb activates, so every shell reading it sees the same list.
    # Explicit caller MISE_CONFIG_DIR wins at every consumer.
    mise_config_dir: "${XDG_CONFIG_HOME:-$HOME/.config}/mise"
    # The list lives in the config FILE only -- deliberately not in ENV /
    # ENV_LIST / ZIM_ENV. An exported MISE_DISABLE_TOOLS outranks the file
    # and REPLACES the list (no merge): with the env in every shell the file
    # is ignored exactly there; an inherited value sticks (the zim env
    # fragment does not stomp); and a one-off needs no deployment
    # (`MISE_DISABLE_TOOLS=jj mise ...`). The file is the one carrier that
    # persists for every mise invocation, zsh or not.
    BINS:
      # Runs at PLAYBOOK time. Reconciles disable_tools in the selected
      # global config to MISE_DISABLE_TOOLS, settles `[tools]` pins that the
      # disable would make inert, prunes the stale shim of each disabled
      # tool, and reports what each tool resolves to once mise has stepped
      # aside.
      - name: install-disable.sh
        run: True
        phase: packages
        bypass: [MISE]
        content: |
          set -e
          export MISE_CONFIG_DIR="${MISE_CONFIG_DIR:-{{mise_config_dir}}}"
          # An exported MISE_DISABLE_TOOLS outranks the file (`settings get`
          # then reports the env). This bin reconciles the FILE, so strip
          # it: every mise read below describes what the global config says.
          unset MISE_DISABLE_TOOLS
          # Controlled cwd as in the siblings: mise stacks the CALLER's
          # project configs on the machine config, so the reads below must
          # not run somewhere a project config could answer.
          cd "{{DIR}}"
          if ! command -v mise >/dev/null 2>&1; then
            echo "mise-disable: mise is not on PATH; run mise.opt.pb first" >&2
            exit 1
          fi
          if ! command -v jq >/dev/null 2>&1; then
            echo "mise-disable: jq is required but not on PATH" >&2
            exit 1
          fi
          if [ -z "${HOME:-}" ]; then
            echo "mise-disable: HOME is not set; pin removal runs from HOME (see below)" >&2
            exit 1
          fi
          want_json='{{ MISE_DISABLE_TOOLS | to_json }}'
          force="${COMPFUZOR_MISE_DISABLE_FORCE:-}"
          case "${force,,}" in 1|true|yes|on) force=1 ;; *) force=0 ;; esac
          _out="$(mktemp)"
          _err="$(mktemp)"
          trap 'rm -f -- "$_out" "$_err"' EXIT

          # Inventory discipline as in mise-pnpm: capture once and fail
          # closed on a mise error or a malformed read -- never guess
          # "undeclared", and change nothing in that case.
          if ! have_json="$(mise settings get disable_tools 2>"$_err")"; then
            echo "mise-disable: failed to read disable_tools under MISE_CONFIG_DIR=$MISE_CONFIG_DIR; no declaration was changed" >&2
            cat "$_err" >&2
            exit 1
          fi
          if ! printf '%s' "$have_json" | jq -e 'type == "array"' >/dev/null; then
            echo "mise-disable: disable_tools read as [$have_json], not an array, under MISE_CONFIG_DIR=$MISE_CONFIG_DIR; no declaration was changed" >&2
            exit 1
          fi

          # Declaration record: the entries THIS playbook last claimed. Only
          # entries in it are ever withdrawn from disable_tools -- what the
          # operator disabled by hand is theirs and always stays.
          record="{{DIR}}/etc/declared.json"
          ours_json='[]'
          if [ -f "$record" ] && ! ours_json="$(jq -c 'if type == "array" then . else error("not an array") end' "$record" 2>"$_err")"; then
            echo "mise-disable: $record is not a JSON array; no declaration was changed" >&2
            cat "$_err" >&2
            exit 1
          fi

          # keep   = what stands, minus our withdrawn claims
          # target = keep + the declared list, deduplicated: the whole array
          #          written back in ONE mise edit when it differs
          plan="$(jq -cn --argjson want "$want_json" --argjson have "$have_json" --argjson ours "$ours_json" '
            ($have - ($ours - $want)) as $keep
            | {target: (($keep + $want) | unique),
               add: ($want - $have),
               release: ($ours - $want),
               change: (($keep + $want | unique) != ($have | unique))}')"

          # Preflight, reads only. A `[tools]` pin on a tool named here is
          # inert once the disable lands, so settle every pin BEFORE the
          # first write -- a conflict leaves the config untouched.
          #   system : the deprecated form of this very claim, same intent
          #            -> migrated (the pin is removed).
          #   other  : an operator's "mise manages this" -- the opposite
          #            intent. Kept, and the run stops, unless
          #            COMPFUZOR_MISE_DISABLE_FORCE=1 removes it.
          migrate=""
          unpin=""
          conflicts=""
          while IFS= read -r entry; do
            [ -n "$entry" ] || continue
            rc=0
            mise config get --global "tools.${entry}" >"$_out" 2>"$_err" || rc=$?
            if [ "$rc" -eq 0 ]; then
              pin="$(paste -sd, "$_out")"
              if [ "$pin" = "system" ]; then
                migrate="${migrate}${entry}"$'\n'
              elif [ "$force" -eq 1 ]; then
                unpin="${unpin}${entry}"$'\n'
              else
                conflicts="${conflicts} ${entry}=${pin}"
              fi
            elif ! grep -Eq 'Key not found|config file not found' "$_err"; then
              # Absent reads "Key not found" (or no global file yet).
              # Anything else is a failed read and must not pass for "no pin".
              echo "mise-disable: failed to read the ${entry} pin under MISE_CONFIG_DIR=$MISE_CONFIG_DIR; no declaration was changed" >&2
              cat "$_err" >&2
              exit 1
            fi
          done < <(jq -r '.[]' <<<"$want_json")
          if [ -n "$conflicts" ]; then
            echo "mise-disable: pinned in [tools] AND named in MISE_DISABLE_TOOLS (a disabled tool's pin is inert):${conflicts}" >&2
            echo "mise-disable: no declaration was changed. Drop the tool from MISE_DISABLE_TOOLS, remove the pin yourself (mise use -g --remove <tool>), or rerun with COMPFUZOR_MISE_DISABLE_FORCE=1 to remove it here" >&2
            exit 1
          fi

          # Writes, in the order that keeps every intermediate state honest:
          # pins first (a removed pin on a still-enabled tool only means
          # "not declared"), then the list, then the shims.
          # Pin removal goes through `mise use`, which does more than edit
          # the file: it rebuilds shims and runtime symlinks for the toolset
          # at ITS working directory. Run it from HOME, where the operator
          # runs it by hand, so what it rebuilds is what they would get
          # themselves. (The shim set is the same from either place: it
          # follows installs, not configs.) Every read above stays at the
          # deployment directory, where the caller's project configs cannot
          # answer.
          while IFS= read -r entry; do
            [ -n "$entry" ] || continue
            echo "mise-disable: replacing the ${entry}@system pin with a disable (the deprecated form of this claim)"
            if ! (cd "$HOME" && mise use -g --remove "$entry") >/dev/null 2>"$_err"; then
              echo "mise-disable: could not remove the ${entry} pin; no tool was disabled -- pin removals before it stand, rerun after fixing" >&2
              cat "$_err" >&2
              exit 1
            fi
          done <<<"$migrate"
          while IFS= read -r entry; do
            [ -n "$entry" ] || continue
            echo "mise-disable: FORCE: removing the operator's ${entry} pin (COMPFUZOR_MISE_DISABLE_FORCE=1)"
            if ! (cd "$HOME" && mise use -g --remove "$entry") >/dev/null 2>"$_err"; then
              echo "mise-disable: could not remove the ${entry} pin; no tool was disabled -- pin removals before it stand, rerun after fixing" >&2
              cat "$_err" >&2
              exit 1
            fi
          done <<<"$unpin"
          change="$(jq -r '.change' <<<"$plan")"
          if [ "$change" = "true" ]; then
            target="$(jq -r '.target | join(",")' <<<"$plan")"
            if [ -z "$target" ]; then
              echo "mise-disable: disable_tools is empty; removing the setting"
              if ! mise settings unset disable_tools >/dev/null 2>"$_err"; then
                echo "mise-disable: could not remove disable_tools; pin removals above stand, nothing else was changed" >&2
                cat "$_err" >&2
                exit 1
              fi
            else
              echo "mise-disable: disable_tools = [${target}] under MISE_CONFIG_DIR=$MISE_CONFIG_DIR"
              if ! mise settings set disable_tools "$target" >/dev/null 2>"$_err"; then
                echo "mise-disable: could not write disable_tools; pin removals above stand, no tool was disabled" >&2
                cat "$_err" >&2
                exit 1
              fi
            fi
          else
            echo "mise-disable: disable_tools already declares the list under MISE_CONFIG_DIR=$MISE_CONFIG_DIR"
          fi

          status=0

          # Verify against mise, not against our own writes.
          if ! have_json="$(mise settings get disable_tools 2>/dev/null)"; then
            echo "mise-disable: could not re-read disable_tools after writing; the state under MISE_CONFIG_DIR=$MISE_CONFIG_DIR is unverified" >&2
            have_json='[]'
            status=1
          fi
          missing="$(jq -r --argjson want "$want_json" -c '$want - .' <<<"$have_json")"
          if [ "$missing" != "[]" ]; then
            echo "mise-disable: named in MISE_DISABLE_TOOLS but not disabled: ${missing}" >&2
            status=1
          fi
          shims_dir="$(mise settings get shims_dir 2>/dev/null || true)"
          [ -n "$shims_dir" ] || shims_dir="${MISE_DATA_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/mise}/shims"
          path_noshims="$(printf '%s' "$PATH" | tr ':' '\n' | grep -vxF "$shims_dir" | paste -sd: - || true)"
          while IFS= read -r entry; do
            [ -n "$entry" ] || continue
            # The executable mise would have shimmed: the tool behind any
            # `backend:` prefix and repo path.
            bin="$(printf '%s' "$entry" | sed -e 's/^[^:]*://' -e 's|.*/||')"
            shim="$shims_dir/$bin"
            if [ -e "$shim" ] || [ -L "$shim" ]; then
              # `settings` edits do not reshim, so a tool disabled here keeps
              # its shim until the next one -- which would remove it: mise
              # does not shim a disabled tool, however installed. Take out
              # exactly that one now, and only once the disable is confirmed.
              # One symlink, rather than a full `mise reshim` of a directory
              # every shell searches: the smaller act, to the same end.
              if jq -e --arg e "$entry" 'index($e) != null' <<<"$missing" >/dev/null; then
                echo "mise-disable: ${shim} left in place: the disable is not confirmed" >&2
                status=1
              elif [ -L "$shim" ]; then
                # A symlink in mise's own shims directory is mise's.
                rm -f -- "$shim"
                echo "mise-disable: pruned the stale shim ${shim}"
              else
                echo "mise-disable: ${shim} is not a shim symlink; left alone, but it still fronts ${bin}" >&2
                status=1
              fi
            fi
            resolved="$(PATH="$path_noshims" type -P "$bin" 2>/dev/null || true)"
            if [ -n "$resolved" ]; then
              echo "mise-disable: ${bin} resolves outside mise: ${resolved}"
              continue
            fi
            echo "mise-disable: WARNING ${bin} is disabled in mise and nothing named ${bin} is on PATH outside the shims dir; it will not resolve until something provides it" >&2
            # The usual cause of a silent not-found: a link outlived its
            # provider.
            IFS=: read -r -a path_dirs <<<"$PATH"
            for d in "${path_dirs[@]}"; do
              if [ -L "$d/$bin" ] && [ ! -e "$d/$bin" ]; then
                echo "mise-disable:   dangling symlink on PATH: ${d}/${bin} -> $(readlink "$d/${bin}")" >&2
              fi
            done
          done < <(jq -r '.[]' <<<"$want_json")
          while IFS= read -r entry; do
            [ -n "$entry" ] || continue
            echo "mise-disable: released ${entry}: no longer disabled here; mise handles it per config again"
          done <<<"$(jq -r '.release[]' <<<"$plan")"

          # Record only what stood at the end of a clean run: a failed run
          # leaves the previous record, so nothing is ever withdrawn that
          # was not declared.
          if [ "$status" -eq 0 ]; then
            new_record="$(jq -c . <<<"$want_json")"
            if [ ! -f "$record" ] || ! printf '%s\n' "$new_record" | cmp -s - "$record"; then
              mkdir -p "$(dirname "$record")"
              printf '%s\n' "$new_record" >"$record.tmp"
              mv -f "$record.tmp" "$record"
            fi
          fi
          exit "$status"
    README: |
      # mise-disable-main

      Declares the tools mise leaves alone: `disable_tools` in the
      machine-global config (MISE_CONFIG_DIR), i.e. the MISE_DISABLE_TOOLS
      list. It replaces the deprecated `mise use -g <tool>@system`. mise
      drops each listed tool (no install, no shim) and the operator's own
      binary resolves by PATH search.

      - `bin/install-disable.sh` -- data-driven from the playbook's
        MISE_DISABLE_TOOLS list. Reconciles the setting: adds what is
        missing, withdraws only entries it previously recorded in
        `etc/declared.json`, and leaves operator-added entries alone; the
        whole array is written in one mise edit. Then:
        - a `system` pin on a listed tool (the deprecated form of this
          claim) is removed;
        - any other `[tools]` pin on a listed tool stops the run before
          any write -- a disabled tool's pin is inert. Force:
          COMPFUZOR_MISE_DISABLE_FORCE=1;
        - verifies through mise that the list stands, then removes the
          tool's own stale shim. mise would drop it at its next reshim (a
          disabled tool is not shimmed, however installed); this does not
          wait for one;
        - reports what each tool resolves to outside mise, and warns when
          nothing provides it.
      - Provision lists place this right after mise.opt.pb. The tool
        itself may be provided before or after.
  tasks:
    # The list is rendered into the bin, so its shape is a safety property
    # of the generated script, not only of mise's input.
    - name: Validate disabled tool entries
      ansible.builtin.assert:
        that:
          - MISE_DISABLE_TOOLS is defined and MISE_DISABLE_TOOLS is sequence and MISE_DISABLE_TOOLS is not string and MISE_DISABLE_TOOLS is not mapping
          - MISE_DISABLE_TOOLS | length == MISE_DISABLE_TOOLS | unique | length
          - MISE_DISABLE_TOOLS | reject('match', _mise_disable_entry) | list | length == 0
        fail_msg: >-
          MISE_DISABLE_TOOLS must be a LIST of unique tool names or `backend:tool`
          forms built from letters, digits, `_` and `-` (plus `/` after a
          backend prefix), none starting with `-`. On the command line pass it as
          JSON, e.g. -e '{"MISE_DISABLE_TOOLS": ["jj"]}' (key=value form arrives
          as a string). Got: {{ MISE_DISABLE_TOOLS | default(undefined) | type_debug }}
        quiet: true
    - import_tasks: tasks/compfuzor.includes
