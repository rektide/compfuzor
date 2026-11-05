---
- hosts: all
  vars:
    TYPE: dbus-env
    INSTANCE: main
    USERMODE: true
    ENV: true
    # Rendering only stages artifacts. Deployment is an explicit operator step.
    BINS_RUN_BYPASS: true
    SYSTEMD_THUNK_BYPASS: true

    # User-manager env and D-Bus activation env are separate rendezvous stores:
    # systemd services/compositor children inherit the former; traditional
    # dbus-daemon activation uses the latter. Mirror an explicit allowlist from
    # `systemctl --user show-environment` at runtime, NOT the calling shell's
    # environment and NOT hardcoded paths. Default: SSH_AUTH_SOCK only.
    #
    # ssh-agent.opt.pb owns agent channel policy: gcr normally publishes
    # %t/gcr/ssh, openssh publishes %t/openssh_agent. This playbook selects no
    # agent, masks/unmasks nothing, and writes no shell startup blocks. It must
    # not reintroduce the losing agent or fight the existing mask policy.
    #
    # Deliberately OMIT --systemd from dbus-update-activation-environment:
    # without it only D-Bus is updated; with it the source manager is also
    # rewritten. The manager is already authoritative. Writing our snapshot
    # back could race a newer publisher and roll its manager value backwards.
    #
    # WantedBy=default.target, After=sockets.target: normal enabled sockets
    # finish startup (including ExecStartPost environment publication) before
    # sockets.target. Do not attach the service to sockets.target itself: that
    # target orders its wanted units before itself, conflicting with After=.
    # No dependency on gcr/openssh units: either may be absent or masked.
    # This is startup synchronization, not a watcher. Late channel/env changes
    # require bin/dbus-env-update.sh (or another start of the oneshot). It does
    # not update already-running apps or guarantee ordering of every GUI app.
    #
    # Missing/empty manager variables are normal: skip quietly, exit 0 if none
    # qualify. Do not import a stale shell fallback. D-Bus cannot unset an
    # activation variable; skipping does NOT clear an older activation value.
    # Manager/bus failures still fail visibly. Requires systemctl, Bash, and
    # dbus-update-activation-environment (Debian: dbus-bin).
    dbus_env_vars: [SSH_AUTH_SOCK]

    README: |
      ---
      type: Guide
      title: Selected user-manager environment to D-Bus activation
      description: Runtime allowlist mirroring without owning the source environment or agent policy.
      resource: /dbus-env.opt.pb
      status: maintained
      generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-05}
      sources:
        - resource: opencode://ses_e52456d94ffeGaTi5UnvmXeBdQ
          title: Implement manager-to-D-Bus allowlist mirroring and startup ordering
        - resource: /ssh-agent.opt.pb
          title: Existing agent selection and mask policy
      ---
      # dbus-env: mirror, not environment policy

      systemd's user-manager environment and dbus-daemon's traditional
      activation environment are distinct. This deployment reads the former
      at runtime and copies selected non-empty values into the latter, so
      newly D-Bus-activated GUI apps can find the selected SSH agent.
      Render-time allowlist: `{{ dbus_env_vars | join(', ') }}` (default:
      SSH_AUTH_SOCK). To customize, pass e.g.
      `-e '{"dbus_env_vars":["SSH_AUTH_SOCK","WATCHMAN_SOCK"]}'` when rendering.
      Select portable shell variable names; do not mirror secrets unnecessarily.

      ssh-agent.opt.pb owns the gcr/openssh channel and losing-agent masks.
      This playbook neither selects sockets nor changes masks or shell startup
      files. Values come from `systemctl --user show-environment`, never from
      an inherited shell SSH_AUTH_SOCK or a baked-in agent path. The helper
      decodes systemctl's documented shell escaping, preserving whitespace,
      quotes and backslashes; it evaluates only selected, systemctl-escaped
      assignment values, not the entire environment dump.

      dbus-update-activation-environment is intentionally used WITHOUT
      --systemd. That option would update both stores, unnecessarily writing
      an older snapshot back over a concurrently changed manager value.
      D-Bus is the only destination here; --all is never used.

      ## Render, inspect, deploy deliberately

      Run `ansible-playbook -i 'localhost,' -c local dbus-env.opt.pb` from the
      checkout. USERMODE stages files under `{{DIR}}` with configuration in
      `{{ETC}}`. Rendering does not run installers, enable or start units.
      Inspect `etc/{{NAME}}.service` and `bin/dbus-env-update.sh` first.

      As the target user (not sudo), run `{{DIR}}/bin/install-user.sh` to
      publish the unit into ~/.config/systemd/user, daemon-reload, and enable
      AND start `{{NAME}}.service` through Compfuzor's generated installer.
      Prerequisites: Bash, systemctl, dbus-update-activation-environment
      (Debian package dbus-bin), and a reachable user manager/session bus.
      No linger or desktop startup wiring is configured here.

      ## Startup and later changes

      The oneshot is wanted by default.target, ordered after sockets.target.
      Normal enabled sockets finish their ExecStartPost publishers before
      sockets.target, so the startup snapshot observes the chosen agent.
      It has no dependency on either agent socket, which may be masked or
      missing. Attaching it to sockets.target while ordering after that target
      would create an ordering cycle. This does not synchronize publishers
      outside normal socket startup or apps activated earlier in the session.

      After a late environment/channel change, run
      `{{DIR}}/bin/dbus-env-update.sh`, or
      `systemctl --user start {{NAME}}.service`. The successful oneshot returns
      to inactive (no RemainAfterExit), allowing another start to take a fresh
      snapshot. There is no polling or automatic re-publication on changes.
      Only future activations inherit new values; restart existing apps when
      appropriate. A concurrent source change can require another update.

      Absent/empty values are skipped quietly; no qualifying values is a
      successful no-op. Manager/bus errors are real failures. dbus-daemon has
      no API to unset activation variables: skipping never clears a previously
      mirrored value. This is an additive allowlist mirror, not reconciliation.

      ## Inspect and disable

      `{{DIR}}/bin/status.sh` reports enablement and the last unit result.
      Inactive is normal for this oneshot. Status does not prove D-Bus env
      equality (there is no activation-environment readback API) or that an
      already-running app has refreshed its environment. Inspect logs with
      `journalctl --user -u {{NAME}}.service`.
      Disable future startup runs with
      `systemctl --user disable {{NAME}}.service`; this does not clear D-Bus env.
      Semantics: `man dbus-update-activation-environment`, `man systemctl`,
      `man systemd.socket`, and `man systemd.special`.

    SYSTEMD_UNITS:
      Description: Mirror selected user-manager environment to D-Bus activation
      After: sockets.target
      Before: default.target
    SYSTEMD_SERVICES:
      Type: oneshot
      Restart: "no"
      RestartSec: false
      WorkingDirectory: "%h"
      ExecStart: "{{ (BINS_DIR ~ '/dbus-env-update.sh') | replace('%', '%%') | replace('$', '$$') | to_json }}"
    SYSTEMD_INSTALLS:
      WantedBy: default.target

    # install-user.sh is composed by the standard systemd/BINS pipeline:
    # install-systemd-user.sh -> install-service-user.sh -> install-unit.sh.
    # Keep one installer path and one runtime mirror implementation.
    BINS:
      - name: dbus-env-update.sh
        basedir: false
        # Runtime helper, not an install action: no automatic progress wrapper
        # (an absent allowlist must be a genuinely quiet successful no-op).
        bypass: false
        content: |
          names=({{ dbus_env_vars | map('quote') | join(' ') }})
          assignments=()
          # Capture once; a manager failure must not look like an empty env.
          manager_env="$(systemctl --user show-environment)"
          for name in "${names[@]}"; do
            if [[ ! "$name" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]]; then
              printf 'dbus-env: invalid variable name: %s\n' "$name" >&2
              exit 2
            fi
            while IFS= read -r assignment; do
              [[ "$assignment" == "$name="* ]] || continue
              # systemctl emits shell-safe RHSs (including $'...' escapes).
              # Decode only this exact allowlisted assignment into a scratch
              # variable, never eval the whole dump or assign arbitrary names.
              eval "value=${assignment#*=}"
              if [[ -n "$value" ]]; then
                assignments+=("$name=$value")
              fi
              break
            done <<< "$manager_env"
          done
          if (( ${{'{#'}}assignments[@]} > 0 )); then
            dbus-update-activation-environment "${assignments[@]}"
          fi
      - name: status-dbus-env.sh
        basedir: false
        content: |
          status=0
          systemctl --user is-enabled {{ (NAME ~ '.service') | quote }} || status=1
          systemctl --user show {{ (NAME ~ '.service') | quote }} \
            --property=ActiveState --property=Result --property=ExecMainStatus
          result=$(systemctl --user show {{ (NAME ~ '.service') | quote }} --property=Result --value)
          [[ "$result" == success ]] || status=1
          exit "$status"
    STATUSES:
      - status-dbus-env.sh
  tasks:
    - import_tasks: tasks/compfuzor.includes
