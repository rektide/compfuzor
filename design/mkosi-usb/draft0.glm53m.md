---
type: Design
title: Deploy a built mkosi OS onto a USB stick as a btrfs subvolume
description: Executable plan for putting the desktop-tree build onto a USB flash drive with the OS in a named, dated btrfs subvolume and a systemd-boot ESP, verified in QEMU/OVMF before hardware; compares the tree-install, dd-desktop, and disk-variant paths on subvolume fidelity, capacity, readiness, and update story.
resource: /design/mkosi-usb/draft0.glm53m.md
tags: [compfuzor, mkosi, usb, btrfs, subvolume, systemd-boot, repart, deployment]
status: draft
generated: { by: "model:zai-coding-plan/glm-5.3-max", at: 2026-11-11 }
sources:
  - resource: "opencode://ses_e33f089e5ffeuKUewSsWLHZ3yR"
    title: This session — USB deploy research (local ground truth, built-artifact inspection, upstream doc citations)
  - resource: /mkosi.src.pb
    title: The mkosi kit — variants, desktop-tree/desktop/disk subimages, image.sh, first-boot repart defs
  - resource: /files/mkosi/machine-install.ts
    title: tree-install/tree-replicate modes (arbitrary-btrfs subvolume install, send/receive)
  - resource: /files/repart/README.md
    title: btrfs-prepare/btrfs-install/btrfs-default contracts, methods, and guards
  - resource: /repart.opt.pb
    title: Installed repart kit usage guide (/opt/repart-main/bin/repart)
  - resource: /doc/btrfs/README.md
    title: Btrfs image delivery and root slots — build/install/configure/boot/activate separation
  - resource: /doc/mkosi/toolkit.md
    title: Shared image toolkit boundaries; desktop stays flat btrfs
  - resource: /files/mkosi/identity.sh
    title: --first-boot de-identification for mounted clones
  - resource: "https://www.freedesktop.org/software/systemd/man/latest/systemd-gpt-auto-generator.html"
    title: systemd-gpt-auto-generator(8) — root discovery, btrfs default-subvolume requirement, rootflags=
  - resource: "https://www.freedesktop.org/software/systemd/man/latest/systemd-boot.html"
    title: systemd-boot(7) — type #2 UKI discovery, LoaderDevicePartUUID, OVMF/QEMU usage
  - resource: "https://www.freedesktop.org/software/systemd/man/latest/bootctl.html"
    title: bootctl(1) — install, --root=, --esp-path=, --install-source=, --variables=
  - resource: "https://www.freedesktop.org/software/systemd/man/latest/kernel-install.html"
    title: kernel-install(8) — $BOOT discovery, bls/uki layouts, entry token, default plugins
  - resource: "https://www.freedesktop.org/software/systemd/man/latest/repart.d.html"
    title: repart.d(5) — Type=root, Subvolumes=/DefaultSubvolume=, CopyFiles=/boot:/, Weight=
  - resource: "https://github.com/systemd/mkosi/blob/main/mkosi/resources/man/mkosi.1.md"
    title: mkosi(1) — Bootable=, KernelCommandLine=, KernelModulesInitrd=, UseSubvolumes=, RepartOffline=, burn
---

# Deploy a built mkosi OS onto a USB stick as a btrfs subvolume

## Situation and ask

The mkosi kit can already build a full KDE desktop as **`desktop-tree`** — a
`Format=directory` output that is itself a **btrfs subvolume** (verified:
`btrfs subvolume show` on `/usr/local/src/mkosi-git/var/output/debos-desktop-tree`
reports subvolume ID 366) — and it can build `desktop` as a `Format=disk` raw
with a **flat** btrfs root. The ask: a concrete, executable-today plan to put a
built OS onto a **USB flash drive** with the OS living in a **named btrfs
subvolume on the stick**, bootable via UEFI.

**Recommendation — Path A: install the `desktop-tree` subvolume into a dated
root slot on the stick's own btrfs (via the repart kit's `btrfs-install`),
select it as the filesystem default (`btrfs-default`), and populate the stick's
ESP from the tree's staged `/boot` + `/efi`.** Everything it needs exists on
this host today: the built tree, the built UKI, the repart kit at
`/opt/repart-main/bin/repart`, OVMF, and QEMU. No rebuild is required to
proceed; a rebuild is only needed if you want a different root password or
fresh packages baked in.

