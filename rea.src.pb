---
- hosts: all
  vars:
    # morluto/rea — reverse-engineering CLI + MCP server. The published npm
    # package ships prebuilt dist (the git repo is a turbo monorepo); install
    # globally via pnpm like claude-code.src.pb. Pinned: bump deliberately.
    NPM: rea-agents@6.7.0
    # Portable MCP record (etc/mcp.json): connection data only. Register with
    # a receiver explicitly, e.g. the OpenCode one (visible-disconnected):
    #   /usr/local/src/opencode-git/bin/config-remote.mjs put mcp-portable \
    #     /usr/local/src/rea-git/etc/mcp.json rea.json
    # Do NOT run `rea setup`: it edits agent configs and installs skills ad
    # hoc, bypassing producer records and receiver selection.
    MCP_COMMAND:
      - rea
      - mcp
    BINS:
      # Opt-in: copy the bundled agent skill into ~/.agents/skills (where the
      # ad-hoc `rea setup` had put it). Deliberate, not run with the playbook.
      - name: install-skill.sh
        run: false
        basedir: false
        content: |
          set -euo pipefail
          # pnpm v11 keeps globals in hashed virtual-store dirs; the global
          # listing reports the exact package path for the current layout.
          PKG_ROOT="$(pnpm ls -g --json --depth 0 | jq -r '.[0].dependencies["rea-agents"].path')"
          [ -n "$PKG_ROOT" ] && [ -d "$PKG_ROOT" ] || { echo "rea-agents global install not found via pnpm ls -g" >&2; exit 1; }
          SRC="$PKG_ROOT/skills/reverse-engineer-anything"
          [ -d "$SRC" ] || { echo "bundled skill not found at $SRC" >&2; exit 1; }
          mkdir -p ~/.agents/skills
          rm -rf ~/.agents/skills/reverse-engineer-anything
          cp -a "$SRC" ~/.agents/skills/reverse-engineer-anything
          echo "installed ~/.agents/skills/reverse-engineer-anything from $SRC"
    README: |
      # REA — reverse engineer anything (rea-agents)

      morluto/rea: one CLI and MCP server for reverse engineering binaries,
      applications, and runtime behavior. The npm package `rea-agents` ships
      prebuilt dist; pinned and installed globally via pnpm (`rea` on PATH).

      - CLI: `rea <command>` — inspect/decompile/capture across native,
        managed, JS/Electron, Android, firmware targets; `rea doctor` checks
        readiness. Needs node >=26 (engines).
      - MCP: portable record at `etc/mcp.json` (`rea mcp`). Register it with a
        CONFIG receiver; the OpenCode receiver keeps registrations visible but
        disconnected — connect through `/mcps`.
      - Skill: opt-in `bin/install-skill.sh` copies the bundled
        reverse-engineer-anything skill into ~/.agents/skills.

      Avoid `rea setup` for this machine: it writes agent configs directly
      (it created the ad-hoc OpenCode entry this deployment replaced).
  tasks:
    - import_tasks: tasks/compfuzor.includes
