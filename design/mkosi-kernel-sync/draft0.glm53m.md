---
type: Design
title: Paired root-slot and ESP boot-artifact flips for the superbfowle USB line
description: Design and loop-image trial evidence for delivering kernel boot artifacts in lockstep with btrfs root-slot flips and their shared rollback; corrects the on-stick kernel-install assumption and records stream sizes.
resource: /design/mkosi-kernel-sync/draft0.glm53m.md
status: draft
generated: { by: "model:zai-coding-plan/glm-5.3#max", at: 2026-11-17 }
tags: [compfuzor, mkosi, usb, uki, esp, kernel-install, systemd-boot, btrfs, rollback]
sources:
  - resource: "opencode://ses_e150719e5ffefVD8Rt4TRLlE37"
    title: This session — design, loop-stick trial harness, paired-flip and rollback evidence
  - resource: /design/mkosi-kernel-sync/brief0.glm53m.md
    title: Commissioning brief — constraints, ground truth, and the desired operator-decision output shape
  - resource: /files/mkosi/target-sync.sh
    title: The flip-forward delivery loop this design extends (root-only today)
  - resource: /doc/btrfs/usb-deployment.md
    title: Deployment receipt — ESP state, fstab policy, loader entries, rehearsal precedents
  - resource: /doc/mkosi/qemu.md
    title: Rehearsal launcher/status contract and probe-verdict rules used for every boot here
  - resource: /design/mkosi-incremental/draft0.gpt61sol.md
    title: Prior wave that flagged the kernel/ESP blocker and the transport-correction context
  - resource: /design/mkosi-usb/draft0.glm53m.md
    title: Boot-chain analysis (gpt-auto, type-1/type-2 discovery) this design builds on
  - resource: /.test-agent/mkosi-kernel-sync/README.md
    title: Trial harness map — scripts, safety model, pairing model under trial
---

# Paired root-slot and ESP boot-artifact flips

## Answer in one paragraph

Pair each root slot with an **explicitly pinned loader entry**, make the
**loader.conf `default` pin and the btrfs default subvolume a single flip
operation** recorded in one receipt, and generate boot artifacts
**host-side in the sync pipeline** (staged `kernel-install` in the clone —
not the package manager, which this image never asks). Rollback is the
receipt applied backwards; artifacts and slots are retained, so
re-flipping forward is a re-pin, not a re-copy. Trialed end-to-end on a
loop stick: kernel wave → paired flip → QEMU boot on the new pair →
rollback → QEMU boot on the old pair, with stream sizes recorded and zero
writes to the physical stick.

## A correction to the brief's ground truth

The brief states the image's kernel-install plugin set would "emit type-1
entries onto the mounted ESP" during on-stick upgrades. **Verified false for
this image as built**: Debian's kernel postinst runs
`/etc/kernel/postinst.d/dracut`, which calls `dracut` **directly** into
`/boot/initrd.img-<kver>`; there is no `zz-kernel-install` bridge hook, and
`zz-update-grub` exits (no update-grub installed). The kernel-install
plugin set in `/usr/lib/kernel/install.d/` is inert post-build — mkosi
invoked it at build time, nothing invokes it afterwards. An `apt
full-upgrade` on the stick therefore writes `vmlinuz-*`/`initrd.img-*` into
the active slot's `/boot` **that no loader ever reads**, while the ESP
still boots the old UKI. The gap is wider than briefed: not merely ESP
staleness but *no boot-artifact generation path at all* on the target.
(Also minor: `/usr/lib/kernel/install.conf` exists, but only as the stock
commented template — same practical effect as absent.)

Consequence for the design: **the delivery pipeline must own the
`kernel-install` invocation.** This is a feature, not a workaround — it
keeps boot-artifact generation in the same hands as the slot flip, which is
exactly what pairing requires.

## A second correction: the pipeline must own initrd policy too

The first deployment attempt booted its pinned entry, ran the initrd, and
died at `initrd-switch-root` with
`systemd-gpt-auto-generator: EFI loader partition unknown` — root was
never discovered. Cause chain, verified against configs and both initrds:

