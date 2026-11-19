---
type: Guide
title: Shared mkosi image toolkit
description: Repart and generic compression tools on desktop, desktop-tree, and disk without adopting builder host policy or changing boot layout.
resource: /doc/mkosi/toolkit.md
status: draft
modified: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-05}
sources:
  - resource: opencode://ses_e150719e5ffefVD8Rt4TRLlE37
    title: Operator clarification, first seedctl live assessment and shared host/guest packaging
  - resource: /design/mkosi-kernel-sync/pipeline0.gpt62sol.md
    title: Review of deployment state, receipts, mount ownership and safe stopping points
  - resource: opencode://ses_e0deb7e87ffeFYzbod7lqvrcWV
    title: Ship the offline identity reset helper and document native first-boot regeneration
  - resource: opencode://ses_e537a36fbffeTNOJvoiIZjySqo
    title: Implement shared image toolkit packaging and isolated render, parser, runtime-boundary, and offline compression tests
  - resource: /mkosi.src.pb
    title: Shared mkosi include, canonical payload wiring, and image wrapper
  - resource: /files/mkosi/toolkit.postinst.sh
    title: Private Node installation and actual guest executable probes
  - resource: /files/compress/fstab-options.ts
    title: Existing explicit-file fstab editor
  - resource: /files/compress/status-fstab-options.ts
    title: Existing desired-versus-deployed fstab reporter
  - resource: /tests/integration/test_mkosi_toolkit.py
    title: Isolated packaging and runtime-boundary checks
---

# Shared mkosi image toolkit

`desktop`, `desktop-tree`, and `disk` include the same `mkosi.toolkit/`
directory. Mkosi's directory include discovers its `mkosi.extra/` and
`mkosi.postinst`; this was checked against the installed mkosi parser, not
assumed from the configuration spelling.

## Interfaces

| Guest command | Payload | Purpose |
| --- | --- | --- |
| `/usr/local/bin/repart` | Canonical `files/repart/repart.ts` and six current kit definition files | The complete current repart command surface, including future source updates |
| `/usr/local/bin/fstab-options` | Canonical `files/compress/fstab-options.ts` | Explicit per-mount edits or a caller-supplied JSON policy against an existing fstab |
| `/usr/local/bin/status-fstab-options` | Canonical `files/compress/status-fstab-options.ts` | Compare a caller-supplied desired policy with a selected fstab |
| `/usr/local/bin/identity.sh` | Canonical `files/mkosi/identity.sh` | Clear clone identity and arm systemd first boot on an offline target |
| `/usr/local/bin/seedctl` | [seedctl source](/files/seedctl/cli.ts) and private Node | Inspect the running seed and compare its boot selectors with the defaults |

Repart's existing `/opt/repart-main/bin/repart` entrypoint remains available;
it invokes the opaque source at sibling `repart.ts` through the private runtime.
Definitions stay under `/opt/repart-main/etc/defs/`; durable state stays under
`/opt/repart-main/var/`. `image.sh` preserves the entire shared extra tree
while rendering build-time partition definitions. Guest `@TOKEN@` strings are
not accidentally bound to the builder's date, architecture, or source mount.

The shared package list explicitly includes `btrfs-progs`, `systemd-repart`,
`util-linux`, `fdisk`, `mount`, and `coreutils`, plus shell/download dependencies.
Having `systemd` installed alone is not proof that Debian's split-out
`systemd-repart` executable exists. Individual operations can still require
newer systemd versions or optional boot-specific tooling; their own checks
remain authoritative.

## Live assessment and seed deployment

A booted seed should be able to answer **what am I running, what is selected
for next boot, and do they agree?** The commands above give pieces of that
answer. `status-fstab-options` compares files; it cannot tell which subvolume
became `/`. Likewise the `systemd-boot-efi` payload provides firmware binaries;
the recipe also requests `systemd-boot-tools` for the guest `bootctl` executable.

Run `seedctl status --live` in the guest, `bin/seedctl status --live` in the
rendered host kit, or `node files/seedctl/cli.ts status --live` in the checkout.
Add `--json` for scripting. The report names the running kernel and its module
directory, root filesystem UUID and mounted subvolume, and the entry selected
by the loader for **this** boot. It compares the mounted root to the Btrfs
default and the booted entry ID to the default reported by `bootctl list`.
The ESP must already be mounted at `/efi` for that probe. Missing evidence
is `null` in JSON with a diagnostic when a probe fails. Exit zero means the
report was produced, not that a generation is ready to deploy. Differences
can be intentional (pending reboot, kernel root override or manual boot).
Receipt validation, QEMU probe integration and mounted-target inspection
are next steps; selector equality alone cannot verify the payloads.

