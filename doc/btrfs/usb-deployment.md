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
  - resource: /files/mkosi/identity.sh
    title: First-boot reset corrected to use the documented uninitialized machine-id marker
---

# Workstation USB deployment and incremental image trial

## Scope and current state

The operator authorized recreating the empty USB layout, installing the prepared
mkosi workstation tree, boot testing, and preserving snapshots for an incremental
`apt-get update` delivery trial. Partitioning, baseline reception, root-slot
installation and ESP preparation are complete. The baseline boot reached the
SDDM greeter in QEMU, and the incremental APT image was received and verified.
Follow-up verification covers the first-boot identity correction described below.

Target: S-Talent ST3U64SPS, serial **P604230-SA12-120A07E**, **63,989,685,760 bytes**
for its writable main LUN, as verified with `blockdev` and byte-sized `lsblk`.
The initial assessment's 64,023,257,088-byte figure was 32 MiB larger.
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
**Correction:** the tree's `/efi` is populated, and `boot/loader/entries.srel`
exists. Unprivileged directory walking silently skipped permission-protected
contents, producing a false empty-directory finding. Privileged inspection
confirmed the staged systemd-boot binary and marker. Deployment installed the
image's bootloader with `bootctl` and copied the UKI onto the ESP.
`ssh.socket` is already enabled. The source build is not modified by this trial.

## Installed USB state

| Partition | Bytes | PARTUUID |
| --- | ---: | --- |
| ESP | 1,073,741,824 | `ef5d14d6-02c7-4d69-b95b-df3596c5f23a` |
| Swap | 6,442,450,944 | `f5429a8e-3a5b-4b0e-9975-03065f1bc3c4` |
| Btrfs root | 56,472,427,520 | `3b30cc46-9b04-4043-81ba-0f2bcdc346e4` |

Btrfs filesystem UUID: `72962d7a-a296-4797-a89d-abab7f690e71`. Baseline slot:
`root/superbfowle/amd64/20261112`, subvolume ID **257**, installed through the
native toolkit's snapshot method with a completed installation record. Full-send
transport was **20,628,783,355 bytes**; compression leaves approximately **12 GiB
used / 41 GiB free** on Btrfs. ESP usage is approximately 240 MiB.

Hostname is `superbfowle-usb`. The clone's machine ID, SSH host keys, random seed
and journal were reset; user authentication and enabled SSH socket were preserved.
The initial empty machine-ID reset did not arm first-boot units; see the correction
below. No separate home mount was created.

The initial deployment used generic `PARTLABEL=root` and `PARTLABEL=esp` fstab
entries. Before rehearsal, replaced those with the exact PARTUUIDs above to avoid
ambiguity with other disks. Root options are `compress=zstd:3,ssd,noatime,lazytime`,
without a fixed subvolume. ESP uses `umask=0077,x-systemd.automount`; swap is left
to GPT auto-discovery. EFI variables on the host were not written.

Normal boot uses the discovered type-2 UKI. A separate `debian-serial-test.conf`
type-1 entry references the same UKI using `uki` and adds `console=ttyS0,115200`.
The rehearsal temporarily selects that entry and its own writable root snapshot,
then restores the normal loader configuration and intended deployment root.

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

After target configuration and the first-boot corrections, also retained USB
read-only snapshots `/snapshots/deployed-base-20261112` and
`/snapshots/deployed-apt-20261112`. These preserve device-configured roots before
physical boot; the `/replication/` snapshots remain the portable send parents.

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

### Incremental receive verified

Received the compressed stream into USB `/replication/apt-updated`. Its received
UUID matches source `apt-updated`, and it remains read-only. Checked **316 APT
files** against source hashes/modes and checked the corrected directory mode.
The dpkg status database hash is identical in the initial source, updated source,
and received update: no installed package changed during this metadata trial.

Installed a writable candidate with the native snapshot method at
`root/superbfowle-apt-update/amd64/20261112`, retaining its completion record.
The trial flavor distinguishes this same-day candidate without inventing a future
date or replacing the original slot. Reapplied the device's fstab, hostname and
hosts file, then reset clone identity. Reception did not change the default slot.

## Boot verification

The host has QEMU 11.0.1 and OVMF, but no `/dev/kvm`. The rehearsal uses software
emulation, UEFI firmware, an emulated USB controller, and an ephemeral overlay
over the unmounted physical USB. A separate writable rehearsal snapshot carries
an evidence service; the retained received snapshots remain untouched.

The first rehearsal completed its probe and shut down normally. It booted kernel
7.2.15, selected `/rehearsal/baseline` through the filesystem default, mounted root
writable with `compress=zstd:3`, mounted the ESP on access, activated the 6 GiB
swap partition, generated a machine ID, and started SDDM/Xorg with the greeter.

The harness returned failure because two assertions were too narrow: `findmnt`
reported both the ESP automount and its mounted vfat filesystem, and the system
also enabled a zram swap device. The probe now checks the resolved filesystem
and the specific swap partition rather than requiring exactly one swap device.
The original failing receipt is preserved as `baseline.serial.log`.

Other findings are distinct from successful OS boot: SSH failed, network-online
and chrony waits failed in the emulated network, and an XFS healer unit failed
on the Btrfs root. The image has `kernel-install` and staged EFI binaries but
does not contain the `bootctl` command. Physical firmware and hardware graphics
remain separate observations.

### Correct first-boot identity semantics

The image supplies `sshd-keygen.service` with `ConditionFirstBoot=yes` and links
from SSH service/socket wants directories. Our `identity.sh --first-boot` had
emptied `/etc/machine-id`. Per the installed `machine-id(5)` manual, an existing
empty file generates a new identity but **does not** mean first boot. Consequently
the key-generation unit was skipped after the script removed SSH host keys.

Changed the native identity script to write **`uninitialized\n`**, retaining the
inode while arming first-boot conditions. Applied it to both writable deployment
slots and updated the installed host-side script. The original mkosi tree and
read-only replication snapshots retain their original contents. The next rehearsal
checks fresh host-key generation and a working SSH listener with this correction.

### Portable target settings

The image enabled networkd but supplied no `/etc/systemd/network/*.network`
configuration for ordinary Ethernet. Added `20-portable-ethernet.network` to both
writable deployment slots: match `Name=en* eth*`, `DHCP=yes`, and
`IPv6AcceptRA=yes`. The next probe checks a default IPv4 route. This is target
configuration; it does not alter the retained portable image snapshots.

Set `LANG=C.UTF-8` with `systemd-firstboot --locale=C.UTF-8 --force` on both
deployment slots. The source's locale file contained only a generated-file comment,
and enabling true first-boot semantics would otherwise invite a locale prompt.
The existing UTC timezone and existing root password hash were preserved.

## Connections

- [Btrfs image delivery and root slots](/doc/btrfs/README.md): this run exercises
  the previously unverified real send/receive and slot-activation boundary.
- [Earlier Path A proposal](/design/mkosi-usb/draft0.glm53m.md): useful procedure
  structure; its SSH enablement, image sizes and partition sizing
  are superseded by the measured artifacts and operator choices here.
- [Mounted slot toolkit](/files/repart/README.md): writable snapshots can be
  installed with its completion records; successful transfer alone is not boot
  evidence.
