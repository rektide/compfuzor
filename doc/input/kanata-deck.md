---
type: DeploymentGuide
title: Deck Kanata staging and strict-symlink activation
description: Staged binary, independent Caps contribution, wheel directory access, manual root activation, and the explicitly unverified early-boot symlink boundary.
resource: /doc/input/kanata-deck.md
status: active
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-10-20}
sources:
  - resource: opencode://ses_ea4fa0969ffeKV9pvmlpfIuuns
    title: Operator-requested deck deployment, strict-symlink choice, boot-order inspection, and staged activation handoff
  - resource: opencode://ses_ea49e6efcffe1fSNWI2frqm6KQ
    title: g implementation and remote staging of the bounded wheel directory helper
  - resource: opencode://ses_ea499f988ffed9JlenvhSeEf9q
    title: g staging of compatible Kanata binary, host wrapper, Caps registration, and manual activation helper
  - resource: opencode://ses_ea473219fffev3kXI1SEFwe9ox
    title: g correction of controller-side write-once/parent guards with divergent-filesystem tests and an unchanged real-deck rerender
  - resource: /kanata-deck.srv.pb
    title: Main host-wrapper declarations and symlink plan
  - resource: /vars/kanata-deck.yaml
    title: Typed staging settings and deck paths
  - resource: /files/kanata/activate-deck.sh
    title: Explicit root-only activation boundary
  - resource: /steamdeck-rw.srv.pb
    title: Bounded wheel directory helper
  - resource: /steamos-offload.srv.pb
    title: Persistent master layout precedent, distinct from measured boot-time availability
  - resource: /doc/input/kanata.md
    title: Shared service and independent CONFIG contributors
---

# Current state

**Staged on `deck` through `~/.ansible/deck`; not activated.** No sudo, package
installation, input-device grab, or service start was performed during staging.
Only main and the Caps contributor were selected: no dial, BlueTurn, or Kinesis
instance.

- `/srv/kanata-runtime/kanata`: real executable, mode 0755, copied from the
  controller's already-built patched binary. Target dependencies resolve and
  `--version` reports `1.12.1-prerelease-1`.
- Binary SHA-256, equal on controller and deck:
  `9c9b9f1f1730689725b9872c41661856f5652e70409392e42042d742584e23b6`.
- `/srv/kanata-main/bin/kanata` is already a symlink to that persistent binary.
- Main's masters live at
  `/home/.steamos/offload/etc/opt/kanata-main`, also visible through the existing
  `/etc/opt` bind. The published `kanata.kbd` is mode 0644 and passed the native
  parser with the registered Caps Escape/Control contribution.
- `/etc/opt/kanata-caps-main` holds the independent contributor and installer.
- Node already exists at
  `/home/deck/.local/share/mise/installs/node/26.8.2/bin/node`. Configuration
  commands use this real binary, not a mise shim. Activation will add the
  `/usr/local/bin/node` command symlink; a future Node upgrade needs a deliberate
  profile update.

The system unit/config/rule/sysusers-declaration links and global command aliases remain
unapplied until the operator runs activation. The staging link plan had one
healthy runtime alias and six missing root-side records, as expected.
An actual `namei -l` audit confirmed the daemon's config path has no symlink
through `/home`, its file is 0644, and the binary's `/srv` path has the required
directory search and executable-file permissions. Those targets need no further
chmod for `_kanata`; wheel changes are for installing the remaining aliases.

# Operator handoff

> **2026-10-21 reversal.** The wheel helper below was removed by operator
> decision (`install-wheel.sh` deleted from steamdeck-rw.srv.pb; recover.sh no
> longer re-wheels dirs). Live deck directories were reverted to `root:root`
> without group write. Renders and root-side installs on Deck now run under
> sudo directly — the bounded no-passwordless-sudo workaround is retired.
> This section is retained as the historical record of the activation.

Run on the deck:

```sh
/srv/steamdeck-rw-main/bin/install-wheel.sh
sudo /srv/kanata-main/bin/activate-deck.sh
```

The first command creates missing declared directories and makes only these
directory roots group-writable by `wheel`:

```text
/etc/opt                 /srv
/usr/local/bin          /etc/systemd/system
/etc/udev/rules.d        /etc/sysusers.d
/etc/kanata
```

It is manual, whitespace-safe for explicit directory arguments, and neither
recursive nor world-writable. Symlinks themselves need no chmod. Their targets
need read/execute access as appropriate, and their containing directories need
write/search access for installation. `_kanata` is **not** added to `wheel`.
Granting wheel write access to system configuration is root-equivalent control;
that is the operator-selected permission model, not a privilege sandbox.

