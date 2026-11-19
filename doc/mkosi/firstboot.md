---
type: Guide
title: Selective first-boot configuration for offline clones
description: Inspect and selectively remove basic systemd-firstboot settings without changing clone identity, boot policy, credentials, or accounts.
resource: /doc/mkosi/firstboot.md
status: draft
modified: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-19}
sources:
  - resource: 'opencode://ses_e0c34931bffeJht4tXudwkdQ8q'
    title: Implement the standalone offline identity primitive and use it in provisioning
  - resource: 'opencode://ses_e0cf70656ffeM6PVl36wn6zxJi'
    title: Audit Debian systemd and mkosi, test native firstboot on scratch, implement and verify selective reset
  - resource: /files/seedctl/firstboot.ts
    title: Catalog, selector evaluation and offline write checks
  - resource: /files/seedctl/provision.ts
    title: Existing first-install setup and verification of a new writable slot
  - resource: /files/seedctl/identity.ts
    title: Separate clone identity and machine-ID arming procedure
  - resource: /mkosi.src.pb
    title: Toolkit packaging and build-time root password settings
  - resource: https://github.com/systemd/systemd/blob/8cc40e0c5e9234bf45084751ac53b1fbfe70b492/src/firstboot/firstboot.c
    title: systemd v262 configuration and blanket reset implementation
  - resource: https://github.com/systemd/systemd/blob/8cc40e0c5e9234bf45084751ac53b1fbfe70b492/units/systemd-firstboot.service
    title: systemd v262 first-boot unit conditions, prompts and credential imports
  - resource: https://github.com/systemd/systemd/blob/8cc40e0c5e9234bf45084751ac53b1fbfe70b492/man/machine-id.xml
    title: systemd v262 machine-ID and first-boot detection semantics
---

# Selective first-boot configuration for offline clones

