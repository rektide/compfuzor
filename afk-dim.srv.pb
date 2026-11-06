---
# afk-dim.srv.pb — session idle dimming + staged monitor-off for the
# umbriel graphical session.
#
# USERMODE: everything user-scope. Binary comes from afk-dim.src.pb
# (/usr/local/bin/afk-dim, copied from the dev checkout — RUST_COPY). Config
# is compfuzor-owned: {{DIR}}/etc/config.toml renders from ETC_FILES below;
# edits belong in this playbook, not in the deployed file.
#
# Unit lifecycle binds to the graphical session (PartOf + WantedBy
# graphical-session.target): starts with the session, stops — restoring
# brightness — when it ends. afk-dim handles SIGINT and SIGTERM by restoring
# brightness before exit (ctrlc termination feature), so systemd stops are
# graceful. Restart=always: the wayland-idle backend exits when the
# compositor connection drops, and systemd relaunches until the session
# socket returns (in-process reconnect: beads afk-wayland-reconnect).
#
# Session wiring (2026-11-07): start-umbriel imports WAYLAND_DISPLAY and
# UMBRIEL_SOCKET into the user manager (wayland-0 on the current session),
# so the unit env resolves both the idle socket (in-code wayland-1 default
# never applies) and the umbriel-msg IPC socket. Umbriel's IPC is niri-like
# but wire-incompatible with niri-ipc, so the niri-off provider is unusable
# here.
#
# Staged idle (afk-dim 0.3.0): dim at timeout_ms (5 min), then power every
# enabled output off at power_timeout_ms (20 min — user direction
# 2026-11-07) through the umbriel-msg provider (IPC msg dpms-off/dpms-on —
# stock-umbriel stopgap until a series-carrying build hosts
# zwlr_output_power_manager_v1 for wlr-power). Bare key = all enabled
# outputs; wake on input or daemon restore.
#
# KNOWN LIMIT, verified 2026-11-07 from the journals: the power stage fires
# and umbriel honors dpms-off (both connectors turn off), but the Acer XV275K
# (DP-3) drops HPD ~31 s after signal loss and reconnects a second later;
# umbriel's hotplug path re-applies a full modeset ("restored N displaced
# windows") and the Acer wakes — while afk-dim, which has no readback by
# design, still tracks it as off. The christmann DP-2 stays off for real.
# Deploying the wlr-output-power series alone does NOT fix this (setPowered
# is the same output-disable commit underneath); it needs umbriel to
# remember dpms-off across hotplug, or the Acer's deep-sleep behavior
# disabled at the monitor OSD.
#
# Display reality: DP-3 Acer XV275K P3 → /dev/i2c-8, DDC/CI (VCP 2.1) — the
# only DDC-dimmable display. DP-2 christmann CH7218 → no DDC/CI (slave 0x37
# unresponsive); cannot be hardware-dimmed, covered only by the bare dpms-off.
# See the afk-dim design notes for wlr-gamma / wlr-output-power paths that
# could cover DDC-less displays.
- hosts: all
  vars:
    TYPE: afk-dim
    INSTANCE: main
    USERMODE: True
    # Unit name: afk-dim.service (not the afk-dim-main NAME default).
    SYSTEMD_SERVICE: afk-dim
    SYSTEMD_UNITS:
      Description: Dim displays when the Wayland session goes idle
      Documentation: https://github.com/rektide/afk-dim
      After: graphical-session.target
      PartOf: graphical-session.target
    SYSTEMD_SERVICES:
      ExecStart: /usr/local/bin/afk-dim --config %h/.local/srv/afk-dim-main/etc/config.toml
      Restart: always
      RestartSec: 5
    SYSTEMD_INSTALLS:
      WantedBy: graphical-session.target
    ETC_FILES:
      - name: config.toml
        content: |
          # afk-dim — umbriel session on workhorse
          # Managed by compfuzor (afk-dim.srv.pb); edit the playbook, not this file.
          dim_level = 5

          [wayland-idle]
          timeout_ms = 300000
          # 20 min from last activity (same timeline as the 5-min dim stage)
          power_timeout_ms = 1200000
          track = "idle"

          [brightness.acer-xv275k]
          provider = "ddccontrol"
          key = "/dev/i2c-8"
          register = "0x10"
          dim_level = 5

          [brightness.umbriel-dpms]
          provider = "umbriel-msg"
  tasks:
    - import_tasks: tasks/compfuzor.includes
