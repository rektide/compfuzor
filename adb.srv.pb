---
# adb server -- the Android Debug Bridge daemon as a managed USER systemd
# service, replacing the CLI's silent auto-spawn (any adb client that finds
# no server on tcp:5037 double-forks a detached, unsupervised daemon that
# lives until kill-server or reboot).
#
# HYBRID DEPLOY (watchman.srv.pb style): artifacts live once in system dirs
# (/srv); every user activates the service themselves via bin/install-user.sh
# (no sudo). Per-user semantics are the point: the server authenticates to
# devices with ~/.android/adbkey -- a system-scope unit would present root's
# key (new device authorization prompts) and share one device channel across
# all users.
#
# ASSUMES the android-sdk deployment's shared tree (android-sdk.etc.pb):
# the binary is /opt/android-sdk/platform-tools/adb, same tree the client
# symlinks resolve through, so server and clients cannot version-drift.
# Cross-deployment assumption in the watchman.srv.pb tradition.
#
# SUPERVISION: `adb -L tcp:5037 server nodaemon` runs genuinely foreground
# (verified: port lives with the process, no orphan on death). Restart=always
# makes `adb kill-server` a 2s blip instead of a return to the unmanaged
# spawn -- the in-band stop is `systemctl --user stop adb`. ExecStartPre
# takeover.sh evicts any CLI-spawned server squatting on the port (clients
# cannot be stopped from auto-spawning; the unit pre-empts and reclaims).
# After a platform-tools refresh, `systemctl --user try-restart adb`
# replaces the stale-inode server.
- hosts: all
  vars:
    TYPE: adb
    ADB_BIN: /opt/android-sdk/platform-tools/adb
    ADB_SOCKET: tcp:5037
    SYSTEMD_SCOPE: user
    SYSTEMD_INSTALL: user
    SYSTEMD_SERVICE: adb
    SYSTEMD_UNITS:
      Description: Android Debug Bridge server (shared SDK tree, per-user device keys)
      Documentation: https://developer.android.com/tools/adb
    SYSTEMD_SERVICES:
      Type: exec
      ExecStart: "{{ADB_BIN}} -L {{ADB_SOCKET}} server nodaemon"
      ExecStartPre: "{{BINS_DIR}}/takeover.sh"
      Restart: always
      RestartSec: 2s
    SYSTEMD_INSTALLS:
      WantedBy: default.target
    BINS:
      # Orphan takeover (ExecStartPre): a CLI-spawned detached server holding
      # the socket would make the unit fail to bind. Evict it first -- same
      # user, same keys, so kill-server is always legitimate here. Failure
      # (no server running) is the normal case: exit 0 either way.
      - name: takeover.sh
        content: |
          "{{ADB_BIN}}" -L {{ADB_SOCKET}} kill-server >/dev/null 2>&1 || true
          exit 0
  tasks:
    - import_tasks: tasks/compfuzor.includes
