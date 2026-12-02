---
# Luciole, the native Wayland file manager and optional FileChooser backend.
- hosts: all
  vars:
    TYPE: luciole
    INSTANCE: git
    REPO: https://github.com/noctalia-dev/luciole
    GIT_VERSION: main

    MESON: true
    # Keep build state outside the archive-backed source checkout.
    BUILD_DIR: "{{ DIR }}/build-release"
    # Release shape: upstream packaging guidance (tests off, portable
    # codegen) plus GNU LTO. Meson picks gcc-ar/gcc-ranlib for the LTO
    # archives itself (gcc, via build-essential); the final link is slow.
    MESON_ARGS: '-Dtests=disabled -Dnative_optimizations=false -Db_lto=true'
    MESON_INSTALL: true
    MESON_INSTALL_PREFIX: /usr/local
    ENV:
      MESON_INSTALL_PREFIX: "{{ MESON_INSTALL_PREFIX }}"
      MESON_ARGS: "{{ MESON_ARGS }}"

    # Meson contributes meson and ninja-build to PKGS.
    APT_INSTALL: present
    PKGS:
      - build-essential
      - git
      - libacl1-dev
      - libarchive-dev
      - libcairo2-dev
      # GnuTLS matches the rest of the Noctalia stack on Debian.
      - libcurl4-gnutls-dev
      - libegl-dev
      - libfontconfig-dev
      - libfreetype-dev
      - libgdk-pixbuf-2.0-dev
      - libgles-dev
      - libglib2.0-dev
      - libharfbuzz-dev
      - liblzma-dev
      - libpango1.0-dev
      - libpng-dev
      - librsvg2-dev
      - libstb-dev
      - libtomlplusplus-dev
      - libwayland-bin
      - libwayland-dev
      - libxkbcommon-dev
      - libxml2-dev
      - nlohmann-json3-dev
      - pkgconf
      - wayland-protocols
      # Runtime, not just -dev: upstream PACKAGING says to declare GVfs as a
      # runtime dependency (Trash, network places), and recommends the helper
      # set below. APT_INSTALL: present installs only what is missing.
      - dbus
      - udisks2
      - gvfs
      - gvfs-daemons
      - gvfs-backends
      - glib-networking
      - shared-mime-info
      - adwaita-icon-theme
      - gsettings-desktop-schemas
      - dconf-service
      - glycin-loaders
      - ffmpeg
      - ffmpegthumbnailer
      - poppler-utils
      - 7zip
      - bubblewrap
      - xdg-terminal-exec

    ARCH_PKGS:
      - acl
      - cairo
      - curl
      - fontconfig
      - freetype2
      - gcc
      - gdk-pixbuf2
      - git
      - glib2
      - harfbuzz
      - libarchive
      - libglvnd
      - libpng
      - librsvg
      - libxkbcommon
      - libxml2
      - meson
      - ninja
      - nlohmann-json
      - pango
      - pkgconf
      - stb
      - tomlplusplus
      - wayland
      - wayland-protocols
      - xz
      # Runtime mirror of the apt lane's helpers (upstream's own Arch list,
      # minus gvfs-dnssd: DNS-SD browsing stays optional and fleet mDNS is
      # systemd-resolved, while Windows-share discovery is Luciole's
      # built-in WS-Discovery client).
      - adwaita-icon-theme
      - bubblewrap
      - dconf
      - ffmpeg
      - ffmpegthumbnailer
      - glycin
      - glib-networking
      - gsettings-desktop-schemas
      - gvfs
      - gvfs-smb
      - 7zip
      - poppler
      - shared-mime-info
      - udisks2
      - xdg-terminal-exec

    README: |
      ---
      type: Guide
      title: Luciole source build
      description: Build Luciole with Compfuzor and choose which desktop integrations to install or enable.
      resource: /luciole.src.pb
      status: active
      created: {by: 'model:openai/gpt-6.2-sol', at: 2026-12-02}
      sources:
        - resource: 'https://github.com/noctalia-dev/luciole/blob/beb2c5449492bc6df0f36bccae3a3d4a2aa8312e/PACKAGING.md'
          title: Upstream toolchain, dependency and install requirements
        - resource: 'https://github.com/noctalia-dev/luciole/blob/beb2c5449492bc6df0f36bccae3a3d4a2aa8312e/.github/workflows/ci.yml'
          title: Upstream Arch and Alpine builds
        - resource: 'opencode://ses_dcab90b8affeFWilb0lsP7Zqkc'
          title: Add the Compfuzor Luciole source build and verify it on Debian
      ---

      # Luciole

      A Wayland file manager with an optional Open/Save portal backend. The
      Noctalia UI library is bundled; no Noctalia shell, Umbriel, Qt or GTK
      is needed. A Wayland compositor and EGL/OpenGL ES are needed to run
      the GUI. For the wider desktop setup, see the [Compfuzor Noctalia guide](https://github.com/rektide/compfuzor/blob/main/doc/noctalia/README.md).

      ## Build and install

      From the Compfuzor checkout:

          ansible-playbook -i 'localhost,' -c local luciole.src.pb
          {{ BUILD_DIR }}/luciole --version

      This builds upstream `{{ GIT_VERSION }}` in
      `{{ BUILD_DIR }}`, with GNU LTO enabled — the final link is slow, and
      `gcc-ar`/`gcc-ranlib` (from build-essential's gcc) handle the LTO
      archives. The package lanes install missing build dependencies and
      runtime helpers (the GVfs/UDisks2 stack, MIME/icon/schema data, and
      the thumbnail, PDF, 7z and terminal helpers); `APT_INSTALL: present`
      never upgrades. Use `-e PKGS_BYPASS=true` to skip package churn, or
      `-e BINS_RUN_BYPASS=true` to generate the scripts without building.

      Installation is separate. To install without rebuilding as root:

          sudo meson install --no-rebuild -C {{ BUILD_DIR | quote }}

      Meson installs the binary, fonts and translations, desktop entries,
      icon, completions, and D-Bus and FileChooser portal files under
      `{{ MESON_INSTALL_PREFIX }}`. It does not change the default file
      manager, select a portal backend, or restart the desktop session.

      ## Dependencies

      - **Build:** Meson 1.1+, Ninja, pkg-config, wayland-scanner, and a
        C/C++23 toolchain whose standard library supports `std::print`,
        `std::expected` and `std::move_only_function`. Use a recent distro;
        in particular, Wayland protocols must be 1.49+, GLib/GIO 2.76+,
        and stb must include `stb_image_resize2.h`. `just` is not needed.
      - **Libraries:** Wayland, EGL/GLES, XKBCommon, GLib/GIO, curl, libxml2,
        Cairo, FreeType, Fontconfig, Pango, HarfBuzz, GdkPixbuf, librsvg,
        libpng, libarchive, liblzma, libacl, toml++, nlohmann/json, and stb.
      - **Desktop integration:** usable fonts, an icon theme, shared-mime-info,
        and desktop schemas/dconf. A session D-Bus and GVfs provide Trash;
        add GVfs backends for SMB, SFTP and WebDAV, and UDisks2 plus the
        GVfs volume monitor for mounting and unlocking drives.
      - **Optional helpers:** GdkPixbuf loaders (Glycin where supported) for
        extra image formats, FFmpeg/ffmpegthumbnailer for media, Poppler tools
        for PDFs, 7-Zip for encrypted 7z, Bubblewrap for sandboxing external
        thumbnailers, and xdg-terminal-exec for terminal selection.

      The [upstream FileChooser guide](https://github.com/noctalia-dev/luciole/blob/main/docs/user/file-picker.md)
      explains how to select Luciole in xdg-desktop-portal when wanted.

  tasks:
    - import_tasks: tasks/compfuzor.includes