Use `seedctl firstboot` to remove particular settings from a **writable offline
clone** that should not inherit them. Use the [identity helper](/doc/mkosi/toolkit.md#arm-first-boot-on-a-clone)
separately if the clone needs its next boot marked as first boot. Neither
operation is a factory reset.

```sh
seedctl firstboot list
seedctl firstboot list --include '/etc/*.conf' --include timezone --exclude vconsole

seedctl firstboot plan --root /mnt/clone --include '/etc/*' --exclude hostname --json
sudo seedctl firstboot reset --root /mnt/clone --include '/etc/*' --exclude hostname
seedctl firstboot plan --root /mnt/clone --include '/etc/*' --exclude hostname
```

`list` works without a target. `plan` inspects file types and presence but makes
no changes. Both default to displaying all catalog entries. `reset` requires
at least one explicit include, plus the same explicit `--root` as `plan`.
Each include adds matching entries; each exclude removes matching entries
even if an include appears later. Quote globs; matching is case-sensitive,
using `*`, `?`, or `**`. A selector without `/` matches IDs (e.g. `timezone`
or `*`); a selector with `/` matches target-relative paths, with or without
the leading slash. Every selector must match at least one entry in the whole
catalog; no filesystem globbing or user-supplied unlink paths are used.

| ID | Exact target leaf | Effect of removal |
| --- | --- | --- |
| `locale` | `/etc/locale.conf` | Removes the whole file, not just `LANG` or `LC_MESSAGES`. |
| `vconsole` | `/etc/vconsole.conf` | Removes the whole virtual-console policy, not just `KEYMAP`. |
| `timezone` | `/etc/localtime` | Removes a regular timezone file or the symlink itself, never the zoneinfo referent. |
| `hostname` | `/etc/hostname` | Removes the static name. The default service does not prompt for a replacement hostname. |

The report shows `would-remove` in a plan, `removed` after an unlink,
`missing` if absent, or `skipped` with the reason. Directories, hardlinks,
special files and symlink leaves other than `/etc/localtime` are skipped.
An apply error stops reset, reports the failed entry and any earlier removals,
and exits nonzero. There is no rollback. Check the report even if exit status
is zero. `--json` is available in all three modes and includes no file contents.

Run on the host or a rescue system, not inside the target. Name a canonical
absolute path, without symlink components or a trailing slash. Do not use the
running root, Btrfs top level, retained receive parent, or another snapshot you
intend to keep. The tool checks the visible mount namespace, refuses the live
root and inode aliases of live directories, rejects stacked mounts on the path
and mounted descendants (including bind-mounted leaves), and anchors unlinks
to a held, non-symlink target `/etc`. A read-only mount can be planned but not
reset; filesystem-enforced read-only subvolumes and other immutable state cannot
be changed. A plan does not test the ability to write. The operator must ensure
the clone is quiescent and not active in another VM, container or mount namespace.
This is not a sandbox for a tree being concurrently modified.

## Where first-boot behavior comes from

- **mkosi builds some settings in advance.** Installed mkosi 27.1's
  `run_firstboot` calls `systemd-firstboot --root=/buildroot --force` with
  settings supplied to the builder and also stages supported credentials in
  `/usr/lib/credstore/` (not a hostname credential in that mkosi version).
  Its install path writes `uninitialized` if `/etc` exists and no machine ID has
  already been created, unless an explicit `MachineID=` was requested. The
  current playbook supplies a build-time root password in its build path; do
  not assume the template leaves all settings unset until first boot. Review
  password and credential provisioning separately before distributing clones.
- **`seedctl provision` arms the new writable slot, not the source.** It uses
  the same built-in policy as `seedctl identity arm --root SLOT` and verifies
  the cleanup and exact `uninitialized\n` marker. Preview the fixed policy on
  a standalone clone using `seedctl identity plan --root DIR`. This is appropriate for a copied, populated root:
  PID 1 sees the marker and detects first boot, with the existing file available
  for a temporary bind mount if necessary. A missing ID also qualifies as first
  boot, but may require creating the file early. An **empty** file allows machine
  ID initialization but does **not** satisfy `ConditionFirstBoot=yes`.
  `seedctl firstboot reset` never writes, truncates or unlinks this file; there
  is no change to the default provisioning policy.
- **Boot-time settings are separate from identity.** The audited Debian
  `systemd-firstboot.service` is gated by `ConditionFirstBoot=yes` and writable
  `/etc`. It can prompt for locale, local-console keymap, timezone and an
  unconfigured root password. It imports credentials, including
  `firstboot.hostname` on systemd 262, and ordinarily leaves already configured
  files/settings alone. A mask, credentials, headless configuration, missing
  locale/keymap data or a fallback may change what happens on boot. Removing a
  leaf neither triggers first boot nor promises a prompt or regeneration.
- **Other components own clone state.** `seedctl identity`, not `systemd-firstboot`,
  clears a copied D-Bus ID, SSH host keys, random seed, host credential secret
  and persistent journals for the clone policy. The relevant boot services
  generate/use those artifacts independently. None are in the reset catalog.
  Account databases (`passwd`, `shadow`, `group`, `gshadow`), `authorized_keys`
  and credential stores are never reset by this interface. The upstream root
  account options edit an account; they do not justify removing databases.

## Audit and verification

Debian's installed `systemd-firstboot` 262-1 help and manual were checked
against the matching upstream `v262` source. In a disposable root the binary's
explicit `--locale`, `--keymap`, `--timezone` and `--hostname` options wrote the
four catalog leaves; it created `/etc/localtime` as a relative zoneinfo symlink.
In that scratch root `--reset` removed those leaves **and** `/etc/machine-id`
and `/etc/kernel/cmdline`. It did not remove account databases, `/etc/machine-info`
or `/etc/default/locale`. Seedctl does not invoke `--reset`: the kernel cmdline
is boot policy, and `--machine-tags` can affect only one field of shared
`machine-info`. Distro-specific alternatives such as `/etc/default/locale` and
`/etc/timezone`, drop-ins and other fallback configuration are not cataloged.

The [offline tests](/tests/integration/seedctl-firstboot.test.ts) check filters,
read-only planning, reruns, preservation sentinels and unsafe leaf types. On
Linux with user/mount namespaces available, they also exercise bind-mount and
read-only mount guards. Run with the same Node major as the shipped toolkit:

```sh
node --test tests/integration/seedctl-firstboot.test.ts tests/integration/seedctl-provision.test.ts
pnpm check:type
```

The seed A→B QEMU qualification used a **separate minbase test fixture** with
`systemd-firstboot.service` masked. It is evidence for the provisioning and
PID 1 identity path, not for firstboot prompts or setting recreation on the
real mkosi template. To check that separately, use a fresh disposable copy of
the real template, inspect its unit mask, boot cmdline and credential **names**,
and record the offline plan and marker. Boot normally, then inspect
`systemd-id128 machine-id`, `systemctl status systemd-firstboot.service` and
`journalctl -b -u systemd-firstboot.service`; compare the intended locale,
keymap, time zone and static hostname with the observed settings. Do not use
`first-boot-complete.target` as a trigger or change masks in the retained source.
