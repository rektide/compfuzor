---
- hosts: all
  vars:
    TYPE: thingino-webflash
    # No -main: the unit and doc root read thingino-webflash.
    NAME: thingino-webflash
    PKGS: [python3]

    GET_URLS:
      - url: "{{THINGINO_DFU_RELEASE_URL}}/{{THINGINO_DFU_WEB_ASSET}}"
        dest: "{{DIR}}/src/{{THINGINO_DFU_WEB_ASSET}}"

    # Loopback only: WebUSB needs a secure context, and http://localhost
    # is one. Remote serving requires real HTTPS and is your reverse
    # proxy's problem, not this playbook's.
    THINGINO_WEBFLASH_BIND: 127.0.0.1
    THINGINO_WEBFLASH_PORT: 8080
    THINGINO_WEBFLASH_ROOT: "{{DIR}}/thingino-dfu-web"

    ENV:
      THINGINO_WEBFLASH_BIND: "{{THINGINO_WEBFLASH_BIND}}"
      THINGINO_WEBFLASH_PORT: "{{THINGINO_WEBFLASH_PORT}}"
      THINGINO_WEBFLASH_ROOT: "{{THINGINO_WEBFLASH_ROOT}}"

    BINS:
      # Verify the staged archive against the pinned SHA256SUMS entry and
      # unpack the static dist under DIR/. Auto-run: DIR-local only.
      - name: install-webflash.sh
        deployment_rooted: true
        run: true
        bypass: [INSTALL, WEBFLASH]
        content: |
          expected='{{THINGINO_DFU_WEB_ASSET_SHA}}'
          archive="$DIR/src/{{THINGINO_DFU_WEB_ASSET}}"
          root={{THINGINO_WEBFLASH_ROOT | quote}}

          if [ ! -f "$archive" ]; then
              echo "install-webflash: missing $archive" >&2
              echo "install-webflash: render-time fetch failed; run bin/get-urls.sh to stage it" >&2
              exit 1
          fi
          echo "install-webflash: verifying {{THINGINO_DFU_WEB_ASSET}} against pinned SHA256SUMS"
          printf '%s  %s\n' "$expected" "$archive" | sha256sum --check -
          mkdir -p -- "$root"
          tar -xzf "$archive" --strip-components=1 -C "$root"
          if [ ! -f "$root/index.html" ] || [ ! -d "$root/wasm" ] || [ ! -d "$root/firmware/dfu" ]; then
              echo "install-webflash: unexpected archive layout under $root" >&2
              exit 1
          fi
          echo "install-webflash: browser flasher dist installed at $root"

      # Manual foreground server: the same thing the unit does, with
      # runtime-tunable bind/port (env.export values, never stomping a
      # caller's exports).
      - name: serve.sh
        deployment_rooted: true
        basedir: false
        content: |
          bind="${THINGINO_WEBFLASH_BIND:-{{THINGINO_WEBFLASH_BIND}}}"
          port="${THINGINO_WEBFLASH_PORT:-{{THINGINO_WEBFLASH_PORT}}}"
          root="${THINGINO_WEBFLASH_ROOT:-{{THINGINO_WEBFLASH_ROOT}}}"
          if [ ! -f "$root/index.html" ]; then
              echo "serve: missing $root/index.html; run bin/install-webflash.sh first" >&2
              exit 1
          fi
          cd "$root"
          echo "serving $root on http://$bind:$port/ (Ctrl-C to stop)"
          exec python3 -m http.server --bind "$bind" "$port"

    # Present and linked, deliberately not started: SYSTEMD_ENABLE=false
    # makes bin/install-service.sh link-only. Start it yourself with
    # `sudo systemctl enable --now thingino-webflash` after
    # bin/install-webflash.sh has unpacked the dist. SYSTEMD_INSTALLS={}
    # asks for the default [Install] (WantedBy=multi-user.target) so the
    # deliberate enable has something to act on.
    SYSTEMD_UNITS:
      Description: thingino browser flasher (static WebUSB site, loopback)
    SYSTEMD_SERVICES:
      WorkingDirectory: "{{THINGINO_WEBFLASH_ROOT}}"
      ExecStart: /usr/bin/python3 -m http.server --bind {{THINGINO_WEBFLASH_BIND}} {{THINGINO_WEBFLASH_PORT}}
      NoNewPrivileges: true
      ProtectSystem: strict
      # User-mode document roots live below HOME and must remain readable.
      ProtectHome: "{{ not (USERMODE | default(false) | bool) }}"
      PrivateTmp: true
      RestrictAddressFamilies: [AF_UNIX, AF_INET, AF_INET6]
    SYSTEMD_INSTALLS: {}
    SYSTEMD_ENABLE: false

    README: |
      # thingino-webflash — the thingino browser flasher, served locally

      The `thingino-dfu-web.tar.gz` static dist of
      [thingino/thingino-dfu-rs]({{THINGINO_DFU_REPO}}) v{{THINGINO_DFU_VERSION}},
      unpacked whole at `{{THINGINO_WEBFLASH_ROOT}}` (page, WASM helpers,
      and the `firmware/dfu/` loaders the page bootstraps cameras from).
      The archive is checksum-pinned; `bin/install-webflash.sh`
      re-verifies and re-extracts and is safe to re-run
      (`COMPFUZOR_INSTALL_BYPASS` or `COMPFUZOR_WEBFLASH_BYPASS` disarms
      it). Nothing is served until you say so.

      ## Running it

      Manual, foreground: `bin/serve.sh` (reads `THINGINO_WEBFLASH_BIND`
      / `THINGINO_WEBFLASH_PORT` / `THINGINO_WEBFLASH_ROOT` from
      `env.export`, so runtime overrides work without re-rendering).
      Or as a unit: `bin/install.sh` links
      `thingino-webflash.service` — `SYSTEMD_ENABLE: false`, so nothing
      auto-starts — then
      `sudo systemctl enable --now thingino-webflash` is the deliberate
      start. The unit bakes this render's bind/port/root; re-render to
      move them. Default: http://127.0.0.1:{{THINGINO_WEBFLASH_PORT}}/
      on `{{THINGINO_WEBFLASH_BIND}}` only.

      ## Why localhost

      WebUSB needs a secure context: HTTPS, or `http://localhost`, which
      browsers exempt. Chrome or Edge on the machine holding the camera
      is the intended shape — keep the loopback bind unless you put a
      real HTTPS reverse proxy in front. The client machine still needs
      the udev rule for raw USB access: install
      `thingino-dfu-rs.opt.pb` and run its `bin/install-udev-rule.sh`
      there, then replug the camera.

      ## What the flasher can flash

      The page's prebuilt picker only offers upstream `master` and
      `ciao` branch releases (upstream `web/src/releases.js` `BRANCHES`).
      Aperto is not in that picker: flash an Aperto image by supplying a
      local file. `thingino-aperto.src.pb` only checks out its sources;
      obtain or build the actual image separately, then stage it
      with `wuuk-y0510.opt.pb`, which flashes a supplied full image via
      `thingino-dfu-rs.opt.pb`. A file the page accepts is not proof of
      branch or hardware fit; verify what you flash.

      The flasher's remote mode drives a `dfu-remote` daemon instead of
      a local device. That daemon speaks plaintext (no TLS; token auth
      only if you pass `--token`) and can read and write camera flash:
      do not expose one. This playbook starts no daemon.
      Workflow: https://github.com/rektide/compfuzor/blob/main/doc/cameras/wuuk-y0510.md
  tasks:
    - include_defaults:
        file: vars/thingino-dfu.yaml
    - import_tasks: tasks/compfuzor.includes