- Debian kernels here build `CONFIG_EFIVAR_FS=m`: **efivarfs is a module**
  in every kernel, old and new alike.
- The fat UKI initrd carries `efivars.ko`; the serial log of every working
  boot shows `efivars: Registered efivars operations` early.
- The kernel package's postinst (`/etc/kernel/postinst.d/dracut`) and
  kernel-install's `50-dracut` plugin both default to **hostonly**; built
  inside an nspawn clone, "host" hardware is the container — the resulting
  initrd omits `efivars.ko` (519 modules vs 799 in the generic one), so
  efivarfs never mounts, `LoaderDevicePartUUID` is unreadable, and gpt-auto
  cannot find the root partition. The failed run is retained as
  `var/qemu/kernel-sync-updated-20261117.failed-rt-initrd/`.
- The same wave also demonstrated that `dracut --force --no-hostonly`
  against `/boot/initrd.img-<kver>` is **not** enough: kernel-install's
  plugin runs its own dracut and ignores that file. Policy must be declared
  where the plugin reads it: `/etc/dracut.conf.d/60-deploy-generic.conf`
  with `hostonly="no"` in the clone before `kernel-install add`. That file
  rides the lineage, so future in-clone regenerations stay generic.

This is why the staged-artifact source in the deploy table is "pipeline
runs kernel-install with a staged `$BOOT`" and not "copy whatever the
package postinst produced": the postinst's output is hostonly-shaped and
built against container hardware. The generic staged initrd (69 MB, 799
modules, efivarfs + btrfs + usb-storage + uas + xhci present) boots the
chain; modprobe and the `fs-efivarfs` modules.alias autoload make the
efivarfs mount work exactly as in the fat UKI initrd.

## The pairing mechanism

### State components

| Side | State | Owner |
| --- | --- | --- |
| Root | btrfs default subvolume (`root/<family>/<arch>/<date>-active`) | `target-sync.sh` (existing) |
| Boot | `loader/loader.conf` `default <entry-id>` pin | the flip step (new) |
| Record | `.boot-pair.json` beside the active slots (btrfs side, atomic rename) | the flip step (new) |

The receipt records the current pair and the previous pair — `{date, slot,
pin, uki_id, kernel, entry}` each — so rollback needs no archaeology and a
future forward flip knows what it replaces. `pin: null` with a `uki_id`
means "auto selection was the state, but this id selects the pair when a
pin is needed" (see the third finding: rollback always pins).

### Why an explicit pin, never version-sort auto-selection

systemd-boot's default in the absence of a pin is highest-version-sorts-
first across **all** entry types (type-2 UKI filenames and type-1 entry
files share one sort space). That selection:

- cannot express "boot the old pair" once a newer kernel exists on the ESP
  — which is precisely what rollback must express;
- depends on filename version parsing across two naming conventions
  (UKI `<token>-<kver>-<arch>.efi` vs type-1 `<token>-<kver>.conf`);
- changes meaning as artifacts accumulate.

Every flip therefore pins explicitly; the pin is the boot-side commit.

### Deploy ordering and the crash story

FAT has no atomic cross-directory rename and no journaling; btrfs's
`set-default` is atomic but on a different filesystem than the loader pin.
Two filesystems can never flip in one atomic operation — the design goal is
that **every intermediate crash window is at-worst-correct or cleanly
bootable**, never a dead stick:

1. **Copy the new kernel/initrd payload onto the ESP** (no entry file yet).
   Payload without an entry is inert; auto-selection still picks the old
   UKI. *Window: old UKI + old slot — the unchanged state.*
2. **Flip the root** (`target-sync`: receive delta, create `-active`,
   `set-default`). *Window: old UKI + new slot — cleanly bootable: the old
   kernel's modules are still present because Debian retains prior kernels
   in the slot; nothing about the boot changes.*
