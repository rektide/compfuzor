---
type: Guide
title: "compfuzor: systemd unit generation"
description: Systemd section declarations, defaults, rendering, and installation controls.
resource: /skill/systemd.md
status: maintained
modified: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-10-22}
generated:
  by: model:openai/gpt-6-astra
  at: 2026-10-13
sources:
  - resource: opencode://ses_e9af7a661ffeaagXzuUaJeP4IM
    title: Document existing removable service drop-in declarations and activation/removal boundaries during BlueTurn status setup
  - resource: /files/systemd/install-dropin.sh
    title: Separate drop-in installer, scope selection, manager reload and name-filter behavior
  - resource: /tasks/compfuzor/vars_systemd_unit.tasks
    title: Section merging and unit/install artifact generation
  - resource: /vars/systemd.yaml
    title: Section defaults and unit-type configuration
  - resource: "opencode://ses_ecc9500dfffeES0H5Jlh9Ku2DP"
    title: Diagnose Kanata's restart override and gate defaults on declared systemd sections
---

# compfuzor: systemd unit generation

## How it works

Compfuzor generates systemd unit files from playbook variables and manages their lifecycle through auto-generated install scripts.

The pipeline (in `tasks/compfuzor/vars_systemd_unit.tasks`) runs during the VARIABLES phase and:

1. Detects which unit types are needed by checking for `SYSTEMD_SERVICES`, `SYSTEMD_SOCKETS`, `SYSTEMD_MOUNTS`, etc.
2. Merges declared section dicts with defaults from `vars/systemd.yaml`
3. Generates unit file content via `files/systemd.unit` template
4. Adds unit files to `ETC_FILES`
5. Adds `install-unit.sh` + `install-<type>[-user].sh` scripts to `BINS`

## Three section dicts

Every unit type has up to three section dicts that map to `[Unit]`, `[Service]`/type-specific, and `[Install]`:

| Variable | Section | Purpose |
|---|---|---|
| `SYSTEMD_UNITS` | `[Unit]` | Description, ordering, dependencies, conditions |
| `SYSTEMD_SERVICES` | `[Service]` | ExecStart, Type, Restart, Environment, sandboxing, resource limits |
| `SYSTEMD_INSTALLS` | `[Install]` | WantedBy, RequiredBy, Alias, Also |

For other unit types, the middle section changes:

| Unit type | Section dict | Generated section |
|---|---|---|
| service | `SYSTEMD_SERVICES` | `[Service]` |
| socket | `SYSTEMD_SOCKETS` | `[Socket]` |
| mount | `SYSTEMD_MOUNTS` | `[Mount]` |
| timer | `SYSTEMD_TIMERS` | `[Timer]` |
| path | `SYSTEMD_PATHS` | `[Path]` |
| slice | `SYSTEMD_SLICES` | `[Slice]` |
| scope | `SYSTEMD_SCOPES` | `[Scope]` |
| automount | `SYSTEMD_AUTOMOUNTS` | `[Automount]` |
| swap | `SYSTEMD_SWAPS` | `[Swap]` |
| target | `SYSTEMD_TARGETS` | (only `[Unit]` + `[Install]`) |
| network | `SYSTEMD_NETWORK` | `[Match]`, `[Network]`, etc. |
| netdev | `SYSTEMD_NETDEV` | `[Match]`, `[NetDev]`, etc. |

See `SYSTEMD_TYPE_CONFIG` in `vars/systemd.yaml` for the full mapping.

## Auto-merged defaults

Playbook values merge on top of these defaults (from `vars/systemd.yaml`):

```yaml
SYSTEMD_UNITS_DEFAULT:
  Description: "{{ NAME }}"
  DefaultDependencies: true

SYSTEMD_SERVICES_DEFAULT:
  Type: simple
  Restart: on-failure
  RestartSec: 5

SYSTEMD_INSTALLS_DEFAULT:
  WantedBy: multi-user.target  # or default.target for user scope
```

Defaults apply **only when the corresponding section dict is declared**:
`SYSTEMD_SERVICES` receives service defaults; `SYSTEMD_INSTALLS` receives install
defaults. An empty dict (`{}`) explicitly requests the section's defaults.
Absent sections stay absent, including `[Unit]` and `[Install]`; an automatic
alias does not create an absent `[Install]` section. Defaults and shared
`SYSTEMD_UNITS` / `SYSTEMD_INSTALLS` alone do not select any unit type.

Override any key in the section dict. For example, `Restart: "no"` overrides
`on-failure`, while `RestartSec: false` suppresses that directive entirely.
Quote `"no"` so YAML does not treat it as boolean false.