Nothing here is executed by this research session; every command below is the
operator's to run.

## What exists on this host today (ground truth)

Checked against the installed deployment `/usr/local/src/mkosi-git` (mkosi
27.1-1, systemd 262):

| Artifact | State |
| --- | --- |
| `var/output/debos-desktop-tree/` | built 2026-11-02; **a btrfs subvolume** (ID 366); ~9.4 G apparent / ~11 G on-disk on the host's compressed btrfs |
| UKI | `debos-desktop-tree/boot/EFI/Linux/debian-7.2.12+deb14-amd64.efi` (249 M; entry token `debian`). Disassembled: sections `.osrel .uname .linux .initrd` — **no `.cmdline`**, so the kernel command line is empty and root discovery is fully automatic |
| UKI initrd contents | base cpio (3,340 entries, kernel-independent, no modules) + appended kernel-modules cpio with **4,218 modules and 1,465 firmware files** — effectively the full Debian kernel module set (btrfs, xhci-pci, uas, usb-storage, all ATA/NVMe, amdgpu/i915, 462 net drivers) |
| staged ESP | tree's `/efi/` already holds `EFI/systemd/systemd-bootx64.efi`, `EFI/BOOT/BOOTX64.EFI`, `loader/loader.conf` (mkosi ran `bootctl` at build); tree's `/boot/` holds the UKI + `loader/entries.srel` (`type1`) |
| `var/output/debos-desktop.raw` | built; 1 G ESP + 20 G **flat** root (sgdisk codes `ef00`/`8304`); ships `usr/lib/repart.d/{20-swap,50-grow-root}.conf` for first-boot growth/swap |
| `var/output/mkosi-disk` | **dangling symlink** — the `disk` variant has never been built here |
| repart kit | `/opt/repart-main/bin/repart` installed (`repart.opt.pb`) |
| firmware/QEMU | `/usr/share/OVMF/OVMF_CODE_4M.fd` + `OVMF_VARS_4M.fd`; `qemu-system-x86` 11.0 |

## Q1 — USB layout, and how boot finds the subvolume

**Layout: GPT, two partitions, UEFI-only.**

| # | Type | Size | Contents |
| --- | --- | --- | --- |
| 1 | ESP (`C12A7328-…`, sgdisk `ef00`) | 2 G fixed | systemd-boot (`EFI/BOOT/BOOTX64.EFI` fallback + `EFI/systemd/`), UKI in `EFI/Linux/`, `loader/` |
| 2 | root x86-64 (`4F68BCE3-…`, sgdisk `8304`) | rest of stick | one btrfs filesystem; OS in dated subvolume `root/superbfowle/amd64/<YYYYMMDD>`, set as the **default subvolume** |

2 G ESP because one UKI is 249 M and every future in-place kernel update adds a
type-1 entry (kernel ~15 M + dracut initrd, potentially ~200 M) to the same
partition; several generations must fit.

**How boot finds the subvolume — no kernel command line is needed.** The
chain, all confirmed against the built artifacts:

1. Firmware runs the fallback loader `EFI/BOOT/BOOTX64.EFI` (systemd-boot).
2. systemd-boot auto-discovers the UKI as a Boot Loader Spec **type #2** entry
   (`EFI/Linux/*.efi`) and boots it ([systemd-boot(7)][sdboot]).
3. systemd-boot sets `LoaderDevicePartUUID`, which
   **systemd-gpt-auto-generator** uses in the initrd to find the root
   partition: the first partition with the x86-64 root type UUID **on the same
   disk as the ESP** ([gpt-auto][gptauto]). Our layout satisfies this by
   construction — ESP and root are both on the stick.
4. The root is btrfs, so gpt-auto mounts the filesystem's **default
   subvolume**. The man page is explicit: *"When using this generator in
   conjunction with btrfs file systems, make sure to set the correct default
   subvolumes on them, using `btrfs subvolume set-default`."* The kit's
   `repart btrfs-default MOUNT DATE` does exactly this on the mounted stick.
5. The UKI's initrd (verified: btrfs, xhci-pci, uas, usb-storage modules all
   present) mounts the stick and pivots.

