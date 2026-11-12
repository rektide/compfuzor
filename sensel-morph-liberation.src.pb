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
# /dev/ttyACM*). 71-sensel-morph.rules (compfuzor-owned ETC_FILES + LINKS,
# kfreestyle2d precedent) gives it dialout + uaccess and a stable
# /dev/sensel-morph symlink. Upstream's find_device() only globs the macOS
# /dev/cu.usbmodem* path, so on Linux --device is otherwise required; the
# global command wrappers prepend --device /dev/sensel-morph when the
# caller hasn't chosen a device and the symlink exists.
#
# Deploy after render: `sudo bin/install.sh` (pkgs + udev rule link), then
# `sudo bin/apply-udev.sh` (reload rules + retrigger tty).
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
    ETC_FILES:
      # 71- not 99-: the uaccess builtin consuming TAG+="uaccess" runs from
      # 73-seat-late.rules (kfreestyle2d note). Matches only sysfs attrs on
      # the tty's USB ancestry, so no earlier ordering needs.
      - name: 71-sensel-morph.rules
        mode: "0644"
        content: |
          # Sensel Morph (2c2f:0003) CDC ACM callout: dialout + uaccess for
          # the seated user, plus a stable name -- the kernel ttyACM0 node
          # shifts with plug order.
          KERNEL=="ttyACM[0-9]*", SUBSYSTEM=="tty", SUBSYSTEMS=="usb", ATTRS{idVendor}=="2c2f", ATTRS{idProduct}=="0003", MODE="0660", GROUP="dialout", TAG+="uaccess", SYMLINK+="sensel-morph"
    LINKS:
      - src: "{{ETC}}/71-sensel-morph.rules"
        dest: /etc/udev/rules.d/71-sensel-morph.rules
        scope: system
        policy: replace
    BINS:
      - name: apply-udev.sh
        content: |
          sudo udevadm control --reload-rules
          sudo udevadm trigger --subsystem-match=tty --action=add
      # Global wrappers around the venv console scripts. The device-reading
      # ones carry the Linux --device shim; sensel_decode_pressure works on
      # captured files and passes straight through.
      - name: sensel_morph_osc
        global: True
        content: |
          # Live USB reader + OSC broadcaster (default 127.0.0.1:1560).
          # Shim: upstream find_device() globs only macOS /dev/cu.usbmodem*;
          # default --device to the udev symlink unless the caller chose a
          # device. Prepended, so an explicit --device in "$@" still wins.
          DEV=/dev/sensel-morph
          for a in "$@"; do case "$a" in --device|--device=*) DEV= ;; esac; done
          [ -n "$DEV" ] && [ ! -e "$DEV" ] && DEV=
          [ -n "$DEV" ] && exec "$DIR/.venv/bin/sensel_morph_osc" --device "$DEV" "$@"
          exec "$DIR/.venv/bin/sensel_morph_osc" "$@"
      - name: sensel_morph_ws
        global: True
        content: |
          # Live USB reader + WebSocket broadcaster (default 127.0.0.1:1561)
          # for the p5.js receivers. Same --device shim as sensel_morph_osc.
          DEV=/dev/sensel-morph
          for a in "$@"; do case "$a" in --device|--device=*) DEV= ;; esac; done
          [ -n "$DEV" ] && [ ! -e "$DEV" ] && DEV=
          [ -n "$DEV" ] && exec "$DIR/.venv/bin/sensel_morph_ws" --device "$DEV" "$@"
          exec "$DIR/.venv/bin/sensel_morph_ws" "$@"
      - name: sensel_morph_led
        global: True
        content: |
          # 24-white-LED strip control: `info`, `set`, or pressure-reactive
          # `mode glow|pulse|kitt|twinkle|columns|meter`. Same --device shim
          # (prepended options stay legal before the subcommand).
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
          # Same --device shim.
          DEV=/dev/sensel-morph
          for a in "$@"; do case "$a" in --device|--device=*) DEV= ;; esac; done
          [ -n "$DEV" ] && [ ! -e "$DEV" ] && DEV=
          [ -n "$DEV" ] && exec "$DIR/.venv/bin/sensel_morph_capture_session" --device "$DEV" "$@"
          exec "$DIR/.venv/bin/sensel_morph_capture_session" "$@"
      - name: sensel_decode_pressure
        global: True
        content: |
          # Offline: decode/inspect captured pressure payloads (no device).
          exec "$DIR/.venv/bin/sensel_decode_pressure" "$@"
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
      user, stable symlink) is linked by install.sh:

          sudo bash {{DIR}}/bin/install.sh       # pkgs + udev rule link
          sudo bash {{DIR}}/bin/apply-udev.sh    # reload rules + retrigger tty
          ls -l /dev/sensel-morph

      Upstream's find_device() globs only macOS's /dev/cu.usbmodem*, so every
      device-reading wrapper prepends --device /dev/sensel-morph unless you
      pass your own --device (later flag wins) or the symlink is absent.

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
