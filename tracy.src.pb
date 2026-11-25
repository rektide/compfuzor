---
- hosts: all
  vars:
    REPO: https://github.com/wolfpld/tracy
    # Client capture library rides the upstream root meson.build (meson >=
    # 1.3). tracy_enable defaults false upstream, which compiles a no-op
    # library; this deployment links libtracy into real clients, so enable
    # capture. (on_demand=true is the alternate always-linked mode: zones
    # exist but stay dormant until a profiler connects.)
    MESON: True
    MESON_ARGS: "-Dtracy_enable=true"
    # `meson install` (via bin/install.sh) stages libtracy + tracy/ headers
    # + tracy.pc under ${DIR}; consumers compile against ${DIR}'s prefix.
    MESON_INSTALL: True
    MESON_INSTALL_PREFIX: True
    # Every tool subdir is its own cmake project (upstream release CI
    # parity). profiler first: install-cmake.sh's fallback branch links
    # ${CMAKE_INSTALL_BIN} from the FIRST build dir into GLOBAL_BINS_DIR.
    # NO_ISA_EXTENSIONS drops -march=native so the /usr/local/bin links stay
    # valid across this machine's heterogeneous cores (upstream CI same).
    CMAKE: True
    CMAKE_INSTALL_BIN: tracy-profiler
    CMAKE_BUILDS:
      - name: profiler
        build_dir: build/profiler
        source_dir: profiler
        args:
          - -DNO_ISA_EXTENSIONS=ON
      - name: capture
        build_dir: build/capture
        source_dir: capture
        args:
          - -DNO_ISA_EXTENSIONS=ON
      - name: update
        build_dir: build/update
        source_dir: update
        args:
          - -DNO_ISA_EXTENSIONS=ON
      - name: csvexport
        build_dir: build/csvexport
        source_dir: csvexport
        args:
          - -DNO_ISA_EXTENSIONS=ON
      - name: import
        build_dir: build/import
        source_dir: import
        args:
          - -DNO_ISA_EXTENSIONS=ON
      - name: merge
        build_dir: build/merge
        source_dir: merge
        args:
          - -DNO_ISA_EXTENSIONS=ON
      - name: monitor
        build_dir: build/monitor
        source_dir: monitor
        args:
          - -DNO_ISA_EXTENSIONS=ON
    # Profiler GUI uses the wayland backend (upstream default on Linux).
    # These are the system satisfiers for vendor.cmake's pkg_check_modules;
    # capstone/zstd/json/imgui/nfd and friends always ride CPM downloads
    # into the shared cache below (no system alternative upstream).
    PKGS:
      - libegl-dev
      - libfreetype-dev
      - libpugixml-dev
      - libcurl4-gnutls-dev
      - libwayland-dev
      - libwayland-bin
      - libxkbcommon-dev
      - wayland-protocols
    # Launcher: upstream ships extra/desktop/tracy.desktop (Exec already
    # `tracy-profiler %f`, matching the /usr/local/bin link). theme_icon
    # installs icon.png into the user hicolor theme so upstream's Icon=tracy
    # resolves by name; the mime XML registers application/tracy with the
    # *.tracy glob and magic so trace files open with the profiler.
    DESKTOP:
      - desktop_file: extra/desktop/tracy.desktop
        theme_icon:
          src: icon/icon.png
          name: tracy
        mime: extra/desktop/application-tracy.xml
    ENV:
      # One shared CPM download cache across the seven cmake configs
      # (upstream CI does the same).
      CPM_SOURCE_CACHE: "{{DIR}}/var/cpm"
    # Expose the built executables in GLOBAL_BINS_DIR once the build lanes
    # have run; names resolve relative to ${DIR}/bin (prometheus/runc
    # precedent). import/ has no cmake install() rules upstream, so linking
    # from the build dirs (not an install staging dir) covers all nine.
    # The always-on headless capture service riding tracy-capture-daemon
    # is tracy-capture.srv.pb.
    BINS:
      - name: ../repo/build/profiler/tracy-profiler
        global: tracy-profiler
        src: False
        delay: postRun
      - name: ../repo/build/capture/tracy-capture
        global: tracy-capture
        src: False
        delay: postRun
      - name: ../repo/build/capture/tracy-capture-daemon
        global: tracy-capture-daemon
        src: False
        delay: postRun
      - name: ../repo/build/update/tracy-update
        global: tracy-update
        src: False
        delay: postRun
      - name: ../repo/build/csvexport/tracy-csvexport
        global: tracy-csvexport
        src: False
        delay: postRun
      - name: ../repo/build/import/tracy-import-chrome
        global: tracy-import-chrome
        src: False
        delay: postRun
      - name: ../repo/build/import/tracy-import-fuchsia
        global: tracy-import-fuchsia
        src: False
        delay: postRun
      - name: ../repo/build/merge/tracy-merge
        global: tracy-merge
        src: False
        delay: postRun
      - name: ../repo/build/monitor/tracy-monitor
        global: tracy-monitor
        src: False
        delay: postRun
  tasks:
    - import_tasks: tasks/compfuzor.includes
