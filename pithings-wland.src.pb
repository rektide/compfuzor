---
# The Wayland-to-browser compositor, not cosbit/wland (the WLAN controller).
- hosts: all
  vars:
    TYPE: pithings-wland
    INSTANCE: git
    USERMODE: true
    REPO: https://github.com/pithings/wland
    GIT_VERSION: 18e3423dde289597ce53ccabf95ac51cef4f651f
    ARCHIVE_DOWNLOAD: false  # Deployment-local Git checkout of a full commit ID.
    GIT_DIR: "{{ DIR }}/upstream"
    FS_SRCS_BYPASS: true
    PKGS_BYPASS: true
    BINS_RUN_BYPASS: true
    WLAND_ZIG_VERSION: '0.16.0'
    WLAND_NODE_VERSION: '26.6.0'
    WLAND_PNPM_VERSION: '12.16.1'
    BINS:
      - name: build.sh
        deployment_rooted: true
        env: false
        basedir: false
        content: |
          cd "$DIR/repo"
          for spec in zig:{{ WLAND_ZIG_VERSION }} node:v{{ WLAND_NODE_VERSION }} pnpm:{{ WLAND_PNPM_VERSION }}; do
            tool=${spec%%:*}
            want=${spec#*:}
            flag=--version
            [[ "$tool" != zig ]] || flag=version
            if ! have=$("$tool" "$flag") || [[ "$have" != "$want" ]]; then
              printf '%s required: %s (found: %s)\n' "$tool" "$want" "$have" >&2
              exit 1
            fi
          done
          if [[ $(git rev-parse HEAD) != {{ GIT_VERSION | quote }} ]]; then
            echo 'pithings-wland: checkout does not match the rendered source pin' >&2
            exit 1
          fi
          pnpm install --frozen-lockfile --ignore-scripts
          # obuild invokes `zig build` (host relay, fixture, wasm) and `zig build release`.
          pnpm run build
      - name: install.sh
        deployment_rooted: true
        env: false
        basedir: false
        content: |
          cd "$DIR/repo"
          test -x zig-out/bin/wlandr
          for asset in index.html client.mjs cli.mjs wland.wasm wlandr-linux-x64.br wlandr-linux-arm64.br; do
            test -s "dist/$asset"
          done
          install -D -m 0755 zig-out/bin/wlandr "$DIR/install/bin/wlandr"
          install -D -m 0644 package.json "$DIR/install/package.json"
          install -m 0644 LICENSE "$DIR/install/LICENSE"
          install -d "$DIR/install/dist"
          cp -a dist/. "$DIR/install/dist/"
      - name: pithings-wland
        global: true
        helpers: false
        deployment_rooted: true
        content: |
          set -eu
          exec "$DIR/install/bin/wlandr" --web-root "$DIR/install/dist" --xwayland off "$@" --host 127.0.0.1
  tasks:
    - import_tasks: tasks/compfuzor.includes
