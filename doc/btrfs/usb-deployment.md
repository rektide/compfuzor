---
type: Report
title: Workstation USB deployment and incremental image trial
description: Deployment receipt for the S-Talent workstation stick, retained Btrfs replication parents, an APT metadata delta, and UEFI boot verification.
resource: /doc/btrfs/usb-deployment.md
status: active
generated: { by: 'model:openai/gpt-6-astra#high', at: '2026-11-12' }
sources:
  - resource: opencode://ses_e0deb7e87ffeFYzbod7lqvrcWV
    title: Diagnosed package metadata loss and verified the targeted USB sudo repair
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
  - resource: /doc/mkosi/qemu.md
    title: Promoted QEMU launcher and on-demand status contract used for the updated-slot rehearsal
---

# Workstation USB deployment and incremental image trial

## Scope and current state

The operator authorized recreating the empty USB layout, installing the prepared
mkosi workstation tree, boot testing, and preserving snapshots for an incremental
`apt-get update` delivery trial. Partitioning, baseline reception, root-slot
installation, ESP preparation, incremental receive and QEMU verification are
complete. The final updated-slot rehearsal passed every probe check with zero
failed system units. The updated slot is selected for normal boot, and the USB
has been synced and unmounted for physical use.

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
`/usr/local/src/mkosi-git/var/output/mkosi-desktop-tree` (renamed from
`debos-desktop-tree` 2026-11-16), built November 11.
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

This trial prepares the stick's first physical deployment, so both writable
candidates are initialized as fresh machines. Once a deployed slot has real
machine identity, SSH host keys and user changes, a subsequent image update needs
an explicit policy to carry that target state into the next slot. The current
image-receive experiment preserves old slots; it does not implement a merge of
live `/root`, `/home`, or other mutable state into a newly received OS image.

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

### Updated-slot rehearsal

The named `usb-apt-updated-20261112` run exited normally on November 12 at
04:47:22 UTC. It verified root selection/compression, the physical swap partition,
fresh host-key generation, SSH service/socket startup, DHCP and a default route,
network-online completion, chrony synchronization, and the SDDM greeter. Its
remaining probe failure was the ESP string assertion; the log shows the vfat
filesystem mounted and its EFI files readable. Replaced that assertion with an
explicit `findmnt --types vfat --mountpoint /efi` success check.

The sole failed system unit was `xfs_healer@-.service`: its XFS-specific
`ExecCondition` returned 255 (`Inappropriate ioctl for device`) on the Btrfs root.
Masked that root-only instance in both writable deployment slots. Other XFS
instances remain available for actual XFS mounts. The final named run,
`usb-apt-final-20261112`, verifies the corrected ESP check and zero failed units.

## Maintained QEMU launcher and status

The operator requested promotion of the ad-hoc rehearsal launcher and an explicit
status step after a transfer finished without the parent continuing promptly.
The resulting [QEMU tooling](/doc/mkosi/qemu.md) is wired into `mkosi.src.pb` and
installed at `/usr/local/src/mkosi-git/bin/{qemu.sh,status-qemu.sh,qemu-lib.sh}`.
It owns named run receipts, serial/QEMU logs, private OVMF variables, QMP status,
process identity and final exit records. Device preparation and root-slot
selection remain explicit deployment operations.

The updated-slot run is `usb-apt-updated-20261112`, under
`/usr/local/src/mkosi-git/var/qemu/`. Initial live observation reported
`state: live` and QMP `vm status: running`. Inspect it with:

```sh
sudo /usr/local/src/mkosi-git/bin/status-qemu.sh --name usb-apt-updated-20261112
```

The implementation passed 24 focused tests after review corrections to process
start-time field parsing, CRLF serial verdicts, signal joining before exit
receipts, and mounted multi-device Btrfs membership detection. Live, exited, and
guest checks passed are separate reports; an emulator exit code alone is not a
boot verdict.

## Final result and activation

`usb-apt-final-20261112` completed at **2026-11-12 04:51:28 UTC**, QEMU exit code
**0**, with **`USB_BOOT_CHECK_FAILURES=0`** and zero failed system units. Verified
the UEFI/UKI boot path through the emulated USB, selected Btrfs root, writable
compressed root, ESP automount/vfat mount, physical swap partition, generated
machine identity and SSH keys, SSH listener, wired DHCP/default route, and time
synchronization. SDDM started its Xorg greeter. The probe runs during graphical
target startup, so its `is-system-running` observation of `starting` is expected;
it requests shutdown after collecting evidence.

Final selected root is **`root/superbfowle-apt-update/amd64/20261112`**, subvolume
ID **260**, selected with the native `btrfs-default` command. The baseline root
`root/superbfowle/amd64/20261112` remains as a fallback. Both received images and
their host-side source parents remain read-only. A final device-configured
read-only checkpoint is **`/snapshots/ready-apt-20261112`**, ID **265**, UUID
`6a5ab6a0-6cb4-e848-adb9-7f82fc4089e7`.

