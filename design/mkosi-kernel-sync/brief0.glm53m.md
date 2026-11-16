---
type: Brief
title: Coordinated kernel and ESP updates for the superbfowle USB line
description: Commissioning handoff for designing and locally trialing boot-artifact delivery paired with root-slot flips on the workstation USB stick; no USB writes in this slice.
resource: /design/mkosi-kernel-sync/brief0.glm53m.md
status: draft
generated: { by: "model:zai-coding-plan/glm-5.3#max", at: 2026-11-16 }
sources:
  - resource: "opencode://ses_e32716cfaffe6v8rL74zNWqxKK"
    title: This session line — USB deployment, incremental btrfs waves, QEMU rehearsals, and identification of the boot-artifact coordination gap
  - resource: /doc/btrfs/usb-deployment.md
    title: Deployment receipt — layout, lineage, verified boot evidence, named QEMU runs
  - resource: /design/mkosi-incremental/draft0.gpt61sol.md
    title: Independent research wave that flagged the kernel/ESP blocker and ranked non-clearing mkosi usages
  - resource: /files/mkosi/target-sync.sh
    title: The flip-forward delivery loop this work must extend (root-only today)
  - resource: /doc/mkosi/qemu.md
    title: Rehearsal launcher/status contract for verifying any boot-artifact change
  - resource: /design/mkosi-usb/draft0.glm53m.md
    title: Original deploy plan — ESP/boot-chain reasoning still relevant
tags: [compfuzor, mkosi, usb, uki, esp, kernel-install, systemd-boot, btrfs]
---

# Coordinated kernel and ESP updates for the superbfowle USB line

## The one-paragraph problem

The stick's OS updates advance a btrfs snapshot chain and flip the filesystem's
default subvolume (`files/mkosi/target-sync.sh`). That changes **which root
boots**, never **what boots it**: the ESP still carries the single 250 MB UKI
built on 2026-11-11. A kernel upgrade inside a root slot installs kernels into
the slot while the firmware keeps loading the old UKI — and a rollback that
flips the default subvol back does not return the matching boot artifacts. We
need boot-artifact delivery and rollback that move **in lockstep with root-slot
flips**, trialed entirely off-hardware first.

## Ground truth (verified; re-verify cheaply, do not trust blindly)

### The stick

- S-Talent ST3U64SPS, serial **P604230-SA12-120A07E**, main LUN
  **63,989,685,760 bytes**;
  `/dev/disk/by-id/usb-S-Talent_ST3U64SPS_P604230-SA12-120A07E-0:0`
  (transient `/dev/sdX` names have already shifted twice). A second 32 MiB
  read-only vendor LUN exists; ignore it.
- GPT: **1 GiB ESP** `ef5d14d6-02c7-4d69-b95b-df3596c5f23a` · **6 GiB swap**
  `f5429a8e-3a5b-4b0e-9975-03065f1bc3c4` · **52.6 GiB btrfs root**
  `3b30cc46-9b04-4043-81ba-0f2bcdc346e4`, fs UUID `72962d7a-a296-4797-a89d-abab7f690e71`.
- **USB write cycles are a budget. This commissioned slice performs ZERO USB
  writes.** Local loop images only. Mounting the stick read-only for inspection
  is acceptable; leave it unmounted otherwise.

### ESP contents today

- systemd-boot: `EFI/BOOT/BOOTX64.EFI` + `EFI/systemd/systemd-bootx64.efi`
  (installed from image binaries, host efivars untouched).
- One type-2 UKI: `EFI/Linux/debian-7.2.15+deb14-amd64.efi`
  (**250,805,760 bytes**, no `.cmdline` section; entry token `debian`).
- `loader/loader.conf` (timeout 5), `loader/entries.srel` = **type1**, plus a
  test-only `entries/debian-serial-test.conf` (type-1, `uki` key +
  `console=ttyS0,115200`).
- ~240 MiB used of 1 GiB.

### Boot chain facts that constrain any design

- systemd-boot **cannot read btrfs**. Kernels/initrds/UKIs must be
  FAT-resident: the ESP, or an XBOOTLDR partition (the stick has none — adding
  one means repartitioning, a hardware-write decision for the operator).
- Root discovery is GPT-auto via `LoaderDevicePartUUID` → x86-64-root partition
  → **btrfs default subvolume**. No kernel command line exists anywhere today;
  keep it that way or argue explicitly why not.
- The image ships `kernel-install` with Debian's plugin set (`50-dracut`,
  `51-dracut-rescue`, `55-initrd`, `90-loaderentry`, `90-uki-copy`; no ukify,
  no `install.conf`) → on-stick upgrades would emit **type-1 entries** onto the
  mounted ESP (`/efi` automounts, `fstab`-pinned by PARTUUID).
- **`bootctl` is absent inside the image** (verified by probe). Any design
  needing in-guest boot management either adds `systemd-boot` to the package
  set or does it host-side.
