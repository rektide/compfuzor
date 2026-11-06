---
type: DeploymentGuide
title: Deck Kanata via the standard playbook
description: Slim scalar profile, real-file binary, standard install-* steps and deliberate systemctl, wheel directory access, and the explicitly unverified early-boot symlink boundary.
resource: /doc/input/kanata-deck.md
status: active
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-10-20}
modified: {by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-11-06}
sources:
  - resource: opencode://ses_e71b7f925ffeEi3xAOeVlLgp1m
    title: Live activation findings — SteamOS uinput is ACL-managed; install-uinput.sh self-detecting bin added
  - resource: opencode://ses_ea4fa0969ffeKV9pvmlpfIuuns
    title: Operator-requested deck deployment, strict-symlink choice, wrapper retirement, and standard-install handoff
  - resource: opencode://ses_ea49e6efcffe1fSNWI2frqm6KQ
    title: g implementation and remote staging of the bounded wheel directory helper
  - resource: opencode://ses_ea499f988ffed9JlenvhSeEf9q
    title: g staging of a compatible Kanata binary, Caps registration, and the since-retired host wrapper
  - resource: opencode://ses_ea473219fffev3kXI1SEFwe9ox
    title: g correction of controller-side write-once/parent guards with divergent-filesystem tests
  - resource: opencode://ses_ea02cc3d6ffetnlVpQTmv94IFY
    title: g retirement of the host wrapper and activation helper; standard playbook, slim profile, and deck reconciliation
  - resource: opencode://ses_ea012aa39ffeKv5L8Cl5yuVJii
    title: g include-manifest migration on deck and block-in-file 1.0.2 target staging
  - resource: /vars/kanata-deck.yaml
    title: Scalar-only deck profile for the shared playbook
  - resource: /kanata.srv.pb
    title: Shared main service and CONFIG receiver
  - resource: /steamdeck-rw.srv.pb
    title: Bounded wheel directory helper
  - resource: /steamos-offload.srv.pb
    title: Persistence binds backing /usr/local, /etc/opt, and /srv
  - resource: /doc/input/kanata.md
    title: Shared service and independent CONFIG contributors
---

Host mechanics — persistence binds, srv-homing, wheel directories, bootstrap
and recovery — live in the [deck host guide](/doc/deck/README.md); this page
owns only the kanata slice.

# Current state

**Staged on `deck` through `~/.ansible/deck`; not activated.** No sudo, package
installation, input-device grab, or service start was performed during staging.
Only main and the Caps contributor are selected: no dial, BlueTurn, or Kinesis
instance. An earlier host wrapper (`kanata-deck.srv.pb`) and a bespoke
activation helper (`activate-deck.sh`) were **retired on 2026-10-21** — every
duty they performed is either a standard `install-*` step, the profile's
`ENV PATH`, or a deliberate `systemctl` invocation.

- `/usr/local/bin/kanata`: real executable (not a symlink), mode 0755, SHA-256
  `9c9b9f1f1730689725b9872c41661856f5652e70409392e42042d742584e23b6`, equal to
  the controller's patched `1.12.1-prerelease-1` build; target dependencies
  resolve and `--check` passes on the published keymap. Persistent via the
  `usr-local` bind (re-provision from the controller if ever deliberately
  removed).