**What a discoverable `Type=root` partition gives:** automatic root discovery
from any loader that sets `LoaderDevicePartUUID`, with zero `/etc/fstab` or
`root=` configuration, plus the same automation for the ESP (auto-mounted at
runtime) and swap (auto-activated) — none of which Path A needs beyond root.

**What it does NOT give:** any choice of *subvolume*. gpt-auto mounts the fs
default, period. Named-slot boots therefore need the default-subvolume
property (the kit's designed mechanism), or an explicit `rootflags=subvol=…`
kernel argument ([gpt-auto][gptauto] `root=, rootfstype=, rootflags=`). The
alternative channels are worse here: the UKI has no `.cmdline` section (it
would need `KernelCommandLine=` at build, hard-binding the tree to one slot
path), and there is no `/etc/kernel/cmdline` in the tree. A baked `/etc/fstab`
root entry (Path A adds one, see step 6) does **not** select the subvolume —
the initrd never reads the target's fstab; fstab options only reach the root
mount later via `systemd-remount-fs`.

**BIOS-grub fallback: not worth it.** The universal kit's 1 MiB BIOS-boot
partition (`00-grub.conf`) is inert on UEFI and nothing in any variant
actually installs a grub BIOS stage at build. Making BIOS boot real means
installing grub into that partition at deploy time for a boot path no target
of this plan needs. UEFI-only is the recommendation (also an operator question
below, in case a specific box is BIOS-only).

## Q2 — Path A in full: build → transfer → ESP → identity → verify

Three notes up front:

- **Build is optional today.** The existing tree (2026-11-02, forky, KDE) can
  be deployed as-is. Rebuild only to change the baked root password (it is
  `CHANGE_OR_ELSE` — rendered from `ENV.password` in `mkosi.src.pb` — visible
  as `/usr/lib/credstore/passwd.hashed-password.root`) or to pick up fresh
  packages.
- **Transfer mechanism:** `repart btrfs-install` with the default
  `--method auto`. Across filesystems (host btrfs → stick btrfs) it is a real
  GNU archive copy preserving ownership/modes/hardlinks/xattrs, it creates the
  dated slot in the kit's scheme, and it leaves the `.YYYYMMDD.install.json`
  completion record ([repart kit guide][repartpb], [slot guide][slotguide]).
  `btrfs send | receive` also works cross-fs (subvolume-preserving, streaming;
  this is `machine-install.ts tree-replicate`'s mechanism) but it lands the
  subvolume under the *snapshot's* name, does not create the slot-scheme path
  or records, and does not set the default — more surgery for no gain at this
  size. Plain `cp -a` is what `btrfs-install --method auto` already is, minus
  the guards. **`machine-install.ts tree-install`** (subvolume install onto
  any mounted btrfs) *can* target a USB stick — `--into /mnt/stick-top` — but
  the repart-kit path is preferred: it is the maintained slot workflow
  (`/doc/btrfs/README.md` explicitly retires `tree-install` to
  "arbitrary-path installer" status), and it wires the dated-name scheme that
  `btrfs-default` understands.
- **Swap:** the tree ships no `usr/lib/repart.d/` at all (verified), so
  nothing appends swap or grows anything on first boot. See Q5.

### 0) Device safety — every step below that touches `/dev/sdX` DESTROYS the stick

```sh
lsblk -d -o NAME,MODEL,SIZE,TRAN,SERIAL,WWN
# Confirm the stick by model/serial, then pin it through the stable path:
readlink -f /dev/disk/by-id/usb-<MODEL>_<SERIAL>-0:0     # → /dev/sdX
```

Set `STICK=/dev/sdX` (whole device, not a partition) only after that. Re-run
`lsblk` after plugging in so an unrelated `sdX` never inherits the variable.

### 1) Rehearse on a loop image first (identical commands, zero risk)

```sh
IMG=/tmp/opencode/usb-rehearsal.raw
truncate -s 32G "$IMG"
LOOP=$(sudo losetup -Pf --show "$IMG")      # e.g. /dev/loop4 → loop4p1, loop4p2
STICK=$LOOP                                 # use $STICK everywhere below
```

After step 7 (QEMU) passes, repeat steps 2–6 against the real stick, then
`sudo losetup -d "$LOOP"`.

### 2) Partition and format the stick

```sh
sudo sgdisk --zap-all "$STICK"
sudo sgdisk -n 1:0:+2G -t 1:C12A7328-F81F-11D2-BA4B-00A0C93EC93B -c 1:esp "$STICK"
sudo sgdisk -n 2:0:0   -t 2:4F68BCE3-E8CD-4DB1-96E7-FBCAF984B709 -c 2:root "$STICK"
sudo mkfs.vfat -n ESP  "${STICK}1"
# mkfs-level compression is NOT set; compress is a mount policy (kit convention)
sudo mkfs.btrfs -L root "${STICK}2"
```

### 3) Build (optional — skip to reuse the existing tree)

From the compfuzor checkout, re-render with operator inputs, then build:

```sh
ansible-playbook -i 'localhost,' -c local mkosi.src.pb -e password='<rootpw>' -e hostname=usbstick
cd /usr/local/src/mkosi-git
sudo bin/image.sh desktop-tree        # btrfs profile → subvolume output (RepartOffline stays on for this variant)
```

`image.sh desktop-tree` composes `--profile=btrfs` (`UseSubvolumes=yes`) and
`--with-network=yes` (mise/Node fetches). It builds unprivileged — no loop
devices for `directory` outputs.

### 4) Install the tree into a dated slot on the stick

```sh
DATE=$(date +%Y%m%d)
sudo mkdir -p /mnt/stick-top /mnt/stick-esp
# compress=zstd:3 AT COPY TIME so every incoming extent lands compressed
sudo mount -o subvolid=5,compress=zstd:3,noatime "${STICK}2" /mnt/stick-top
sudo mount "${STICK}1" /mnt/stick-esp

R=/opt/repart-main/bin/repart
TREE=/usr/local/src/mkosi-git/var/output/debos-desktop-tree
sudo "$R" btrfs-install /mnt/stick-top "$DATE" --arch amd64 --from "$TREE"
# prints the absolute slot path; verify inventory + completion record:
sudo "$R" btrfs-subvols /mnt/stick-top --arch amd64
```

Slot path: `/mnt/stick-top/root/superbfowle/amd64/$DATE`
(`files/repart/README.md` documents the mount/date/writable-top-level
requirements and the retained `.install.json` record). Cross-fs copy of ~10 G
at USB3 speed is the long pole of the whole procedure.

### 5) Select the slot as the boot root, populate the ESP

```sh
sudo "$R" btrfs-default /mnt/stick-top "$DATE" --arch amd64
# equivalently: sudo btrfs subvolume set-default /mnt/stick-top/root/superbfowle/amd64/$DATE

SLOT=/mnt/stick-top/root/superbfowle/amd64/$DATE
# systemd-boot itself — mkosi already ran `bootctl install` into the tree's /efi:
sudo cp -aT "$TREE/efi" /mnt/stick-esp
# the UKI (type-2 entry) + entries.srel — mirrors the disk subimage's repart
# CopyFiles=/boot:/ (whole-tree /boot also works; this keeps stray kernels off):
sudo mkdir -p /mnt/stick-esp/EFI/Linux /mnt/stick-esp/loader/entries
sudo cp -a  "$TREE/boot/EFI/Linux/"*.efi /mnt/stick-esp/EFI/Linux/
sudo cp -a  "$TREE/boot/loader/entries.srel" /mnt/stick-esp/loader/
```

No `bootctl --root=` call is needed — the ESP contents are exactly what the
build staged. (If you ever want to re-install from the mounted stick instead:
`bootctl --root="$SLOT" --esp-path=/mnt/stick-esp install --install-source=image
--variables=no`, sourcing `systemd-bootx64.efi` from the tree's
`/usr/lib/systemd/boot/efi/`; see [bootctl(1)][bootctl].)

### 6) Target configuration: fstab, identity, hostname, password, swap check

```sh
ROOTPUUID=$(blkid -s PARTUUID -o value "${STICK}2")
ESPPUUID=$(blkid -s PARTUUID -o value "${STICK}1")

# fstab beats gpt-auto for these two mounts and fixes mount options.
# Note: the root entry's options (compress/noatime) are applied by
# systemd-remount-fs early in boot; subvol selection already happened via the
# default-subvolume property — keep subvol= matching it as a safety net.
sudo tee "$SLOT/etc/fstab" >/dev/null <<EOF
PARTUUID=$ROOTPUUID  /     btrfs  subvol=root/superbfowle/amd64/$DATE,compress=zstd:3,noatime,lazytime  0 1
PARTUUID=$ESPPUUID   /efi  vfat   umask=0077  0 2
EOF

# de-identify the clone (truncate machine-id — never delete it — clear ssh
# host keys, random seed, stale journal; see files/mkosi/identity.sh header):
sudo /usr/local/src/mkosi-git/bin/identity.sh --first-boot --root "$SLOT"

# hostname (mkosi Hostname= was not set for this variant):
echo ubstick | sudo tee "$SLOT/etc/hostname" >/dev/null
echo "127.0.1.1 ubstick" | sudo tee -a "$SLOT/etc/hosts" >/dev/null

# root password (baked one is CHANGE_OR_ELSE unless rebuilt in step 3):
sudo systemd-firstboot --root="$SLOT" --root-password-file=<(echo '<rootpw>')

# swap: nothing to suppress on this path — the tree ships no repart.d defs:
test ! -d "$SLOT/usr/lib/repart.d" && echo "no first-boot repart defs (good)"
```

The explicit `/efi` fstab entry also pins the ESP mount point (the slot's
`/boot` contains files, so gpt-auto would have picked `/efi` anyway — this
makes it deterministic) and is where `kernel-install` will write updates (Q4).

### 7) Verify in QEMU/OVMF BEFORE any real hardware

```sh
sync
sudo umount /mnt/stick-esp /mnt/stick-top

cp /usr/share/OVMF/OVMF_VARS_4M.fd /tmp/opencode/usb-vars.fd
qemu-system-x86_64 -m 8G -enable-kvm \
  -drive if=pflash,format=raw,readonly=on,file=/usr/share/OVMF/OVMF_CODE_4M.fd \
  -drive if=pflash,format=raw,file=/tmp/opencode/usb-vars.fd \
  -device qemu-xhci -device usb-storage,drive=stick \
  -drive id=stick,if=none,format=raw,file="$IMG"
```

The `usb-storage` device models the real boot path (OVMF →
`EFI/BOOT/BOOTX64.EFI` → systemd-boot → UKI → gpt-auto → default subvol).
Log in on the QEMU console (root + password) and check:

```sh
findmnt -n -o FSTYPE,OPTIONS /    # btrfs; rw,relatime… compress=zstd:3 in the remounted opts
findmnt /efi                      # ESP mounted from the stick's partition
systemd-id128 machine-id          # freshly generated (was blanked by identity.sh)
btrfs subvolume get-default /     # → root/superbfowle/amd64/<DATE>
bootctl status                    # systemd-boot from the stick's ESP, type-2 entry source
```

### 8) Real stick: repeat 2–6 against `/dev/sdX`, then sync + unmount + unplug

```sh
sync && sudo umount /mnt/stick-esp /mnt/stick-top
# only then unplug; optionally udisksctl power-off -b /dev/sdX
```

**Who owns kernel updates afterwards:** the running stick does, through
`kernel-install` ([kernel-install(8)][kinstall]). The tree ships Debian
foryk's plugin set (`50-dracut`, `51-dracut-rescue`, `55-initrd`,
`90-loaderentry`, `90-uki-copy`; dracut present, no initramfs-tools config)
with entry token `debian` (`/etc/kernel/entry-token`). On `apt full-upgrade`
installing a new `linux-image-*`, kernel-install resolves `$BOOT` to the
mounted ESP (`/efi` has `loader/entries/`), sees `entries.srel` = `type1`,
and writes a **type-1 entry** (`loader/entries/debian-<kver>.conf` + kernel +
dracut initrd under `EFI`-partition dirs) next to the original type-2 UKI.
systemd-boot then offers both; the newer version sorts first. `90-uki-copy`
would produce UKIs instead only if a UKI generator is configured — it is not
(`install.conf` absent, no `ukify` in the tree). Boot loader updates:
`bootctl update` on the running system.

## Q3 — Path B (dd `desktop`) and Path C (dd `disk`) compared

**Path B — `dd debos-desktop.raw` to the stick.** The root is **confirmed
flat** btrfs: the desktop subimage's `mkosi.repart/50-root.conf` declares
`Format=btrfs` + `CopyFiles=/:/` with no `Subvolumes=`/`DefaultSubvolume=`
(`mkosi.src.pb` "Shapes mirror the universal-kit disk sample minus its …
A/B subvolume machinery: desktop is UEFI-only with a flat root"), and the
built raw shows exactly ESP+root. **This fails the "as a btrfs subvolume"
requirement** — the OS sits at subvolid 5. It is, however, the fastest path to
*any* bootable stick, and the README already blesses it. If chosen: suppress
swap first (Q5), and prefer `mkosi burn /dev/sdX` over raw `dd` — the burn
verb "corrects the GPT partition table to match sector and disk size of the
specified medium" ([mkosi(1)][mkosiman]) — plain
`dd if=…raw of=/dev/sdX bs=4M conv=fsync status=progress` also works on a
≥23 G stick (the image is 21 G logical).

**Path C — build `image.sh disk`, dd whole.** This **does** satisfy the
subvolume requirement in-image: the disk subimage's `mkosi.repart/50-root.conf`
embeds `format.d/50-root.conf` verbatim — dated root + home **subvolumes** with
`DefaultSubvolume=` — and copies the OS into the dated slot
(`CopyFiles=/:/root/superbfowle/@ARCH@/@DATE@`, with the explicit-path gotcha
documented in `mkosi.src.pb`). But: it has **never been built here**
(`var/output/mkosi-disk` is a dangling symlink), it consumes `MKOSI_PKGSETS`
(BASE + BASE_amd64 = ~238 packages — a console-ish base, **not** the KDE
desktop), it bakes a **fixed 24 G swap partition** before root
(`universal.d/20-swap.conf`, `SWAP_SIZE` rendered at playbook time), its ESP is
384 M (one UKI fits; update generations do not), and building it requires root
(`RepartOffline=no`; subvolumes need loopback — [mkosi(1)][mkosiman]
`RepartOffline=`).

| | **A: desktop-tree → btrfs-install** (recommended) | B: dd `debos-desktop.raw` | C: build + dd `mkosi-disk` |
| --- | --- | --- | --- |
| OS in a subvolume on the stick | **Yes** — dated slot, kit scheme, default-subvol selected | **No** — flat root (subvolid 5) | **Yes** — dated slot baked at build |
| Usable today without a build | **Yes** (tree exists) | **Yes** (raw exists) | No — never built; needs root-privileged build |
| Content | full KDE desktop (DESKTOP_PKGSETS) | full KDE desktop | BASE pkgsets only (no desktop) |
| Min stick capacity | ~16 G realistic (10 G OS + updates headroom); 32 G+ comfortable | 23 G (whole-image dd); first boot grows root + wants 16 G swap unless suppressed | ~8 G base + 24 G baked swap ≈ 33 G+ wasted by default |
| Swap story | nothing ships — nothing to do | 16 G first-boot append; delete `usr/lib/repart.d/20-swap.conf` post-dd | fixed 24 G partition inside the image; needs re-render (`-e SWAP_SIZE=`) to shrink |
| First-boot repart growth | none (no defs) | root grows (Weight=10) if defs kept | none; partition sizes frozen at build |
| In-place kernel updates | type-1 entries via kernel-install onto `/efi` | same, onto `/boot` (root's /boot is empty — repart CopyFiles excludes it) | same, if ESP space allows (384 M tight) |
| Re-deploy / iterate | re-run `btrfs-install` into a **new dated slot**, flip `btrfs-default`, keep old slot as fallback | re-dd (whole-stick rewrite) | re-dd (whole-stick rewrite) |
| Boot on BIOS box | no (UEFI-only) | no | partition exists but no grub stage installed — also UEFI-only in practice |

Path A is the only one that satisfies the requirement, matches the kit's
documented build→install→configure→activate separation
(`/doc/btrfs/README.md`), and gets atomic-ish rollback (flip the default back
to the previous slot).

## Q4 — First boot on arbitrary hardware

- **Initrd driver coverage is verified, not assumed:** the built UKI's
  appended kernel-modules initrd carries 4,218 modules — all major storage
  (btrfs, xhci-pci, uas, usb-storage, ATA/NVMe stacks), GPU (amdgpu, i915,
  …), and 462 network drivers — plus 1,465 firmware files from
  `firmware-linux-nonfree` etc. (mkosi includes all modules + their firmware
  dependencies when the image installs firmware; `KernelModulesInitrd=` is on
  by default — [mkosi(1)][mkosiman]). No per-host initrd work is needed.
- **Identity:** `identity.sh --first-boot` (step 6) blanks machine-id, dbus
  id, ssh host keys, random seed, and the old journal, so each stick
  self-provisions. It does **not** set hostname/locale/timezone — those are
  handled explicitly (hostname in step 6) or interactive.
- **Already wired:** root password credential in `/usr/lib/credstore`
  (baked at build or overwritten in step 6); `systemd-firstboot` first-boot
  prompting if enabled by preset (the tree carries only Debian's stock
  `90-systemd.preset`/`90-powertop.preset` — no mkosi firstboot credentials
  were set for desktop-tree).
- **Operator still supplies at/after deploy:** root password (step 6 if not
  rebuilt), hostname, and any locale/timezone preference — either as
  `systemd-firstboot --root="$SLOT" --locale=… --timezone=…` calls or by
  answering the first-boot prompt if the target box shows one.
- **ssh:** `openssh-server` is installed but — unlike the console tier — no
  `81-*-ssh.preset` enables `ssh.socket` in desktop-tree; enable it on the
  stick (`systemctl --root="$SLOT" enable ssh.socket`) if console-free access
  matters.

## Q5 — Swap on a USB stick: suppress per path

Swap on flash wastes capacity (16–24 G!), adds wear, and a "hibernate from a
USB stick" is not a real scenario. Per path:

| Path | Swap source | Suppression |
| --- | --- | --- |
| **A (recommended)** | none — desktop-tree ships **no** `/usr/lib/repart.d/` (verified) and the stick has no swap partition | **nothing to do**; optionally `systemd.mask=systemd-repart.service` is unnecessary |
| B (dd desktop) | first-boot `usr/lib/repart.d/20-swap.conf` appends a 16–64 G swap (verified present in the raw) | post-dd, pre-first-boot: mount the stick's root and `rm usr/lib/repart.d/20-swap.conf` (keep `50-grow-root.conf` so root still grows into the stick); or rebuild desktop without the `20-swap` `mkosi.extra` |
| C (dd disk) | fixed swap **partition** baked by `universal.d/20-swap.conf` (`SWAP_SIZE`, default 24 G at playbook render) | re-render with `-e SWAP_SIZE=1G`, or post-dd delete the swap partition and accept a gap (nothing reflows it), or avoid Path C |

gpt-auto auto-activates any `Type=swap` partition it finds
([gpt-auto][gptauto]), so the reliable suppression is not creating it.

## Q6 — USB flash realities

- **Compression:** mount the stick's btrfs with `compress=zstd:3` **during**
  `btrfs-install` (step 4) so the initial ~10 G lands compressed, and bake the
  same policy into the fstab (step 6). Level 3 is btrfs's default and the
  right CPU/flash tradeoff on a stick — higher levels slow a USB boot box for
  marginal gains. (btrfs cannot recompress existing extents; starting
  compressed is what matters. The kit's `desktop` repart def uses plain
  `compress=zstd` because `MountPoint=` splits on colons — in fstab, `zstd:3`
  is fine.)
- **noatime + lazytime:** both in the baked fstab (lazytime batches metadata
  writes — kind to flash and to removals).
- **Sync safety:** `sync`, then `umount` both partitions, before unplugging
  (step 8). Never pull mid-`btrfs-install` — the slot's completion record
  will (correctly) refuse to activate an interrupted slot afterwards.
- **ESP (vfat):** no fstrim/discard story on a stick — skip `fstrim`
  expectations there; the btrfs side may trim if the stick advertises it, but
  USB bridge controllers often don't — do not schedule anything that assumes
  it.
- **systemd-boot from slow sticks:** the UKI is a single 249 M sequential
  read — good. Subsequent type-1 kernel entries mean a 15 M kernel + a dracut
  initrd read at boot; keep the ESP on the stick's fastest region by not
  fragmenting it (it is the first partition — already the case). Boot menu
  timeout is commented out (`loader.conf`) → systemd-boot's 3 s default; hit
  space during the window for the menu. First boot after `identity.sh` is the
  slow one (ssh host keys, machine-id, journal); later boots are normal.

## Risks

1. **DESTROYS the stick** — `sgdisk --zap-all` and every write target the
   whole device. Mitigate with step 0 (`by-id` resolution, model/serial
   confirmation) and the loop-image rehearsal (step 1). A wrong `/dev/sdX` on
   this btrfs host could be a root/home disk — double-check before each
   destructive command.
2. **Interrupted installs corrupt the slot record** — removing the stick
   mid-`btrfs-install` leaves a `.install.json` `installing` record that
   blocks retries; recovery is the documented deliberate
   remove-record-and-slot procedure (`files/repart/README.md`).
3. **gpt-auto binds boot to ESP-on-same-disk** — if a firmware boots the
   stick's bootloader from *another* medium (rare, e.g. chained loaders),
   root discovery fails. The QEMU rehearsal exercises the real chain.
4. **Default-subvolume is fs-global state** — a later `btrfs-default` flip
   (new slot) must keep the fstab `subvol=` in sync (step 6 note), or the
   remount/consistency check disagrees with reality.
5. **Stale-tree drift** — deploying the 2026-11-02 tree ships forky as of
   that date; first `apt update && apt full-upgrade` on the stick re-syncs
   (and exercises the kernel-update path above).
6. **Password exposure** — the existing tree's root hash is the playbook
   default `CHANGE_OR_ELSE`; anyone with this plan and the stick can compute
   that. Overwrite it (step 6) or rebuild (step 3).
7. **Secure Boot** — the UKI and systemd-boot are unsigned; targets with
   Secure Boot enforced will refuse them. QEMU/OVMF here runs with it off;
   assume operator control of target firmware (usually: disable Secure Boot
   for the stick's boot entry).

## Open questions for the operator

1. **Device + capacity:** which stick (by-id path, model/serial), and how
   large? (≥32 G recommended for the desktop tree + update headroom; ≥64 G
   comfortable.)
2. **UEFI-only acceptable?** No BIOS boot is implemented by any path (Path C's
   BIOS-grub partition is inert without a grub install step).
3. **Content:** full KDE desktop (Path A, existing tree) — or is the leaner
   BASE `disk` layout ever wanted on a stick, justifying a Path C build?
4. **Identity inputs:** root password (rebuild vs step-6 overwrite), hostname
   (`usbstick`?), locale/timezone (set explicitly or accept first-boot
   defaults), enable `ssh.socket`?
5. **Slot date discipline:** fixed `MKOSI_DATE`/`DATE` for reproducible
   re-deploys, or calendar dates (default here)?
6. **Rehearsal image size:** match the real stick's capacity so the QEMU run
   exercises the same geometry (32 G assumed above)?

## Sources

Local: `/mkosi.src.pb` (variants, repart defs, first-boot defs),
`/files/mkosi/machine-install.ts` (tree-install/tree-replicate),
`/files/repart/README.md` + `/repart.opt.pb` (slot install/default),
`/doc/btrfs/README.md` (operation separation), `/doc/mkosi/toolkit.md`,
`/files/mkosi/identity.sh`, `/files/repart/defs/{universal.d,format.d}/`,
`mkosi.profiles/btrfs`; built artifacts under
`/usr/local/src/mkosi-git/var/output/` (tree, UKI, desktop raw — inspected,
not modified). Upstream: [gpt-auto][gptauto], [sdboot][sdboot],
[bootctl][bootctl], [kinstall][kinstall], [repart.d][repartd],
[mkosi(1)][mkosiman].

[gptauto]: https://www.freedesktop.org/software/systemd/man/latest/systemd-gpt-auto-generator.html
[sdboot]: https://www.freedesktop.org/software/systemd/man/latest/systemd-boot.html
[bootctl]: https://www.freedesktop.org/software/systemd/man/latest/bootctl.html
[kinstall]: https://www.freedesktop.org/software/systemd/man/latest/kernel-install.html
[repartd]: https://www.freedesktop.org/software/systemd/man/latest/repart.d.html
[mkosiman]: https://github.com/systemd/mkosi/blob/main/mkosi/resources/man/mkosi.1.md
[repartpb]: /repart.opt.pb
[slotguide]: /files/repart/README.md
