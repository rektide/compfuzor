---
type: Guide
title: Update a seedctl disk without changing its machine identity
description: Offline receive, prepare, bridge rehearsal, selection, rollback and recovery for the paired type-1 seed profile.
resource: /doc/mkosi/seedctl-update.md
status: active
generated: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-20}
sources:
  - resource: 'opencode://ses_e04d0feeefferFVI3mB26hQcXh'
    title: Same-machine updater, interrupted-write tests and disposable OVMF rehearsal
  - resource: /design/seedctl/pair-qualification0.gpt62ast.md
    title: Same-machine profile and bridge acceptance contract
  - resource: /files/seedctl/pair.ts
    title: Sole root/ESP pair writer and recovery state machine
---

# Same-machine seedctl updates

Update an existing seedctl-owned disk offline. The writer keeps the old boot entry and its whole closure; it does not reset the machine ID, rewrite firmware variables, or rewind the Btrfs send lineage on rollback. **These are OS slots, not a backup or migration of `/home` or `/var`.** Plan separate persistent storage or verified backups, including application formats compatible in both directions. Do not boot a target with a pending selector write or a mismatched closure.

## Before starting

- Shut down the target. Use a maintenance system with current `seedctl`, Btrfs tools and GNU tar. Mount the exact target ID-5 Btrfs top read-write with `subvolid=5,compress=zstd:3,noatime` and its vfat ESP read-write (e.g. `umask=0077`). Use a private mount namespace if possible. Do not leave any other views, swap, automounts or VMs using the disk. Seedctl does not acquire or release these mounts. Use a stable whole-disk device path and verify the GPT UUID from `status` before setting `gpt` below. Never attach a raw clone with the same disk/filesystem IDs to the same kernel while the target is attached.
- Start from a committed first pair with a common received RO parent, or an existing same-machine update journal. Historical `.seedctl-first-install` v1 is read-only and is not adopted by this lane. Prepare a distinct RO snapshot and staged, cmdline-less type-1 bundle with a generic initrd. Keep the exact old kernel image **and usable modules** in the incoming image. Both canonical systemd-boot loaders must remain byte-identical; a loader upgrade is outside this lane. The build is separate from deployment.
- Build a private, cold whole-disk image of the target for rehearsal; it contains the machine's identity and secrets. Keep both the image and logs private, ideally on encrypted local storage. Boot the copy with networking off and fresh firmware variables. Do not boot clones with this identity on a network or publish them. Arm/reset identity only for **new** machines, not here.

```bash
umask 077
h=(--disk "$disk" --top "$top" --esp "$esp")
seedctl status "${h[@]}" --json
w=("${h[@]}" --confirm "$gpt")
seedctl update receive "${w[@]}" --source "$new_sender_ro" --parent "$common_sender_ro" > received.json
seedctl update prepare "${w[@]}" --boot "$bundle" --entry "$entry" --slot 20261120-update > ready.json
seedctl status "${h[@]}" --json
```

`receive` uses a native incremental stream, verifies identity/transaction and RO, and durably advances an independent tip. On the first update it uses the first pair's parent; thereafter it uses only the recorded tip. Keep the sender-side counterpart as well. `prepare` snapshots the tip as a new writable slot, sets device policy and seeds inert boot files. Neither operation changes the selectors. Successful `prepare` produces `.binding.candidate` and `.binding.next.slot.id`; an incomplete attempt has no ready record and cannot be selected. On interruption keep the receive/attempt data and inspect status; there is no automatic receive adoption, cleanup, or retry over an occupied destination. For a fresh receive use a new source basename and a verified common parent; for failed preparation, correct the cause and use a fresh slot name only if the ESP paths can be validated or are unused. Do not manually make a ready record.

## Rehearse the bridge, then select

With the original offline and detached, attach its **prepared** cold copy to the maintenance system. Only on this copy set the Btrfs default to `.binding.next.slot.id` using `btrfs subvolume set-default ID COPY-TOP`; leave `loader/loader.conf` and the old entry untouched. Flush, unmount and detach the copy. Boot **only the copy** in OVMF with its normal pin. In the guest, mount exact RO ID-5 and ESP views of the boot disk. A RO bind of the actual vfat view to a clean directory works when `/efi` is stacked over an automount. Run from a trusted guest shell/service after userspace startup:

```bash
seedctl update bridge-probe --top "$clone_ro_top" --esp "$clone_ro_esp" \
  --candidate "$candidate" --run "$unique_rehearsal_name" > bridge.json
```

Also check the workload/services and device behavior that you rely on. The [guest probe](/tests/integration/seedctl-update-guest.sh) is a minimal reproducible example, not your workload test. Save the verdict, shut down the copy and remove it from use. Copy out the JSON receipt only, not identity bytes; if using a serial service, send the receipt over the private serial capture. The receipt verifies EFI's actual entry, real kernel and new RW slot, and privately compares both device profiles. It binds target epoch, immutable RO inputs, both boot manifests and a boot-sensitive root projection (`/usr`, `/boot`, most of `/etc` and root executable links). Device values are compared separately; derived runtime files such as `ld.so.cache` and the systemd `.updated` stamp are outside this projection. The writer rechecks the projection, prepared slot generation, and both endpoints; a stale receipt is rejected. It is **trusted operator evidence, not a cryptographic attestation**. Do not synthesize a receipt or substitute a copied directory or serial-modified pin for the bridge boot. Accept `ovmf-rehearsed-v1` explicitly only when OVMF and your checks are an appropriate compatibility policy for the intended hardware/software. It is not physical firmware or Secure Boot qualification.

