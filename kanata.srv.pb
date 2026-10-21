---
- hosts: all
  vars:
    TYPE: kanata
    INSTANCE: main
    # Optional publisher/network integration only. Enhancement ON/OFF is the
    # separate kanata-dial producer/relay toggle; OFF keeps dial legacy fallback.
    KANATA_DIAL_ENABLED: false
    KANATA_DIAL_KEYBOARD_PORT: 5828
    KANATA_CONFIG_NEWLINE: "\n"
    # Preserve authored defaults. Operators retaining the live BlueTurn-only
    # topology can explicitly override this list; enabling dial must not silently
    # adopt kinata or remove an authored exclusion.
    KANATA_DEV_NAMES_EXCLUDE:
      - iRig BlueTurn Keyboard
      - Kinesis Freestyle Edge RGB Keyboard
    KANATA_BIN: /usr/local/bin/kanata
    # kanata: the maintained successor to interception-tools (Debian
    # removed the latter from sid 2026-06-26). One daemon replaces the
    # whole udevmon | intercept | caps2esc | uinput pipeline; deployed on
    # workhorse 2026-09-30, displacing interception-tools-main.service
    # (whose trixie packages ride the debian-stable pin-100 backstop).
    #
    # Source lane (design/kanata-source/): kanata.src.pb builds the
    # binary (RUST_COPY real file at /usr/local/bin/kanata -- tcp_server
    # is in its feature set, unlike Debian 1.9.0+ds-1), so no PKGS here:
    # this playbook plus its two helpers own the whole deployment once
    # the package leaves.
    #
    # THE canonical unit: SYSTEMD_SERVICE: kanata renders kanata.service
    # -- the packaged unit's name, deliberately, so the source lane
    # replaces it in place instead of fielding a kanata-main.service
    # next to it. SYSTEMD_ALIAS: false is the same load-bearing opt-out
    # the helpers carry: nothing of ours may alias onto kanata.service
    # from a second name. (A pre-migration kanata-main.service artifact
    # sits in ETC from an earlier experiment; it is unlinked and inert,
    # left in place deliberately -- cleanup is outside this migration's
    # scope.)
    SYSTEMD_SERVICE: kanata
    SYSTEMD_ALIAS: false
    # Single declarer of the shared _kanata identity. The Debian package
    # provisioned it as a persistent system account (useradd --system in
    # its postinst, NOT DynamicUser lifecycle) with ids allocated at
    # install time (990/985 here) plus input membership. Declaring
    # without an id is exactly right: systemd-sysusers never touches an
    # existing name, so this host's account and its ids survive the
    # package as a no-op, while fresh machines allocate normal system
    # ids. The u line implies the same-name primary group (no separate g
    # spec -- the renderer declares one line per name). Home/shell stay
    # at the sysusers defaults (/nonexistent, nologin): the live
    # account's /home/_kanata + zsh predate this declaration and are not
    # touched. kanata-blueturn.srv.pb and kinata.srv.pb consume the
    # identity (User=/Group=/SupplementaryGroups: input) without
    # declaring it.
    SYSTEMD_SYSUSER: True
    SYSUSERS:
      - {name: _kanata, comment: Kanata daemon}
      - {name: _kanata, member: input}
    # mirrors the retired /usr/lib/systemd/system/kanata.service
    # (same hardening schema as the helpers), with the static user/
    # group + input access spelled out and ExecStart swapped to the
    # source binary. Restart departed from the packaged unit on
    # 2026-10-13: kanata's event-reorder sort (upstream #1931 code,
    # see files/kanata/) panicked on a real typing burst and, with
    # the packaged Restart=no, left caps remapping dead for two
    # days. on-failure turns that class of crash into a ~5s gap.
    # CapabilityBoundingSet: "" renders the packaged unit's empty
    # bounding set (only literal False is skipped).
    SYSTEMD_UNITS:
      Description: Kanata keyboard remapper
      Documentation: https://github.com/jtroo/kanata
      Wants: modprobe@uinput.service
      After: "{{ 'modprobe@uinput.service kanata-dial-network.service' if KANATA_DIAL_ENABLED | bool else 'modprobe@uinput.service' }}"
      # Persistence-bind ordering: no-ops where these aren't mount points.
      # On the SteamOS deck /usr/local and /etc/opt are subdirectory binds
      # of the home partition; this orders the daemon after the binds
      # backing ExecStart's /usr/local/bin/kanata and the /etc/kanata/
      # config.kbd symlink target (/etc/opt/kanata-main), preventing a
      # boot-race restart loop before they mount.
      RequiresMountsFor:
        - /usr/local
        - /etc/opt/kanata-main
      Requires: "{{ 'kanata-dial-network.service' if KANATA_DIAL_ENABLED | bool else false }}"
      BindsTo: "{{ 'kanata-dial-network.service' if KANATA_DIAL_ENABLED | bool else false }}"
      JoinsNamespaceOf: "{{ 'kanata-dial-network.service' if KANATA_DIAL_ENABLED | bool else false }}"
    SYSTEMD_SERVICES:
      Type: simple
      User: _kanata
      Group: _kanata
      SupplementaryGroups: input
      ExecStart: "{{KANATA_BIN}} --cfg /etc/kanata/config.kbd{{ ' --port 127.0.0.1:' ~ KANATA_DIAL_KEYBOARD_PORT if KANATA_DIAL_ENABLED | bool else '' }}"
      # Current-invocation fence: merely installing an enabled config while the
      # old service is still running must not authorize the scoped dial grab.
      RuntimeDirectory: "{{ 'kanata-dial-publisher' if KANATA_DIAL_ENABLED | bool else false }}"
      RuntimeDirectoryMode: "{{ '0755' if KANATA_DIAL_ENABLED | bool else false }}"
      Restart: on-failure
      RestartSec: 5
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
      PrivateNetwork: true
      PrivateUsers: true
      ProtectHome: true
      ProtectHostname: true
      ProtectKernelTunables: true
      ProtectKernelModules: true
      ProtectKernelLogs: true
      ProtectSystem: strict
      ProtectControlGroups: true
      RestrictAddressFamilies: "{{ ['AF_UNIX', 'AF_INET'] if KANATA_DIAL_ENABLED | bool else ['AF_AX25', '~AF_AX25'] }}"
      RestrictNamespaces: true
      SystemCallArchitectures: native
      SystemCallErrorNumber: EPERM
      SystemCallFilter:
        - "@system-service"
        - "~@privileged"
        - "~@resources"
      RemoveIPC: true
      IPAddressDeny: any
      IPAddressAllow: "{{ '127.0.0.1/32' if KANATA_DIAL_ENABLED | bool else false }}"
      RestrictSUIDSGID: true
      RestrictRealtime: true
      MemoryDenyWriteExecute: true
      UMask: "0077"
    SYSTEMD_INSTALLS:
      WantedBy: default.target
    # the unit's _kanata user must traverse ETC and read the config
    # (0770/0660 default DIRMODE/FILEMODE block it -- same lesson as
    # apt-cacher-rs); config is staged in ETC and linked over
    # /etc/kanata/config.kbd -- the keyd pattern, unchanged
    ETC_PROP:
      mode: "0755"
    LINKS:
      - src: "{{ETC}}/kanata.kbd"
        dest: /etc/kanata/config.kbd
        scope: system
        policy: replace
      # uinput node permission rule (content below in ETC_FILES); same
      # basename under /etc/udev/rules.d masks the vendor copy while the
      # package remains installed, and survives its removal
      - src: "{{ETC}}/50-kanata-uinput.rules"
        dest: /etc/udev/rules.d/50-kanata-uinput.rules
        scope: system
        policy: replace
    # The service owns structure/policy, not key behavior. Other playbooks
    # explicitly register native fragments through this CONFIG receiver.
    #
    # Manifest receiver: kanata.kbd is a kanata-native (include ...) manifest
    # maintained by the block-in-file processor. The seeded frame (below,
    # once: true) owns the ONLY defcfg/defsrc/base deflayermap and ends with
    # the `;; compfuzor kanata base-end` sentinel inside the base form plus
    # its closing paren. `basemap` blocks insert before the sentinel (inside
    # the base form); `includes` blocks append at top level after the form.
    # kanata resolves layer/alias references order-independently, so include
    # placement after the form is fine; donor installation order is still
    # parser-enforced per transaction (a basemap referencing a not-yet-
    # included layer fails --check and rolls back).
    #
    # kanata SILENTLY IGNORES missing include targets (live upstream behavior,
    # probed 2026-10-21), so validate runs an include fence before the native
    # check: every (include X) line must target an existing, non-empty,
    # absolute path. That closes the silent-degradation hole at publication
    # time. The fence also rejects non-absolute/relative includes, which via
    # the /etc/kanata/config.kbd symlink would resolve under /etc/kanata/ and
    # vanish.
    #
    # TARGET prerequisite (new with the manifest flip): the block-in-file
    # binary must be on the receiver host's PATH (or CONFIG_BLOCK_IN_FILE) at
    # registration/assembly time, alongside node, bash, jq, and KANATA_BIN.
    CONFIG_DEFINITIONS:
      kanata:
        context: canonical
        install_owner: kanata
        configs:
          kanata.kbd:
            name: main
            processor: block-in-file
            block:
              comment: ";;"
            # Preservation fences automatic render-time assembly, not an
            # explicit operator-selected remote registration/assembly.
            apply: "{{ not (KANATA_CONFIG_PRESERVE | default(false) | bool) }}"
            validate: >-
              set -eu; fence() { printf 'include fence: %s\n' "$1" >&2; exit 1; };
              while IFS= read -r line; do case "$line" in
              '(include '/*')') target=${line#'(include '}; target=${target%')'};
              [ -s "$target" ] || fence "missing or empty include target: $target" ;;
              '(include '*) fence "include must be exactly (include /absolute/path): $line" ;;
              esac; done < "$CONFIG_CANDIDATE";
              exec {{ KANATA_BIN | quote }} --check --cfg "$CONFIG_CANDIDATE"
            inputs:
              - glob: kanata/basemap.d/*.kbd
                name: basemap
                remote: true
                block:
                  before: "^;; compfuzor kanata base-end$"
              - glob: kanata/includes.d/*.kbd
                name: includes
                remote: true
    ETC_FILES:
      # Bootstrap permissions once; CONFIG preserves a regular output's mode
      # when publishing. A fresh CONFIG output would otherwise be 0600 and
      # unreadable by _kanata. Never overwrite an existing authored keymap.
      # The frame carries the only defcfg (includes may not add another),
      # the empty defsrc, and the base deflayermap with the insertion
      # sentinel. Because once: true, frame changes on an already-deployed
      # bootstrap are a deliberate migration: remove kanata.kbd and re-render
      # to reseed, then re-register contributors.
      - name: kanata.kbd
        mode: "0644"
        once: true
        content: |
          (defcfg
            process-unmapped-keys yes
            ;; Device ownership is service policy. Override explicitly for
            ;; targets without the separate BlueTurn/Kinesis instances.
            linux-dev-names-exclude (
              {{ (KANATA_DEV_NAMES_EXCLUDE + (['Surface Dial Virtual Keyboard/Mouse', 'kanata-surface-dial'] if KANATA_DIAL_ENABLED | bool else [])) | map('to_json') | join(KANATA_CONFIG_NEWLINE ~ '    ') }}
            )
          )

          (defsrc)

          (deflayermap (base)
          ;; compfuzor kanata base-end
          )
      # /dev/uinput node permissions -- byte-exact copy of the package's
      # /usr/lib/udev/rules.d/50-kanata-uinput.rules: apt remove deletes
      # the vendor file, and /dev/uinput keeps its current 0660
      # root:input only until the next udev reload/reboot -- this rule
      # is what makes group-input access survive the package (how
      # _kanata opens uinput alongside the units' DeviceAllow/
      # BindPaths). ydotool's 80-uinput and sunshine's rules grant the
      # same access today, but kanata owns its dependency here instead
      # of relying on discretionary siblings. The links lane applies it
      # (then udevadm reload/trigger or reboot) at cutover -- not live
      # yet; modprobe@uinput.service Wants/After above stays the
      # generic module bootstrap, and no package modules-load file
      # exists to replace.
      - name: 50-kanata-uinput.rules
        mode: "0644"
        content: |
          KERNEL=="uinput", MODE="0660", GROUP="input", OPTIONS+="static_node=uinput"
    README: |
      # Kanata main service and CONFIG receiver

      Main alone passes keys through. Select independent contributors such as
      kanata-caps.etc.pb, then run their `bin/install-kanata.sh {{DIR}}` explicitly.
      Use receiver write permission (normally sudo for a system deployment).
      Receiver `kanata/basemap` accepts key/action pairs (or @alias refs) for the
      shared base deflayermap; `kanata/forms` is gone — complete layers now
      register through `kanata/includes` stanzas whose bytes are a banner plus a
      native `(include /absolute/path)` line targeting the donor's own file.
      Inputs sort by filename inside their section (basemap blocks inside the
      base form, includes at top level after it). Do not contribute another
      defcfg, defsrc, or base layer; only one defcfg may exist across includes.

      The receiver host needs the `block-in-file` binary on PATH (or
      CONFIG_BLOCK_IN_FILE), node, bash, and jq for assembly, plus {{KANATA_BIN}}
      for validation. CONFIG validates every candidate with an include fence
      (each `(include X)` line must name an existing, non-empty, absolute path —
      kanata itself silently ignores missing targets) followed by
      {{KANATA_BIN}} --check before replacing {{ETC}}/kanata.kbd; a failed
      validation leaves the prior aggregate and input links untouched.
      Registration is configuration-only, not service activation.
      `bin/config-remote.mjs disable kanata/basemap 10-caps.base.kbd` disables
      Caps; reinstalling the donor retains disabled state. No automatic pruning
      occurs.

      Contributor ordering is parser-enforced per transaction: register an
      includes stanza before the basemap mappings that reference its layer
      (the reverse fails validation and rolls back), and disable in the
      opposite order (disable the referencing basemap before the includes
      stanza it depends on). A disabled basemap stanza leaves its include
      unused but valid; disabling an includes stanza whose forms are still
      referenced fails --check and rolls back.

      Preserve an existing live keymap with KANATA_CONFIG_PRESERVE=True during
      render; an explicit contributor install or named assembly still changes it.
      Review device exclusions before adopting CONFIG on an existing installation.
      Migrating a concat-era deployment (old bootstrap/aggregate without the
      `;; compfuzor kanata base-end` sentinel) is deliberate: remove kanata.kbd,
      re-render (reseeds the frame), re-register contributors, and retire the
      old kanata/base.d + kanata/forms.d links yourself — nothing is pruned
      automatically. Dial networking is opt-in and does not itself register the
      dial mappings.
      See doc/input/kanata.md in the compfuzor checkout for migration/deployment.
  tasks:
    - import_tasks: tasks/compfuzor.includes