For `SYSTEMD_ROOTS` (and `SYSTEMD_VARS_ROOT`), section values merge in order:
defaults → top-level section → root section. A root can suppress an inherited
section with `false` or `null`. Drop-ins receive only their authored directives,
without section defaults.

## Service drop-ins

Use `SYSTEMD_DROPINS` to author independently installable policy for an
existing service, without copying its full unit:

```yaml
SYSTEMD_DROPINS:
  10-private-network:
    target: example.service
    scope: system
    SYSTEMD_SERVICES:
      PrivateNetwork: true
  50-command:
    target: example.service
    SYSTEMD_SERVICES:
      ExecStart:
        - ""
        - /usr/local/bin/example --status-port 12345
```

The mapping key names the `.conf` file (`name:` can override it). `target:`
defaults to `NAME.service`; use an explicit full unit name when contributing
from another deployment. `scope:` defaults to `SYSTEMD_SCOPE`, then system.
`SYSTEMD_DROPIN` supplies one spec named after `NAME`; `SYSTEMD_DROPINS` also
accepts a list. Use one of the two declarations, not both.

Drop-ins render to `ETC/<target>.d/<name>.conf` and contain only authored
sections/directives, without unit defaults. A list beginning with `""` emits an
empty assignment followed by replacement values, as systemd requires when
replacing `ExecStart` or resetting accumulated address-family filters.

Rendering emits a separate `bin/install-dropin.sh`. Invoking it links (or
`--copy` copies) the selected `.conf` files into the system/user manager's unit
directory and runs `daemon-reload`; it does **not restart services**. Installing
only the base unit does not install its drop-ins. With a name filter, note that
the current installer falls back to **all declared drop-ins if no name
matches**; a misspelled filter is not a safe no-op.

To deactivate a linked drop-in, remove that exact installed link, reload the
manager and deliberately restart the affected service when required. Its donor
file can remain on disk. Omitting a declaration on a later render does not
automatically unlink previously installed policy. `SYSTEMD_INSTALL_BYPASS`
suppresses generation, not an already-installed drop-in's effect.

The [BlueTurn private-status guide](/doc/input/kanata-status.md) demonstrates
separate namespace and endpoint policy while retaining the current keymap.

## Minimal example

```yaml
# lact.srv.pb
SYSTEMD_SERVICES:
  ExecStart: lact daemon
```

This produces `[Service]` with `Type=simple`, `Restart=on-failure`, and
`RestartSec=5`. To also request default description/dependencies and boot-target
membership, add:

```yaml
SYSTEMD_UNITS: {}
SYSTEMD_INSTALLS: {}
```

Section presence governs unit-file content. Installation controls remain
`SYSTEMD_INSTALL`, `SYSTEMD_ENABLE`, and `SYSTEMD_START` below; for an on-demand
service without `[Install]`, use `SYSTEMD_ENABLE: false` for link-only publication.

## Full service example

```yaml
SYSTEMD_UNITS:
  Description: Lock the keyring holding SSH key passphrases before sleep
  Before: sleep.target suspend.target hibernate.target hybrid-sleep.target
SYSTEMD_SERVICES:
  Type: oneshot
  ExecStart: "%h/.local/share/mise/shims/gmellon lock login"
  Restart: "no"
  TimeoutStartSec: 5s
SYSTEMD_INSTALLS:
  WantedBy: sleep.target suspend.target hibernate.target hybrid-sleep.target
```

(A real deployment: [`ssh-sleep-lock.etc.pb`](../ssh-sleep-lock.etc.pb), whose
comment records the suspend-path robustness reasoning — short timeout, fail
loudly but never gate sleep on the hook.)

## Mount unit example

```yaml
SYSTEMD_MOUNT: "mnt-data"  # unit name (escaped path)
SYSTEMD_UNITS:
  After: local-fs.target
SYSTEMD_MOUNTS:
  What: /dev/sda1
  Where: /mnt/data
  Type: ext4
  Options: defaults
SYSTEMD_INSTALLS:
  WantedBy: local-fs.target
```

## SYSTEMD_EXEC shorthand

For simple services, `SYSTEMD_EXEC` sets `ExecStart` without needing the full `SYSTEMD_SERVICES` dict:

```yaml
SYSTEMD_EXEC: "{{opt}}/my-daemon --config {{ETC}}/config"
```

You can still set `SYSTEMD_SERVICES` alongside for additional properties like sandboxing.

## USERMODE and systemd