- UKI generation host-side: the current UKI came from mkosi's bootable
  machinery during the tree build. Offline/clone-side kernel changes need an
  explicit path (nspawn chroot `kernel-install` with a staged `$BOOT`,
  host-side ukify, or copy-through of mkosi-built UKIs).

### The btrfs lineages (do not mutate; read-only parents are load-bearing)

Host (`/usr/local/src/mkosi-git/var/replication/`): `usb-20261112/{base,
apt-updated, greeter-work(writable)}`, `superbfowle-usb/{greeter-updated,
20261112}` — chain tips are RO. Host fs is `compress=zstd:7`.

USB: `replication/{base, apt-updated, greeter-updated, 20261112}` (all RO,
received_uuid-stitched), slots `root/superbfowle/amd64/20261112{,-active}`,
`root/superbfowle-apt-update/amd64/20261112`,
`root/superbfowle-greeter/amd64/20261112`. Current default:
**`20261112-active`** (subvol id 273). `target-sync.sh --seed` documents how a
new effort adopts existing history.

## Constraints for this slice

1. **All trials local**: loop images (`truncate` + `losetup -Pf`, or the
   repart kit's `loop-mount`), scratch trees under the kit's `var/` or
   `/tmp/opencode`. No USB writes; no host ESP/efivars writes.
2. Boot rehearsal via the promoted kit tooling:
   `files/mkosi/qemu.sh` / `status-qemu.sh` (OVMF; TCG — no `/dev/kvm` on this
   host; budget timeouts ≥900 s). Probe convention:
   `USB_BOOT_PROBE_{BEGIN,END}` + `USB_BOOT_CHECK_FAILURES=<n>` is the only
   guest verdict; see `doc/mkosi/qemu.md`.
3. Preserve the operator's lineage discipline: read-only chain parents on both
   sides; every send uses the previous tip as `-p` parent.
4. UEFI-only; Secure Boot off (UKIs unsigned). Note implications, don't solve
   Secure Boot here.
5. Host disk headroom is real (~89 GiB free last measured on a 3.4 T btrfs):
   check `df` before large copies; prefer snapshot/reflink-preserving flows.

## Design space (options to evaluate — not prescriptions)

- **Per-slot boot dirs on the ESP** (e.g. `EFI/Linux/<date>/` or per-slot type-1
  entries) with a paired "flip" that updates loader default + btrfs default
  together; rollback = flip both back. Where does the pairing state live?
- **Offline kernel-install in the clone**: nspawn + staged `$BOOT` directory
  shipped alongside the root delta; ESP mutation happens target-side at
  deploy, atomic-ish (FAT has no atomic rename across dirs — what's the
  failure story?).
- **Host-side UKI rebuild**: mkosi/ukify produce a new UKI per sync; ESP gets
  UKI + minimal type-1 entry. Simple, larger transport (~250 MB/sync — but
  compressed transport may land first; see below).
- **XBOOTLDR partition**: separates kernel churn from the ESP; costs a
  repartition decision — hardware-write, operator call, likely out of slice.
- Interactions worth designing for even if deferred: `--proto 2
  --compressed-data` transport (host fs is zstd:7 — compressed extents exist
  sender-side), and `Incremental=` for build-side acceleration.

## Prior art and receipts

- `/doc/btrfs/usb-deployment.md` — full deployment receipt, corrections, run
  names (`usb-apt-final-20261112` = the passing reference boot).
- `/design/mkosi-incremental/draft0.gpt61sol.md` — the wave that flagged this
  gap; apt-delta economics; compressed-transport recommendation.
- `.test-agent/usb-deploy/`, `.test-agent/usb-boot/`, `.test-agent/mkosi-greeter/`
  — scratch receipts of every prior wave (boot-cycle model, probe injection,
  screendump tooling in the greeter dir).
- `/files/repart/README.md`, `/doc/btrfs/README.md` — slot contracts and the
  build/install/configure/boot/activate separation this work extends.

## Deliverable expected from a commissioned session

A design wave under `design/mkosi-kernel-sync/` (model-suffixed, own session
provenance) plus local loop-image trial evidence: a root+boot update applied
end-to-end on a loop stick, QEMU-booted via the kit launcher, showing the
paired flip and its rollback, with stream sizes recorded. Zero writes to the
physical stick. A short list of operator decisions that gate real-hardware
application (XBOOTLDR? per-slot dirs? bootctl-in-image?) is the desired
output shape — this slice does not deploy.

## Open questions for the operator (answerable before or during)

1. Is one UKI-per-slot acceptable transport cost, or must kernel artifacts be
   shared/deduplicated across slots?
2. XBOOTLDR partition worth a future repartition of the stick?
3. Should the image gain `bootctl`/`systemd-boot` packages for in-guest
   management, or does host-side-only remain the rule?