Use that assessor as the verification step of the seed's deployment workflow.
The old USB scripts supply the sequence: plan/layout with the repart definitions
(fresh disks only); receive and prepare a writable slot with `target-sync.ts`
and `identity.sh`; install the matching ESP payload and activate the pair;
verify and restore using the QEMU kit; then show what an explicit prune would
keep. A seed provisioning a **second** disk is the deployer: its running root
is the source system, and the destination must be identified separately. The
[pipeline review](/design/mkosi-kernel-sync/pipeline0.gpt62sol.md) describes
the checkpoints and recovery contract. The integrated commands are proposed;
the numbered scratch scripts remain deployment evidence.

### What the provisioning CLI has to add

The proposed provisioning command takes a generation (immutable root snapshot plus a
manifest of its matching staged boot files), a layout profile and an explicit
destination. The profile contains sizes, slot scheme and target configuration;
the program discovers the destination's actual partition IDs. A booted seed
can supply its retained portable snapshot, rather than copying its running `/`
with machine identity, live mounts and user writes. Ship the matching boot
manifest with that snapshot: a loader pin alone doesn't identify the bytes.

| Operation | Existing owner | Missing handoff |
| --- | --- | --- |
| Plan and initialize | `repart format` already previews; `repart write DRAFT --confirm TARGET` verifies and applies the reviewed draft. | Package the USB profile (640 MiB ESP, 6 GiB swap). The universal ESP is 384 MiB; the format overlay precreates a dated default slot, whereas snapshot installation requires an absent destination. Make the profile and installer agree on who creates the slot. |
| Prepare a generation | Btrfs send/receive, `target-sync.ts`, `repart btrfs-install`, `identity.sh` | Provide a real **first full receive** as well as incremental receive; today's `--seed` only adopts an existing pair. Have one installer return the candidate path; bind fstab and device policy to that candidate, never to the running seed. No selector changes here. |
| Select or roll back | `bootctl`, the staged kernel files, the kit's Btrfs default selector | One operation checks and publishes the matching ESP entry and selects the root. Save the before/after pair before changing either selector so a later invocation can diagnose an interruption. |
| Verify and retain | `qemu.sh` and `status-qemu.sh` | Run the guest assessor in the rehearsal, bind its verdict and restoration to the exact pair, then show which RO parent, bootable pairs and files each proposed deletion would affect. |

The deployer owns temporary mounts and prints the last completed step, the
first failed check and the next safe command. `seedctl status --live` uses
the same evidence as offline status, augmented by running-kernel and root
observations. The live view must work without the builder's checkout or host
marker. Packaging `bootctl` and the shared CLI in the image is part of the
feature, not an instruction for each operator after boot.

A bounded handoff check exercised the checkout's real `repart btrfs-install`
on a disposable 256 MiB Btrfs loop filesystem: full `btrfs send --proto 2`
and receive of a tiny RO snapshot, then `btrfs-install TOP 20261118 --arch
amd64 --method snapshot --from TOP/replication/input`. The received parent
remained RO, the dated candidate was writable and had the same payload, its
install receipt said `complete`, and the default remained ID 5. This verifies
the received-tree-to-slot handoff only. The acceptance test for the integrated
CLI is a booted seed provisioning a second disposable disk and that disk
passing its own live assessment under OVMF, using only shipped commands.

## Runtime handling

The shared postinst replaces the duplicated desktop/desktop-tree mise installers.
It installs mise publicly for later provisioning and installs official Node
through mise into `/opt/compfuzor-toolkit/`. `MKOSI_TOOLKIT_NODE` defaults to
major `24`; operators can pin a full release. Major-only selection and latest
mise are not reproducible release pins.

Wrappers use `/opt/compfuzor-toolkit/bin/node` directly, without changing the
system Node or depending on root's/user's PATH, shell activation, or sudo-user
runtime discovery. Mise installation uses isolated config/data/install/state
paths and a toolkit working directory.
Config loading, environment loading, and hooks are disabled for these explicit
mise install/where commands.

