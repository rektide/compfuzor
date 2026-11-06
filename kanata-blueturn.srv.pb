---
- hosts: all
  vars:
    TYPE: kanata
    INSTANCE: blueturn
    KANATA_BIN: /usr/local/bin/kanata
    # Query/control endpoint is opt-in, and stays inside the namespace supplied
    # by 10-private-network.conf. Removing that drop-in deliberately exposes
    # the loopback endpoint to host-local clients (including control commands).
    KANATA_BLUETURN_STATUS_ENABLED: false
    KANATA_BLUETURN_STATUS_PORT: 16666
    # Both-pedal chord tuning (mapping deployed 2026-10-27): window in
    # ms within which both pedals must be down to count as a chord, and
    # how long the chord must be held to reset to pages instead of
    # cycling. Re-render + restart kanata-blueturn to apply changes.
    KANATA_BLUETURN_CHORD_TIMEOUT: 100
    KANATA_BLUETURN_RESET_HOLD: 700
    _KANATA_BLUETURN_STATUS_DROPINS:
      50-layer-status:
        target: kanata-blueturn.service
        SYSTEMD_SERVICES:
          comments: Optional layer queries inside the service's private network namespace.
          ExecStart:
            - ""
            - "{{ KANATA_BIN }} --cfg /etc/kanata/blueturn.kbd --port 127.0.0.1:{{ KANATA_BLUETURN_STATUS_PORT }}"
          # Reset the base unit's deny-all family list before allowing TCP.
          RestrictAddressFamilies:
            - ""
            - AF_UNIX AF_INET
          IPAddressAllow: localhost
    SYSTEMD_DROPINS: >-
      {{ {'10-private-network': {
        'target': 'kanata-blueturn.service',
        'SYSTEMD_SERVICES': {
          'comments': 'Namespace policy is separate from the unit and optional layer endpoint.',
          'PrivateNetwork': true
        }
      }} | combine(_KANATA_BLUETURN_STATUS_DROPINS if KANATA_BLUETURN_STATUS_ENABLED | bool else {}) }}
    # Second kanata instance owning ONLY the iRig BlueTurn BLE footpedal
    # ("iRig BlueTurn Keyboard", 0005:0214:0002, public IK address
    # 00:A0:50:14:19:28): kanata 1.9 has no per-device keymaps on Linux
    # (definputdevices/device-history is macOS-only), but
    # linux-dev-names-include scopes a whole instance -- so the pedal
    # gets this daemon and kanata.srv.pb (main) excludes it, keeping
    # pedal semantics off real keyboards. Mode 2 on the pedal (select:
    # hold RIGHT pedal while flipping power on): LEFT=pgup, RIGHT=pgdn,
    # both momentary -- single pedals stay ordinary page keys; both
    # pedals within the chord window cycle pages -> alt-hl -> win-hl ->
    # pages, holding the chord resets to pages. Deployed 2026-10-27,
    # replacing the old left-hold pedal-meta Play/Pause overlay
    # (deliberately removed, not lost).
    #
    # CAVEAT kernel 7.1.0-debplus: hid-core drops the pedal's 7-byte
    # keyboard reports (uhid short-report regression; "Event data for
    # report 0 was too short (8 vs 7)" in dmesg; fixed in 7.1.4+/7.2,
    # backport cfc0d283d931). This instance runs and grabs the device,
    # but no keys arrive until a kernel with the fix -- unless
    # blueturn-hidbpf.etc.pb is applied: its device_event eBPF pad
    # (7->8 trailing zero, auto-attached per uhid instance via
    # udev-hid-bpf) restores pre-7.0 semantics on affected kernels.
    # Full story: design/blueturn/kernel-uhid-shortreport.general.md
    #
    # Consumes the _kanata identity kanata.srv.pb declares (sysusers
    # fragment; User=/Group=/SupplementaryGroups here, no declaration of
    # its own) and the kanata.src.pb binary at /usr/local/bin/kanata --
    # no PKGS: nothing here reinstalls the Debian package. Same sandbox
    # shape as the main unit, ExecStart pointed at our staged config
    # (linked into /etc/kanata/, which the sandbox binds read-only).
    # SYSTEMD_ALIAS: false stays load-bearing: the -blueturn name would
    # otherwise alias to kanata.service and fight the canonical unit
    # main owns.
    ETC_PROP:
      mode: "0755"
    SYSTEMD_ALIAS: false
    SYSTEMD_UNITS:
      Description: Kanata remapper -- iRig BlueTurn pedal
      Documentation: https://github.com/jtroo/kanata
      Wants: modprobe@uinput.service
      After: modprobe@uinput.service
    SYSTEMD_SERVICES:
      Type: simple
      User: _kanata
      Group: _kanata
      SupplementaryGroups: input
      ExecStart: "{{ KANATA_BIN }} --cfg /etc/kanata/blueturn.kbd"
      # quoted so the unit carries an explicit Restart=no (a bare YAML
      # no is False, which the unit template drops); empty
      # CapabilityBoundingSet renders the packaged unit's line
      Restart: "no"
      CapabilityBoundingSet: ""
      DeviceAllow:
        - /dev/uinput rw
        - char-input
        - /dev/stdin
      DevicePolicy: strict
      PrivateDevices: true
      BindPaths: /dev/uinput
      BindReadOnlyPaths:
        - /dev/stdin
        - /dev/input/
        - /etc/kanata/
      InaccessiblePaths: /dev/shm
      LockPersonality: true
      NoNewPrivileges: true
      PrivateTmp: true
      # PrivateNetwork lives in the removable 10-private-network.conf drop-in.
      # Without the optional status drop-in, the family/IP filters below still
      # deny networking even when the namespace drop-in is absent.
      PrivateUsers: true
      ProtectHome: true
      ProtectHostname: true
      ProtectKernelTunables: true
      ProtectKernelModules: true
      ProtectKernelLogs: true
      ProtectSystem: strict
      ProtectControlGroups: true
      RestrictAddressFamilies:
        - AF_AX25
        - ~AF_AX25
      RestrictNamespaces: true
      SystemCallArchitectures: native
      SystemCallErrorNumber: EPERM
      SystemCallFilter:
        - "@system-service"
        - "~@privileged"
        - "~@resources"
      RemoveIPC: true
      IPAddressDeny: any
      RestrictSUIDSGID: true
      RestrictRealtime: true
      MemoryDenyWriteExecute: true
      UMask: "0077"
    SYSTEMD_INSTALLS:
      WantedBy: default.target
    LINKS:
      - src: "{{ETC}}/kanata.kbd"
        dest: /etc/kanata/blueturn.kbd
        scope: system
        policy: replace
    ETC_FILES:
      - name: kanata.kbd
        mode: "0644"
        # write-once under KANATA_CONFIG_PRESERVE (see kanata.srv.pb):
        # cutover rerenders refresh everything else while existing
        # config bytes skip write; default false keeps renders
        # authoritative
        once: "{{ KANATA_CONFIG_PRESERVE | default(false) | bool }}"
        content: |
          ;; kanata-blueturn keymap: three output layers cycled by a
          ;; both-pedal chord (deployed 2026-10-27). This replaces the
          ;; old left-hold pedal-meta Play/Pause overlay, deliberately.
          ;; Hardware mode 2: LEFT=pgup RIGHT=pgdn, both momentary.
          ;;   single pedal               Page Up / Page Down
          ;;   tap both (chord window)    pages -> alt-hl -> win-hl -> pages
          ;;   hold both (reset hold)     back to pages, no cycle on release
          ;; Regression fence: kanata/fixtures/blueturn-outputs.kbd +
          ;; blueturn-gesture.kbd mirror this mapping and their simulator
          ;; cases must stay green:
          ;;   node kanata/tools/simulate.ts \
          ;;     --config kanata/fixtures/blueturn-layers.kbd \
          ;;     --cases   kanata/fixtures/blueturn-layers.cases.json
          ;;   node kanata/tools/simulate.ts \
          ;;     --config kanata/fixtures/blueturn-outputs.kbd \
          ;;     --cases   kanata/fixtures/blueturn-outputs.cases.json
          (defcfg
            process-unmapped-keys yes
            ;; whole instance scoped to the pedal: exact-name match (no
            ;; regex); name from kanata's own "registering" log line. If
            ;; the pedal ever shows up under a different identity (e.g.
            ;; re-pairing before bonding -> "ADAPTER_95AB Keyboard"),
            ;; this include silently misses it.
            linux-dev-names-include (
              "iRig BlueTurn Keyboard"
            )
            ;; the pedal sleeps when idle: at boot (or after long idle)
            ;; zero matching devices exist -- keep running and let the
            ;; /dev/input watcher pick it up on reconnect
            linux-continue-if-no-devs-found yes
            ;; chord machinery: concurrent-tap-hold so the tap-hold in
            ;; @mode defers cleanly, min-idle so chord recognition does
            ;; not fight ordinary typing speed on the two pedal keys.
            concurrent-tap-hold yes
            chords-v2-min-idle 5
          )

          ;; physical inputs are ONLY pgup and pgdn; the Alt/Win
          ;; combinations below are outputs synthesized by kanata.
          (defsrc pgup pgdn)

          (deflayer pages pgup pgdn)
          (deflayer alt-hl A-h A-l)
          (deflayer win-hl M-h M-l)

          ;; both pedals inside the chord window: tap cycles the three
          ;; layers (switch on base-layer reads the persisted default,
          ;; not a transiently held one); holding past the reset timeout
          ;; lands on pages without cycling again on release.
          (defalias
            cycle (switch
              ((base-layer pages)) (layer-switch alt-hl) break
              ((base-layer alt-hl)) (layer-switch win-hl) break
              () (layer-switch pages) break
            )
            mode (tap-hold {{ KANATA_BLUETURN_RESET_HOLD }} {{ KANATA_BLUETURN_RESET_HOLD }} @cycle (layer-switch pages))
          )

          (defchordsv2
            (pgup pgdn) @mode {{ KANATA_BLUETURN_CHORD_TIMEOUT }} all-released ()
          )

      # Device-policy roster stanza for main's kanata/devcfg namespace
      # (operator ruling 2026-10-27, frame v2). ONE-STANZA ROSTER: this
      # file is THE roster -- main's shared exclusion list, extended by
      # each device-owning playbook's deployment (the iRig BlueTurn pedal
      # by this instance; the Surface Dial stack's raw virtual keyboard
      # and normalized output device by the kanata-dial deployment,
      # 2026-10-27; the inbpfut qualification fixtures' uhid devices by
      # an anchored regex, 2026-11-06). Add or remove excluded devices by
      # editing it here,
      # never by registering a second devcfg stanza (kanata's
      # duplicate-defcfg check fails validation and rolls the registration
      # back; that collision is the designed conflict signal). Disabling or
      # removing the stanza drops main's exclusion of EVERY listed device
      # at the next assembly, so this instance and main would contend for
      # the pedal and the dial devices again (dual capture) -- a
      # deliberate act only. Contribution material alone: registering it
      # does not touch this instance's own unit, config, or drop-ins, and
      # does not restart anything.
      - name: 10-device-roster.devcfg.kbd
        mode: "0644"
        content: |
          ;; main's shared device roster, maintained through the
          ;; kanata-blueturn installer: every device main must exclude,
          ;; each entry added by the device-owning playbook's deployment --
          ;; the iRig BlueTurn pedal (this instance), the Surface Dial
          ;; stack's raw virtual keyboard plus normalized output device
          ;; (kanata-dial deployment, 2026-10-27), and the inbpfut
          ;; qualification fixtures (2026-11-06, regex below). ONE-STANZA
          ;; ROSTER: edit this list for every device main must exclude --
          ;; a second devcfg stanza setting linux-dev-names-exclude fails
          ;; kanata's duplicate-defcfg check and rolls back.
          ;; "^dialbpf-" is a regex, unlike the exact names in the list:
          ;; the inbpfut qualification fixtures (~/src/inbpfut) create
          ;; uhid devices named dialbpf-controller-qualification and
          ;; dialbpf-mapper-qualification, each exposing " Keyboard" and
          ;; " System Multi Axis" nodes, churning once per qualification
          ;; run. Main's /dev/input watcher tried to register the fixture
          ;; Keyboard node on every churn and stalled typing (2026-11-06);
          ;; the anchored pattern excludes the whole family, future
          ;; inbpfut modes included.
          linux-dev-names-exclude (
            "iRig BlueTurn Keyboard"
            "Surface Dial Virtual Keyboard/Mouse"
            "kanata-surface-dial"
            "^dialbpf-"
          )
    BINS:
      # registers the roster stanza into a main receiver's kanata/devcfg
      # namespace. CONFIG validates (include fence + kanata --check) before
      # publication, so a receiver seeded with the v1 frame (no defcfg
      # sentinel) fails loudly and rolls back instead of degrading.
      - name: install-kanata.sh
        compose: false
        basedir: false
        run: false
        content: |
          set -eu
          HOST=${1:?usage: install-kanata.sh HOST_DEPLOYMENT_DIR}
          exec "$HOST/bin/config-remote.mjs" put kanata/devcfg {{ (ETC ~ '/10-device-roster.devcfg.kbd') | quote }}
  tasks:
    - import_tasks: tasks/compfuzor.includes
