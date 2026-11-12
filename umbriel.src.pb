---
- hosts: all
  vars:
    TYPE: umbriel
    INSTANCE: git
    REPO: https://github.com/noctalia-dev/umbriel
    # jj-style rev@remote (opencode/jj-waltz precedent): origin stays
    # upstream for diffing; the integrated line comes from our fork. Only
    # datestamp bookmarks are published to the fork (floating `working` is
    # local-only), so pin the newest datestamp. working-20261112 carries the
    # power-memory line plus the re-landed longcat layout-state/layout-allocate
    # IPC family and compositor-owned Wayland fullscreen. VERSION file 0.1.0.
    GIT_REMOTES:
      rektide: https://github.com/rektide/umbriel.git
    GIT_VERSION: working-20261112@rektide
    ENV: True

    # Arch packages include their development headers. The portal backend
    # (ScreenCast/Screenshot) is covered by xdg-desktop-portal-umbriel.src.pb.
    ARCH_PKGS:
      - cairo
      - gcc
      - git
      - jemalloc
      - kitty
      - lcms2
      - libdrm
      - libinput
      - libxkbcommon
      - mesa
      - meson
      - ninja
      - nlohmann-json
      - pango
      - pixman
      - pkgconf
      - systemd-libs
      - tomlplusplus
      - wayland
      - wayland-protocols
      - wlroots0.20
      - xwayland-satellite

    # Install missing source-build dependencies without turning this playbook
    # into an opportunistic workhorse graphics-stack upgrade.
    APT_INSTALL: present
    PKGS:
      - build-essential
      - git
      - kitty
      - libcairo2-dev
      - libdrm-dev
      - libegl-dev
      - libgbm-dev
      - libgles2-mesa-dev
      - libinput-dev
      - libjemalloc-dev
      - liblcms2-dev
      - libeis-dev
      - libpango1.0-dev
      - libpixman-1-dev
      - libtomlplusplus-dev
      - libudev-dev
      - libwayland-dev
      - libwlroots-0.20-dev
      - libxkbcommon-dev
      - meson
      - ninja-build
      - nlohmann-json3-dev
      - pkg-config
      - wayland-protocols

    BINS:
      - name: build.sh
        basedir: repo
        content: |
          # Keep Meson/Ninja state local: the archive checkout may be CIFS,
          # where mode/timestamp behavior produces false dirtiness and broken
          # incremental builds.
          _build="${DIR}/build-release"
          git status --porcelain >/dev/null
          if [ -f "$_build/meson-private/coredata.dat" ]; then
              meson setup "$_build" --reconfigure \
                  --buildtype=release --prefix=/usr/local -Dtests=disabled
          else
              meson setup "$_build" \
                  --buildtype=release --prefix=/usr/local -Dtests=disabled
          fi
          meson compile -C "$_build"
      # The package lanes run first; this main-lane leaf then builds and
      # escalates only installation.
      - name: install-umbriel.sh
        phase: main
        basedir: repo
        content: |
          "${DIR}/bin/build.sh"
          sudo meson install -C "${DIR}/build-release"
          # Some source filesystems preserve executable data-file modes;
          # tolerate upstream layout drift (shaders have moved releases)
          # by chmodding what exists and noting the rest.
          for f in \
              /usr/local/lib/systemd/user/umbriel.service \
              /usr/local/lib/systemd/user/umbriel-session.target \
              /usr/local/lib/systemd/user/umbriel-shutdown.target \
              /usr/local/share/wayland-sessions/umbriel.desktop \
              /usr/local/share/umbriel/config.toml \
              /usr/local/share/umbriel/shaders/reveal.glsl \
              /usr/local/share/umbriel/shaders/squash.glsl
          do
              if [ -e "$f" ]; then sudo chmod 0644 "$f"; else echo "umbriel: skip chmod (absent): $f" >&2; fi
          done
          # Reload only when a user session exists: in image provisioning
          # (nspawn direct-exec) there is no user manager, and the units
          # load on first login anyway.
          systemctl --user daemon-reload 2>/dev/null \
              || echo "install-umbriel: no user session; units load on first login"
      - name: validate.sh
        compose: false
        content: /usr/local/bin/umbriel validate "$@"
      - name: run-nested.sh
        compose: false
        content: exec /usr/local/bin/start-umbriel "$@"
  tasks:
    - import_tasks: tasks/compfuzor.includes