3. **Write the type-1 entry file.** *Window: auto-selection now picks the
   newest kernel with the new root — which is the desired end state, just
   reached via sort instead of pin.*
4. **Write the loader pin** (small `loader.conf`, temp-file + rename within
   the same directory). *Torn-write fallback: an unparseable/missing pin
   degrades to auto selection — window 3's behavior, still the desired end
   state.*
5. **Update the receipt** (btrfs-side atomic rename; informational, not
   load-bearing for boot).

### Rollback

Receipt-driven: pin the previous pair's entry explicitly (its recorded
`pin`, or its `uki_id` for UKI pairs — never pin-less auto while newer
entries are retained), restore the previous default subvolume, swap
`current`/`previous` in the receipt. New artifacts and slots are
**retained** (rollback points; the lineage discipline never prunes
automatically). Rolling forward again is a re-pin plus `set-default` — no
re-copy, no re-send.

### Rehearsal honesty

Rehearsal boots must speak on the serial console. The old pair's UKI is
cmdline-less, so its rehearsal pins the established
`debian-serial-test.conf` variant (same UKI + `console=ttyS0,115200`) —
the boot-cycle.sh precedent. The new pair's type-1 entry **is** generated
with `console=ttyS0,115200` via `/etc/kernel/cmdline` in the trial clone
(trial-only; see "trial-only deviations"), so the updated-state rehearsal
boots the actual deployed pin. Probe verdicts always pair `uname -r` with
the mounted slot (`FSROOT`), which is the pairing assertion.

## Where boot artifacts come from

| Source | Mechanics | When it fits | Costs |
| --- | --- | --- | --- |
| **Staged kernel-install in the clone** (trialed) | nspawn into a writable clone; `BOOT_ROOT=<staged dir>` via `/etc/kernel/install.conf`; the pipeline runs `kernel-install add <kver> /boot/vmlinuz-<kver>`; the staged dir (bind-mounted so entry paths come out ESP-relative) ships alongside the root delta | in-place apt upgrade waves; any clone-side mutation | type-1 entries: kernel ~15 MiB + dracut initrd per generation on the ESP |
| **mkosi UKI copy-through** | a rebuilt tree's `boot/EFI/Linux/*.efi` copied to the ESP at deploy | build-side refreshes (new mkosi output) | ~250 MiB per generation; UKI duplication unless pruned (operator decision 1) |
| **Host-side ukify rebuild** | `ukify` vmlinuz+initrd(+cmdline) on the host | cmdline-only or initrd-only changes | same UKI transport; no kernel churn |

All three land in the same deploy step (payload → flip → entry → pin); the
pipeline generates, the flip pairs.

## Trial evidence

All runs on the loop stick (`var/kernel-sync-trial/loop-stick.raw`, exact
real-stick geometry: 1 GiB ESP / 6 GiB swap / 52.6 GiB btrfs, 59.6 GiB
total). The physical stick was never written, mounted, or named as a
target; scripts assert loop-device targets only. Harness:
`.test-agent/mkosi-kernel-sync/` (see its README).

### Phase receipts

