---
# podofo.src.pb -- PoDoFo built static as a dependency deployment, primarily
# for calibre.src.pb (the calibre PDF extension, calibre/utils/podofo, is
# non-optional in setup/extensions.json and compiles against the PoDoFo 1.x
# API). Debian ships libpodofo-dev 0.9.8 on every suite (2026-11) -- two API
# generations too old -- so the dep must be built from source. Upstream pins
# podofo 1.1.2 in calibre's bypy/sources.json; Debian's own calibre package
# builds that same tarball statically into a dist prefix
# (PODOFO_BUILD_LIB_ONLY + PODOFO_BUILD_STATIC, debian/rules). This playbook
# mirrors that recipe: static, lib-only, PIC (the .a links into calibre's
# shared C extensions), installed under DIR and exposed at the src-type OPT
# link:
#   PODOFO_INC_DIR=/opt/podofo-1.1.2/include/podofo
#   PODOFO_LIB_DIR=/opt/podofo-1.1.2/lib        (libpodofo.a)
#
# Tag-first repo deployment: GIT_TAG selects the native jj remote tag and
# keeps DIR/repo as a clean deployment workspace. The old GET_URLS/extraction
# lane is retired; its bypy artifact remains provenance, not a Git checksum:
# github.com/podofo/podofo archive/refs/tags/1.1.2.tar.gz,
# sha256 d6ffe6fc173ac6d6e5b00f5cb9db01990cab1bdf7cc03bdeffce3013bc9ec63a.
# Build artifacts live at DIR/build, outside the snapshotted repo workspace.
# A later trunk experiment can drop GIT_TAG and set GIT_VERSION: master;
# this deployment intentionally starts at the 1.1.2 release tag.
#
# Bump together with calibre's bypy pin when calibre.src.pb moves; INSTANCE
# carries the version so a new pin lands at a new DIR rather than mutating a
# live consumer's dep mid-flight.
- hosts: all
  vars:
    TYPE: podofo
    INSTANCE: "1.1.2"
    REPO: https://github.com/podofo/podofo
    GIT_TAG: "1.1.2"
    PKGS:
      - build-essential
      - cmake
      - pkg-config
      # podofo 1.1.2 requirements (README: fontconfig required on Unix,
      # freetype, OpenSSL, LibXml2, zlib; jpeg/tiff/png optional but cheap
      # and exercised by calibre's PDF rendering paths)
      - libfontconfig-dev
      - libfreetype-dev
      - libssl-dev
      - libxml2-dev
      - zlib1g-dev
      - libjpeg-dev
      - libtiff-dev
      - libpng-dev
    BINS:
      # build + install in one lane: the dist lands under DIR (no system
      # install, no root), so a playbook run leaves /opt/podofo-1.1.2 ready
      # for consumers. The generated bin/install.sh (apt lane) stays
      # operator-run.
      - name: build.sh
        run: true
        basedir: False
        vars: [REPO_DIR]
        exec: |
          cmake -S "$REPO_DIR" -B "$DIR/build" \
            -DCMAKE_BUILD_TYPE=Release \
            -DCMAKE_INSTALL_PREFIX="$DIR" \
            -DPODOFO_BUILD_LIB_ONLY=TRUE \
            -DPODOFO_BUILD_STATIC=TRUE \
            -DCMAKE_POSITION_INDEPENDENT_CODE=ON
          cmake --build "$DIR/build" --parallel "$(nproc)"
          cmake --install "$DIR/build"
  tasks:
    - import_tasks: tasks/compfuzor.includes
