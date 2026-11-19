---
type: Guide
title: Shared mkosi image toolkit
description: Repart and generic compression tools on desktop, desktop-tree, and disk without adopting builder host policy or changing boot layout.
resource: /doc/mkosi/toolkit.md
status: draft
modified: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-05}
sources:
  - resource: 'opencode://ses_e0c34931bffeJht4tXudwkdQ8q'
    title: Implement and verify standalone seedctl storage and identity operations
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
| `/usr/local/bin/seedctl` | [seedctl source](/files/seedctl/cli.ts) and private Node | Inspect the running seed, provision a blank mounted seed, arm an offline clone, or replicate Btrfs snapshots independently |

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

For the implementation record see [what was built in seedctl](/doc/mkosi/seedctl-built.md);
the [roadmap](/doc/mkosi/seedctl-roadmap.md) tracks the proposed shorter install path.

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

### First install from a booted seed

`repart format DEVICE --profile seed` previews a fresh layout with an empty
Btrfs root. Review the draft before `repart write DRAFT --confirm DEVICE`.
Mount the destination's root at its top level (`subvolid=5,compress=zstd:3`)
and its ESP at a separate mountpoint. Mount the **source's** Btrfs top level
separately to expose the retained RO snapshot. Keep these mounts quiescent.

```bash
args=(--disk "$DEST_DEVICE" --top "$DEST_TOP" --esp "$DEST_ESP"
      --source "$SOURCE_TOP/replication/20261118" --boot /efi
      --entry debian-7.3.4+deb14-amd64.conf --generation 20261119
      --flavor superbfowle --tag workshop)
seedctl plan "${args[@]}"
sudo seedctl provision "${args[@]}" --confirm "$DEST_GPT_UUID"  # from plan
```

The example selects `root/superbfowle/amd64/20261119-workshop`. Omit `--tag`
for the bare `20261119` slot. A tag names the writable slot independently of
the image flavor and `/etc/hostname`; the portable RO parent remains
`replication/<source-snapshot-name>` on every machine.

Use the actual source snapshot and matching type-1 entry. The command
verifies the full receive, prepares a writable dated slot via `repart`, resets
identity on that slot, stages and checks the UEFI payload, then selects the
root and pins its loader entry. The destination keeps the received snapshot
and can in turn provide its ESP as `--boot`. Checkpoints and the final receipt
live under `DEST_TOP/.seedctl-first-install/`. This path requires a blank
destination. For updates and the scope of future rollback work see the
[pipeline review](/design/mkosi-kernel-sync/pipeline0.gpt62sol.md).

**Qualification (2026-11-19):** A minimal Debian A booted under OVMF and
ran its installed `repart`, `seedctl plan` and `seedctl provision` against
disposable B. B then booted with A detached. Both `seedctl status --live`
reports matched the running slot and entry to their defaults, with matching
kernel modules; both guest probes returned `USB_BOOT_CHECK_FAILURES=0`.
Root FS UUIDs and generated machine IDs differed; both retained RO receives
had stream UUID `04218a06-23f9-c14c-b40b-39790caf0fe3`. Receipts are in
`.test-agent/seedctl-qualification/runs/{from-A1,B-alone}`. The fixture used
the real 7.3.4 kernel and staged initrd. `systemd-firstboot.service` was
masked for unattended qualification: this tests PID 1 identity generation,
not the service's interactive questions. The physical stick was not involved.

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

## Copy a Btrfs snapshot without installing a system

Create an ordinary `archive` directory on the destination's mounted Btrfs top
level (ID 5). Use distinct single-device filesystems, canonical absolute paths,
and trusted, quiescent RO snapshots. Append `--dry-run --json` to preview with
no writes. Apply requires root:

```sh
sudo seedctl replicate --source /mnt/src/nov18 --top /mnt/dest --into archive --full
sudo seedctl replicate --source /mnt/src/nov19 --top /mnt/dest --into archive \
  --parent /mnt/src/nov18 --received-parent /mnt/dest/archive/nov18 --json
```

Transfer is plain protocol 2. `--compress any` (the default) requires a
receiver mount compression policy; `--compress zstd:3` requires that exact
setting, and `--compress none` waives the check rather than changing the mount.
Both parents must be immutable and match by stream identity; incremental never
falls back to full. The verified RO destination is the product. No ESP, OS
files, selector changes, marker or writable slot are needed. Inspect the
attempt under `TOP/.seedctl/replicate/` after failure; nothing is automatically
pruned or retried. `target-sync.ts` remains the distinct legacy slot updater
with marker, config carry-forward, encoded transport and root-only flip modes.

## Arm first boot on a clone

From the builder or a rescue system, mount the intended **writable, offline root
slot** (not the Btrfs top level or a read-only receive parent) and run:

```sh
seedctl identity plan --root /mnt/target
sudo seedctl identity arm --root /mnt/target
```

This writes `uninitialized` to the target's `/etc/machine-id` and removes its
copied D-Bus ID, SSH host keys, random seed, systemd credential secret, and
persistent journals. Back up anything you need first. SSH clients will see a
new fingerprint; encrypted credentials tied to the old host secret must be
reissued. The reset preserves account passwords, `authorized_keys`, hostname,
locale, the cloud-init enable/disable policy, and disk UUIDs.

Keep the target quiescent. The tool refuses unsafe path components, mounted
descendants, hardlinked cleanup files, and read-only roots on apply. A failed
apply may have removed some stale data; inspect the report. Do not re-arm a
slot that may have booted. The legacy standalone `identity.sh` remains shipped
for other consumers; do not use its `--generate` mode as a synonym for arming.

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

The opt-in [native integration](/tests/integration/seedctl-native.sh) uses only
new sparse loop images in a private mount namespace. It checks non-OS full,
incremental and re-send replication, and exercises provision through paired
selection using nonbootable fixture payloads:

```sh
sudo unshare --mount --propagation private bash tests/integration/seedctl-native.sh "$(node -p process.execPath)"
```

The suite renders into isolated scratch roots with fetch/install/run/service/link
lanes bypassed; checks canonical payloads and shared prerequisites; uses mkosi's
actual parser for include discovery; exercises the real repart renderer through
`image.sh` with mkosi mocked; checks postinst success/failure with downloads and
chroot mocked; and runs the actual compression processors on an explicit fixture.
These checks establish packaging and safety boundaries, not successful downloads,
guest runtime installation, hardware boot, or a real target's compression state.
