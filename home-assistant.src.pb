---
- hosts: all
  vars:
    TYPE: home-assistant
    REPO: https://github.com/home-assistant/core
    # Anchor the deployment workspace on dev (trunk), explicitly: the
    # runner's default branch resolution prefers main, then master, from
    # the remote's refs -- home-assistant has no main, and its master is
    # the RELEASE branch (2026.11.x), which would silently pin deploys
    # to the release line against the trunk-riding decision.
    GIT_VERSION: dev

    # Home Assistant Core, source lane: the archive-backed checkout at
    # {{REPO_DIR}} (DIR/repo -> ~/archive/home-assistant/core, jj
    # workspace via the repo-jj-archive runner) is the deployed
    # source. Trunk-riding by decision (2026-11-12): the deployed
    # version is wherever the donor checkout sits -- refresh the donor
    # deliberately (git -C ~/archive/home-assistant/core pull), then
    # rebuild + reinstall + restart. No tag parking, no PyPI pin.
    # The Supervisor/Container installs are not used: compfuzor already
    # owns this host's package/config management, so there is no
    # add-on story here -- integrations configure in HA itself and
    # sibling services (mqtt, zigbee2mqtt, ...) are their own
    # playbooks.

    # Fixed across lanes and instances (deliberately NOT {{VAR}}, which
    # is NAME-derived and would orphan state on a lane/instance
    # change): the unit's StateDirectory=home-assistant and every
    # state-path below resolve here.
    HASS_STATE: "{{VARS_DIR}}/home-assistant"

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
    # (identity lane) runs before any install step or unit start. The
    # account name is lane-independent (home-assistant, not
    # home-assistant-git); on this host the existing uid 984 from the
    # retired .srv.pb deployment carries over untouched (sysusers never
    # touches an existing name).
    SYSTEMD_SYSUSER: True

    # Canonical unit name home-assistant.service (the HAOS name), not
    # the deployment name home-assistant-git -- the kanata pattern:
    # unit name stays what users expect, DIR/state keep the -git
    # instance suffix. No alias is derived (the unit name does not end
    # in -git).
    SYSTEMD_SERVICE: home-assistant
    SYSTEMD_UNITS:
      Description: Home Assistant (Core, source) -- home automation hub
      Documentation: https://www.home-assistant.io/docs/
      Wants: network-online.target
      After: network-online.target
    SYSTEMD_SERVICES:
      Type: simple
      User: home-assistant
      Group: home-assistant
      ExecStart: "{{DIR}}/venv/bin/hass --config {{HASS_STATE}}"
      Restart: on-failure
      RestartSec: "5"
      # HA's live config/state tree: systemd creates + chowns
      # /var/lib/home-assistant to the daemon on start. Deliberately
      # NOT declared as VAR_DIRS -- that would fight systemd's chown
      # (apt-cacher-rs lesson).
      StateDirectory: home-assistant
      StateDirectoryMode: "0750"
      # Hardening. The source checkout (REPO_DIR -> ~/archive) lives
      # under /home: ProtectHome=yes plus DAC on the operator home
      # make an editable install unreadable for the daemon, so the
      # build installs NON-editable (pip install REPO_DIR) -- the venv
      # is self-contained and the daemon never touches the archive.
      # That is the RUST_COPY lesson (apt-cacher-rs) in python: the
      # artifact leaves the tree. ProtectSystem full (not strict)
      # keeps /usr,/boot,/etc guarded while ReadWritePaths opens
      # exactly the venv: HA vendors uv and pip-installs integration
      # requirements into its own venv at runtime. No PrivateDevices
      # by default: serial/USB sticks (zwave, zigbee, meters over
      # /dev/tty*) are first-class HA inputs; restrict per-site if the
      # host has none. No SystemCallFilter / MemoryDenyWriteExecute:
      # CPython + cffi + vendored-uv subprocess traffic makes both
      # brittle for near-zero gain here.
      ReadWritePaths:
        - "{{DIR}}/venv"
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
      # live tree belongs to the daemon under {{HASS_STATE}}.
      # install-state.sh copies this once; afterwards edit via HA's UI
      # or in {{HASS_STATE}}. Shape mirrors what HA generates on a
      # fresh unseeded start.
      - name: configuration.yaml.seed
        mode: "0644"
        once: true
        content: |
          # Seeded by compfuzor/home-assistant.src.pb; the live copy at
          # {{HASS_STATE}}/configuration.yaml is Home Assistant's from
          # first boot. Loads the default integration set (frontend on
          # :8123, onboarding, discovery, logger, recorder, ...).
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
          # venv bootstrap + Home Assistant install FROM THE CHECKOUT.
          # requirements.txt (the base runtime pin set for the deployed
          # commit) first, then the package itself, non-editable: the
          # archive checkout lives under the operator home, unreadable
          # for the daemon under the unit's ProtectHome=yes -- so the
          # venv gets a real copy and is self-contained at runtime.
          # Integration-level requirements are NOT installed here: HA
          # vendors uv (base requirement) and installs them into this
          # same venv on demand at runtime.
          #
          # /usr/bin/python3, deliberately not PATH python3: PATH may
          # carry the invoking user's mise shim, whose real interpreter
          # can live under /home (venv symlinks its base interpreter --
          # a home-resident base would be unreadable for the daemon).
          # The apt lane pins python3 for this fleet. Trunk bumps the
          # floor occasionally; the check keeps that failure loud here
          # instead of deep in a build.
          /usr/bin/python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 14, 2) else 1)' || {
            echo "home-assistant @ {{REPO_DIR}} needs python >= 3.14.2, got $(/usr/bin/python3 --version 2>&1)" >&2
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
            pip_cmd() { sudo -u home-assistant env HOME="{{HASS_STATE}}" venv/bin/python -m pip "$@"; }
          fi
          pip_cmd install --upgrade pip
          pip_cmd install -r "{{REPO_DIR}}/requirements.txt"
          pip_cmd install "{{REPO_DIR}}"
      - name: install-state.sh
        # main install lane (after sysusers identity, before unit
        # enable/start): traversal, venv ownership handoff, config seed.
        run: false
        content: |
          # 1) DIR traversal: DIRMODE 0770 owned by the invoking user
          #    blocks the daemon's exec path through /usr/local/src to
          #    venv/bin/hass (apt-cacher-rs/kanata lesson). Open
          #    traversal only; venv/ and etc/ keep their own modes.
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
          if [ ! -e "{{HASS_STATE}}/configuration.yaml" ]; then
            install -d -o home-assistant -g home-assistant "{{HASS_STATE}}"
            install -o home-assistant -g home-assistant -m 0660 \
              "{{ETC}}/configuration.yaml.seed" "{{HASS_STATE}}/configuration.yaml"
            for res in automations.yaml scenes.yaml scripts.yaml; do
              printf '[]\n' > /tmp/hass-seed.$$
              install -o home-assistant -g home-assistant -m 0660 \
                /tmp/hass-seed.$$ "{{HASS_STATE}}/$res"
            done
            rm -f /tmp/hass-seed.$$
          fi

    README: |
      # Home Assistant (Core, source)

      Home Assistant Core built from the source checkout
      ({{REPO_DIR}}, archive-backed jj workspace of
      ~/archive/home-assistant/core) and run as a hardened non-root
      systemd service -- the compfuzor-native install: no Supervisor,
      no add-on store, no container. The frontend and onboarding live
      on `:8123`; browse there after first install to create the
      owner account. Replaces the retired PyPI-venv .srv.pb lane
      (2026-11-12); the home-assistant daemon uid carries over.

      ## Run / iterate

          # render + sync checkout + build venv (network; runs pip)
          ansible-playbook -i 'localhost,' -c local {{NAME}}.src.pb

          # iterate without side effects (no apt, no repo sync, no venv writes)
          ansible-playbook -i 'localhost,' -c local {{NAME}}.src.pb \
            -e PKGS_BYPASS=True -e APT_BYPASS=True -e BINS_RUN_BYPASS=True \
            -e SYSTEMD_THUNK_BYPASS=True

      Requires python >= 3.14.2 (trunk floor; enforced in build.sh)
      and passwordless sudo for the privileged install lane.

      ## Install (privileged, once)

          sudo bash {{DIR}}/bin/install.sh

      Lane order does the whole setup: sysusers identity (home-assistant
      system user) -> install-state.sh (DIR traversal, venv chown to the
      daemon, config seed into {{HASS_STATE}}) -> unit link + enable
      --now.

      ## Upgrades (trunk-riding, by decision 2026-11-12)

          git -C ~/archive/home-assistant/core pull    # move the donor deliberately
          ansible-playbook -i 'localhost,' -c local {{NAME}}.src.pb
          sudo bash {{DIR}}/bin/install.sh
          sudo systemctl restart home-assistant

      The deployed version is wherever the donor checkout sits -- dev
      builds report e.g. `2026.12.0.dev0` from homeassistant/const.py.
      The repo lane re-syncs the deployment workspace from the donor
      each render; nothing deploys unrefreshed code silently. For a
      calmer night, park the donor on a release tag (git checkout
      2026.11.1) before rebuilding -- the lane does not care.

      ## Locations

      | what          | where                                          |
      |---------------|------------------------------------------------|
      | deployment    | {{DIR}} ({{ETC}} exposure at /etc/opt/{{NAME}})|
      | source        | {{REPO_DIR}} -> ~/archive/home-assistant/core  |
      | venv          | {{DIR}}/venv (daemon-owned; HA uv writes it)   |
      | live config   | {{HASS_STATE}}/configuration.yaml (+ .storage) |
      | config seed   | {{ETC}}/configuration.yaml.seed (once: true)   |
      | build bins    | {{DIR}}/bin (build.sh / install.sh compositors)|
      | service       | home-assistant.service (system scope)          |
      | daemon user   | home-assistant (sysusers.d, nologin)           |
      | frontend      | http://<host>:8123/                            |

      ## Tuning / notes

      - **Live config edits**: through HA's UI, or directly in
        {{HASS_STATE}}/configuration.yaml + `systemctl restart
        home-assistant`. The ETC seed is inert after first install.
      - **Devices** (zwave/zigbee/serial sticks): plug in and use; the
        unit deliberately ships no PrivateDevices restriction. Tighten
        with DeviceAllow lists on hosts without serial integrations.
      - **Bluetooth**: needs AF_BLUETOOTH in RestrictAddressFamilies
        (unit) plus bluetoothd; add when a radio lands on this host.
      - **Runtime deps**: HA vendors uv and installs integration
        requirements into {{DIR}}/venv on demand -- the service needs
        network for first use of each integration.
      - **Patches**: local vendor patches ride the checkout (the
        archive workspace is a jj/git worktree); the PR_PATCHES
        subsystem is available if that becomes a maintained set.
      - **Recorder DB**: SQLite at {{HASS_STATE}}/home-assistant_v2.db
        by default; point `recorder:` at a real database in the live
        config if history outgrows it.
      - **Neighbors**: mqtt/zigbee2mqtt/etc. are separate services --
        deploy them as their own playbooks and point HA integrations at
        them; do not grow this deployment into a supervisor.
  tasks:
    - import_tasks: tasks/compfuzor.includes