Reacquire the untouched original with the same reviewed IDs. When satisfied:

```bash
seedctl update select "${w[@]}" --candidate "$candidate" \
  --proof "$bridge_receipt_absolute_path" --policy ovmf-rehearsed-v1
seedctl status "${h[@]}" --json
```

Forward switches root first, publishes the new entry and replaces the pin last. After unmounting, boot the actual updated disk normally, and compare `seedctl status --live`, `uname -r`, root subvolume UUID/ID, actually selected EFI entry, device identity/config and application probes. `status --live` is not an offline closure check; offline status is not a boot verdict. Check private identity or credentials locally without printing values or their hashes. Never copy logs with secret content into tickets.

## Rollback and interruption

With the target again offline and rebound, run `seedctl update rollback "${w[@]}"`. The writer revalidates the predecessor, current pair, device continuity and the same bridge, then switches the **old pin first**, old root second. It keeps both entries/closures and the newer RO tip. If device config or boot-sensitive root inputs changed independently after selection, rollback can refuse; do not force the selectors. Restore trusted matching inputs or use a fresh, reviewed recovery procedure with a matching rehearsal. After rollback boot and verify the old pair normally. The independent tip is still the parent for `update receive`; do not point the sender back at the rolled-back boot parent. No general redo command is provided; a new forward deployment starts from a new receive and rehearsal.

`status --disk … --top … --esp … --json` reports actual selector values separately from the one on-media pair journal and retained transport tip. It verifies the current/previous closures separately, lists keep reasons and an allocation-granularity ESP estimate, and never repairs. It is a sample, not a lock: use a quiescent disk.

| Pending state | Explicit action after checking status |
| --- | --- |
| Known forward prefix: old pair, new root + old pin (entry inert or discoverable), or new pair | `seedctl recover finish "${w[@]}"` completes it; `seedctl recover restore "${w[@]}"` returns to the old pair, keeping the candidate. |
| Known rollback prefix: new pair, new root + old pin, or old pair | `recover finish` completes rollback; `recover restore` returns to the new pair by reversing the rollback ordering. |
| Durable terminal receipt and matching selectors, but intent still present | Only the recorded direction may finalize. A restore of an interrupted operation is not a new rollback. |
| Missing/degraded closure, third selector state, different pin/entry/temporary bytes, wrong epoch or conflicting journal | No write authorized. Preserve the disk and both views, inspect/restore exact trusted missing dependencies as appropriate, then recheck. Do not rerun the original switch or hand-edit journal state. |

The pair owner lives in `TOP/.seedctl/pair/`; transport lives separately in `TOP/.seedctl/transport/`. Recovery does not need the sender or the original host's rehearsal file; the pending pair carries its checked receipt. The writer flushes across Btrfs and FAT in order, not atomically. No test here proves resistance to physical pull, corrupt FAT, or broken storage flushes.

## `same-machine-v1` policy and retention

| Input | Policy |
| --- | --- |
| `/etc/machine-id`, `/var/lib/dbus/machine-id` | A nonzero initialized ID is mandatory. Preserve the ID exactly; preserve optional matching D-Bus file or a supported absolute/relative machine-ID alias. No first-boot marker. |
| SSH host keys; `/var/lib/systemd/credential.secret` | Preserve optional standard RSA/ECDSA/Ed25519/DSA host-key pairs and optional credential secret. Reject half-pairs. Private leaves must be owner-only; the updater copies bytes privately with restrictive temporary permissions, then preserves the validated final mode. It never logs key contents or makes a content fingerprint of these leaves in receipts. |
| Hostname, hosts, locale | Preserve optional `/etc/hostname`, `/etc/hosts`, `/etc/locale.conf`, and `/etc/default/locale` (also accepts the Debian alias to `/etc/locale.conf`). |
| Network | Preserve ordinary `/etc/network/interfaces`, simple `interfaces.d` leaves, top-level systemd-networkd `.network`/`.netdev`/`.link` and NetworkManager `.nmconnection` profiles (owner-only). No includes outside the declared files, custom keys, Wi-Fi state stores, drop-ins, netplan or arbitrary config trees. Audit the image and machine for layouts outside this allowlist; known unsupported active directories are refused. |
| Other | Optional missing leaves remain missing; they do not inherit image defaults on the new slot. Paths must be local `root:root` regular single-link files with safe modes, or the two specified aliases. No arbitrary symlink following, ACL/xattr transfer for device files, or inherited runtime entropy/journal migration. Incoming images with a random seed or populated persistent journals are refused. Regenerate the seed `fstab` from the reviewed disk and ensure the Btrfs healer mask. Arbitrary account state, secrets in other paths and application data need their own management. |

The keep set covers paired RW slots, their RO origins, entry and payload closures, dependent candidates, known fallbacks, control files and the independent RO tip. The sender's common snapshot path/UUID is reported in the tip. Unknown objects are **not** a delete list. New ESP files are disjoint or exact hash matches; no entry collision or canonical loader replacement is accepted. Budget counts already occupied bytes (including old/new/fallback files as present), missing files rounded to FAT clusters, temporary pin/entry needs and directory slack; actual staging still checks space and readback. There is no automatic reclamation. If the candidate does not fit, leave the rollback in place and provision more headroom or review retention separately; do not remove the only rollback. Retention history is bounded to six named fallback endpoints in addition to current and previous.
