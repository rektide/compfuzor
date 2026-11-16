---
- hosts: all
  vars:
    TYPE: kitesurf
    INSTANCE: git
    REPO: https://github.com/cloudflare/kitesurf
    # Kitesurf is Cloudflare's stateless browser engine on Workers: HTML,
    # CSS, page JS and screenshots with no Chromium container, speaking CDP.
    # It has no MCP server of its own — the record wraps chrome-devtools-mcp
    # (the client both Cloudflare's docs and kitesurf.dev document for it)
    # pointed at a Kitesurf CDP WebSocket. npx keeps the record
    # self-contained instead of depending on the chrome-devtools-mcp
    # deployment's global install.
    MCP_COMMAND:
      - npx
      - -y
      - chrome-devtools-mcp@latest
    # mcp_arg_* values render literally into argv; kebab spellings are
    # documented aliases of chrome-devtools-mcp's --wsEndpoint/--wsHeaders,
    # and an empty ws_headers omits the flag. Default endpoint is the public
    # playground (no account). For Browser Run re-render with
    #   -e KITESURF_WS_ENDPOINT=wss://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/browser-run/devtools/browser?browser=kitesurf
    #   -e KITESURF_WS_HEADERS='{"Authorization":"Bearer <API_TOKEN>"}'
    # — the token then lands literally in etc/mcp.json, so treat that file
    # as credential material (github-mcp precedent). For the local engine
    # (bin/dev.sh) use ws://127.0.0.1:8787/devtools/browser.
    ENV:
      mcp_arg_ws_endpoint: "{{KITESURF_WS_ENDPOINT|default('wss://kitesurf.dev/devtools/browser')}}"
      mcp_arg_ws_headers: "{{KITESURF_WS_HEADERS|default('')}}"
      # Pages can offer their own tools through WebMCP; Cloudflare's own
      # kitesurf MCP snippets enable the category for this endpoint.
      mcp_arg_category_experimental_webmcp: "true"
    # Engine build: bazelisk (mise bazel) drives everything, Java 26 is on
    # the host, and the repo pins its own Bazel/Rust toolchains. nodejs pins
    # the house Node 26 (repo wants 22+) for wrangler/bazel TS tooling.
    TOOL_VERSIONS:
      bazel: True
      nodejs: True
    # Toolchain for the terminal client's vendored TLS/D-Bus build
    # (aws-lc-rs wants cmake + a C compiler); the engine build needs none.
    PKGS:
      - build-essential
      - cmake
      - pkg-config
    BINS:
      # pnpm runs through npx at the repo's pinned packageManager version
      # (9.15.4): the mise corepack shim is broken on this host, and the
      # house pnpm (12) differs from the repo pin.
      - name: install.sh
        basedir: "{{REPO_DIR}}"
        content: |
          npx -y pnpm@9.15.4 install --frozen-lockfile
      # pnpm run build = bazel run //packages/engine:dev_build: the wasm
      # core (vendored Rust crates), page bundles and scene host. The first
      # build downloads pinned toolchains and takes a long while; later
      # builds reuse the Bazel cache.
      - name: build.sh
        basedir: "{{REPO_DIR}}"
        content: |
          npx -y pnpm@9.15.4 run build
      # Local engine under wrangler dev: CDP at ws://127.0.0.1:8787/
      # devtools/browser (KITESURF_PORT moves it; /json/version discovers).
      # Point the record at it by re-rendering with
      # -e KITESURF_WS_ENDPOINT=ws://127.0.0.1:8787/devtools/browser.
      - name: dev.sh
        basedir: "{{REPO_DIR}}"
        content: |
          npx -y pnpm@9.15.4 run dev
      # Terminal client (Kitty graphics / ANSI text) — upstream's cargo
      # install, landing in ~/.cargo/bin/kitesurf. Deliberately outside the
      # composed build lane, and no basedir: a rustup-managed cargo invoked
      # from inside the repo would select the root rust-toolchain.toml pin
      # (nightly-2026-05-14); the CLI wants Rust >=1.96, which the ambient
      # default (mise nightly) satisfies. mise-managed cargo ignores
      # rust-toolchain.toml either way.
      - name: build-cli.sh
        compose: false
        basedir: False
        content: |
          cargo install --path "{{REPO_DIR}}/packages/kitesurf-cli" --locked
    README: |
      # kitesurf

      Cloudflare's experimental browser engine on Workers, speaking CDP with
      no Chromium behind it. `etc/mcp.json` is the portable record: it wraps
      chrome-devtools-mcp (npx) connected to a Kitesurf CDP WebSocket, by
      default the public playground at wss://kitesurf.dev/devtools/browser —
      no account, shared and rate-limited, fine for trying pages (the
      playground renders, screenshots and runs JS; no persistent
      authenticated sessions). Swap endpoints at render time through
      KITESURF_WS_ENDPOINT / KITESURF_WS_HEADERS:

      - Browser Run (your account, `browser=kitesurf`):
        wss://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/browser-run/devtools/browser?browser=kitesurf
        with KITESURF_WS_HEADERS='{"Authorization":"Bearer <API_TOKEN>"}'.
        The rendered record then carries the token literally — treat
        etc/mcp.json as credential material.
      - Local engine: `bin/dev.sh` (after bin/install.sh), then
        ws://127.0.0.1:8787/devtools/browser. The engine also serves a
        DevTools playground at http://127.0.0.1:8787/.

      The checkout is the engine source: `bin/build.sh` runs the Bazel build
      (heavy; downloads pinned toolchains), `bin/build-cli.sh` installs the
      Rust terminal client to ~/.cargo/bin/kitesurf, and the repo's own
      AGENTS.md maps the packages. The MCP record needs none of these — it
      runs against remote endpoints as rendered.

      OpenCode V2 imports portable records under `mcp.servers`, for example:

          /usr/local/src/opencode-git/bin/config-remote.mjs put mcp-portable \
            {{ETC}}/mcp.json kitesurf.json

      Upstream: https://github.com/cloudflare/kitesurf —
      docs: https://developers.cloudflare.com/browser-run/kitesurf/
  tasks:
    - import_tasks: tasks/compfuzor.includes