The postinst runs a typed expression inside the guest with
`--input-type=module-typescript`, then runs the shipped command wrappers'
`--help` paths and verifies required system executables. A Debian Node version
string alone would miss builds without native TypeScript support. A failing
probe fails the build. Mise downloads support x86-64 and arm64; other
architectures fail explicitly. The existing default package sets remain
amd64-oriented; this is not a claim of full arm64 image support.

Actual image construction needs network access to GitHub and Node downloads;
`image.sh` enables network for these variants. This work did not download,
build, provision, mount, format, or boot an image.

## Compression before target identity

The generic processors are useful before an image has a final filesystem UUID
or machine identity. Select the **target file and target policy** explicitly:

```sh
fstab-options --fstab /mnt/target/etc/fstab --mount / --assert compress=zstd:7
status-fstab-options --compfuzor /path/to/target-policy.json --system /mnt/target/etc/fstab
```

The policy file is a JSON object keyed by target mount point, for example:

```json
{"/": {"assert": {"compress": "zstd:7"}}}
```

The editor requires matching existing fstab entries; it does not discover or
invent target identity. The reporter compares files, not live mount options.
No desired policy is installed by this include, and no fleet `FSTAB_OPTIONS_JSON`
is sourced. The processors retain their native CLI defaults, so pass explicit
paths for offline work rather than relying on `/etc/fstab`.

The [fleet compression playbook](/compress-etc-fstab.etc.pb) remains unchanged.
Its install/apply/uninstall lanes are not added to image provisioning: they can
carry fleet-specific rootflags and live remount behavior. Boot cmdline policy,
including any `rootflags=`, is a separate target-specific action.

## Arm first boot on a clone

From the builder or a rescue system, mount the intended **writable, offline root
slot** (not the Btrfs top level or a read-only receive parent) and run:

```sh
sudo identity.sh --first-boot --root /mnt/target
```

This writes `uninitialized` to the target's `/etc/machine-id` and removes its
copied D-Bus ID, SSH host keys, random seed, systemd credential secret, and
persistent journals. Back up anything you need first. SSH clients will see a
new fingerprint; encrypted credentials tied to the old host secret must be
reissued. The reset preserves account passwords, `authorized_keys`, hostname,
locale, the cloud-init enable/disable policy, and disk UUIDs.

Unmount and **boot normally**. PID 1 sees `uninitialized`, generates a machine
ID, and evaluates `ConditionFirstBoot=yes`. On the provisioned Debian desktop,
the SSH socket pulls in `sshd-keygen.service`, and D-Bus's tmpfiles rule recreates
its machine-ID symlink. `first-boot-complete.target` is an ordering milestone,
not a trigger. An empty machine-ID file doesn't arm first-boot units, and
`systemd-firstboot --reset` isn't needed. `systemd-firstboot.service` may still
prompt for settings the image didn't supply. After boot, check
`systemd-id128 machine-id`, `systemctl status sshd-keygen.service ssh.socket`,
and `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` (with OpenSSH installed).

## Layout and upgrade boundaries

**Desktop's raw image stays flat btrfs.** Shipping repart does not adopt the
dated-slot layout, change the filesystem default, rewrite a bootloader, or alter
its ESP/root/first-boot growth definitions. `desktop-tree` remains an OS directory,
not a boot-ready deployment. The existing `disk` sample keeps its universal-kit
layout. See [btrfs delivery and root slots](/doc/btrfs/README.md) for how portable
trees, explicit slot installation, target configuration, and activation differ.

Compfuzor regeneration does not prune old output. Existing generated configs can
retain the obsolete disk-local repart and identity payloads and desktop-local postinsts; these
could mask the shared tools or execute duplicate installers. `image.sh` refuses
those known stale locations. Inspect and explicitly retire them, or render
into a fresh config directory. No automatic cleanup is introduced.

## Verification

Run the focused suite without building images:

```sh
python3 -m pytest -q tests/integration/test_mkosi_toolkit.py
python3 -m pytest -q tests/integration/test_mkosi_identity.py
ansible-playbook mkosi.src.pb --syntax-check
sh -n files/mkosi/toolkit.postinst.sh
```

The suite renders into isolated scratch roots with fetch/install/run/service/link
lanes bypassed; checks canonical payloads and shared prerequisites; uses mkosi's
actual parser for include discovery; exercises the real repart renderer through
`image.sh` with mkosi mocked; checks postinst success/failure with downloads and
chroot mocked; and runs the actual compression processors on an explicit fixture.
These checks establish packaging and safety boundaries, not successful downloads,
guest runtime installation, hardware boot, or a real target's compression state.
