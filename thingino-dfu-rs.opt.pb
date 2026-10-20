---
- hosts: all
  vars:
    TYPE: thingino-dfu-rs
    # No -main: consumers (e.g. wuuk-y0510.opt.pb WUUK_DFU_BIN) point at
    # {{OPTS_DIR}}/thingino-dfu-rs/bin/thingino-dfu.
    NAME: thingino-dfu-rs
    # The installed release tree, kept whole: both binaries resolve their
    # USB loaders from firmware/dfu/ beside themselves.
    THINGINO_DFU_DIST: "{{DIR}}/dist/thingino-dfu-linux-{{THINGINO_DFU_ASSET_ARCH}}"

    GET_URLS:
      - url: "{{THINGINO_DFU_RELEASE_URL}}/{{THINGINO_DFU_NATIVE_ASSET}}"
        dest: "{{DIR}}/src/{{THINGINO_DFU_NATIVE_ASSET}}"

    ETC_DIRS:
      - udev
    ETC_FILES:
      # Staged, not installed: bin/install-udev-rule.sh applies it on purpose.
      # Restricted form: 0660 + uaccess, not upstream's 0666. uaccess grants
      # the seated session user via systemd-logind ACLs; a headless host
      # stays root-only. Both Ingenic vendors: a108 is the bootrom and the
      # U-Boot DFU gadget over one flash cycle, 601a is the X series bootrom.
      # Must precede 73-seat-late.rules, where the uaccess builtin is queued.
      - name: udev/70-thingino-dfu.rules
        mode: "0644"
        content: |
          # thingino-dfu-rs v{{THINGINO_DFU_VERSION}}: raw USB access for
          # Ingenic camera bootrom and U-Boot DFU gadget.
          # Restricted form: MODE 0660 + uaccess (logind grants the seated
          # session user; headless hosts stay root-only). Do not widen to
          # world-writable access.
          SUBSYSTEM=="usb", ATTR{idVendor}=="a108", MODE="0660", TAG+="uaccess"
          SUBSYSTEM=="usb", ATTR{idVendor}=="601a", MODE="0660", TAG+="uaccess"

    ENV:
      THINGINO_DFU_VERSION: "{{THINGINO_DFU_VERSION}}"
      THINGINO_DFU_DIST: "{{THINGINO_DFU_DIST}}"

    BINS:
      # Verify the staged archive against the pinned SHA256SUMS entry, then
      # extract the release layout whole under dist/. Auto-run: DIR-local
      # only, no system side effects.
      - name: install-dfu.sh
        deployment_rooted: true
        run: true
        bypass: [INSTALL, DFU]
        content: |
          expected='{{THINGINO_DFU_NATIVE_ASSET_SHA}}'
          archive="$DIR/src/{{THINGINO_DFU_NATIVE_ASSET}}"
          dist="$DIR/dist"
          target="$dist/thingino-dfu-linux-{{THINGINO_DFU_ASSET_ARCH}}"

          if [ ! -f "$archive" ]; then
              echo "install-dfu: missing $archive" >&2
              echo "install-dfu: render-time fetch failed; run bin/get-urls.sh to stage it" >&2
              exit 1
          fi
          echo "install-dfu: verifying {{THINGINO_DFU_NATIVE_ASSET}} against pinned SHA256SUMS"
          printf '%s  %s\n' "$expected" "$archive" | sha256sum --check -
          mkdir -p "$dist"
          tar -xzf "$archive" -C "$dist"
          chmod 0755 "$target/thingino-dfu" "$target/dfu-remote"
          for _p in "$target/thingino-dfu" "$target/dfu-remote" "$target/firmware/dfu"; do
              if [ ! -e "$_p" ]; then
                  echo "install-dfu: unexpected archive layout, missing $_p" >&2
                  exit 1
              fi
          done
          # Smoke: the binary runs against the loader tree beside it.
          "$target/thingino-dfu" --help >/dev/null
          echo "install-dfu: thingino-dfu-rs {{THINGINO_DFU_VERSION}} installed at $target"

      # Product commands: exec the real installed paths so both binaries
      # keep firmware/dfu/ beside themselves. THINGINO_DFU_DIST (env or
      # caller) selects another loader tree, e.g. a src checkout build.
      - name: thingino-dfu
        deployment_rooted: true
        basedir: false
        global: true
        content: |
          exec "${THINGINO_DFU_DIST:-$DIR/dist/thingino-dfu-linux-{{THINGINO_DFU_ASSET_ARCH}}}/thingino-dfu" "$@"
      - name: dfu-remote
        deployment_rooted: true
        basedir: false
        global: true
        content: |
          exec "${THINGINO_DFU_DIST:-$DIR/dist/thingino-dfu-linux-{{THINGINO_DFU_ASSET_ARCH}}}/dfu-remote" "$@"

      # Deliberate, manual: grants raw USB access on THIS machine. Never
      # auto-run; nothing here installs it.
      - name: install-udev-rule.sh
        deployment_rooted: true
        compose: false
        basedir: false
        bypass: [DFU]
        content: |
          staged="$DIR/etc/udev/70-thingino-dfu.rules"
          rule="/etc/udev/rules.d/70-thingino-dfu.rules"
          if [ ! -f "$staged" ]; then
              echo "install-udev-rule: missing staged rule $staged (ETC_BYPASS?)" >&2
              exit 1
          fi
          if [ -f "$rule" ] && cmp -s "$staged" "$rule"; then
              echo "install-udev-rule: $rule already up to date"
              exit 0
          fi
          if [ -f "$rule" ]; then
              echo "install-udev-rule: replacing $rule:"
              cat "$rule"
          fi
          sudo install -m 0644 -o root -g root "$staged" "$rule"
          echo "install-udev-rule: installed $rule (0660 + uaccess, vendors a108 and 601a)"
          sudo udevadm control --reload-rules
          sudo udevadm trigger
          echo "install-udev-rule: rules reloaded; unplug and replug the camera"

    README: |
      # thingino-dfu-rs — prebuilt Ingenic USB DFU toolkit

      Release v{{THINGINO_DFU_VERSION}} native install of
      [thingino/thingino-dfu-rs]({{THINGINO_DFU_REPO}}): the
      `thingino-dfu` flasher, the `dfu-remote` daemon, and the
      `firmware/dfu/` USB loader tree (34 loader variants, T10..T41/A1).
      No build, no firmware compilation, nothing flashed by this playbook.

      Layout: `src/` holds the verified release archive; `dist/thingino-dfu-linux-{{THINGINO_DFU_ASSET_ARCH}}/`
      is the whole release tree — keep it whole, both binaries look for
      `firmware/dfu/` beside themselves. `bin/thingino-dfu` and
      `bin/dfu-remote` are thin wrappers that exec those real installed
      paths; `global: true` also links both into `{{GLOBAL_BINS_DIR}}`
      (skip with `GLOBAL_BINS_BYPASS`). Point consumers at
      `{{DIR}}/bin/thingino-dfu` (wuuk-y0510.opt.pb does). Set
      `THINGINO_DFU_DIST` in the environment to aim a wrapper at another
      loader tree, e.g. a `thingino-dfu-rs.src.pb` build; without it the
      wrappers use this deployment's dist.

      `bin/install-dfu.sh` re-verifies the archive against the pinned
      upstream SHA256SUMS entry and re-extracts; it runs once per render
      and is safe to re-run (`COMPFUZOR_INSTALL_BYPASS` or
      `COMPFUZOR_DFU_BYPASS` disarms it). Bump
      `THINGINO_DFU_VERSION` in `vars/thingino-dfu.yaml` to upgrade, then
      re-render: the new archive's checksum is pinned in the same file.

      ## USB permissions — deliberate, manual

      `bin/install-udev-rule.sh` installs `/etc/udev/rules.d/70-thingino-dfu.rules`
      from the staged copy in `etc/udev/`, then reloads and re-triggers
      udev; unplug/replug the camera afterwards. It is never run
      automatically. The staged rule is the restricted form —
      `MODE="0660"` with `TAG+="uaccess"` — rather than upstream README's
      broad `0666`: uaccess grants the active logged-in session via
      logind ACLs, and headless hosts stay root-only. Both Ingenic
      vendors are covered: `a108` is the bootrom and the U-Boot DFU
      gadget over one flash cycle, `601a` is the X series bootrom.
      Without the rule the tools report access denied. The browser
      flasher needs the same rule on the machine holding the camera.
      The rule runs before systemd's `73-seat-late.rules` so its
      `uaccess` tag is present when the ACL builtin is scheduled.

      ## Daemons and exposure

      Nothing listens by default. `bin/dfu-remote` exists but this
      playbook creates no unit and opens no port. Its wire protocol is
      plaintext with optional `--token`; upstream default binds all
      interfaces. If you start it, do it deliberately: `--bind 127.0.0.1`
      plus `--token`, and `--allow-origin` for browser use. Do not
      expose a DFU daemon that can read and write camera flash.

      ## Checks

          bin/thingino-dfu --help      # wrapper smoke test
          bin/thingino-dfu -l          # lists Ingenic devices on the bus
          bin/install-dfu.sh           # re-verify + re-extract
          bin/install-udev-rule.sh     # manual, sudo

      See also `thingino-dfu-rs.src.pb` (checkout for building) and
      `thingino-webflash.srv.pb` (browser flasher site).
      Workflow: https://github.com/rektide/compfuzor/blob/main/doc/cameras/wuuk-y0510.md
  tasks:
    - include_defaults:
        file: vars/thingino-dfu.yaml
    - import_tasks: tasks/compfuzor.includes
