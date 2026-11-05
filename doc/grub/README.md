---
type: Reference
title: Standalone GRUB configuration receiver
description: Ordered CONFIG contributions for GRUB defaults and kernel arguments, with separate staging, native publication and checked menu regeneration.
resource: /doc/grub/README.md
status: active
modified: {at: '2026-11-05', by: 'model:openai/gpt-6.1-sol#high'}
sources:
  - resource: opencode://ses_e61f4a277ffedFDNqffaqdzpDe
    title: Commission standalone GRUB ownership and general misebin helpers; implement and test receiver/contributor staging without deployment
  - resource: /grub.etc.pb
    title: Receiver declarations and explicit action boundaries
  - resource: /zim2.opt.pb
    title: Named remote CONFIG input collections and domain-owned installation precedent
  - resource: /opencode.src.pb
    title: Separate canonical inputs, application configuration and explicit activation precedent
  - resource: /doc/config/consumer-toolkit.md
    title: CONFIG assembly, external processors and remote input administration
  - resource: /doc/misebin.md
    title: Argument-bearing helper selection and target tool pins
---

# Standalone GRUB receiver

[`grub.etc.pb`](/grub.etc.pb) is a configuration toolkit for an **already
installed Debian-style GRUB** whose generator sources `/etc/default/grub.d/*.cfg`.
It is not tied to compression, Btrfs, nano or workhorse. Verify the VPS's
generator/drop-in convention before deployment; some distributions use
different paths and commands.

No current machine has been switched to GRUB, and this toolkit has not been
deployed to the VPS. Nano and workhorse retain systemd-boot. Verification in
this pass is local/scratch, including mocked generation/failure paths—not a
claim that a VPS has booted the resulting configuration.

This is separate from the older [grub-hybrid playbook](/grub-hybrid.pb), whose
installer writes EFI/BIOS bootloader material. That is not invoked, reused as
an activation shortcut, or changed by this configuration-only toolkit.

## Ownership and phases

```text
producer JSON files -> receiver etc/grub.d/*.json
  -> CONFIG assembly/validation -> etc/grub-defaults.cfg
  -> install -> /etc/default/grub.d/90-compfuzor.cfg
  -> apply -> checked candidate -> /boot/grub/grub.cfg
```

The receiver owns its input collection, one native defaults drop-in, and the
explicit regeneration action. Other native drop-ins and `/etc/default/grub`
remain untouched. The existing distro generator retains responsibility for
menu entries, kernels, recovery entries, and `/etc/grub.d` scripts.

1. **Render** stages tools and declarations under `/etc/opt/grub-main`.
   `BINS_RUN_BYPASS=true` prevents generated actions from running.
2. **Assemble** selects ordered inputs and validates the candidate shell
   fragment through CONFIG's existing transaction. It does not publish it.
3. **Install** assembles and atomically publishes one receiver-owned native
   defaults fragment. It refuses to overwrite an unmanaged file or symlink
   at that owned pathname. It does not regenerate the menu.
4. **Apply** checks that the installed fragment matches the current inputs,
   runs `grub-mkconfig -o CANDIDATE`, checks it with `grub-script-check`, and
   only then replaces the existing regular `grub.cfg`. A no-clobber copy of
   the previous configuration is retained beside it. No automatic pruning.

It never invokes `grub-install`, writes boot sectors/firmware settings, or
reboots. Once the native fragment is installed, a later **distribution**
kernel/package hook invoking `update-grub` can consume it independently of
this toolkit. Native files named later than our `90-` drop-in may override it.

## Basic use on the intended GRUB host

Run from the Compfuzor checkout with normal inventory/privilege settings:

```sh
ansible-playbook -i 'localhost,' -c local grub.etc.pb
cd /etc/opt/grub-main
bash bin/assemble-grub.sh
# Inspect etc/grub-defaults.cfg before publishing.
sudo bash bin/install.sh
bash bin/status.sh
# Keep working console/rescue access on a VPS before changing boot menus.
sudo bash bin/apply.sh
```

Parameters: `GRUB_DEFAULTS_DIR`, `GRUB_DROPIN_NAME`, `GRUB_CFG`,
`GRUB_MKCONFIG`, `GRUB_SCRIPT_CHECK`. Defaults are Debian-style. The menu
path must already be a regular file, not a symlink; point `GRUB_CFG` at the
intended real path explicitly. Apply is not bootloader bootstrapping.

`status-grub.sh` compares installed native defaults with a freshly assembled
candidate using CONFIG, without publishing. Aggregate status also includes
canonical CONFIG status. This checks our defaults, **not** whether every
foreign input has been reflected in `grub.cfg`, nor whether a future reboot
will succeed.

## Contribution data