Rewheel does not authorize account creation, kernel module loading, udev reload,
or systemd management. The second command therefore still needs actual root
execution. It applies the declared symlinks, creates the `_kanata` identity and
input membership, loads uinput, reloads/triggers its rule, revalidates the selected
keymap, checks config/uinput access as `_kanata`, and enables/restarts **only**
`kanata.service`. Conflicting foreign `/usr/local/bin/kanata` or `node` entries
are refused rather than overwritten. No cleanup or other input service takeover
is inferred.

After activation, inspect `systemctl status kanata.service` and test physical Caps
tap Escape / hold Control. Parser checks do not establish keyboard feel or prove
the daemon remains healthy after its startup delay.

# Strict symlinks: selected, not boot-certified

The operator explicitly selected **strict symlinks**, including the unit,
sysusers declaration, and udev rule. No copy fallback or automatic repair service
was added.

Observed boot timestamps put `systemd-udevd` active at about 2.35 seconds and
`home.mount` at about 3.20 seconds, with `srv.mount` following. An early consumer
can therefore encounter a symlink whose persistent master is not yet available.
The physical backing path avoids depending on the later `/srv` or `/etc/opt`
bind for finding the master, but does **not** make `/home` available earlier.
The [offload playbook's varsets](/steamos-offload.srv.pb) provide the storage
layout precedent; persistent placement alone is not evidence of early-boot
availability on this target.

Main's `RequiresMountsFor` orders its runtime aliases after their mounts once the
unit has been loaded; it cannot make an unavailable unit file discoverable during
the initial manager transaction. Activation's explicit udev reload and systemd
daemon reload establish the current session only. **Reboot behavior remains
unverified.** A later boot-order solution needs a separate deliberate choice;
strict links are not represented as a boot-safe substitute for root-filesystem
copies.

# Re-rendering

**Remote write-once guard issue found and fixed during staging:** the shared
filesystem writer used the controller's `exists` test for target files. A bypassed
remote rerender briefly replaced the published keymap with its bootstrap; the
Caps installer immediately restored the original validated aggregate.
[The writer](/tasks/compfuzor/fs_hierarchy.tasks) now uses target-side `stat` for
both destination and parent guards, retaining existing once-file bytes and
metadata. Divergent-filesystem regressions and a real remote scratch test passed.
One subsequent deck main rerender completed with `changed=0`, no Caps installer
or restore, and an identical full master-tree fingerprint. The published config
remained mode 0644 with SHA-256
`f12aeb997343848123a10c7b08f9a7f6808fa869acd73d6f27085a9b434206c9`.

Use the wrapper plus its typed scalar profile for main:

```sh
ansible-playbook -i ~/.ansible/deck kanata-deck.srv.pb -e @vars/kanata-deck.yaml
```

Declaration overrides belong in the wrapper: passing `LINKS`, `BINS`, or
`ETC_FILES` through `-e` would outrank the framework's `set_fact` merges and
silently freeze out generated tooling. The profile keeps package/bin execution,
global-bin installation, and systemd activation bypassed.

Render Caps separately; do **not** pass the main profile, which pins main's
`ETC` tree:

```sh
ansible-playbook -i ~/.ansible/deck kanata-caps.etc.pb \
  -e '{"BECOME": false, "DIRMODE": "0755", "PKGS_BYPASS": true, "APT_BYPASS": true, "BINS_RUN_BYPASS": true, "GLOBAL_BINS_BYPASS": true, "SYSTEMD_THUNK_BYPASS": true}'
```

Use a typed JSON/YAML boolean for `BECOME`; the string `-e BECOME=false` is not
equivalent in the current permission calculation. Re-rendering material does not
itself activate the daemon. Once global aliases are installed, register a revised
Caps contributor with its normal explicit `install-kanata.sh /srv/kanata-main`
command using receiver write permission, then deliberately reload/restart.

# Verification boundary

[Deck profile/helper tests](/tests/kanata-deck/render.test.py) cover isolated
rendering, the exact link plan and unit fields, native parser/static systemd
checks, helper syntax and unprivileged refusal, and a stubbed root command
sequence. [Wheel helper tests](/tests/integration/steamdeck_rw_wheel.test.py)
cover the exact directory set, safe argument handling, unchanged descendants,
and decoupling from the package/root-unlock installer. Real deck staging also
validated the binary, dependencies, and published Caps keymap. None of this
claims actual root activation or a successful reboot.

[Remote file-guard coverage](/tests/integration/fs_hierarchy_once_guard.test.py)
also proves both divergence directions (controller absent/target present and the
inverse), preservation of existing parent modes and dangling once symlinks, and
unchanged authoritative/lineinfile behavior. Related Kanata, links, container,
and offload suites passed after the correction.