When `USERMODE: True`, `common.user.yaml` sets:

```yaml
SYSTEMD_SCOPE: user
SYSTEMD_UNIT_DIR: ~/.config/systemd/user
SYSTEMD_DUAL: false
SYSTEMD_INSTALL: user
```

- `WantedBy` defaults to `default.target` (not `multi-user.target`)
- Install script uses `systemctl --user` (no sudo)
- Units symlink to `~/.config/systemd/user/`
- Systemd specifiers like `%t` ($XDG_RUNTIME_DIR), `%h` ($HOME) work in directives

## Install scripts

`vars_systemd_unit.tasks` auto-generates install scripts in `bin/`, driven by a
single unified spec list built from **both** top-level units and `SYSTEMD_ROOTS`:

| Script | When generated |
|---|---|
| `install-unit.sh` | Always, when any units detected (top-level or ROOTS). Shared helper. |
| `install-<type>[-<unit>][-user].sh` | One per unit per scope |

`install-unit.sh` sources `env.export`, symlinks the unit file, runs
`daemon-reload`, and enables the unit.

### Install-script naming

```
install-<type>[-<unitname>][-user].sh
```

- `-<unitname>` is included **iff** the unit name differs from `{{NAME}}` — so
  the common top-level case (unit == NAME) keeps the legacy `install-service.sh`
  name, while `SYSTEMD_ROOTS` units (which carry explicit names) get the
  collision-safe `install-service-atuin-daemon.sh` form.
- `-user` marks a user-scope installer (the unit *file* only gains a `-user`
  suffix in `separate` install mode, where system and user files coexist).

### Enable vs start (`SYSTEMD_ENABLE` / `SYSTEMD_START`)

Every install spec resolves two booleans (root-level → top-level → default
`true`) that map onto `install-unit.sh`'s existing switches:

| `SYSTEMD_ENABLE` | `SYSTEMD_START` | install script behavior |
|---|---|---|
| `false` | — | `UNIT_ENABLE_TARGETS=""` → **link only** (no enable) |
| `true` | `false` | enable, no `--now` (starts on next boot) |
| `true` | `true` (default) | `enable --now` |

Use `SYSTEMD_ENABLE: false` on a unit you want present but not autostarted —
most commonly a **socket-activated service** (enable the `.socket`, link-only the
`.service` so it activates on demand).

## Socket activation recipe

A socket + its on-demand service are two units with **distinct** `[Unit]`/`[Install]`
sections, so define them via `SYSTEMD_ROOTS` (top-level shares those sections and
cannot represent the pair):

```yaml
SYSTEMD_ROOTS: [mySock, mySvc]
mySock:
  SYSTEMD_SOCKET: my-daemon
  SYSTEMD_SOCKETS: {ListenStream: "%t/my-daemon.sock"}
  SYSTEMD_INSTALLS: {WantedBy: sockets.target}
mySvc:
  SYSTEMD_SERVICE: my-daemon
  SYSTEMD_ENABLE: false          # link only — the socket activates it
  SYSTEMD_UNITS:
    Requires: my-daemon.socket
    After: my-daemon.socket
  SYSTEMD_SERVICES:
    ExecStart: /usr/local/bin/my-daemon
```

This generates `my-daemon.socket` + `my-daemon.service`, plus
`install-socket-my-daemon-user.sh` (enables+starts the socket) and
`install-service-my-daemon-user.sh` (links the service only).

## Unit naming

By default the unit is named `{{NAME}}`. Override with `SYSTEMD_SERVICE` (or `SYSTEMD_SOCKET`, `SYSTEMD_MOUNT`, etc.):

```yaml
SYSTEMD_SERVICE: my-custom-name   # produces my-custom-name.service
```

Set to `True` to use the playbook NAME.

For instanced units (template units with `@`):

```yaml
SYSTEMD_INSTANCES: ["inst1", "inst2"]  # generates name@.service, enables name@inst1 name@inst2
```

## Multiple units (SYSTEMD_ROOTS)

To define multiple units of different types in one playbook, use nested dicts and `SYSTEMD_ROOTS`:

```yaml
SYSTEMD_ROOTS: [myMount, myAutoMount]

myMount:
  SYSTEMD_MOUNT: mnt-data
  SYSTEMD_MOUNTS:
    What: /dev/sda1
    Where: /mnt/data
    Type: ext4

myAutoMount:
  SYSTEMD_AUTOMOUNT: mnt-data
  SYSTEMD_AUTOMOUNTS:
    Where: /mnt/data
    TimeoutIdleSec: 300
```

