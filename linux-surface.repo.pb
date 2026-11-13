---
# Debian/Ubuntu amd64 package route, independent of the custom debplus kernel.
# Render only by default; explicit sudo bin/install.sh publishes Signed-By APT
# source and installs SURFACE_PACKAGES. Package maintainer scripts may activate
# daemons, update initramfs/boot menus, or prompt for Secure Boot enrollment.
- hosts: all
  gather_facts: False
  vars:
    TYPE: linux-surface
    NAME: linux-surface-packages
    # Deliberately empty: choose per-device packages, not a global workstation
    # dependency. Do not add libwacom-surface on testing/sid (upstream #2076).
    SURFACE_PACKAGES: []
    PKGS: "{{SURFACE_PACKAGES}}"
    APT_BYPASS: True
    PKGS_BYPASS: True
    BINS_RUN_BYPASS: True
    APT:
      URIs: https://pkg.surfacelinux.com/debian
      Suites: release
      Components: [main]
      Architectures: [amd64]
    # Immutable upstream key source; scoped Signed-By, never apt-key or global
    # trusted.gpg.d. Fingerprint: 87DEFA4AB94A99A4C8C3112556C464BAAC421453.
    APT_KEYRING_URL: https://raw.githubusercontent.com/linux-surface/linux-surface/ea852b4eff5ed641571e13766bda5bd9cf121983/pkg/keys/surface.asc
    APT_GPG_EXT: asc
  pre_tasks:
    - name: Validate explicit Surface package selection
      ansible.builtin.assert:
        that:
          - SURFACE_PACKAGES is sequence and SURFACE_PACKAGES is not string
          - SURFACE_PACKAGES | difference(['linux-surface', 'iptsd', 'surface-control', 'surface-dtx-daemon', 'linux-surface-secureboot-mok']) | length == 0
        fail_msg: "Choose documented Surface packages; libwacom-surface is intentionally excluded (upstream #2076). See doc/linux-surface/README.md."
  tasks:
    - import_tasks: tasks/compfuzor.includes
