---
# tracy-capture -- headless Tracy capture service.
#
# Runs upstream's tracy-capture-daemon (built and linked into
# GLOBAL_BINS_DIR by tracy.src.pb) as a system service. Every Tracy
# client broadcasts a discovery packet to 255.255.255.255:8086 every
# ~3s; the daemon listens, connects to each new client, and records its
# trace to <program>_<addr>_<port>[_N].tracy under VAR when the client
# disconnects (or the per-client memory cap below trips). Prerequisite:
# tracy.src.pb deployed on this host.
#
# Deployed DORMANT on this host (operator preference, 2026-11-26): the
# unit is linked but deliberately never enabled or started. SYSTEMD_ENABLE
# below keeps install.sh from re-enabling it on re-render/reinstall;
# activation, when wanted, is a deliberate `systemctl enable --now`.
- hosts: all
  vars:
    TYPE: tracy-capture
    INSTANCE: main
    # Trace spool + daemon lock file. VAR_DIR materializes
    # /var/lib/NAME and links it at DIR/var; the service runs as the
    # deploying user below, so traces land operator-readable.
    VAR_DIR: True
    # Dormant deployment: install-unit.sh links the unit and stops there
    # (empty enable targets, no enable --now). Deliberate activation is
    # `sudo systemctl enable --now tracy-capture`; a one-off render with
    # `-e SYSTEMD_ENABLE=true` restores the enabling install script.
    SYSTEMD_ENABLE: false
    SYSTEMD_START: false
    SYSTEMD_UNITS:
      Description: Tracy headless capture daemon
      Documentation: https://github.com/wolfpld/tracy
      After: network.target
      # A busy UDP 8086 (GUI profiler open on this host, or another
      # capture daemon) fails each start; retry indefinitely instead of
      # tripping StartLimit and staying dead until manual attention.
      StartLimitIntervalSec: '0'
    SYSTEMD_SERVICES:
      comments: |
        Upstream handles SIGINT only (clean save + lock removal); the
        default SIGTERM would kill mid-capture and lose the trace, so
        stop uses SIGINT with a generous drain for zstd-compressing a
        large in-memory buffer on the way down.
      Type: exec
      # Unprivileged UDP 8086 + writable VAR only: run as the deploying
      # user (vuio precedent) so traces stay readable without sudo.
      User: "{{ansible_user_id}}"
      # -m 50: per-client in-memory trace ceiling at 50% of physical
      # RAM. Exceeding it ends that capture (disconnect -> save) -- the
      # OOM safety valve for an always-on listener.
      ExecStart: "{{GLOBAL_BINS_DIR}}/tracy-capture-daemon -o {{VAR}} -m 50"
      Restart: on-failure
      RestartSec: 10s
      KillSignal: SIGINT
      TimeoutStopSec: 300
      NoNewPrivileges: "yes"
      PrivateTmp: "yes"
      PrivateDevices: "yes"
      ProtectSystem: strict
      ProtectHome: "yes"
      ReadWritePaths: "{{VAR}}"
      ProtectControlGroups: "yes"
      ProtectKernelTunables: "yes"
      ProtectKernelModules: "yes"
      ProtectKernelLogs: "yes"
      # UDP listen + TCP connect to clients; AF_NETLINK stays for
      # getaddrinfo's interface probing. No caps: port 8086 is
      # unprivileged.
      CapabilityBoundingSet: ""
      RestrictAddressFamilies: "AF_INET AF_NETLINK"
    SYSTEMD_INSTALLS:
      WantedBy: multi-user.target
    README: |
      # tracy-capture

      Headless Tracy capture service: runs upstream's
      `tracy-capture-daemon` as a system unit. Every Tracy client
      broadcasts a discovery packet to 255.255.255.255:8086 every ~3
      seconds; the daemon listens, connects to each new client, and
      records its trace to `<program>_<address>_<port>[_N].tracy` when
      the client disconnects.

      Deployed DORMANT (operator preference, 2026-11-26): the unit is
      linked but not enabled and not running (`systemctl is-enabled`
      reports "linked"). Enablement also creates the short
      tracy-capture.service alias, so dormant-state commands use the
      canonical name. To activate deliberately:

          sudo systemctl enable --now tracy-capture-main

      Prerequisite: `tracy.src.pb` deployed -- it builds and links
      `/usr/local/bin/tracy-capture-daemon` (plus the rest of the tracy
      toolchain: `tracy-profiler`, `tracy-update`, ...).

      ## Layout

          /srv/tracy-capture-main/    deployment (DIR)
          ├── bin/                     install scripts, status.sh
          ├── etc -> /etc/opt/tracy-capture-main    rendered unit
          └── var -> /var/lib/tracy-capture-main    traces + daemon lock

      Traces accumulate one file per client session; nothing prunes them
      (deliberate: no automatic cleanup). Check usage and clear manually:

          du -sh /var/lib/tracy-capture-main
          rm /var/lib/tracy-capture-main/*.tracy

      Open a trace with `tracy-profiler <file>`.

      ## Run / iterate

          # render (sudo only for the /etc/opt + /var/lib dir lanes)
          ansible-playbook -i 'localhost,' -c local tracy-capture.srv.pb

          # privileged install: unit link only -- no enable, no start
          # (SYSTEMD_ENABLE: false above keeps it dormant)
          sudo bash /srv/tracy-capture-main/bin/install.sh

          # iterate without side effects
          ansible-playbook -i 'localhost,' -c local tracy-capture.srv.pb \
            -e DIR_BYPASS=True -e SYSTEMD_INSTALL_BYPASS=True \
            -e SYSTEMD_THUNK_BYPASS=True

      Operate by canonical name while dormant (the tracy-capture alias
      appears once enabled); start/stop/restart need sudo on hosts
      without polkit user-unit grants (status/journalctl work
      unprivileged):

          systemctl status tracy-capture-main
          sudo systemctl start tracy-capture-main     # one-off run
          sudo systemctl enable --now tracy-capture-main  # activate at boot
          sudo systemctl stop tracy-capture-main
          journalctl -u tracy-capture-main -f

      ## Knobs (edit ExecStart/sections, re-render, redeploy)

      - `-m 50` -- per-client in-memory trace ceiling at 50% of physical
        RAM. Exceeding it ends that capture and saves what was buffered;
        the OOM safety valve for an always-on listener.
      - Port 8086 is Tracy's discovery-broadcast default and the
        daemon's UDP listen port. A GUI profiler
        (`tracy-profiler`) on this host, or any other capture daemon
        sharing the output directory, competes for it. The service
        retries every 10s indefinitely (`StartLimitIntervalSec=0`) and
        self-heals when the port frees; journalctl shows the conflict.
      - `KillSignal=SIGINT` / `TimeoutStopSec=300` -- clean-stop
        semantics: in-progress captures are saved before exit.
      - `--filter-name <pattern>` / `--filter-port <port>` limit which
        clients are captured; add to ExecStart if the LAN is noisy.
  tasks:
    - import_tasks: tasks/compfuzor.includes
