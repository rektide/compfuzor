---
- hosts: all
  vars:
    TYPE: river
    INSTANCE: git
    REPO: https://codeberg.org/river/river
    # Follow upstream HEAD; Zig tracks the compiler required by River's README.
    RIVER_ZIG_VERSION: &river_zig_version '0.17.1'
    MISE_VERSIONS:
      zig: *river_zig_version
    TOOL_VERSIONS_LINK_BYPASS: true
    # Keep install outputs out of the source workspace.
    RIVER_PREFIX: "{{ DIR }}/install"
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
    BINS:
      - name: build-river.sh
        run: true
        basedir: repo
        content: |
          mise exec zig@{{ RIVER_ZIG_VERSION }} -- zig build \
            -Doptimize=ReleaseSafe -Dman-pages=true --prefix {{ RIVER_PREFIX | quote }} install
          {{ (RIVER_PREFIX ~ '/bin/river') | quote }} -version
      - link: "{{ RIVER_PREFIX }}/bin/river"
        delay: postRun
        global: true
  tasks:
    - import_tasks: tasks/compfuzor.includes
