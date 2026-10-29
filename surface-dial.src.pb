---
# surface-dial.src.pb — daniel5151/surface-dial-linux userspace daemon.
#
# Reads the Surface Dial over hidraw (udev uaccess rules grant the seated
# user access) and republishes rotate/press as uinput events. Rebuilt on
# the modern lanes; the old hand-rolled build.sh/install-*.sh bins are gone:
#
# - RUST: True — build-rust.sh cargo-builds (release) in repo/ and
#   install-rust.sh links target/release/surface-dial-daemon (RUST_BIN; the
#   TYPE default "surface-dial" is not the crate's bin name) into
#   GLOBAL_BINS_DIR. Replaces build.sh + install-daemon.sh.
# - udev rules — compfuzor-owned ETC_FILES + LINKS (kfreestyle2d.src.pb
#   precedent). Replaces the sudo-cp install-udev.sh; apply-udev.sh
#   (operator-run, composes into apply.sh) reloads rules and retriggers
#   hidraw when a render changes them.
# - systemd — user-scope unit from SYSTEMD_* declarations instead of the
#   upstream install/surface-dial.service copy (whose ExecStart chased
#   %h/.cargo/bin from the old cargo-install flow; it now runs the
#   install-rust.sh link). SYSTEMD_ENABLE: False keeps the unit link-only:
#   the live dial mapping on this machine is kanata-dial (kanata-dial.etc.pb),
#   so this daemon stays dormant unless deliberately started with
#   `systemctl --user start surface-dial.service`.
#
# Deploy after render: `sudo bin/install.sh` (pkgs + rust bin + udev rules),
# `bin/install-user.sh` (links the user unit, no enable), then optionally
# `bin/apply.sh` (udev reload + hidraw retrigger).
- hosts: all
  vars:
    TYPE: surface-dial
    INSTANCE: git
    REPO: https://github.com/daniel5151/surface-dial-linux
    RUST: True
    RUST_BIN: surface-dial-daemon
    PKGS:
      - libudev-dev
      - libevdev-dev
      - libhidapi-dev
    ETC_FILES:
      # Upstream install/10-surface-dial.rules, verbatim: uaccess on the
      # dial's hidraw node so the user daemon can open it. 10- ordering
      # keeps the tag ahead of 73-seat-late.rules, the uaccess consumer.
      - name: 10-surface-dial.rules
        mode: "0644"
        content: |
          KERNEL=="hidraw*", SUBSYSTEM=="hidraw", SUBSYSTEMS=="hid", DRIVERS=="microsoft", TAG+="uaccess", TAG+="udev-acl"
      # Upstream install/10-uinput.rules, verbatim: static uinput node
      # (present from early boot) + uaccess for the user daemon's writes.
      - name: 10-uinput.rules
        mode: "0644"
        content: |
          KERNEL=="uinput", SUBSYSTEM=="misc", OPTIONS+="static_node=uinput", TAG+="uaccess", TAG+="udev-acl"
    LINKS:
      - src: "{{ETC}}/10-surface-dial.rules"
        dest: /etc/udev/rules.d/10-surface-dial.rules
        scope: system
        policy: replace
      - src: "{{ETC}}/10-uinput.rules"
        dest: /etc/udev/rules.d/10-uinput.rules
        scope: system
        policy: replace
    SYSTEMD_SERVICE: surface-dial
    SYSTEMD_SCOPE: user
    SYSTEMD_INSTALL: user
    SYSTEMD_USERMODE: True
    # Link-only: kanata-dial owns the live dial path here; activation of
    # this unit is an explicit operator decision, never an install side
    # effect.
    SYSTEMD_ENABLE: False
    SYSTEMD_UNITS:
      Description: Surface Dial Daemon
      Documentation: https://github.com/daniel5151/surface-dial-linux
    SYSTEMD_SERVICES:
      ExecStart: "{{GLOBAL_BINS_DIR}}/surface-dial-daemon"
    SYSTEMD_INSTALLS:
      WantedBy: default.target
    BINS:
      - name: apply-udev.sh
        content: |
          sudo udevadm control --reload-rules
          sudo udevadm trigger --subsystem-match=hidraw --action=add
  tasks:
    - import_tasks: tasks/compfuzor.includes