Local playbook variables `GRUB_SETTINGS`, `GRUB_KERNEL`,
`GRUB_DEFAULT_KERNEL`, and `GRUB_ROOTFLAGS` form `grub.d/00-local.json`.
Other deployments supply ordinary JSON files:

```json
{
  "settings": {
    "GRUB_TIMEOUT_STYLE": "menu",
    "GRUB_TIMEOUT": 5
  },
  "kernel": {
    "set": {"loglevel": "4"},
    "add": ["console=tty0", "console=ttyS0,115200n8"]
  },
  "default_kernel": {
    "remove": ["quiet"]
  },
  "rootflags": {
    "set": {"compress": "zstd:5"}
  }
}
```

- `settings`: literal single-line scalar values for `GRUB_*` variables.
  Later selected files override earlier values. The two kernel command-line
  variables must use the structured fields instead.
- `kernel`: operations on `GRUB_CMDLINE_LINUX` (all Linux entries).
- `default_kernel`: operations on `GRUB_CMDLINE_LINUX_DEFAULT` (normal entries).
- `rootflags`: compose comma-separated root mount options across both existing
  command-line variables into one final token on `GRUB_CMDLINE_LINUX`.

Within an argument field: `remove` deletes all instances of named keys;
`set` replaces a key (a value of `true` means a bare flag); `add` adds exact
tokens without removing siblings of the same key. This preserves repeated
`console=` arguments. Operations run remove, then set, then add, in each
selected file's order. `rootflags` supports set/remove only.

Rootflags composition here happens when defaults are sourced, not separately
inside every generated menu entry. A global `subvol=` policy can conflict with
snapshot/recovery scripts that select different subvolumes per entry. Review
the generated menu and those scripts before using that policy on such a host;
syntax checking alone cannot prove that its root selection will boot.

Foreign quoted kernel arguments are preserved without shell evaluation.
Structured `set` values can contain spaces. `add` accepts bare tokens only;
rootflags values must be bare and comma-free. Quoted/spaced pre-existing
rootflags cause a loud error during sourcing rather than guessed rewriting.
There is no raw-shell contribution escape hatch in this initial interface;
expert native drop-ins can remain separately managed outside our owned file.

## Ordinary receiver registration

```sh
node /etc/opt/grub-main/bin/config-remote.mjs put contributions \
  /path/to/producer/grub.json 50-producer.json
node /etc/opt/grub-main/bin/config-remote.mjs disable contributions 50-producer.json
node /etc/opt/grub-main/bin/config-remote.mjs enable contributions 50-producer.json
node /etc/opt/grub-main/bin/config-remote.mjs remove contributions 50-producer.json
```

This is the existing CONFIG named-input interface, not a new registry or SSH
transport. Put links the producer file and rebuilds **canonical staged output
only**. Failed rebuilds restore the prior registration. Initial registration
is enabled in this receiver; subsequent puts retain its enabled/disabled state.
Inputs follow CONFIG's deterministic ordering. Disable/remove changes staging;
install/apply remain explicit. Re-rendering a linked producer alone does not
watch/rebuild the receiver automatically.

[Compression](/doc/compress/README.md#optional-grub-receiver-contribution) is
the first adopter. With `COMPRESS_BOOTLOADER=grub`, its ordinary install lane
registers `50-compress-etc-fstab.json` in `COMPRESS_GRUB_RECEIVER` (default
`/etc/opt/grub-main`). It contributes compression and the explicit root
subvolume policy, and deliberately removes conflicting `ro`/`subvolid`
options. It no longer owns a native GRUB drop-in or menu regeneration.
Current systemd-boot hosts do not compose this registration leaf.

## Shared implementation and checks

The receiver uses [CONFIG](/doc/config/README.md) for input selection,
candidate handling, validation, rollback, and remote registration. A small
[external processor](/files/grub/assemble.ts) supplies GRUB-specific argument
semantics and emits a standalone shell fragment; Node/mise are not needed
when GRUB later sources the installed fragment. Domain shell actions handle
privilege, native publication and menu activation—not a second config engine.

[misebin](/doc/misebin.md) supplies a capability-checked Node pin for this
raw-TS processor. [Unit tests](/tests/grub/assemble.test.ts) source real
generated fragments and check quoting, repeated tokens, rootflags and
idempotence. [Integration tests](/tests/integration/grub.test.py) render the
real receiver and compression producer, register/disable/enable/roll back
contributions, publish into scratch paths, and exercise mocked successful,
unchanged, generator-failure and checker-failure menu replacements. No actual
bootloader install or live machine activation is part of those tests.

From the checkout: `pnpm check:grub` and `pnpm test:grub`. The compression
producer's independent regression remains
`python3 tests/integration/compress.test.py`.
