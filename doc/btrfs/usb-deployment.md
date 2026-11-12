---
type: Report
title: Workstation USB deployment and incremental image trial
description: Deployment receipt for the S-Talent workstation stick, retained Btrfs replication parents, an APT metadata delta, and UEFI boot verification.
resource: /doc/btrfs/usb-deployment.md
status: in-progress
generated: { by: 'model:openai/gpt-6-astra#high', at: '2026-11-12' }
sources:
  - resource: opencode://ses_e32716cfaffe6v8rL74zNWqxKK
    title: Commissioned assessment and USB deployment, selected sizing, retained replication snapshots, APT delta trial and boot verification
  - resource: opencode://ses_e32711da0ffe2hI63QAWTtlCZH
    title: Independent USB assessment and delegated partitioning, baseline reception, slot installation and ESP preparation
  - resource: opencode://ses_e3270ee50ffegtzFzZjiqEF7S5
    title: Independent Btrfs and systemd discoverable-partition assessment
  - resource: /design/mkosi-usb/draft0.glm53m.md
    title: Earlier Path A deployment proposal, with artifact and sizing assumptions superseded by this run
  - resource: /files/repart/README.md
    title: Native slot installation and activation contracts
  - resource: /doc/btrfs/README.md
    title: Separation of build, replication, configuration, boot preparation and activation
---

# Workstation USB deployment and incremental image trial

## Scope and current state

The operator authorized recreating the empty USB layout, installing the prepared
mkosi workstation tree, boot testing, and preserving snapshots for an incremental
`apt-get update` delivery trial. Provisioning and boot verification are in progress;
this checkpoint records completed source-side work, not a boot success claim.

Target: S-Talent ST3U64SPS, serial **P604230-SA12-120A07E**, 64,023,257,088 bytes.
Its stable whole-device path is
`/dev/disk/by-id/usb-S-Talent_ST3U64SPS_P604230-SA12-120A07E-0:0`.
It appeared as `/dev/sdc` during assessment; that transient name is not its identity.
The device's separate 32 MiB read-only utility LUN is outside the deployment.

Accepted layout: **1 GiB ESP, 6 GiB swap, remaining approximately 52.6 GiB Btrfs**,
using ESP, Linux swap, and Linux x86-64 root discoverable partition types. The
old August root/home slots and ESP were empty; Btrfs data usage was zero.
Recreation changes sizing, rather than correcting an obsolete Btrfs feature set.

## Source artifacts and retained replication parents

The provisioned source is
`/usr/local/src/mkosi-git/var/output/debos-desktop-tree`, built November 11.
Its UKI is `boot/EFI/Linux/debian-7.2.15+deb14-amd64.efi`, **250,805,760 bytes**.
The tree's `/efi` is empty, so the old proposal's ESP-copy step cannot be used.
`ssh.socket` is already enabled. The source build is not modified by this trial.

Retained source-side snapshots live **outside mkosi's replaceable output**:

```text
/usr/local/src/mkosi-git/var/replication/usb-20261112/
  base          read-only; initial full-send parent
  apt-work      writable clone used for the package-index refresh
  apt-updated   read-only; result sent incrementally against base
```

| Snapshot | UUID |
| --- | --- |
| `base` | `9c118e2e-f37b-a545-80cf-16993479ce72` |
| `apt-updated` | `7d005d89-28fb-dc4c-a2a3-aef230347d72` |

The USB must retain the received `base` read-only, including its received UUID.
Boot roots are writable snapshots of received images, not the received parents
themselves. Local boot writes therefore cannot invalidate the replication base.
Changing the default root is a separate activation step; receiving a delta does
not merge changes into a running root.

A later mkosi replacement does not destroy these separately retained snapshots.
Full rebuilds may rewrite much of the tree and make a Btrfs delta substantially
larger. The useful transfer prerequisite is an unchanged parent available on both
sides; the present clone-based APT trial deliberately preserves that relationship.

## APT trial: source side verified

Ran `apt-get -o APT::Update::Error-Mode=any update` inside the writable clone with
systemd-nspawn, shared host networking, a bound resolver, no loaded container
settings, no journal linking, and no private-user ownership remapping. No package
upgrade was requested. Debian fetched **446 kB**, using pdiffs.

The first run succeeded but reported unsandboxed downloads. The image had
`/var/lib/apt` mode **0700**, blocking `_apt` traversal. In the clone, changed that
directory to **0755**; APT itself restored `_apt` ownership on its `partial`
directories. A repeated update completed without the warning. This repair is
included in the incremental snapshot.

Created the read-only `apt-updated` snapshot and generated:

```sh
btrfs send -p "$REPLICATION/base" "$REPLICATION/apt-updated" > apt-update.btrfs-send
zstd -T2 -3 --keep apt-update.btrfs-send
```

Stream size: **279,366,491 bytes (266.4 MiB)**; zstd level 3 reduces it to
approximately **78.6 MiB**. The stream dump confirms replacement of APT indexes
and binary caches. Network pdiff size is not Btrfs send size: APT reconstructs
larger local files, which Btrfs then transmits as changed file data.

Local scratch receipts are under `.test-agent/usb-boot/`: `apt-update.log`,
`apt-update-verified.log`, `apt-update.stream-dump.txt`, and both stream files.
Provisioning receipts belong to `.test-agent/usb-deploy/`.

## Boot verification plan

The host has QEMU 11.0.1 and OVMF, but no `/dev/kvm`. The rehearsal uses software
emulation, UEFI firmware, an emulated USB controller, and an ephemeral overlay
over the unmounted physical USB. A separate writable rehearsal snapshot carries
an evidence service; the retained received snapshots remain untouched.

The probe checks root selection, Btrfs compression, ESP mounting, swap activation,
and generated machine identity, and records bootloader and display-manager state
before requesting shutdown. Completion will establish the emulated boot path;
physical firmware and hardware graphics remain separate observations.

## Connections

- [Btrfs image delivery and root slots](/doc/btrfs/README.md): this run exercises
  the previously unverified real send/receive and slot-activation boundary.
- [Earlier Path A proposal](/design/mkosi-usb/draft0.glm53m.md): useful procedure
  structure; its ESP staging, SSH enablement, image sizes and partition sizing
  are superseded by the measured artifacts and operator choices here.
- [Mounted slot toolkit](/files/repart/README.md): writable snapshots can be
  installed with its completion records; successful transfer alone is not boot
  evidence.