- Main's masters live at `/etc/opt/kanata-main` (the same physical bytes as the
  offload backing through the existing bind). The published `kanata.kbd` is mode
  0644 and is a kanata-native **include manifest** (see the [main
  guide](/doc/input/kanata.md#composable-native-keymaps)): seeded frame plus
  block-in-file-maintained `;;`-commented blocks carrying the registered Caps
  stanza, parser-valid via the target binary.
- `/etc/opt/kanata-caps-main` holds the independent contributor and installer;
  its basemap stanza is registered under `kanata/basemap.d/`.
- `/usr/local/bin/block-in-file` (v1.0.2 standalone, sha256
  `d74801eb220dc519a70dcdf55ebd21a2b8626af1a68552e37049860759d3fd22`) —
  required on the target for manifest assembly; replaces a stale 2025 shim.
- Node exists only at
  `/home/deck/.local/share/mise/installs/node/26.8.2/bin/node`. The profile's
  `ENV PATH` pins that direct binary (never a mise shim) so every generated bin
  — `links.mjs`, `config-remote.mjs`, the installers — runs under `sudo` too. A
  future Node upgrade is a one-line profile change.
- Unit, sysusers, config, and udev-rule links are **unapplied**: `links.mjs
  status` reports exactly the four standard system records, all missing.
  `_kanata` does not exist; `kanata.service` is not loaded.

# Operator handoff

The wheel directories are already provisioned (`/etc/opt`, `/opt`, `/srv`,
`/usr/local/bin`, `/etc/systemd/system`, `/etc/udev/rules.d`, `/etc/sysusers.d`,
`/etc/kanata` — roots only, `root:wheel` with group write). As of 2026-10-21 the
helper is composed into steamdeck-rw's root installer — one `sudo
/srv/steamdeck-rw-main/bin/install.sh` unlocks, provisions pacman keys, and
wheels those roots; the standalone `install-wheel.sh` remains for re-wheeling
after a reset alone. Remaining steps on the deck:

```sh
bash /srv/kanata-main/bin/install-link-records.sh   # as deck: config, udev rule, unit, sysusers links
sudo bash /srv/kanata-main/bin/install-sysusers.sh  # _kanata identity + input membership
sudo systemctl enable --now kanata.service          # deliberate start; the unit pulls in modprobe@uinput
```

`install-link-records.sh` needs no sudo because every destination root is
wheel-writable. Enabling/starting is a separate deliberate verb: the compositor
links the unit before the config link, and starting a keyboard remapper is the
user-visible moment worth choosing. Granting wheel write access to system
configuration is root-equivalent control — the operator-selected permission
model, not a privilege sandbox. `_kanata` is **not** in `wheel`.

After activation, inspect `systemctl status kanata.service` and test physical
Caps tap Escape / hold Control. Parser checks do not establish keyboard feel.

**udev caveat:** nothing in the standard flow reloads udev rules for the
current session. The 2026-11-05 activation surfaced the real SteamOS shape:
`/dev/uinput` is **ACL-managed** (`root:root`, `group::---`, named users
`deck` + `brltty`) — the input-group grant is not enough on an in-place
node, because a surviving `group::---` ACL entry denies group members even
after the udev rule sets `GROUP=input`. `bin/install-uinput.sh` (rendered
with main) is the self-detecting fix: noop when access already works,
otherwise reload+trigger the rule, then fall back to
`setfacl -m g:input:rw-` if the ACL still denies, then restart the daemon.
A fresh node at boot should carry clean group bits from the rule; the bin
covers the linked-but-never-applied case and the ACL residue.

# Strict symlinks: selected, not boot-certified

The operator explicitly selected **strict symlinks**, including the unit,
sysusers declaration, and udev rule. No copy fallback or automatic repair service
exists.

Observed boot timestamps put `systemd-udevd` active at about 2.35 seconds and
`home.mount` at about 3.20 seconds, with `srv.mount` following; the custom
`/usr/local` and `/etc/opt` binds mount later still. An early consumer can
therefore encounter a symlink whose persistent master is not yet available.
RequiresMountsFor (now two lines in the shared unit: `/usr/local`,
`/etc/opt/kanata-main` — no-ops where those are not mount points) orders the
daemon start after the binds backing its binary and config once the unit is
loaded; it cannot make an unavailable unit file discoverable during the initial
manager transaction. **Reboot behavior remains unverified.** A boot-order
solution needs a separate deliberate choice; strict links are not represented
as a boot-safe substitute for root-filesystem copies.

# Re-rendering

**Remote write-once guard issue found and fixed during staging:** the shared
filesystem writer used the controller's `exists` test for target files. A
bypassed remote rerender briefly replaced the published keymap with its
bootstrap; the Caps installer immediately restored the original validated
aggregate. [The writer](/tasks/compfuzor/fs_hierarchy.tasks) now uses
target-side `stat` for both destination and parent guards. Divergent-filesystem
regressions passed, and the real-deck rerender after wrapper retirement
completed with the keymap byte-identical — no restore needed.

Main renders directly with the slim scalar profile:

```sh
ansible-playbook -i ~/.ansible/deck kanata.srv.pb -e @vars/kanata-deck.yaml
```

The profile must stay **scalar-only**: `LINKS`, `BINS`, `ETC_FILES`, or
`SYSTEMD_UNITS` passed through `-e` would outrank the framework's `set_fact`
merges and silently freeze out generated tooling (the deck test fences this).
Copy the binary to `/usr/local/bin/kanata` before any Caps re-registration —
the validate hook invokes `KANATA_BIN`, whose default is that path. The profile
pins `ENV PATH` to the direct mise node; that override drops the framework's
`LINKS_JSON`/`STATUS_DIRS` env entries (links.mjs falls back to
`$DIR/links.json`, which is the same file).

Render Caps separately; never pass the main profile to it:

```sh
ansible-playbook -i ~/.ansible/deck kanata-caps.etc.pb \
  -e '{"BECOME": false, "DIRMODE": "0755", "PKGS_BYPASS": true, "APT_BYPASS": true, "BINS_RUN_BYPASS": true, "GLOBAL_BINS_BYPASS": true, "SYSTEMD_THUNK_BYPASS": true}'
```

Use a typed JSON boolean for `BECOME`; the string `-e BECOME=false` is not
equivalent in the current permission calculation. Registration of a revised
Caps contributor remains its own explicit
`install-kanata.sh /srv/kanata-main` with receiver write permission, followed
by a deliberate reload/restart. Re-rendering material alone activates nothing.

# Verification boundary

[Deck profile tests](/tests/kanata-deck/render.test.py) cover the scalar-only
fence, `ENV PATH` in the rendered env, the two `RequiresMountsFor` unit lines,
the exact four-record link plan (no deck aliases), the standard bin surface
(no activation helper), and the once-true 0644 bootstrap through a rerender.
[Wheel helper tests](/tests/integration/steamdeck_rw_wheel.test.py) cover the
exact directory set, safe argument handling, unchanged descendants, and
decoupling from the package/root-unlock installer. Real deck staging validated
the binary, dependencies, and published Caps keymap. None of this claims actual
root activation or a successful reboot.

[Remote file-guard coverage](/tests/integration/fs_hierarchy_once_guard.test.py)
proves both divergence directions (controller absent/target present and the
inverse), preservation of existing parent modes and dangling once symlinks, and
unchanged authoritative/lineinfile behavior. Related Kanata, links, container,
and offload suites passed after the correction.