| Phase | What ran | Verdict |
| --- | --- | --- |
| Seed | full send of the chain tip (RO snapshot of the unmutated tree) → `replication/20261112`; `target-sync --seed`; first active; ESP populate; receipt `pin: null` | **20,410,546,880 B** transport; ESP 240 MiB/1022 MiB — matches the real stick |
| Baseline boot | rehearsal snapshot of `20261112-active`, serial-test pin | **PASSED, `USB_BOOT_CHECK_FAILURES=0`** (13/13 checks; 3 m 03 s TCG; run `kernel-sync-baseline-20261117`) |
| Kernel wave | clone → `apt-get update` + kernel install → **pipeline-owned** `kernel-install add` with staged `$BOOT` (`BOOT_ROOT=/boot-staged` via `/etc/kernel/install.conf`) | forky moved to **7.3.4**: `linux-image-7.3.4+deb14-amd64` (+ the resolver advanced the `-amd64` metas, so both 7.3.4 flavors and headers ride the slot — only the staged flavor gets an entry) |
| Paired flip | payload → target-sync (root delta + `20261117-active` + default flip) → entry → pin → receipt | applied in order; receipt records current/previous pairs |
| Updated boot | rehearsal snapshot of `20261117-active`, **real deployed pin untouched** | **PASSED, failures=0** — `running: 7.3.4+deb14-amd64 == expected`, `kernel-matches-slot`, modules present, ESP/swap/ssh/network/greeter green (2 m 53 s TCG; run `kernel-sync-updated-20261117`) |
| Rollback | receipt-driven: pin restored, default subvol → `20261112-active`, receipt swapped; artifacts and slots retained | applied; no re-copy, no re-send |
| Rollback boot | rehearsal snapshot of `20261112-active`, serial-test pin | **PASSED, failures=0** — `running: 7.2.15+deb14-amd64 == expected` (2 m 55 s TCG; run `kernel-sync-rollback-20261117`) |

Failed attempts kept as evidence: `kernel-sync-updated-20261117.failed-rt-initrd/`
(hostonly initrd, no efivars → no root discovery; see the second correction)
and `kernel-sync-updated-20261117.healer-unmasked/` (all pairing checks
green, one failed unit: the unmasked `xfs_healer@-.service`; see the
config-carrying gap).

### Sizes

| Measurement | Bytes |
| --- | --- |
| Full seed transport (plain v1 send) | 20,410,546,880 (19.0 GiB) |
| Kernel-wave root delta (plain v1, replayed `send \| wc -c`) | 1,017,963,573 (970.5 MiB) |
| Kernel-wave root delta (zstd -3 of the same stream) | 690,363,800 (658.2 MiB) |
| Boot payload per generation (kernel 14,743,488 + generic initrd 69,003,329 + entry) | 83,747,151 (79.9 MiB) |
| dpkg delta | 12 packages: two 7.3.4 flavors (image+modules), headers, kbuild, `linux-libc-dev`, `usbip` |

The delta is dominated by the dual-flavor accident plus the usual apt index
refresh (~266 MiB raw by prior measurement); a curated single-flavor wave
would land materially smaller. The delta is 4.8 % of the seed (3.3 %
zstd-3) while carrying a full kernel generation on both sides.

### The new active slot's boot evidence

