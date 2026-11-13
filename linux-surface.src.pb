---
# Surface is an optional debplus hardware layer, not a replacement base policy.
# Fetch Surface patch/config/tool and userspace sources (NOT a Linux tree).
# Explicit bin/build.sh builds userspace .debs only. Render never builds,
# installs packages, applies kernel patches, or activates device services.
- hosts: all
  gather_facts: False
  vars_files:
    - vars/linux-surface-userspace.yaml
  vars:
    REPO: https://github.com/linux-surface/linux-surface
    GIT_VERSION: ea852b4eff5ed641571e13766bda5bd9cf121983
    # The archive/jj lane selects remote branches or release tags, not raw
    # commit IDs. Use the standard deployment-local Git lane for this pin;
    # keep the checkout separate from our portable bundle files.
    ARCHIVE_DOWNLOAD: False
    GIT_DIR: "{{DIR}}/upstream"
    REPO_DIR: "{{DIR}}/sources"
    SRC: "{{DIR}}/upstream"
    REPOS:
      - repo: "{{SURFACE_USERSPACE.iptsd.repository}}"
        version: "{{SURFACE_USERSPACE.iptsd.revision}}"
      - repo: "{{SURFACE_USERSPACE['surface-control'].repository}}"
        version: "{{SURFACE_USERSPACE['surface-control'].revision}}"
      - repo: "{{SURFACE_USERSPACE['surface-dtx-daemon'].repository}}"
        version: "{{SURFACE_USERSPACE['surface-dtx-daemon'].revision}}"
    BINS_RUN_BYPASS: True
    PKGS_BYPASS: True
    FS_SRCS_BYPASS: True
    FS_BACKUP: True
    # Build dependencies only, never the upstream prebuilt Surface packages.
    PKGS: "{{SURFACE_BUILD_DEPENDENCIES + ([] if SURFACE_EXTERNAL_RUST | bool else ['cargo', 'rustc'])}}"
    SURFACE_BUILD_DEPENDENCIES:
      - build-essential
      - debhelper
      - fakeroot
      - dpkg-dev
      - pkg-config
      - clang
      - meson
      - ninja-build
      - cmake
      - libudev-dev
      - libdbus-1-dev
      - libgles-dev
      - libx11-dev
      - libxcursor-dev
      - libxext-dev
      - libxfixes-dev
      - libxi-dev
      - libxrandr-dev
      - libcairomm-1.0-dev
      - systemd
      - udev
    BINS:
      - name: build-userspace.sh
        basedir: False
        content: |
          exec node "$DIR/tools/userspace.ts" build \
            --sources "$DIR/sources" \
            --output "${SURFACE_BUILD_OUTPUT:-$DIR/build-userspace}" \
            --jobs {{SURFACE_BUILD_JOBS | quote}} \
          {% if SURFACE_EXTERNAL_RUST | bool %}
            --external-rust \
          {% endif %}
          {% for component in SURFACE_COMPONENTS %}
            --component {{component | quote}}{% if not loop.last %} \
          {% endif %}
          {% endfor %}
      # Run-in-place lane: native cargo/meson binaries, no .deb and no dpkg.
      # Deliberately not named build-*: it never joins the build compositor.
      - name: local-userspace.sh
        basedir: False
        content: |
          exec node "$DIR/tools/userspace.ts" local \
            --sources "$DIR/sources" \
            --output "${SURFACE_LOCAL_OUTPUT:-$DIR/local-userspace}" \
            --jobs {{SURFACE_BUILD_JOBS | quote}} \
          {% for component in SURFACE_COMPONENTS %}
            --component {{component | quote}}{% if not loop.last %} \
          {% endif %}
          {% endfor %}
    # A native CONFIG file offer exposes declarative patch data. It does not
    # register itself, deliver into debplus, or apply/build anything.
    CONFIG_OFFERS:
      linux-surface.patches:
        domain: files
        contract: debplus.kernel.patchset/v1
        files: [{etc_file: debplus/linux-surface.patchset.json}]
    ETC_FILES:
      - name: debplus/linux-surface.patchset.json
        mode: "0644"
        json:
          schema: debplus.kernel.patchset/v1
          id: linux-surface
          source:
            directory: "{{GIT_DIR}}"
            repository: "{{REPO}}"
            revision: "{{GIT_VERSION}}"
          kernelVersion: 7.3.4
          fragments: [configs/surface-7.3.config]
          patches:
            - patches/7.3/0001-secureboot.patch
            - patches/7.3/0002-surface3.patch
            - patches/7.3/0003-mwifiex.patch
            - patches/7.3/0004-ath10k.patch
            - patches/7.3/0005-ipts.patch
            - patches/7.3/0006-ithc.patch
            - patches/7.3/0007-surface-sam.patch
            - patches/7.3/0008-surface-sam-over-hid.patch
            - patches/7.3/0009-surface-button.patch
            - patches/7.3/0010-surface-typecover.patch
            - patches/7.3/0011-surface-shutdown.patch
            - patches/7.3/0012-surface-gpe.patch
            - patches/7.3/0013-cameras.patch
            - patches/7.3/0014-amd-gpio.patch
            - patches/7.3/0015-hid-surface.patch
    FILES:
      - name: userspace.json
        json: "{{SURFACE_USERSPACE}}"
        mode: "0644"
      - name: tools/userspace.ts
        copyDir: True
        mode: "0755"
      - name: packaging/iptsd.patch
        copyDir: True
        mode: "0644"
      - name: packaging/surface-control.patch
        copyDir: True
        mode: "0644"
      - name: packaging/surface-dtx-daemon.patch
        copyDir: True
        mode: "0644"
      - name: README.md
        copyDir: True
        mode: "0644"
      - name: upstream.json
        copyDir: True
        mode: "0644"
      - name: tools/surface.ts
        copyDir: True
        mode: "0755"
      # One maintained source, two self-contained deployable bundles. A laptop
      # does not need a second debplus deployment or the workstation's config.
      - name: tools/debplus/kernel.ts
        src: "{{playbook_dir}}/files/linux-config-debplus/tools/kernel.ts"
        copyDir: True
        mode: "0755"
      - name: tools/debplus/diff-configs.ts
        src: "{{playbook_dir}}/files/linux-config-debplus/tools/diff-configs.ts"
        copyDir: True
        mode: "0755"
  tasks:
    - import_tasks: tasks/compfuzor.includes
