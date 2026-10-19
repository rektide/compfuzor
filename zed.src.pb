---
- hosts: all
  vars:
    TYPE: zed
    INSTANCE: git
    REPO: https://github.com/zed-industries/zed
    ENV:
      # quoted string: env.export renders YAML booleans Python-style ("True",
      # or "None" when dropped on a regen) and the desktop spec wants lowercase
      DO_STARTUP_NOTIFY: 'true'
      APP_CLI: zed
      APP_ICON: zed
      APP_ARGS: '%U'
      APP_NAME: 'Zed Devel'
      GLOBAL_SHARE_DIR: /usr/share
      SUFFIX: -dev
    ETC_FILES:
      - name: tool-versions
        content: |
          rust 1
          ninja 1
          cmake 4
          # used system clang instead
          #clang 20
    BINS:
      - name: build.sh
        exec: |
          [ ! -f .tool-versions ] && ln -s etc/tool-versions .tool-versions
          cargo build --release --package=zed --package=cli --package=remote_server
      # build.sh, then strip debug info into side-by-side .stripped artifacts.
      # target/release/zed is ~2.5GB unstripped and ~460MB after
      # --strip-debug; remote_server ~615MB -> ~114MB. The stripped
      # remote_server is for manual upload to a remote host only: release
      # dev-channel builds never consume a local remote_server (zed's
      # from-source path is debug-builds-only), so nothing installs it.
      - name: build-strip.sh
        basedir: True
        exec: |
          bin/build.sh
          objcopy --strip-debug target/release/zed target/release/zed.stripped
          objcopy --strip-debug target/release/remote_server target/release/remote_server.stripped
      # Installs real files, not symlinks: after this runs, the checkout
      # (target/ alone is ~70GB) is deletable — /usr/local/bin/zed, the
      # icons, and the desktop entry all stand alone. cp --remove-destination
      # follows the compfuzor RUST_COPY convention so a previous symlink
      # install cannot write *through* the link into target/.
      - name: install.sh
        basedir: True
        exec: |
          test -f target/release/zed.stripped || {
            echo "target/release/zed.stripped missing: run bin/build-strip.sh first" >&2
            exit 1
          }
          cp -f --remove-destination target/release/zed.stripped $GLOBAL_BINS_DIR/zed
          chmod 0755 $GLOBAL_BINS_DIR/zed
          mkdir -p $GLOBAL_SHARE_DIR/icons/hicolor/512x512/apps \
            $GLOBAL_SHARE_DIR/icons/hicolor/1024x1024/apps \
            $GLOBAL_SHARE_DIR/applications
          cp -f --remove-destination crates/zed/resources/app-icon${SUFFIX}.png \
            $GLOBAL_SHARE_DIR/icons/hicolor/512x512/apps/zed.png
          cp -f --remove-destination crates/zed/resources/app-icon${SUFFIX}@2x.png \
            $GLOBAL_SHARE_DIR/icons/hicolor/1024x1024/apps/zed.png
          envsubst < crates/zed/resources/zed.desktop.in \
            > $GLOBAL_SHARE_DIR/applications/zed${SUFFIX}.desktop
          # best-effort menu refresh, like zed's official install.sh
          command -v update-desktop-database >/dev/null \
            && update-desktop-database $GLOBAL_SHARE_DIR/applications || true
    # this is informational only at this point, no compfuzor code does anything with this
    ARCH_PKGS:
      - alsa-lib
      #- base-devel
      - clang
      - glibc
      - libxau
      - libxcb
      - libxdmcp
      - linux-api-headers
      - mold
      - xorgproto
    PKGS:
      - gcc
      - g++
      - libasound2-dev
      - libfontconfig-dev
      - libwayland-dev
      - libxkbcommon-x11-dev
      - libssl-dev
      - libzstd-dev
      - libvulkan1
      - libgit2-dev
      - make
      - cmake
      - clang
      - jq
      - netcat-openbsd
      - git
      - curl
      - gettext-base
      - elfutils
      - libsqlite3-dev
      - musl-tools
      - musl-dev
      - build-essential
  tasks:
    - import_tasks: tasks/compfuzor.includes
