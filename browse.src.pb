---
- hosts: all
  vars:
    TYPE: browse
    INSTANCE: git
    REPO: https://github.com/anomalyco/browse
    # The default branch is dev (every push publishes a dev build); the
    # deployer's HEAD only resolves main/master (hex.src.pb precedent).
    GIT_VERSION: dev
    # Anomaly's browse: agents use the real desktop browser (its tabs,
    # logins, extensions) through a native relay plus a Chromium extension,
    # instead of a separate automation browser. `browse mcp` is the stdio
    # server (cli/src/main.ts) and ensures its own relay; pairing state,
    # relay settings and logs live in the XDG browse dirs (~/.config/browse,
    # ~/.local/{share,state,cache}/browse), never in this deployment. The
    # record launches no browser, so unlike playwright-mcp it carries no
    # display environment.
    MCP_COMMAND:
      - node
      - "{{REPO_DIR}}/cli/dist/cli.mjs"
      - mcp
    # The relay self-updates hourly by replacing the installer's executable
    # (~/.local/bin/browse); this checkout is not that executable, and a
    # downloaded relay drifting from the checked-out CLI degrades the older
    # side. Updates here are git pull + bin/install.sh, so pin the relay to
    # this build (on/notify/off values; cli/src/relay/user-settings.ts).
    MCP_ENV:
      OPENCODE_BROWSER_AUTO_UPDATE: "off"
    # bun builds everything: the root package is the vite extension bundle,
    # cli/ bundles the node server with its runtime deps left external in
    # cli/node_modules (acorn, patchright-core, pixelmatch, pngjs, ws).
    TOOL_VERSIONS:
      bun: True
    BINS:
      # install.sh (deps) + build.sh (bundle) compose into bin/install.sh,
      # upstream's `bun run setup` minus its interactive agent-config step —
      # the portable record replaces that. cli's build re-runs the root vite
      # build itself (cli/build.ts), so build.sh needs no root step.
      - name: install.sh
        basedir: "{{REPO_DIR}}"
        content: |
          bun install --frozen-lockfile
          cd cli
          bun install --frozen-lockfile
      - name: build.sh
        basedir: "{{REPO_DIR}}"
        content: |
          cd cli
          bun run build
      # CLI passthrough for the non-MCP verbs: pair, status, update --check.
      - name: browse.sh
        basedir: "{{REPO_DIR}}"
        content: |
          exec node cli/dist/cli.mjs "$@"
    README: |
      # browse

      Anomaly's browse lends agents the desktop's real browser: the
      Chromium extension pairs once (Chrome Web Store item, or a dev build
      from the release service), and the record's stdio server drives
      background tab groups in that browser — logins and extensions already
      in place — handing a tab back for the human steps (login, 2FA,
      payment). OpenCode receives the plain tools; other MCP clients get
      `execute`/`status`/`tabs` (the relay picks by client name;
      `OPENCODE_BROWSER_TOOLS` overrides).

      First use: add the extension, then

          bin/browse.sh pair            # one-time code, 10 minutes
          bin/browse.sh pair --list     # paired browsers

      and enter the code under the extension's advanced options (or click
      Connect with a code). `etc/mcp.json` is the portable stdio record
      (`node cli/dist/cli.mjs mcp`). Updates are git pull + bin/install.sh
      (deps) + bin/build.sh (bundle); the record pins
      OPENCODE_BROWSER_AUTO_UPDATE=off so the relay never replaces this
      checkout's CLI with a downloaded binary.

      OpenCode V2 imports portable records under `mcp.servers`, for example:

          /usr/local/src/opencode-git/bin/config-remote.mjs put mcp-portable \
            {{ETC}}/mcp.json browse.json

      Upstream: https://github.com/anomalyco/browse
  tasks:
    - import_tasks: tasks/compfuzor.includes
