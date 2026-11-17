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

## The pairing mechanism

### State components

| Side | State | Owner |
| --- | --- | --- |
| Root | btrfs default subvolume (`root/<family>/<arch>/<date>-active`) | `target-sync.sh` (existing) |
| Boot | `loader/loader.conf` `default <entry-id>` pin | the flip step (new) |
| Record | `.boot-pair.json` beside the active slots (btrfs side, atomic rename) | the flip step (new) |

The receipt records the current pair and the previous pair — `{date, slot,
pin, kernel, entry}` each — so rollback needs no archaeology and a future
forward flip knows what it replaces. `pin: null` means the pin-less state
(auto type-2 UKI selection), which is the stick's normal configuration
today.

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

Receipt-driven: restore the previous pin (possibly `null`), restore the
previous default subvolume, swap `current`/`previous` in the receipt. New
artifacts and slots are **retained** (rollback points; the lineage
discipline never prunes automatically). Rolling forward again is a re-pin
plus `set-default` — no re-copy, no re-send.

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
| Seed | full send of the chain tip (RO snapshot of the unmutated tree) → `replication/20261112`; `target-sync --seed`; first active; ESP populate; receipt `pin: null` | <!-- seed --> |
| Baseline boot | rehearsal snapshot of `20261112-active`, serial-test pin | <!-- baseline --> |
| Kernel wave | clone → apt update + kernel install → pipeline-owned `kernel-install add` with staged `$BOOT` → RO snapshot `20261117` | <!-- wave --> |
| Paired flip | payload → target-sync (root flip) → entry → pin → receipt | <!-- flip --> |
| Updated boot | rehearsal snapshot of `20261117-active`, **real deployed pin** | <!-- updated --> |
| Rollback | receipt applied backwards (pin → null, default → `20261112-active`) | <!-- rollback-done --> |
| Rollback boot | rehearsal snapshot of `20261112-active`, serial-test pin | <!-- rollback --> |

### Sizes

| Measurement | Bytes |
| --- | --- |
| Full seed transport (plain v1 send) | <!-- s1 --> |
| Kernel-wave root delta (plain v1, replayed send `wc -c`) | <!-- s2 --> |
| Kernel-wave root delta (zstd -3) | <!-- s3 --> |
| Boot payload (staged `$BOOT` tree) | <!-- s4 --> |
| Kernel package delta (dpkg) | <!-- s5 --> |

### The new active slot's boot evidence

<!-- updated serial excerpt: uname, FSROOT, BOOT_IMAGE, probe verdict -->

## ESP capacity accounting

<!-- esp usage before/after; generations that fit; rescue-entry note -->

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

## Operator decisions gating real-hardware application

1. **Per-generation ESP layout vs shared artifacts.** Trialed: flat type-1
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
   Trialed disposition: <!-- rescue-note -->. Decide whether the real flow
   keeps, masks, or prunes them.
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
- The first active was created manually (mirroring the original deployment)
  rather than via a redundant zero-delta sync.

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
