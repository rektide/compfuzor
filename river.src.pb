---
- hosts: all
  vars:
    TYPE: river
    INSTANCE: git
    REPO: https://codeberg.org/river/river
    GIT_TAG: v0.5.2
    RIVER_ZIG_VERSION: '0.17.1'
    PKGS:
      - libwlroots-0.20-dev
      - libwayland-dev
      - wayland-protocols
      - libxkbcommon-dev
      - libinput-dev
      - libevdev-dev
      - libpixman-1-dev
      - pkgconf
      - scdoc
    ENV:
      BUILD_DIR: "{{BUILD_DIR}}"
    BINS:
      - name: build.sh
        run: true
        basedir: repo
        exec: |
          mise install zig@{{ RIVER_ZIG_VERSION }}
          mise exec zig@{{ RIVER_ZIG_VERSION }} -- zig build \
            -Doptimize=ReleaseSafe -Dman-pages=true --prefix "$BUILD_DIR" install
          "$BUILD_DIR/bin/river" -version
      - link: "{{ BUILD_DIR }}/bin/river"
        delay: postRun
        global: true
  tasks:
    - import_tasks: tasks/compfuzor.includes