The selected root contains no probe service and still has the `uninitialized`
machine-ID marker for its first real boot. The ordinary loader configuration
(`timeout 5`, normal discovered UKI) was restored; no test-only root is selected.
Guest writes from all QEMU rehearsals were ephemeral, so those rehearsals did not
consume the real deployment's first-boot identity setup.

Final Btrfs usage: **11.40 GiB used, 40.12 GiB available**, data single,
metadata/system DUP. All five device error counters remained zero. Synced and
unmounted `/mnt/usb-esp` and `/mnt/usb-top`; `lsblk` confirmed no mounted main-LUN
partitions. The stick is ready to unplug and try on physical UEFI hardware.

Final status/receipt command:

```sh
sudo /usr/local/src/mkosi-git/bin/status-qemu.sh --name usb-apt-final-20261112
```

Hardware firmware, desktop login and physical graphics have not been exercised
by this emulated rehearsal. Existing authentication was preserved; the deployment
did not choose a replacement root password. `bootctl` remains absent inside the
guest even though its bootloader and `kernel-install` are present.

## Connections

- [Btrfs image delivery and root slots](/doc/btrfs/README.md): this run exercises
  the previously unverified real send/receive and slot-activation boundary.
- [Earlier Path A proposal](/design/mkosi-usb/draft0.glm53m.md): useful procedure
  structure; its SSH enablement, image sizes and partition sizing
  are superseded by the measured artifacts and operator choices here.
- [Mounted slot toolkit](/files/repart/README.md): writable snapshots can be
  installed with its completion records; successful transfer alone is not boot
  evidence.
- [Kernel/ESP coordination brief](/design/mkosi-kernel-sync/brief0.glm53m.md):
  commissioned follow-up for pairing boot-artifact delivery with root-slot
  flips — the gap this receipt's final state leaves open.

## Redeployment 2026-11-18 (settled layout, refreshed image)

The [kernel-sync design and trial](/design/mkosi-kernel-sync/draft0.glm53m.md)
settled the operator rulings; this redeployment applied them to the same
physical stick. Harness receipts: `.test-agent/usb-refresh/` (session
`ses_e150719e5ffefVD8Rt4TRLlE37`).

**Layout** (was: 1 GiB ESP / 6 GiB swap / rest): now
`[BIOS-boot 1 MiB @2048][ESP 640 MiB][swap 6 GiB][btrfs 53 GiB]`, all
1 MiB-aligned, discoverable types unchanged. mkfs defaults on this host
carried free-space-tree + block-group-tree. New btrfs fs UUID
`4bef4744-126b-44b4-aabe-ba90d8217df0`.

**Image**: a full-upgrade wave of the tree (KDE/Qt stack refresh, receipt
in the scratch logs) plus the pipeline-owned staged `kernel-install` —
kernel **7.3.4+deb14-amd64** with a generic (`hostonly=no`) initrd, a
zero-options type-1 entry, and no rescue entries. Transport: full
plain-proto-2 send, **21,181,948,860 B**, received onto a
`compress=zstd:3` mount (target re-encodes at its own policy per the
transport ruling). Tooling: the new TypeScript
[target-sync](/files/mkosi/target-sync.ts) performed the chain adoption.

**Boot state**: loader pin `default debian-7.3.4+deb14-amd64.conf`
(explicit pin; auto version-sort never relied on), `.boot-pair.json`
receipt beside the slots, the 7.2.15 UKI retained as an unpinned fallback
(its kernel remains installed in the slot), serial consoles only via
test-only entries. ESP 320 MiB used of 639 MiB. The on-device QEMU
rehearsal (`usb-refresh-20261118`, ephemeral overlay) passed with
`USB_BOOT_CHECK_FAILURES=0` and `kernel-matches-slot` green.

**Retention** (operator instruction: delete older snapshots, retain one
recent RO): host `var/replication/superbfowle-usb/` now holds only the
`20261118` RO snapshot (the chain tip; the marker selects it); the
first-deployment lineage `usb-20261112` and the prior chain entries were
deleted. The stick holds `replication/20261118` (RO) and
`root/superbfowle/amd64/20261118-active` (default) only. btrfs device
stats all zero; synced and unmounted. Host-side firmware/graphics remain
unexercised, as with the original deployment; Secure Boot stays off
(unsigned artifacts).

### Targeted sudo repair 2026-11-19

Physical use exposed `/usr/bin/sudo` at `0755` instead of Debian's `4755`.
The source tree and replication parents had the same mode. The host journal
records the provisioning wrapper's `chown -R 0:0` at the file's metadata change
time. This stripped setuid and flattened package group ownership before transfer.

On the identified stick, the active slot's `sudo` binary matched the cached
Debian package byte-for-byte. Took a read-only snapshot at
`snapshots/pre-sudo-repair-20261119`, restored mode `4755` on the active slot,
and installed the [offline identity helper](/doc/mkosi/toolkit.md#arm-first-boot-on-a-clone)
without running it. Read-only remount verified the mode and unchanged machine ID
and SSH host key. The replication parent, ESP, and selected slot were not changed;
the disk was synced and unmounted. Other package metadata remains affected; this
was a sudo repair, not a clean image reprovision or post-repair boot test.
