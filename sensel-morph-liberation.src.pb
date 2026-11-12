---
# sensel-morph-liberation -- CreativeInquiry/Sensel-Morph-Liberation
# (Golan Levin / STUDIO for Creative Inquiry, July 2026): the first complete
# open implementation of the Sensel Morph's raw pressure-data pipeline,
# replacing the abandoned closed-binary Sensel SDK. Capture, decode,
# calibrate, and broadcast pressure/label/contact/accelerometer data over
# OSC and WebSockets; drive the 24-LED strip; no SDK dependencies.
#
# The checkout carries Processing GUI apps (run from the Processing IDE,
# not installed here) plus the python/ package this deployment installs:
# its pyproject.toml lives in python/, not the repo root, so the default
# PYTHON build lane would find nothing to install. PYTHON_BUILD_COMMAND
# anchors the venv at DIR/.venv (the PYTHON_CONSOLE_SCRIPTS convention, so
# layout stays deterministic whether the checkout is cloned into DIR or
# symlinked from ~/archive) and editable-installs python/ into it.
#
# Device access: the Morph enumerates as USB CDC ACM (VID:PID 2c2f:0003,
# /dev/ttyACM*). 71-sensel-morph.rules (standard UDEV_RULES subsystem)
# gives it dialout + uaccess and two stable names: /dev/sensel-morph (what
# the wrappers target) and cu.usbmodem<serial> (what upstream's
# find_device() globs -- the macOS-style path, which
# sensel_morph_capture_session, having no --device flag, depends on).
# The other tools take --device, and their wrappers prepend
# /dev/sensel-morph when the caller hasn't chosen a device.
#
# Deploy after render: `sudo bin/install.sh` (pkgs + udev rule link), then
# `sudo bin/apply-udev.sh` (reload rules + retrigger tty); `bin/install-user.sh`
# links the user units.
#
# Units: sensel-morph-osc / sensel-morph-ws (user scope, link-only -- the
# bridges are started deliberately, surface-dial precedent). They Conflict=
# each other: the Morph is a single exclusive CDC serial port, so only one
# bridge may hold /dev/sensel-morph at a time. SENSEL_HOST reaches them
# through SYSTEMD_SERVICES_DEFAULT's EnvironmentFile=-{{DIR}}/env (declared
# ENV), which the wrappers translate to --host.
- hosts: all
  vars:
    TYPE: sensel-morph-liberation
    REPO: https://github.com/CreativeInquiry/Sensel-Morph-Liberation
    PYTHON: True
    PYTHON_BUILD_COMMAND: |
      # pyproject is in python/, not the checkout root; venv lives at
      # DIR/.venv so the global wrappers' paths hold across render layouts.
      [ -d "${DIR}/.venv" ] || uv venv "${DIR}/.venv"
      uv pip install --python "${DIR}/.venv/bin/python" -e "${PWD}/python"
    MISE_VERSIONS:
      uv: latest
      # Pin below 3.15: hidapi/numpy/Pillow ship cp314 manylinux wheels;
      # a future default-python could outpace them.
      python: "3.14"
    PKGS:
      # pyusb (declared dep) dlopens libusb-1.0 at runtime; the tools
      # themselves talk pyserial over CDC ACM. Everything else wheels.
      - libusb-1.0-0
    UDEV_RULES:
      # 71- not 99-: the uaccess builtin consuming TAG+="uaccess" runs from
      # 73-seat-late.rules (kfreestyle2d note). Matches only sysfs attrs on
      # the tty's USB ancestry, so no earlier ordering needs.
      - name: 71-sensel-morph.rules
        content: |
          # Sensel Morph (2c2f:0003) CDC ACM callout: dialout + uaccess for
          # the seated user, plus stable names -- the kernel ttyACM0 node
          # shifts with plug order. /dev/sensel-morph is the name the
          # wrappers target; cu.usbmodem<serial> feeds upstream's
          # find_device() glob (macOS-style path), which
          # sensel_morph_capture_session -- no --device flag -- depends on.
          KERNEL=="ttyACM[0-9]*", SUBSYSTEM=="tty", SUBSYSTEMS=="usb", ATTRS{idVendor}=="2c2f", ATTRS{idProduct}=="0003", MODE="0660", GROUP="dialout", TAG+="uaccess", SYMLINK+="sensel-morph cu.usbmodem%s{serial}", TAG+="systemd", ENV{SYSTEMD_ALIAS}="/dev/sensel-morph"
    UDEV_TRIGGERS:
      - subsystem: tty
        action: add
    # Mutable per-device data: /var/lib/{{NAME}}/calibrations holds
    # calibration_<serial>.json files (sole producer: the Processing
    # calibrator). SENSEL_CALIBRATION points the bridge wrappers at the
    # directory; upstream's loader picks by connected serial and fails loud
    # on mismatch, so multiple Morphs can share it.
    VAR_DIR: True
    VAR_DIRS:
      - calibrations
    # User-scope units, link-only (SYSTEMD_ENABLE: False on both roots):
    # a bridge starts only by explicit operator action -- `systemctl --user
    # start` or a deliberate `enable --now` -- never as an install side
    # effect. The pair Conflict= each other: the Morph is one exclusive CDC
    # serial port, so only one bridge may hold /dev/sensel-morph at a time.
    # SENSEL_HOST reaches both via SYSTEMD_SERVICES_DEFAULT's
    # EnvironmentFile=-{{DIR}}/env (the ENV declared below).
    # Designated-bridge lifecycle: the udev rule aliases the device unit as
    # dev-sensel-morph.device (stable across kernel-node renames on replug),
    # each bridge BindsTo it (unplug STOPS the daemon -- a stuck holder of a
    # dead ttyACM* fd is exactly what silent survivors look like), and each
    # bridge has a link-only .path unit that starts it when /dev/sensel-morph
    # appears. Designation = which .path unit you enable (enable at most one;
    # the path units Conflict so double-enablement cannot fight at runtime).
    SYSTEMD_SCOPE: user
    SYSTEMD_INSTALL: user
    SYSTEMD_USERMODE: True
    SYSTEMD_ROOTS: [senselOscService, senselWsService, senselOscPath, senselWsPath]
    senselOscService:
      SYSTEMD_SERVICE: sensel-morph-osc
      SYSTEMD_ENABLE: False
      SYSTEMD_UNITS:
        Description: Sensel Morph OSC bridge (pressure and contacts to UDP 1560)
        Documentation: https://github.com/CreativeInquiry/Sensel-Morph-Liberation
        ConditionPathExists: /dev/sensel-morph
        BindsTo: dev-sensel\x2dmorph.device
        After: dev-sensel\x2dmorph.device
        Conflicts: sensel-morph-ws.service
      SYSTEMD_SERVICES:
        ExecStart: "{{GLOBAL_BINS_DIR}}/sensel_morph_osc --pressure --contacts"
        Restart: on-failure
        RestartSec: 3
      SYSTEMD_INSTALLS:
        WantedBy: default.target
    senselWsService:
      SYSTEMD_SERVICE: sensel-morph-ws
      SYSTEMD_ENABLE: False
      SYSTEMD_UNITS:
        Description: Sensel Morph WebSocket bridge (pressure raster, TCP 1561)
        Documentation: https://github.com/CreativeInquiry/Sensel-Morph-Liberation
        ConditionPathExists: /dev/sensel-morph
        BindsTo: dev-sensel\x2dmorph.device
        After: dev-sensel\x2dmorph.device
        Conflicts: sensel-morph-osc.service
      SYSTEMD_SERVICES:
        ExecStart: "{{GLOBAL_BINS_DIR}}/sensel_morph_ws --pressure"
        Restart: on-failure
        RestartSec: 3
      SYSTEMD_INSTALLS:
        WantedBy: default.target
    # Plug-activation (kfreestyle2d path-unit precedent; covers both plug and
    # login-with-pad-attached, which udev SYSTEMD_USER_WANTS misses). Link-only:
    # enabling one designates that bridge.
    senselOscPath:
      SYSTEMD_PATH: sensel-morph-osc
      SYSTEMD_ENABLE: False
      SYSTEMD_UNITS:
        Description: Start the Sensel Morph OSC bridge when the pad appears
        Conflicts: sensel-morph-ws.path
      SYSTEMD_PATHS:
        PathExists: /dev/sensel-morph
      SYSTEMD_INSTALLS:
        WantedBy: paths.target
    senselWsPath:
      SYSTEMD_PATH: sensel-morph-ws
      SYSTEMD_ENABLE: False
      SYSTEMD_UNITS:
        Description: Start the Sensel Morph WebSocket bridge when the pad appears
        Conflicts: sensel-morph-osc.path
      SYSTEMD_PATHS:
        PathExists: /dev/sensel-morph
      SYSTEMD_INSTALLS:
        WantedBy: paths.target
    # SENSEL_HOST feeds --host wherever the tools take it: the OSC
    # destination (sensel_morph_osc) and the WebSocket bind (sensel_morph_ws).
    # The wrappers only apply it when no explicit --host was passed, so a
    # per-invocation flag (or a caller-exported SENSEL_HOST, which envdefault
    # never overrides) still wins.
    ENV:
      SENSEL_HOST: 127.0.0.1
      # Bridge wrappers prepend --calibration "$SENSEL_CALIBRATION" when the
      # directory exists and holds a calibration_*.json; explicit
      # --calibration still wins, and an empty dir means uncalibrated.
      SENSEL_CALIBRATION: "{{VARS_DIR}}/{{NAME}}/calibrations"
    BINS:
      # Global wrappers around the venv console scripts. The device-reading
      # ones carry the Linux --device shim; sensel_decode_pressure works on
      # captured files and passes straight through.
      - name: sensel_morph_osc
        global: True
        content: |
          # Live USB reader + OSC broadcaster (default 127.0.0.1:1560).
          # Shim: upstream find_device() globs only macOS /dev/cu.usbmodem*;
          # default --device to the udev symlink unless the caller chose a
          # device. SENSEL_HOST ({{DIR}}/env) defaults --host the same way.
          # Prepended, so explicit flags in "$@" still win.
          DEV=/dev/sensel-morph
          HOST="${SENSEL_HOST:-}"
          CAL="${SENSEL_CALIBRATION:-}"
          for a in "$@"; do
            case "$a" in
              --device|--device=*) DEV= ;;
              --host|--host=*) HOST= ;;
              --calibration|--calibration=*) CAL= ;;
            esac
          done
          [ -n "$DEV" ] && [ ! -e "$DEV" ] && DEV=
          if [ -n "$CAL" ] && [ -d "$CAL" ]; then
            _has_cal=0
            for _f in "$CAL"/calibration_*.json; do _has_cal=1; break; done
            [ "$_has_cal" = 0 ] && CAL=
          else
            CAL=
          fi
          if [ -n "$CAL" ]; then set -- --calibration "$CAL" "$@"; fi
          if [ -n "$HOST" ]; then set -- --host "$HOST" "$@"; fi
          if [ -n "$DEV" ]; then set -- --device "$DEV" "$@"; fi
          exec "$DIR/.venv/bin/sensel_morph_osc" "$@"
      - name: sensel_morph_ws
        global: True
        content: |
          # Live USB reader + WebSocket broadcaster (default 127.0.0.1:1561)
          # for the p5.js receivers. Same --device shim as sensel_morph_osc;
          # SENSEL_HOST ({{DIR}}/env) defaults the --host bind address unless
          # the caller chose one.
          DEV=/dev/sensel-morph
          HOST="${SENSEL_HOST:-}"
          CAL="${SENSEL_CALIBRATION:-}"
          for a in "$@"; do
            case "$a" in
              --device|--device=*) DEV= ;;
              --host|--host=*) HOST= ;;
              --calibration|--calibration=*) CAL= ;;
            esac
          done
          [ -n "$DEV" ] && [ ! -e "$DEV" ] && DEV=
          if [ -n "$CAL" ] && [ -d "$CAL" ]; then
            _has_cal=0
            for _f in "$CAL"/calibration_*.json; do _has_cal=1; break; done
            [ "$_has_cal" = 0 ] && CAL=
          else
            CAL=
          fi
          if [ -n "$CAL" ]; then set -- --calibration "$CAL" "$@"; fi
          if [ -n "$HOST" ]; then set -- --host "$HOST" "$@"; fi
          if [ -n "$DEV" ]; then set -- --device "$DEV" "$@"; fi
          exec "$DIR/.venv/bin/sensel_morph_ws" "$@"
      - name: sensel_morph_led
        global: True
        content: |
          # 24-white-LED strip control: `info` probe, or pressure-reactive
          # `mode glow|pulse|kitt|twinkle|columns|meter` until Ctrl-C. Same
          # --device shim (prepended options stay legal before the subcommand).
          DEV=/dev/sensel-morph
          for a in "$@"; do case "$a" in --device|--device=*) DEV= ;; esac; done
          [ -n "$DEV" ] && [ ! -e "$DEV" ] && DEV=
          [ -n "$DEV" ] && exec "$DIR/.venv/bin/sensel_morph_led" --device "$DEV" "$@"
          exec "$DIR/.venv/bin/sensel_morph_led" "$@"
      - name: sensel_morph_capture
        global: True
        content: |
          # One-shot low-level capture/probe: sensel_morph_capture LABEL
          # [--duration 8 --out-dir captures]. Same --device shim.
          DEV=/dev/sensel-morph
          for a in "$@"; do case "$a" in --device|--device=*) DEV= ;; esac; done
          [ -n "$DEV" ] && [ ! -e "$DEV" ] && DEV=
          [ -n "$DEV" ] && exec "$DIR/.venv/bin/sensel_morph_capture" --device "$DEV" "$@"
          exec "$DIR/.venv/bin/sensel_morph_capture" "$@"
      - name: sensel_morph_capture_session
        global: True
        content: |
          # stdin-driven recorder; JSONL commands like
          # {"label":"full","duration":10,"out_dir":"captures"} then quit.
          # No --device shim: upstream takes no --device flag here; it finds
          # the Morph via its own cu.usbmodem* glob, served by the udev
          # alias in 71-sensel-morph.rules.
          exec "$DIR/.venv/bin/sensel_morph_capture_session" "$@"
      - name: sensel_decode_pressure
        global: True
        content: |
          # Offline: decode/inspect captured pressure payloads (no device).
          exec "$DIR/.venv/bin/sensel_decode_pressure" "$@"
      # node module marker for bin/ (apt-srctools comment): without it every
      # sensel-watch.ts run pays a MODULE_TYPELESS_PACKAGE_JSON warning and a
      # re-parse; with it the ESM imports resolve cleanly. Not a command.
      - name: package.json
        raw: True
        mode: "0644"
      # Dependency-free TS bridge dumper (node --strip-types, parseArgs):
      # `osc` binds a UDP OSC receiver (bundles, i/f/s/b/h typetags, blob
      # summaries), `ws` is a WebSocket client (JSON text plus decoded SMPR
      # raster headers). --host/--port/--filter/--limit. Raw bin from
      # files/sensel-morph-liberation/ (apt-srctools precedent).
      - name: sensel-watch.ts
        raw: True
        global: True
      # Launcher for the checkout's Processing sketches (processing-java if
      # installed, else the IDE binary, else install pointers) and the p5.js
      # browser receiver. Not a URL service: the sketches are GUI apps; the
      # only url-able view is p5js/ over the WS bridge.
      - name: sensel-processing.sh
        global: True
        content: |
          PROC="$DIR/repo/processing"
          P5="$DIR/repo/p5js"
          LIST="apps: osc (sensel_morph_osc_transmitter), receiver
          (sensel_morph_osc_receiver), syphon
          (sensel_morph_syphon_osc_transmitter, Processing 4.3 only), ws
          (sensel_morph_websocket_transmitter), viewer
          (sensel_morph_capture_viewer, offline recordings), calibrator
          (sensel_morph_osc_calibrator). Also: p5 [v1|v2] opens the p5.js
          browser receiver."
          pick() {
            case "$1" in
              osc|osc_transmitter|sensel_morph_osc_transmitter) echo sensel_morph_osc_transmitter ;;
              receiver|osc_receiver|sensel_morph_osc_receiver) echo sensel_morph_osc_receiver ;;
              syphon|sensel_morph_syphon_osc_transmitter) echo sensel_morph_syphon_osc_transmitter ;;
              ws|websocket_transmitter|sensel_morph_websocket_transmitter) echo sensel_morph_websocket_transmitter ;;
              viewer|capture_viewer|sensel_morph_capture_viewer) echo sensel_morph_capture_viewer ;;
              calibrator|cal|sensel_morph_osc_calibrator) echo sensel_morph_osc_calibrator ;;
            esac
          }
          if [ "${1:-}" = p5 ]; then
            ver="${2:-v1}"
            case "$ver" in v1|v2) ;; *) echo "p5: expected v1 or v2" >&2; exit 1 ;; esac
            systemctl --user is-active --quiet sensel-morph-ws || echo "hint: the receiver needs the WS bridge: systemctl --user start sensel-morph-ws" >&2
            exec xdg-open "$P5/sensel_morph_ws_receiver_p5$ver/index.html"
          fi
          app="$(pick "${1:-}")"
          if [ -z "$app" ] || [ ! -d "$PROC/$app" ]; then
            echo "$LIST" >&2
            exit 1
          fi
          case "$app" in
            *_calibrator)
              echo "hint: the calibrator listens on UDP 1560; feed it: sensel_morph_osc --pressure --pressure-res high --pressure-type uint16" >&2 ;;
            *_osc_receiver|*_capture_viewer)
              ;;
            *)
              echo "hint: this sketch opens the Morph itself; stop the units first: systemctl --user stop sensel-morph-osc sensel-morph-ws" >&2 ;;
          esac
          if command -v processing-java >/dev/null 2>&1; then
            exec processing-java --sketch="$PROC/$app" --run
          elif command -v processing >/dev/null 2>&1; then
            exec processing "$PROC/$app"
          fi
          echo "Processing is not installed. Install 4.5.5 from https://processing.org/download (Syphon app: 4.3), then re-run; processing-java or the IDE both work." >&2
          exit 1
    README: |
      # Sensel Morph Liberation

      Open (SDK-free) implementation of the Sensel Morph's raw pressure-data
      pipeline, from https://github.com/CreativeInquiry/Sensel-Morph-Liberation
      (Golan Levin, July 2026). The python/ tools are editable-installed into
      {{DIR}}/.venv; the commands below are global wrappers in /usr/local/bin.
      The checkout's processing/ GUI apps (OSC/WS/Syphon transmitters, capture
      viewer, calibrator; Processing 4.5.5) run from the Processing IDE and
      are not installed here. docs/communications_protocol.md documents the
      USB protocol; docs/narrative.md the closed-SDK history.

      ## Device

      The Morph enumerates as USB CDC ACM (VID:PID 2c2f:0003) at /dev/ttyACM*.
      The rendered 71-sensel-morph.rules (dialout + uaccess for the seated
      user) creates two stable names: /dev/sensel-morph (used by the command
      wrappers' --device default) and /dev/cu.usbmodem<serial> (upstream's
      find_device() glob — sensel_morph_capture_session, which takes no
      --device flag, resolves through it):

          sudo bash {{DIR}}/bin/install.sh       # pkgs + udev rule link
          sudo bash {{DIR}}/bin/apply-udev.sh    # reload rules + retrigger tty
          ls -l /dev/sensel-morph

      Upstream's find_device() globs only macOS's /dev/cu.usbmodem*, so the
      wrappers of --device-taking tools prepend --device /dev/sensel-morph
      unless you pass your own (later flag wins) or the symlink is absent;
      sensel_morph_capture_session takes no --device and reaches the Morph
      through the cu.usbmodem alias above.

      ## Host

      SENSEL_HOST ({{DIR}}/env, default 127.0.0.1) defaults --host for both
      the OSC destination (sensel_morph_osc) and the WebSocket bind
      (sensel_morph_ws); an explicit --host flag still wins. Expose the WS
      bridge to LAN p5.js clients without editing the deployment:

          SENSEL_HOST=0.0.0.0 sensel_morph_ws --pressure

      The persistent default is the playbook's ENV declaration (re-render
      regenerates {{DIR}}/env), or a one-off render with
      `-e SENSEL_HOST=0.0.0.0`.

      ## Units

      Two link-only user units; install never enables them -- enabling a
      bridge is a deliberate choice, and they Conflict= each other because
      the Morph is a single exclusive serial port:

          bash {{DIR}}/bin/install-user.sh
          systemctl --user start sensel-morph-osc    # or sensel-morph-ws
          systemctl --user enable --now sensel-morph-ws   # persistent pick

      sensel-morph-osc broadcasts pressure+contacts over OSC (SENSEL_HOST,
      port 1560); sensel-morph-ws serves the pressure raster over WebSocket
      (SENSEL_HOST, port 1561). Both carry ConditionPathExists=/dev/sensel-morph
      (clean failure while unplugged) and inherit SENSEL_HOST from the unit's
      EnvironmentFile=-{{DIR}}/env. Adjust flags (labels, ports, frame
      content) with a `systemctl --user edit` ExecStart override.

      ## Hot plug

      The udev rule aliases the device unit as dev-sensel-morph.device —
      stable across kernel-node renames on replug (ttyACM0 -> ttyACM1 ->
      ...). Each bridge BindsTo it, so unplugging STOPS the daemon (a bridge
      holding a dead fd cannot silently survive), and each bridge has a
      link-only .path unit that starts it when /dev/sensel-morph appears.

      The designated active bridge is whichever .path unit you enable —
      enable at most one (the path units Conflict, so a double-enable cannot
      fight at runtime; the last starter wins):

          systemctl --user enable --now sensel-morph-osc.path  # designate OSC
          systemctl --user disable sensel-morph-osc.path       # stand down
          systemctl --user enable --now sensel-morph-ws.path   # switch to WS

      With one designated: plug starts it, unplug stops it, replug restarts
      it cleanly on whatever ttyACM* node the kernel picks, crashes restart
      (Restart=on-failure), and ad-hoc `systemctl --user start` of either
      bridge still works for one-off runs.

      ## Quick start

          sensel_morph_osc --pressure --contacts     # OSC -> 127.0.0.1:1560
          sensel_morph_ws --pressure                # WebSocket on :1561 (p5.js)
          sensel_morph_led info                     # LED strip probe
          sensel_morph_capture baseline_no_touch    # one-shot capture/probe

      Recording (Processing-compatible JSONL; frame_content 15 = pressure +
      labels + contacts + accelerometer). Note: generated bins cd to {{DIR}},
      so relative out_dir paths land under {{DIR}}/captures/, not the
      caller's cwd:

          printf '{"label":"full","duration":10,"max_frames":600,"out_dir":"captures","frame_content":15,"contacts_mask":15}\nquit\n' | sensel_morph_capture_session

      Pressure calibration (fixed per-device noise): run the Processing
      calibrator app or see python/README.md; calibration files are matched
      against the connected device serial.

      ## Watch

      Dump either bridge live (dependency-free TS; node --strip-types):

          sensel-watch.ts osc --limit 20        # bind the OSC receiver :1560
          sensel-watch.ts ws --filter status    # WS client :1561, status only
          systemctl --user start sensel-morph-osc   # a bridge to watch

      ## Calibration

      Per-device, per-pixel fixed-noise compensation (dark offset + gain
      across the 185x105 raster) -- purely software-side; the abandoned
      official SDK exposes no register-level equivalent, and captures stay
      raw by design. The only producer is the Processing calibrator
      (processing/sensel_morph_osc_calibrator, Processing 4.5.5, needs a
      display):

      1. Stop bridges (one exclusive port): `systemctl --user stop
         sensel-morph-osc sensel-morph-ws`, then feed the calibrator:
         `sensel_morph_osc --pressure --pressure-res high --pressure-type
         uint16`.
      2. Open the calibrator sketch; confirm the HUD shows this device's
         serial (2042B83D4E33) -- it refuses calibration_unknown.json.
      3. `0` = 10s no-touch dark capture; `1`-`9` = nine brush-pass slots
         (broad, varied directions; space clears a slot); Return computes
         gain and writes calibration_<serial>.json under the sketch's
         calibrations/<timestamp>/.
      4. Copy that JSON into $SENSEL_CALIBRATION
         ({{VARS_DIR}}/{{NAME}}/calibrations; sudo may be needed for /var/lib).
         Both bridges pick it up automatically on their next start -- the
         wrappers pass --calibration whenever the dir holds a
         calibration_*.json -- and the WS bridge then reports
         "calibrated": true. An explicit --calibration flag always wins.

      Serial matching is strict (file device_serial AND filename serial must
      equal the connected device), so a shared calibrations/ dir safely
      serves multiple Morphs; the wrong file fails loud, never silently.

      ## Render / iterate

          ansible-playbook -i 'localhost,' -c local {{NAME}}.src.pb

          # iterate without side effects
          ansible-playbook -i 'localhost,' -c local {{NAME}}.src.pb \
            -e REPO_BYPASS=True -e PKGS_BYPASS=True -e APT_BYPASS=True \
            -e BINS_RUN_BYPASS=True

      After upstream moves, re-render reinstalls the editable venv from the
      refreshed checkout.
  tasks:
    - import_tasks: tasks/compfuzor.includes
