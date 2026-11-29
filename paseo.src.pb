---
- hosts: all
  vars:
    REPO: https://github.com/getpaseo/paseo
    GIT_TAG: v0.18.1
    MISE_BIN_PINS: {node: {check: executable}}
    PASEO_T64: "{{ ansible_facts['distribution_major_version'] | int(999) >= (24 if ansible_facts['distribution'] == 'Ubuntu' else 13) }}"
    PKGS: [build-essential, python3]
    PKGSETS: "{{ ['paseoDesktopPackages'] if PASEO_DESKTOP | bool else [] }}"
    paseoDesktopPackages:
      - libnss3
      - "libgtk-3-0{{ 't64' if PASEO_T64 | bool else '' }}"
      - "libasound2{{ 't64' if PASEO_T64 | bool else '' }}"
    PASEO_RELAY_ENABLED: true
    PASEO_PORT: 6767
    PASEO_DESKTOP: true
    SYSTEMD_SCOPE: user
    SYSTEMD_INSTALL: user
    SYSTEMD_ROOTS: [paseoDaemon]
    paseoDaemon:
      SYSTEMD_SERVICE: paseo
      SYSTEMD_UNITS:
        Description: Paseo daemon
      SYSTEMD_SERVICES:
        Type: exec
        WorkingDirectory: '%h'
        Environment:
          - 'PASEO_LISTEN=127.0.0.1:{{ PASEO_PORT }}'
          - 'PASEO_RELAY_ENABLED={{ PASEO_RELAY_ENABLED | bool | ternary("true", "false") }}'
          - 'PATH=%h/.local/bin:%h/.local/share/mise/shims:/usr/local/bin:/usr/bin:/bin'
        ExecStartPre: '"{{ BINS_DIR }}/paseo" daemon config set daemon.relay.requireProtectedSecurity true'
        ExecStart: '"{{ BINS_DIR }}/paseo" daemon run'
        Restart: on-failure
        RestartSec: 5s
        UMask: '0077'
      SYSTEMD_INSTALLS:
        WantedBy: default.target
    ETC_FILES:
      - name: Paseo.desktop
        content: |
          [Desktop Entry]
          Type=Application
          Name=Paseo
          Comment=Manage coding agents and workspaces
          Exec=Paseo %U
          Icon=paseo
          Terminal=false
          Categories=Development;
          MimeType=x-scheme-handler/paseo;
          StartupWMClass=Paseo
    DESKTOP: "{{ [{'desktop_file': '.compfuzor/Paseo.desktop',
      'exec': (REPO_DIR ~ '/packages/desktop/release/linux-unpacked/Paseo') ~ ' %U',
      'icon': 'packages/desktop/assets/icon.png'}] if PASEO_DESKTOP | bool else [] }}"
    BINS:
      - name: paseo
        basedir: false
        content: |
          export PATH="$(dirname "$NODE_BIN"):$PATH"
          exec "$NODE_BIN" --disable-warning=DEP0040 "$REPO_DIR/packages/cli/dist/index.js" "$@"
      - name: build.sh
        basedir: repo
        requires_fs: true
        run: true
        content: |
          export PATH="$(dirname "$NODE_BIN"):$PATH"
          export npm_config_python=/usr/bin/python3
          # Use Sharp's lockfile-pinned platform dependencies, not host libvips.
          export SHARP_IGNORE_GLOBAL_LIBVIPS=1
          stamp="$(git rev-parse HEAD):$("$NODE_BIN" --version)"
          if [ ! -r .compfuzor/server-build ] || [ "$(cat .compfuzor/server-build)" != "$stamp" ] || [ ! -f packages/cli/dist/index.js ]; then
            npm ci --no-audit --no-fund
            npm run build:server:clean
            mkdir -p .compfuzor
            printf '%s\n' "$stamp" > .compfuzor/server-build
          fi
      - name: compile-desktop.sh
        basedir: repo
        requires_fs: true
        content: |
          export PATH="$(dirname "$NODE_BIN"):$PATH"
          export CI=1 NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=8192}"
          stamp="$(cat .compfuzor/server-build)"
          if [ ! -r .compfuzor/desktop-build ] || [ "$(cat .compfuzor/desktop-build)" != "$stamp" ] || [ ! -x packages/desktop/release/linux-unpacked/Paseo ]; then
            npm run build:app-deps
            (cd packages/app && PASEO_WEB_PLATFORM=electron npx --no-install expo export --platform web --max-workers 4)
            npm run build:main --workspace=@getpaseo/desktop
            (cd packages/desktop && ../../node_modules/.bin/electron-builder --config electron-builder.yml --linux --dir --publish never)
            printf '%s\n' "$stamp" > .compfuzor/desktop-build
          fi
          ln -sfn "$DIR/etc/Paseo.desktop" .compfuzor/Paseo.desktop
    README: |
      # Paseo from source

      Builds the server, CLI, and optionally the Electron desktop app from the
      pinned Git revision. Install with Node.js 22 and npm on PATH (or pass the
      real Node path as `-e NODE_BIN=…`). Set `PASEO_DESKTOP=false` for headless use.

      `paseo.service` runs under your user manager. For startup without logging
      in, enable lingering for your account with `loginctl enable-linger`.
      Logs: `journalctl --user -u paseo.service`.

      To connect remotely, run
      `{{ BINS_DIR }}/paseo daemon pair --host 127.0.0.1:{{ PASEO_PORT }}` and scan
      the QR code or open the pairing link on your device. Treat the link as private.
      The service uses the upstream encrypted relay and only listens directly
      on loopback. Set `PASEO_RELAY_ENABLED=false` to disable the relay; for
      direct access use SSH port forwarding rather than exposing the daemon.
  tasks:
    - import_tasks: tasks/compfuzor.includes
    - name: Install the Paseo user unit
      ansible.builtin.command: "{{ BINS_DIR }}/install-systemd-user.sh"
      when: not ansible_check_mode and SYSTEMD_INSTALL_BYPASS is deffalsy and SYSTEMD_THUNK_BYPASS is deffalsy
    - name: Enable and start the Paseo daemon
      ansible.builtin.systemd_service:
        name: paseo.service
        scope: user
        daemon_reload: true
        enabled: true
        state: restarted
      when: not ansible_check_mode and SYSTEMD_INSTALL_BYPASS is deffalsy and SYSTEMD_THUNK_BYPASS is deffalsy
    - name: Build and install the Paseo desktop app and launcher
      when: not ansible_check_mode and PASEO_DESKTOP | bool and BINS_BYPASS is deffalsy and BINS_RUN_BYPASS is deffalsy
      block:
        - name: Build the desktop app from the source checkout
          ansible.builtin.command: "{{ BINS_DIR }}/compile-desktop.sh"
        - name: Install the generated desktop entry
          ansible.builtin.command: "{{ BINS_DIR }}/install-desktop.sh"
