---
# calibre.src.pb -- kovidgoyal/calibre installed from source.
#
# Strategy: distro-native build against system python3 + system Qt6, using
# the Debian calibre package as the dependency authority (its control is the
# only maintained, system-python dep list for current calibre; upstream's own
# CI instead bootstraps prebuilt private deps into /sw via bypy, which is the
# binary-install world, not a source build). Flow per upstream INSTALL.rst:
# bootstrap the git tree to release-ready, then `setup.py install`.
#
# Deps beyond apt: podofo.src.pb -- the PDF extension needs the PoDoFo 1.x
# API and hard-fails without it (setup/build.py raises on ext.error; the
# extension is not optional), while Debian's libpodofo-dev is 0.9.8. Build
# podofo.src.pb first; its OPT link supplies the PODOFO_* env below. That
# podofo is STATIC, so build.sh also seds setup/extensions.json to link the
# private/3rdparty archives + system libs (Debian patch 0019 equivalent).
#
# Host requirements worth knowing:
#  - Python >= 3.14 (master pyproject requires-python). forky's python3 is
#    3.14; trixie (3.13) cannot build master -- pin GIT_VERSION to a release
#    matching the host python or use a newer suite.
#  - python3-pykakasi is sid/forky+ only.
#  - `setup.py install --prefix=/usr/local` lands wrappers in
#    /usr/local/bin, code in /usr/local/lib/calibre, resources in
#    /usr/local/share/calibre; runtime python deps come from the python3-*
#    apt packages below (calibre's setup.py installs none of its python
#    deps).
#
# Flow: playbook run installs deps and builds the tree (bin/build.sh:
# system liberation fonts, then bootstrap = translations clone + C/C++/sip
# extension compile + resources). System install is operator-run:
#   bin/install.sh
# (the bin sudo's internally; sudo env carries PODOFO_* past env_reset;
# install re-runs build/gui incrementally, then postinstall does man pages
# + xdg desktop integration into /usr/local.) Updates: re-run the playbook
# (archive fast-forward + incremental bootstrap), then bin/install.sh again.
#
# NOTE bootstrap clones kovidgoyal/calibre-translations into the checkout
# (translations/) and pulls it on re-run -- nested git repo inside the jj
# workspace, tracked as a submodule-ish entry, harmless.
- hosts: all
  vars:
    TYPE: calibre
    INSTANCE: git
    REPO: https://github.com/kovidgoyal/calibre
    GIT_VERSION: master
    ENV:
      PODOFO_INC_DIR: "{{OPTS_DIR}}/podofo-1.1.2/include/podofo"
      PODOFO_LIB_DIR: "{{OPTS_DIR}}/podofo-1.1.2/lib"
    PKGS:
      # build tooling
      - build-essential
      - pkg-config
      - gettext
      - python3-dev
      - python3-setuptools
      # Qt6 (headers via qt6-base-dev/private, sip/pyuic via pyqt6-dev-tools)
      - qmake6
      - qt6-base-dev
      - qt6-base-private-dev
      - qt6-wayland
      - pyqt6-dev
      - pyqt6-dev-tools
      - python3-pyqtbuild
      - python3-sipbuild
      - qt6-svg-plugins
      - qt6-image-formats-plugins
      - qt6-speech-speechd-plugin
      - libqt6webenginecore6-bin
      # C/C++ extension libs (build_environment.py pkg-config probes); zlib1g
      # and libpng join the static-podofo link closure (see build.sh sed)
      - libavcodec-dev
      - libavdevice-dev
      - libavformat-dev
      - libavutil-dev
      - libavif-dev
      - libchm-dev
      - libegl-dev
      - libespeak-ng-dev
      - libfreetype-dev
      - libgl1-mesa-dev
      - libhunspell-dev
      - libhyphen-dev
      - libicu-dev
      - libidn-dev
      - libjpeg-dev
      - libjxl-dev
      - libmtdev-dev
      - libmtp-dev
      - libonnxruntime-dev
      - libpng-dev
      - libsqlite3-dev
      - libssl-dev
      - libstemmer-dev
      - libtiff-dev
      - libuchardet-dev
      - libudev-dev
      - libusb-1.0-0-dev
      - libxkbcommon-dev
      - libxkbcommon-x11-dev
      - libxml2-dev
      - zlib1g-dev
      # runtime python deps (Debian calibre Depends/Recommends)
      - python3-apsw
      - python3-bs4
      - python3-chm
      - python3-css-parser
      - python3-cssselect
      - python3-dateutil
      - python3-dnspython
      - python3-feedparser
      - python3-fonttools
      - python3-html2text
      - python3-html5-parser
      - python3-html5lib
      - python3-ipython
      - python3-jeepney
      - python3-lxml
      - python3-lxml-html-clean
      - python3-markdown
      - python3-mechanize
      - python3-msgpack
      - python3-netifaces
      - python3-pil
      - python3-py7zr
      - python3-pycryptodome
      - python3-pygments
      - python3-pykakasi
      - python3-pyparsing
      - python3-pyqt6
      - python3-pyqt6.qtmultimedia
      - python3-pyqt6.qtquick
      - python3-pyqt6.qtsvg
      - python3-pyqt6.qttexttospeech
      - python3-pyqt6.qtwebengine
      - python3-pyqt6.sip
      - python3-pystache
      - python3-regex
      - python3-requests-toolbelt
      - python3-routes
      - python3-six
      - python3-speechd
      - python3-tzlocal
      - python3-xxhash
      - python3-zeroconf
      # runtime tools and fonts (Debian calibre Depends)
      - ca-certificates
      - fonts-liberation
      - libjpeg-turbo-progs
      - libjxr-tools
      - optipng
      - poppler-utils
      - webp
      - xdg-utils
    BINS:
      - name: build.sh
        run: true
        basedir: repo
        exec: |
          # Static podofo needs its private/3rdparty archives plus the system
          # libs in the link closure; upstream's "!podofo" token links a
          # shared podofo, which the Debian dist and we do not ship. Debian
          # carries the same tweak as debian/patches/podofo/0019. Idempotent
          # guard; re-applies after an archive refresh restores the file
          # (watchman's boost-manifest edit precedent).
          grep -q podofo_3rdparty setup/extensions.json || \
            sed -i 's|"libraries": "!podofo",|"libraries": "!podofo podofo_private podofo_3rdparty ssl crypto fontconfig freetype xml2 png tiff jpeg z idn",|' setup/extensions.json
          # bootstrap makes a git tree release-ready (translations, resources,
          # C/C++ + sip extensions); system liberation fonts satisfy the
          # resources step without a download (Debian's recipe).
          python3 setup.py liberation_fonts --system-liberation_fonts \
            --path-to-liberation_fonts=/usr/share/fonts/truetype/liberation
          python3 setup.py bootstrap
      - name: install.sh
        basedir: repo
        exec: |
          sudo env PODOFO_INC_DIR="$PODOFO_INC_DIR" PODOFO_LIB_DIR="$PODOFO_LIB_DIR" \
            python3 setup.py install --prefix=/usr/local
  tasks:
    - import_tasks: tasks/compfuzor.includes