Each root may also carry `SYSTEMD_ENABLE`, `SYSTEMD_START`, and
`SYSTEMD_INSTANCES` (overriding the top-level values). `SYSTEMD_ROOTS` units now
generate install scripts just like top-level units (see [Install scripts](#install-scripts)
and the [Socket activation recipe](#socket-activation-recipe)).

## Systemd targets and hooks

### Sleep / hibernate hooks

Systemd has sleep-related targets. Both system and user instances can use them:

| Target | When activated |
|---|---|
| `sleep.target` | Any suspend/hibernate/hybrid-sleep |
| `suspend.target` | Suspend to RAM |
| `hibernate.target` | Suspend to disk |
| `hybrid-sleep.target` | Suspend to RAM + disk |

For user-scope services, `systemd-logind` propagates the sleep state to the user instance via the `PrepareForSleep` D-Bus signal, which activates `sleep.target` in the user's systemd.

To run a oneshot action before sleep:

```yaml
USERMODE: True
SYSTEMD_UNITS:
  Before: sleep.target suspend.target hibernate.target hybrid-sleep.target
SYSTEMD_SERVICES:
  Type: oneshot
  ExecStart: /path/to/my-script
SYSTEMD_INSTALLS:
  WantedBy: sleep.target suspend.target hibernate.target hybrid-sleep.target
```

### Graphical session hooks

| Target | Use case |
|---|---|
| `graphical-session.target` | After user's graphical session is up |
| `graphical-session-pre.target` | Before graphical session starts |

### Network and filesystem targets

| Target | Use case |
|---|---|
| `network-online.target` | Wait for network connectivity |
| `network.target` | Network stack is up (not necessarily connected) |
| `local-fs.target` | Local filesystems mounted |
| `remote-fs.target` | Remote filesystems mounted |
| `multi-user.target` | System fully booted, multi-user ready |
| `default.target` | User session ready |

## Bypass flags

| Flag | Effect |
|---|---|
| `SYSTEMD_BYPASS: True` | Skip all systemd processing |
| `SYSTEMD_INSTALL_BYPASS: True` | Skip ETC_FILES generation and install scripts |
| `SYSTEMD_THUNK_BYPASS: True` | Skip the legacy `systemd.thunk.tasks` enable/restart |
| `SYSTEMD_ENV_BYPASS: True` | Skip the `SYSTEMD_ENV` manager-publishing injection |

## Publishing env vars to the manager (`SYSTEMD_ENV`)

A service often needs to expose a value to *other* processes, not just its own
unit environment — e.g. a socket path that shells and D-Bus-launched apps must
discover (watchman's `$WATCHMAN_SOCK`, ssh-agent's `SSH_AUTH_SOCK`). Declare:

```yaml
SYSTEMD_ENV:
  WATCHMAN_SOCK: "{{VAR}}/sock"
```

`vars_systemd_env.tasks` (vars phase, before unit generation) injects
`ExecStartPost` / `ExecStop` into `SYSTEMD_SERVICES` so the running service:

- **start** — `systemctl [--user] set-environment VAR=val ...`; in user scope
  also `dbus-update-activation-environment --systemd VAR=val ...` (propagates to
  the D-Bus activation environment so graphical apps inherit it).
- **stop** — `systemctl [--user] unset-environment VAR ...`.

Consumers then read it via `systemctl [--user] show-environment`. This
generalizes the ad-hoc `ExecStartPost` patterns previously hand-written in
`ssh-agent.srv.pb` (overhauled 2026-10-06 into [`ssh-agent.opt.pb`](../ssh-agent.opt.pb),
which no longer hosts a unit) and `mise.opt.pb`.

> **Scope semantics.** `SYSTEMD_ENV` is *manager-wide* publishing. For vars
> that should only be in the service's *own* environment, use `ENV` instead
> (which renders `env.export` + the unit's `EnvironmentFile`). `SYSTEMD_ENV` is
> for values other processes need to discover at runtime.

## Key files

| File | Purpose |
|---|---|
| `vars/systemd.yaml` | Defaults, type config, phrase lists, scope paths |
| `files/systemd.unit` | New-style section-based template (current) |
| `files/systemd.service` | Old-style phrase-based template (legacy) |
| `files/systemd/install-unit.sh` | Shared install helper script |
| `tasks/compfuzor/vars_systemd_unit.tasks` | Unit generation logic (ETC_FILES + BINS) |
| `tasks/systemd.unit.includes` | Legacy unit generation (being replaced) |
| `tasks/systemd.thunk.tasks` | Legacy enable/restart logic |
