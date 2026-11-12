---
- hosts: all
  vars:
    TYPE: home-assistant
    INSTANCE: main
    # Home Assistant Core (the Python venv install), not HAOS/Container/
    # Supervised: this fleet's compfuzor lane already owns the host, so a
    # Supervisor would duplicate package/config management. No add-on store
    # as a consequence -- integrations are configured in HA itself, extra
    # services (mqtt, zigbee2mqtt, ...) as their own compfuzor playbooks.

    # Month-train pin: picks up 2026.11.x patches on rebuild without
    # hopping release trains. Move the train deliberately (next month:
    # 2026.12.*), one train at a time per HA's upgrade guidance.
    HASS_VERSION: "2026.11.*"

    # Home Assistant 2026.11 requires Python >= 3.14.2 (PyPI
    # requires_python); build.sh enforces it against the system python.
    # System (apt) python is used on purpose: uv on this fleet is a
    # user-scoped mise shim the daemon user cannot execute, and HA vendors
    # its own uv inside the venv for runtime dependency management.

    # Runtime system deps. python3-venv covers the `python3 -m venv`
    # bootstrap; the rest serve common integrations (ffmpeg for stream/
    # camera, libturbojpeg0 behind PyTurboJPEG snapshot scaling,
    # libusb-1.0-0 for usb/hid discovery).
    PKGS:
      - python3
      - python3-venv
      - ca-certificates
      - ffmpeg
      - libturbojpeg0
      - libusb-1.0-0

    # Dedicated daemon identity, declaratively: SYSTEMD_SYSUSER derives
    # the sysusers.d fragment from User=/Group= below; install-sysusers.sh
    # (identity lane) creates it before any install step or unit start
    # resolves the name. The account is instance-independent
    # (home-assistant, not home-assistant-main).
    SYSTEMD_SYSUSER: True

    # Canonical unit name home-assistant.service (the HAOS name), not the
    # deployment name home-assistant-main -- the kanata pattern: unit name
    # stays what users expect, DIR/VAR keep the -main instance suffix.
    # No alias is derived (the unit name does not end in -main).
    SYSTEMD_SERVICE: home-assistant
    SYSTEMD_UNITS:
      Description: Home Assistant (Core) -- home automation hub
      Documentation: https://www.home-assistant.io/docs/
      Wants: network-online.target
      After: network-online.target
    SYSTEMD_SERVICES:
      Type: simple
      User: home-assistant
      Group: home-assistant
      ExecStart: "{{DIR}}/venv/bin/hass --config {{VAR}}"
      Restart: on-failure
      RestartSec: "5"
      # HA's live config/state tree: systemd creates + chowns {{VAR}}
      # (/var/lib/{{NAME}}) to the daemon on start. Deliberately NOT
      # declared as VAR_DIRS -- that would fight systemd's chown
      # (apt-cacher-rs lesson).
      StateDirectory: "{{NAME}}"
      StateDirectoryMode: "0750"
      # Hardening: ProtectSystem full (not strict) -- HA pip-installs
      # integration requirements into its own venv under {{DIR}} at
      # runtime, so /srv must stay writable; full still guards /usr,
      # /boot, /etc. No PrivateDevices by default: serial/USB sticks
      # (zwave, zigbee, meters over /dev/tty*) are first-class HA inputs;
      # restrict per-site if the host has none. No SystemCallFilter /
      # MemoryDenyWriteExecute: CPython + cffi + vendored-uv subprocess
      # traffic makes both brittle for near-zero gain here.
      NoNewPrivileges: "yes"
      PrivateTmp: "yes"
      ProtectSystem: "full"
      ProtectHome: "yes"
      ProtectClock: "yes"
      ProtectHostname: "yes"
      ProtectControlGroups: "yes"
      ProtectKernelTunables: "yes"
      ProtectKernelModules: "yes"
      ProtectKernelLogs: "yes"
      RestrictNamespaces: "yes"
      RestrictRealtime: "yes"
      RestrictSUIDSGID: "yes"
      LockPersonality: "yes"
      RemoveIPC: "yes"
      CapabilityBoundingSet: ""
      SystemCallArchitectures: native
      # AF_INET/AF_INET6 cover LAN clients, mDNS (zeroconf) and SSDP
      # discovery. Add AF_BLUETOOTH here if this host grows a bluetooth
      # adapter (then also allow the bluetoothd D-Bus path).
      RestrictAddressFamilies:
        - AF_UNIX
        - AF_INET
        - AF_INET6
    SYSTEMD_INSTALLS:
      WantedBy: multi-user.target

    ETC_FILES:
      # Seed, not live config: HA writes configuration.yaml, .storage/,
      # the recorder DB and its own log inside its config dir, so the
      # live tree belongs to the daemon under {{VAR}}. install-state.sh
      # copies this once; afterwards edit via HA's UI or in {{VAR}}.
      # Shape mirrors what HA generates on a fresh unseeded start.
      - name: configuration.yaml.seed
        mode: "0644"
        once: true
        content: |
          # Seeded by compfuzor/home-assistant.srv.pb; the live copy at
          # {{VAR}}/configuration.yaml is Home Assistant's from first boot.
          # Loads the default integration set (frontend on :8123, onboarding,
          # discovery, logger, recorder, ...).
          default_config:

          # UI-managed resources; HA reads and rewrites these files itself.
          automation: !include automations.yaml
          script: !include scripts.yaml
          scene: !include scenes.yaml

    BINS:
      - name: build.sh
        # Standard BINS_RUN idiom: runs at render time with network; pass
        # -e BINS_RUN_BYPASS=True to iterate without touching the venv.
        run: "{{ BINS_RUN_BYPASS is not deftruthy }}"
        content: |
          # venv bootstrap + Home Assistant install. Plain `python3 -m
          # venv` + pip: uv is a user-scoped mise shim here, unusable by
          # the daemon user; HA vendors its own uv inside the venv
          # (base requirement since 2025.7) for on-demand integration
          # requirements at runtime.
          #
          # /usr/bin/python3, deliberately not PATH python3: PATH may
          # carry the invoking user's mise shim, whose real interpreter
          # can live under /home (venv symlinks its base interpreter --
          # a home-resident base would be unreadable for the daemon).
          # The apt lane pins python3 for this fleet.
          /usr/bin/python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 14, 2) else 1)' || {
            echo "home-assistant {{HASS_VERSION}} needs python >= 3.14.2, got $(/usr/bin/python3 --version 2>&1)" >&2
            exit 1
          }
          if [ ! -x venv/bin/python ]; then
            /usr/bin/python3 -m venv venv
          fi
          # Ownership handoff: install-state.sh chowns the venv to
          # home-assistant (runtime requirement installs write it), so
          # rebuilds afterwards run pip as the daemon user. HOME is
          # pointed at the state dir so pip's cache lands somewhere
          # daemon-writable instead of the account's nonexistent home.
          # Probe the venv DIRECTORY owner, not venv/bin/python: that
          # file is a symlink to the (never user-writable) base
          # interpreter, so -w would always take the sudo branch.
          if [ "$(stat -c %U venv 2>/dev/null)" = "$(id -un)" ]; then
            pip_cmd() { venv/bin/python -m pip "$@"; }
          else
            pip_cmd() { sudo -u home-assistant env HOME="{{VAR}}" venv/bin/python -m pip "$@"; }
          fi
          pip_cmd install --upgrade pip
          pip_cmd install "homeassistant=={{HASS_VERSION}}"
      - name: install-state.sh
        # main install lane (after sysusers identity, before unit
        # enable/start): traversal, venv ownership handoff, config seed.
        run: false
        content: |
          # 1) DIR traversal: DIRMODE 0770 owned by the invoking user
          #    blocks the daemon's exec path through /srv to venv/bin/hass
          #    (apt-cacher-rs/kanata lesson). Open traversal only;
          #    venv/ and etc/ keep their own restrictive modes.
          chmod 0755 "{{DIR}}"

          # 2) Venv ownership: HA's bundled uv installs integration
          #    requirements into this venv at runtime, so the daemon owns
          #    it. Also heals root-owned files should someone have run
          #    `sudo bash build.sh` directly.
          if [ -d "{{DIR}}/venv" ]; then
            chown -R home-assistant:home-assistant "{{DIR}}/venv"
          fi

          # 3) Config seed, exactly once: create the state dir (mode left
          #    to StateDirectoryMode on later boots), copy the seed, and
          #    pre-create the !include files so HA's first boot cannot
          #    trip on a missing file before onboarding runs.
          if [ ! -e "{{VAR}}/configuration.yaml" ]; then
            install -d -o home-assistant -g home-assistant "{{VAR}}"
            install -o home-assistant -g home-assistant -m 0660 \
              "{{ETC}}/configuration.yaml.seed" "{{VAR}}/configuration.yaml"
            for res in automations.yaml scenes.yaml scripts.yaml; do
              printf '[]\n' > /tmp/hass-seed.$$
              install -o home-assistant -g home-assistant -m 0660 \
                /tmp/hass-seed.$$ "{{VAR}}/$res"
            done
            rm -f /tmp/hass-seed.$$
          fi

    README: |
      # Home Assistant (Core)

      Home Assistant Core in a Python venv, run as a hardened non-root
      systemd service -- the compfuzor-native install: no Supervisor, no
      add-on store, no container. The frontend and onboarding live on
      `:8123`; browse there after first install to create the owner
      account.

      ## Run / iterate

          # render + build venv (network; writes {{DIR}}/venv, runs pip)
          ansible-playbook -i 'localhost,' -c local {{NAME}}.srv.pb

          # iterate without side effects (no apt, no venv writes)
          ansible-playbook -i 'localhost,' -c local {{NAME}}.srv.pb \
            -e PKGS_BYPASS=True -e APT_BYPASS=True -e BINS_RUN_BYPASS=True \
            -e SYSTEMD_THUNK_BYPASS=True

      Requires python >= 3.14.2 (HA 2026.11 floor; enforced in build.sh)
      and passwordless sudo for the privileged install lane.

      ## Install (privileged, once)

          sudo bash {{DIR}}/bin/install.sh

      Lane order does the whole setup: sysusers identity (home-assistant
      system user) -> install-state.sh (DIR traversal, venv chown to the
      daemon, config seed into {{VAR}}) -> unit link + enable --now.

      ## Upgrade

          ansible-playbook -i 'localhost,' -c local {{NAME}}.srv.pb   # rebuild venv (pip as daemon)
          sudo bash {{DIR}}/bin/install.sh                             # re-chown + re-seed noops
          sudo systemctl restart home-assistant                        # pick up new code

      `HASS_VERSION` is a month-train pin (`2026.11.*`): rebuilds pick
      up current patches; moving trains is a deliberate edit. HA backs
      up before major upgrades itself; the recorder DB and .storage/
      under {{VAR}} are the state that matters.

      ## Locations

      | what          | where                                          |
      |---------------|------------------------------------------------|
      | deployment    | {{DIR}} ({{ETC}} exposure at /etc/opt/{{NAME}})|
      | venv          | {{DIR}}/venv (daemon-owned; HA uv writes it)   |
      | live config   | {{VAR}}/configuration.yaml (+ .storage/, db)   |
      | config seed   | {{ETC}}/configuration.yaml.seed (once: true)   |
      | build bins    | {{DIR}}/bin (build.sh / install.sh compositors)|
      | service       | home-assistant.service (system scope)          |
      | daemon user   | home-assistant (sysusers.d, nologin)           |
      | frontend      | http://<host>:8123/                            |

      ## Tuning / notes

      - **Live config edits**: through HA's UI, or directly in
        {{VAR}}/configuration.yaml + `systemctl restart home-assistant`.
        The ETC seed is inert after first install.
      - **Devices** (zwave/zigbee/serial sticks): plug in and use; the
        unit deliberately ships no PrivateDevices restriction. Tighten
        with DeviceAllow lists on hosts without serial integrations.
      - **Bluetooth**: needs AF_BLUETOOTH in RestrictAddressFamilies
        (unit) plus bluetoothd; add when a radio lands on this host.
      - **Runtime deps**: HA vendors uv and installs integration
        requirements into {{DIR}}/venv on demand -- the service needs
        network for first use of each integration.
      - **Recorder DB**: SQLite at {{VAR}}/home-assistant_v2.db by
        default; point `recorder:` at a real database in the live config
        if history outgrows it.
      - **Neighbors**: mqtt/zigbee2mqtt/etc. are separate services --
        deploy them as their own playbooks and point HA integrations at
        them; do not grow this deployment into a supervisor.
  tasks:
    - import_tasks: tasks/compfuzor.includes