From `kernel-sync-updated-20261117/serial.log` (menu shows the pinned
entry selected; kernel command line carries only the entry's options):

```text
[    0.000000] Linux version 7.3.4+deb14-amd64 ... #1 SMP PREEMPT_DYNAMIC Debian 7.3.4-1
running:  7.3.4+deb14-amd64
expected: 7.3.4+deb14-amd64
USB_CHECK_PASS: kernel-matches-slot
USB_CHECK_PASS: kernel-modules-present
USB_BOOT_CHECK_FAILURES=0
```

## A third finding: rollback must pin, never restore "auto"

The first rollback implementation restored the previous pair *exactly as
recorded* — `pin: null` (the seeded state's pin-less auto selection). With
the newer 7.3.4 type-1 entry **retained** on the ESP (retention is the
discipline), pin-less auto selection boots the *newest* kernel against the
*old* root slot — precisely the mismatch pairing exists to prevent. The
fat initrd masks it at boot (all modules in the initrd), but late kmod
requests against the old slot's missing `/usr/lib/modules/7.3.4+…` degrade
silently.

Correction, applied to the harness and the design: **every pair state
records a selectable entry id** (`uki_id` for UKI pairs — the type-2 entry
id is the filename without `.efi`; `pin` for type-1 pairs), and rollback
always pins the previous pair explicitly. The loop stick's final state:
`default debian-7.2.15+deb14-amd64` — the old UKI selected by id, new
artifacts retained for re-flip-forward. Roll-forward after rollback is a
re-pin plus `set-default`; no bytes move.

## ESP capacity accounting

240 MiB (one UKI generation) → 320 MiB after adding the 7.3.4 type-1
generation (79.9 MiB payload) — 703 MiB free of 1022 MiB. At ~80 MiB per
type-1 generation the 1 GiB ESP holds roughly six to eight generations
besides the original UKI; UKI-per-generation (~40 MiB each here, since the
generic dracut initrd is far below mkosi's fat one) fits several more.
Retention count is an operator decision (below), not a mechanism
constraint. Debian's `51-dracut-rescue` produced no rescue entry in this
wave (container environment); if a real flow enables it, budget roughly
doubles per generation.

## target-sync integration (proposed, gated)

The trial keeps the flip in scratch scripts. Landing it means extending
`target-sync.sh` with a boot side, roughly:

```text
target-sync.sh --name L --target M --date D \
  [--boot-staged DIR]        # staged $BOOT from the wave (type-1 artifacts)
  [--uki DIR]                # or: mkosi-built UKIs to copy through
  [--rollback]               # receipt-driven rollback instead of forward sync
```

Behavior: perform today's flow, then the paired ESP step (payload before
the root flip would move into the script; entry + pin + receipt after).
`--rollback` reads `.boot-pair.json`, restores pin + default, swaps the
receipt, refuses when the recorded slot is missing. Gated on the operator
decisions below — especially per-slot artifact layout and bootctl-in-image,
which change where the pin points and who may write it.

One config-carrying gap surfaced by the trial: target-sync copies only
`fstab`, `hostname`, `hosts`, `locale.conf`, and the network dropins from
the current default into each new active. Device-specific **unit masks**
(the btrfs deployment masks `xfs_healer@-.service`, which fails its XFS
ExecCondition on btrfs roots) do not ride, so every fresh active re-fails
that unit until re-masked. The extended tool should carry
`/etc/systemd/system` device-policy fragments (or the mask belongs in the
built lineage, with an argument for why the image ships an XFS healer
default-enabled at all).

## Operator rulings (2026-11-17, post-trial)

The operator answered the gating decisions:

1. **Bootloader: systemd-boot confirmed.** The stick already boots
   systemd-boot (installed from the image's own binaries); the design
   builds on its type-1/type-2 entry model and `loader.conf` semantics. No
   alternative is sought.
2. **Layout (long-run): 1 MiB BIOS-boot partition first, ESP ~640 MiB,
   swap 6 GiB, rest btrfs.** The dial down from 1 GiB accepts a bounded
   retention count: at ~80 MiB per type-1 generation plus the ~240 MiB
   baseline (UKI + loader), 640 MiB holds roughly three to four
   generations. The BIOS-boot partition (GPT `21686148-…`, sgdisk `ef02`)
   is the **first** partition at sector 2048 — no separate leading gap is
   reserved: the protective MBR and GPT headers own LBAs 0–33
   automatically, and the only remaining slack is the inherent alignment
   rounding (sectors 34–2047), not worth reclaiming. Inert on UEFI;
   reserved so a BIOS-only target never forces a repartition — a future
   GRUB slice (boot.img in the MBR code area, the 0xEE protective entry
   surviving; core.img in the ef02 partition; a grub.cfg addressing the
   ESP kernel payloads, since GRUB does not read type-1 entries) enables
   it deliberately. This matches the kit's own repart ordering
   (`00-grub.conf` before `10-esp`/`20-swap`/`50-root`). All partition
   starts stay 1 MiB aligned; 640 MiB is exactly aligned. Applying this
   to the physical stick is a repartition — a hardware-write slice,
   deliberately separate from this design.
3. **XBOOTLDR: skipped.** With a 640 MiB ESP and bounded retention, a
   separate extended-boot partition (a second FAT partition, GPT type
   `bc13c2ff-…`, that gpt-auto mounts at `/boot` for kernel churn while
   the ESP keeps only the loader) would buy headroom at the cost of a
   repartition and one more moving part. Revisit only if per-generation
   artifacts grow (e.g. UKI-per-generation at ~250 MiB).
4. **Partition types: already the modern discoverable set — no change.**
   ESP `C12A7328-…`, swap `0657FD6D-…`, root-x86-64 `4F68BCE3-…`, BIOS-boot
   `21686148-…` are the Discoverable Partitions Specification types; the
   trial boots prove the auto machinery end-to-end (root found by type via
   `LoaderDevicePartUUID`, swap auto-activated, ESP automounted — no
   cmdline anywhere). The newer registry entries target layouts this line
   does not have: verity/verity-sig (immutable dm-verity images), usr
   (separate `/usr`), home/var/server-data (split data), XBOOTLDR (ruled
   out above). The arch-specific x86-64 root type is correct for this
   fixed-architecture stick.
5. **bootctl/systemd-boot in the image: yes — overrules the trial's
   lean recommendation.** The image is a *seed image*: self-replicating,
   de-identified by `identity.sh --first-boot`, expected to establish
   itself on new machines. A seed carries its own boot management so a
   fresh machine can inspect and repair its boot state in-guest
   (`bootctl status`, `bootctl list`, later `kernel-install`). Follow-up:
   add the bootctl-bearing package set to the mkosi image packages (build
   change), and keep the *deploy-time* pairing host-side regardless.
6. **Rescue entries: not wanted.** The pipeline excludes
   `51-dracut-rescue` output (mask or prune in the staged-`$BOOT` step).
7. **Transport: protocol 2, plain (recompress at target) — operator
   ruling overruling the wave's encoded-by-default recommendation.**
   [transport0](/design/mkosi-kernel-sync/transport0.gpt62sol.md)
   verified both storage semantics; the operator chose the one where the
   target owns its compression: send `--proto 2` **without**
   `--compressed-data` (all ordinary `WRITE`s; 0/1,024 payload identity →
   full re-encode at the target's policy) — locally the wire size is
   irrelevant and no host zstd:7 frames persist on the stick. The
   compressed-transit variant of the same outcome (`--compressed-data` +
   `receive --force-decompress`, also 0 encoded ioctls) is reserved for a
   future remote transport. Two implementation requirements follow: the
   target must be mounted with its intended `compress=zstd:3` **at receive
   time** (the effective policy is the receive-time mount, not the fstab —
   guard for it), and the send/receive pipeline must check both exits
   (`#!/bin/sh` pipes report only the receiver; Sol's truncation tests
   left writable partials) plus verify received UUID and read-only before
   activation. Sites: `files/mkosi/target-sync.sh` (send line, pipeline
   exits, preflight guard, post-receive RO check), its installed copy
   under the kit's `bin/`, and the harness's replayed measurement sends.

8. **Compression: zstd:7 across the line (operator ideal).** mkfs.btrfs
   has no compression knob — the policy is mount/write-time only, set in
   the receive-time mount (where the plain-proto-2 recompression
   happens; the host pays the CPU) and the active slot's fstab (where
   the deployed machine pays it — the original :3 choice was a
   stick-CPU tradeoff, overruled). Existing extents are never
   recompressed in place; old :3 extents ride until a fresh
   repartition+reseed rebuilds at :7. mkfs features need no explicit
   flags on this host: free-space-tree and block-group-tree are mkfs
   defaults here (kernel 7.1 / btrfs-progs 7.1), both safely mountable
   by the stick's 7.2 kernel. Sites to change at the repartition slice:
   the deploy layout script's receive mount, the active-slot fstab
   template, and the loop-harness `mount_stick`.

## Operator decisions gating real-hardware application

1. **Per-generation ESP layout vs shared artifacts** (answered — see rulings): trialed flat type-1
   entries next to the retained UKI (`loader/entries/debian-<kver>.conf`
   + `EFI/debian/<kver>/`), all generations retained. Alternative:
   per-slot subdirectories with hard pruning — costs FAT-space arithmetic
   but bounds growth. One UKI/kernel-set per generation is ~0.2–0.3 GiB of
   the 1 GiB ESP; decide the retention count (or accept manual pruning).
2. **XBOOTLDR partition.** Would move kernel/initrd churn off the ESP at
   the price of a repartition (hardware-write decision). With ~0.3 GiB per
   generation and retention ≤2, the 1 GiB ESP is workable without it.
3. **bootctl/systemd-boot in the image.** Not needed for this design (all
   boot management is host-side at deploy). Adding it would enable in-guest
   `bootctl` inspection and, later, in-guest updates — but those would need
   the pairing discipline reimplemented in-guest. Recommendation: stay
   host-side-only until an in-guest update story is actually wanted.
4. **Rescue entries.** Debian's `51-dracut-rescue` can generate a second
   initrd + entry per generation (~doubles per-generation ESP cost).
   Trialed disposition: none was generated in the container environment;
   the design treats rescue entries as pipeline policy (the staged
   `$BOOT` contains only what the wave staged). Decide whether the real
   flow keeps, masks, or prunes them.
5. **Transport compression.** Root deltas here went over a local pipe; the
   `--proto 2 --compressed-data` question from the incremental wave is
   unchanged by this design (boot payload is already file-level; a UKI or
   initrd does not further compress).

## Trial-only deviations (argued, per the brief's instruction)

- `/etc/kernel/cmdline` = `console=ttyS0,115200` **in the trial clone
  only**, so the new pair's rehearsal boots the real pin. The real-stick
  flow keeps the zero-cmdline discipline and rehearses via serial-variant
  entries (the old pair's rehearsal already does). This file rides the
  trial lineage only (`var/replication/kernel-sync-trial/`), which is
  separate from the real `superbfowle-usb` chain.
- `/etc/kernel/install.conf` = `BOOT_ROOT=/boot-staged` in the clone — the
  staging mechanism itself. On a real flow the staged dir is a deploy-time
  concern; an install.conf pointing at a nonexistent path is inert for
  package upgrades (which never call kernel-install here — see the
  correction above).
- `/etc/dracut.conf.d/60-deploy-generic.conf` (`hostonly="no"`) — **not**
  trial-only: this is the pipeline's initrd policy and belongs in the real
  lineage too (see the second correction above).
- The first active was created manually (mirroring the original deployment)
  rather than via a redundant zero-delta sync.
- The first deploy attempt (rt flavor, hostonly initrd) failed as described
  above; the failed generation was removed deliberately (rollback first,
  then explicit deletion of the failed slots/entries, marker reset) and the
  wave re-run with the plain flavor and generic initrd. Dates stay honest:
  the corrected generation is the same `20261117`.

## Deferred interactions (designed for, not solved here)

- **Compressed transport** (`btrfs send --proto 2 --compressed-data`):
  unchanged recommendation from the incremental wave; independent of
  pairing.
- **`Incremental=`**: build-side acceleration only; does not change the
  clone→staged-kernel-install→flip flow.
- **Secure Boot**: UKIs and entries here are unsigned; a Secure Boot
  future changes artifact signing (host-side, in the wave) but not the
  pairing mechanism.

## Connections

- [Commissioning brief](/design/mkosi-kernel-sync/brief0.glm53m.md): scope,
  constraints, and the zero-USB-write rule obeyed throughout.
- [target-sync](/files/mkosi/target-sync.sh): the root-side half of the
  pair, extended conceptually by the boot side specified here.
- [USB deployment receipt](/doc/btrfs/usb-deployment.md): ESP baseline,
  serial-test entry precedent, fstab/identity policy the trial mirrors.
- [QEMU rehearsal contract](/doc/mkosi/qemu.md): launcher, states, and the
  probe-verdict rule (`USB_BOOT_CHECK_FAILURES` is the only guest verdict).
- [Incremental delivery wave](/design/mkosi-incremental/draft0.gpt61sol.md):
  transport economics and the kernel-delivery correctness boundary this
  design answers.
- [Btrfs delivery guide](/doc/btrfs/README.md): the
  build/install/configure/boot/activate separation — this design fills the
  "prepare boot" step for the flip-forward loop.
