---
# adb server -- SOCKET-ACTIVATED Android Debug Bridge daemon.
#
# adb has no native systemd socket-activation support (no LISTEN_FDS/
# sd_notify anywhere in the binary -- probed), but systemd-socket-proxyd
# bridges that: systemd holds the public tcp:5037 listener at rest with
# ZERO adb processes; the first client connection cold-starts the chain.
# adb's own client-spawn can never take the port (connect() lands in the
# systemd backlog and succeeds), which kills the auto-spawn problem at
# the root instead of fighting it.
#
# Topology (three units, hybrid watchman.srv.pb style -- system artifacts
# at /srv/adb-main, per-user activation via bin/install-user.sh, no sudo):
#
#   adb.socket        public 127.0.0.1:5037, WantedBy=default.target.
#                     Same-stem pairing: triggers adb.service.
#   adb.service       socket-activated proxyd bridging 5037 -> the real
#                     server's private port. Requires= + BindsTo= +
#                     After= adb-server.service: BindsTo is what makes
#                     `adb kill-server` take the WHOLE pair down (Requires
#                     alone leaves a running proxy RST-ing clients against
#                     a dead server -- found live in the POC). No [Install]
#                     -- it exists only as the socket's trigger target.
#   adb-server.service  the real daemon: `adb -L tcp:<private> server
#                     nodaemon` (genuinely foreground -- verified), private
#                     port no client ever targets, Restart=on-failure so
#                     crashes self-heal while clean kill-server exits stay
#                     down. Also no [Install] -- pulled by the proxy.
#
# Lazy lifecycle: rest -> connection -> (server starts, wait-server.sh
# gates on its port, proxyd accepts) -> served. kill-server -> both units
# inactive, socket re-arms -> next client cold-starts again. The in-band
# stop remains `systemctl --user stop adb.socket` (releasing the port
# reopens the CLI-spawn window; bin/takeover.sh sweeps any squatter
# before re-enabling).
#
# Automatic retirement -- the native upstream recipe (man
# systemd-socket-proxyd, EXAMPLES): proxyd runs with
# --exit-idle-time=5min and adb-server.service sets
# StopWhenUnneeded=, so an idle proxy exit
# releases the Requires= hold and systemd stops the daemon the same
# second. Both units retire, the socket re-arms, the next client
# cold-starts. Active client sessions (IDE device tracker, scrcpy,
# a running install) hold a proxied connection and never retire;
# wireless device TLS and mDNS are outbound elsewhere, so a
# paired-but-unused phone still counts as idle -- and so does a
# daemon stuck retrying a rotated wireless-debug port. Pairing keys
# live in the user's ~/.android and survive every retirement.
# Verified empirically on systemd 262 with a throwaway socket ->
# proxy Requires/After -> Type=exec backend binding 3s after exec:
# (1) the idle recipe retired the whole pair natively; (2) proxyd
# does NOT retry refused backend connects -- the first client
# connection is dropped in ~50ms (orderly FIN, not RST) while the
# backend is not yet listening -- so wait-server.sh stays
# load-bearing. adb itself has no idle exit (probed).
#
# ASSUMES the android-sdk deployment's shared tree (android-sdk.etc.pb):
# the binary is /opt/android-sdk/platform-tools/adb, same tree the client
# symlinks resolve through, so server and clients cannot version-drift.
- hosts: all
  vars:
    TYPE: adb
    ADB_BIN: /opt/android-sdk/platform-tools/adb
    adb_public_port: 5037
    adb_server_port: 5049
    adb_server_unit: adb-server
    SYSTEMD_SCOPE: user
    SYSTEMD_INSTALL: user
    SYSTEMD_ROOTS: [ADB_SOCKET, ADB_PROXY, ADB_SERVER]
    ADB_SOCKET:
      SYSTEMD_SOCKET: adb
      # Start at login (default.target), not at install time: the install
      # lanes run socket-first, and the socket's start would fail while
      # the proxy/server units are not yet linked in the same composite.
      SYSTEMD_START: false
      SYSTEMD_UNITS:
        Description: Android Debug Bridge socket (public 127.0.0.1:{{adb_public_port}})
        Documentation: https://developer.android.com/tools/adb
      SYSTEMD_SOCKETS:
        ListenStream: "127.0.0.1:{{adb_public_port}}"
      SYSTEMD_INSTALLS:
        WantedBy: default.target
    ADB_PROXY:
      SYSTEMD_SERVICE: adb
      SYSTEMD_ENABLE: false
      SYSTEMD_START: false
      SYSTEMD_INSTALLS: false
      SYSTEMD_UNITS:
        Description: Android Debug Bridge socket proxy ({{adb_public_port}} -> {{adb_server_port}})
        Requires: "{{adb_server_unit}}.service"
        BindsTo: "{{adb_server_unit}}.service"
        After: "{{adb_server_unit}}.service"
      SYSTEMD_SERVICES:
        # Native idle retire (v246+): pairs with StopWhenUnneeded= on
        # the server below -- an idle exit here releases the Requires=
        # hold and stops the daemon too. Verified live on systemd 262.
        ExecStart: "/usr/lib/systemd/systemd-socket-proxyd --exit-idle-time=5min 127.0.0.1:{{adb_server_port}}"
        ExecStartPre: "{{BINS_DIR}}/wait-server.sh"
    ADB_SERVER:
      SYSTEMD_SERVICE: "{{adb_server_unit}}"
      SYSTEMD_ENABLE: false
      SYSTEMD_START: false
      SYSTEMD_INSTALLS: false
      SYSTEMD_UNITS:
        Description: Android Debug Bridge server (shared SDK tree, per-user device keys, private port)
        Documentation: https://developer.android.com/tools/adb
        # Other half of the native idle retire: when the idle proxy
        # exits, nothing Requires this unit any more and systemd stops
        # it -- the both-retire recipe from the proxyd man page.
        StopWhenUnneeded: yes
      SYSTEMD_SERVICES:
        Type: exec
        ExecStart: "{{ADB_BIN}} -L tcp:{{adb_server_port}} server nodaemon"
        Restart: on-failure
        RestartSec: 1s
    BINS:
      # Cold-start gate (proxy ExecStartPre): Type=exec counts "started"
      # at exec, not bind -- wait for the real server's port to accept
      # before proxyd accept()s the inherited listener, or the first
      # proxied connection races the daemon and gets RST'd.
      - name: wait-server.sh
        content: |
          for _ in $(seq 1 50); do
            if (exec 3<>/dev/tcp/127.0.0.1/{{adb_server_port}}) 2>/dev/null; then
              exit 0
            fi
            sleep 0.1
          done
          echo "wait-server: real adb server never listened on {{adb_server_port}}" >&2
          exit 1
      # Manual sweep: if the socket unit was stopped and a CLI-spawned
      # server squatted 127.0.0.1:{{adb_public_port}}, evict it before
      # (re)enabling adb.socket, which would otherwise fail to bind.
      - name: takeover.sh
        content: |
          "{{ADB_BIN}}" -L tcp:{{adb_public_port}} kill-server >/dev/null 2>&1 || true
          exit 0
  tasks:
    - import_tasks: tasks/compfuzor.includes
