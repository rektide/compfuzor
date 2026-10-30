---
# scrcpy -- display and control Android devices, built from source.
# Runtime adb comes from the android-sdk deployment's user SDK
# (~/Android/Sdk) via its ~/.local/bin or /usr/local/bin symlinks -- no
# apt-side android packages remain (2026-10-30: the google-android-*
# installer family and Debian's adb/adbd stack were retired after the
# platform-tools half-configure collision; see android-sdk.etc.pb).
# scrcpy's build itself needs no SDK: it bundles scrcpy-server.
- hosts: all
  vars:
    TYPE: scrcpy
    INSTANCE: git
    REPO: https://github.com/Genymobile/scrcpy
    ENV:
      ANDROID_SDK_ROOT: "{{ lookup('env', 'HOME') }}/Android/Sdk"
    PKGS:
      # runtime
      - ffmpeg
      - libsdl2-dev
      - libusb-1.0-0-dev
      # client build
      - gcc
      - git
      - pkg-config
      - meson
      - ninja-build
      - libavcodec-dev
      - libavdevice-dev
      - libavformat-dev
      - libavutil-dev
      - libswresample-dev
    BINS:
      - name: build.sh
        exec: |
          meson setup x --buildtype=release --strip -Db_lto=true
          ninja  -Cx
      - name: install.sh
        sudo: True
        exec: |
          ninja -Cx install
  tasks:
    - import_tasks: tasks/compfuzor.includes
