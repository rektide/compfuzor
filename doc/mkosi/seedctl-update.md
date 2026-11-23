---
type: Guide
title: Update a seedctl disk without changing its machine identity
description: Offline receive, prepare, bridge rehearsal, selection, rollback and recovery for the paired type-1 seed profile.
resource: /doc/mkosi/seedctl-update.md
status: active
generated: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-20}
sources:
  - resource: 'opencode://ses_df9473b47ffeBpmjQRK58D1fUk'
    title: Cold-bound v2 rehearsal and stock desktop qualification
  - resource: 'opencode://ses_dfa710edbffeVfs38NZ9hMvn3v'
    title: Locked Debian vendor-helper evidence and clean derivative qualification
  - resource: 'opencode://ses_dfa813a0fffeSbeEapk5PwNA6f'
    title: Host cold-copy rehearsal with a volatile guest probe and private receipt channel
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

- Shut down the target. Use a maintenance system with current `seedctl` and Btrfs tools. Mount the exact target ID-5 Btrfs top read-write with `subvolid=5,compress=zstd:3,noatime` and its vfat ESP read-write (e.g. `umask=0077`). Use a private mount namespace if possible. Do not leave any other views, swap, automounts or VMs using the disk. Seedctl does not acquire or release these mounts. Use a stable whole-disk device path and verify the GPT UUID from `status` before setting `gpt` below. Never attach a raw clone with the same disk/filesystem IDs to the same kernel while the target is attached.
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

With the original offline and detached, give the host command its trusted, **prepared** whole-disk raw file and the reviewed GPT UUID and candidate from `ready.json`. Never pass a physical device, a copied directory, a running VM disk, or an image still attached to a loop. Run without sudo on an x86-64 Linux maintenance host. The input must be a private, singly linked regular file you own; create a mode `0700` working directory on private local storage (preferably encrypted, with space for a full copy if reflinks are unavailable).

```bash
seedctl update rehearse --image "$prepared_raw" --confirm "$gpt" \
  --candidate "$candidate" --work-dir "$private_work"
```

From a source checkout use `node files/seedctl/cli.ts` in place of `seedctl`; a previously rendered kit must be refreshed. Host prerequisites: `guestfish` (with a functional unprivileged libguestfs appliance and a readable compatible kernel/modules), GNU `cp`, `losetup`, QEMU x86-64 and Debian-style `OVMF_CODE_4M.fd` / `OVMF_VARS_4M.fd` in `/usr/share/OVMF`, and your normal private `/run/user/UID` directory. If the appliance cannot launch, test the host's libguestfs installation independently, without the prepared image. The optional `--timeout SECONDS` sets the OVMF boot limit (default 600); the appliance has its own limit.

**Before boot**, `rehearse` pins the original read-only and checks its selectors before and after the test. In an isolated libguestfs appliance it compares the cold copy to the ready record: disk/partition/filesystem IDs and sizes, old/new slots and RO parents, the prepared RW and new RO generations, staged entry and boot payload bytes, and the image kernel, loader and module directory for each required boot combination. It changes only the copy's default root and verifies the ESP stays byte-identical. The boot VM sees only the clone, fresh OVMF variables, NVMe and **no network**; nothing overrides the EFI entry or kernel command line.

**After boot**, a volatile systemd timer and one-shot probe require `multi-user.target`, check actual `uname` release, EFI-selected entry and ESP, and the mounted Btrfs root ID/UUID. The probe verifies the relevant closures and privately compares the two slots' declared identity and device configuration. It does not compare a tree-wide `/etc` or `/usr` checksum to preboot state; the system can perform normal startup writes. The compatible guest needs systemd 256 or newer with SMBIOS credentials and `systemd-debug-generator`, the v2 guest toolkit at `/usr/local/bin/seedctl`, `efi.mount`, and old-kernel `virtio_console` support. Nothing is installed in the guest or ESP during rehearsal. The host requires a run-matched verdict over its private virtio channel and a QMP-confirmed guest poweroff; QEMU exit zero is not enough.

Success prints absolute `receipt` and `selectors` paths. Keep `bridge.json` private: its v2 `cold` section binds the checked preparation and run, and its separate `guest` section records what actually booted. The ready fingerprint binds metadata, not secret contents. `selectors.json` records the original readbacks and the clone's preboot selectors. `rehearse` deletes its clone, firmware variables and raw channel; it publishes no usable receipt on refusal or an interrupted run. Keep the source offline and quiescent; the command cannot exclude uncooperative writers. Do not use a work directory abandoned by an uncatchable kill or power loss.

This is **trusted operator evidence, not cryptographic attestation**, workload testing, physical firmware or Secure Boot qualification. Use only the proof emitted by the one-command rehearsal, never a hand-edited receipt, a direct `bridge-probe` verdict or a v1 receipt. There is no bypass for guests without the supported probe. Legacy v1 ready records require a fresh preparation and rehearsal. Existing committed v1 journals remain readable and eligible for rollback with the current kit; a pending v1 forward switch that did not commit can only be restored, not finished as a new selection. Use current maintenance tooling to read v2 journals; a rolled-back OS may retain an older reader.

Reacquire the untouched original with the same reviewed IDs. When satisfied:

```bash
seedctl update select "${w[@]}" --candidate "$candidate" \
  --proof "$bridge_receipt_absolute_path" --policy ovmf-rehearsed-v2
seedctl status "${h[@]}" --json
```

**At forward selection**, the writer locks the original, rebinds the target and rechecks the original selectors, journal, both endpoints and bridge closure, declared configuration and prepared generation against the proof before writing an intent or selector. Stale evidence refuses. It switches root first, publishes the new entry and replaces the pin last. After unmounting, boot the actual updated disk normally, and compare `seedctl status --live`, `uname -r`, root subvolume UUID/ID, actually selected EFI entry, device identity/config and application probes. `status --live` is not an offline closure check; offline status is not a boot verdict. Check private identity or credentials locally without printing values or their hashes. Never copy logs with secret content into tickets.

## Rollback and interruption

With the target again offline and rebound, run `seedctl update rollback "${w[@]}"`. The writer revalidates the target, endpoints, device continuity and actual old-entry/new-root dependencies, then switches the **old pin first**, old root second. It keeps both entries/closures and the newer RO tip. Normal postboot writes in G2 do not invalidate rollback; loss of a required closure, an unexpected selector/target or incompatible declared device configuration still refuses. Do not force the selectors. After rollback boot and verify the old pair normally. The independent tip is still the parent for `update receive`; do not point the sender back at the rolled-back boot parent. No general redo command is provided; a new forward deployment starts from a new receive and rehearsal.

`status --disk … --top … --esp … --json` reports actual selector values separately from the one on-media pair journal and retained transport tip. It verifies the current/previous closures separately, lists keep reasons and an allocation-granularity ESP estimate, and never repairs. It is a sample, not a lock: use a quiescent disk.

| Pending state | Explicit action after checking status |
| --- | --- |
| Known forward prefix: old pair, new root + old pin (entry inert or discoverable), or new pair | `seedctl recover finish "${w[@]}"` completes an uncommitted v2 forward switch only while the candidate is still fresh. `seedctl recover restore "${w[@]}"` returns to the old pair, keeping the candidate, without requiring a cold RW generation. |
| Known rollback prefix: new pair, new root + old pin, or old pair | `recover finish` completes rollback; `recover restore` returns to the new pair by reversing the rollback ordering. |
| Durable terminal receipt and matching selectors, but intent still present | Only the recorded direction may finalize. A restore of an interrupted operation is not a new rollback. |
| Missing/degraded closure, third selector state, different pin/entry/temporary bytes, wrong epoch or conflicting journal | No write authorized. Preserve the disk and both views, inspect/restore exact trusted missing dependencies as appropriate, then recheck. Do not rerun the original switch or hand-edit journal state. |

The pair owner lives in `TOP/.seedctl/pair/`; transport lives separately in `TOP/.seedctl/transport/`. Recovery does not need the sender or the original host's rehearsal file; the pending pair carries its checked receipt. The writer flushes across Btrfs and FAT in order, not atomically. No test here proves resistance to physical pull, corrupt FAT, or broken storage flushes.

## `same-machine-v1` policy and retention

| Input | Policy |
| --- | --- |
| `/etc/machine-id`, `/var/lib/dbus/machine-id` | A nonzero initialized ID is mandatory. Preserve the ID exactly; preserve optional matching D-Bus file or a supported absolute/relative machine-ID alias. No first-boot marker. |
| SSH host keys; `/var/lib/systemd/credential.secret` | Preserve optional RSA/ECDSA/Ed25519/DSA and ML-DSA-44/Ed25519 (`ssh_host_mldsa44_ed25519_key`) host-key pairs and optional credential secret. Reject half-pairs and unknown host-key names. Private leaves must be owner-only; the updater copies bytes privately with restrictive temporary permissions, then preserves the validated final mode. It never logs key contents or makes a content fingerprint of these leaves in receipts. |
| Hostname, hosts, locale | Preserve optional `/etc/hostname`, `/etc/hosts`, `/etc/locale.conf`, and `/etc/default/locale` (also accepts the Debian alias to `/etc/locale.conf`). |
| Network | Preserve ordinary `/etc/network/interfaces`, simple `interfaces.d` leaves, top-level systemd-networkd `.network`/`.netdev`/`.link` and NetworkManager `.nmconnection` profiles (owner-only). No includes outside the declared files, custom keys, separate Wi-Fi state stores, drop-ins, netplan or arbitrary config trees. `/var/lib/iwd/hotspot` may be an empty, local, root-owned `0700` placeholder within a `root:root` `0700` iwd directory; profiles in either are refused. The exact Debian supplicant helpers described below are image-owned. Neither the helpers nor the empty iwd scaffolding are copied. |
| Other | Optional missing leaves remain missing; they do not inherit image defaults on the new slot. Paths must be local `root:root` regular single-link files with safe modes, or the two specified aliases. No arbitrary symlink following, ACL/xattr transfer for device files, or inherited runtime entropy/journal migration. Incoming images with a random seed or populated persistent journals are refused. Regenerate the seed `fstab` from the reviewed disk and ensure the Btrfs healer mask. Arbitrary account state, secrets in other paths and application data need their own management. |

The keep set covers paired RW slots, their RO origins, entry and payload closures, dependent candidates, known fallbacks, control files and the independent RO tip. The sender's common snapshot path/UUID is reported in the tip. Unknown objects are **not** a delete list. New ESP files are disjoint or exact hash matches; no entry collision or canonical loader replacement is accepted. Budget counts already occupied bytes (including old/new/fallback files as present), missing files rounded to FAT clusters, temporary pin/entry needs and directory slack; actual staging still checks space and readback. There is no automatic reclamation. If the candidate does not fit, leave the rollback in place and provision more headroom or review retention separately; do not remove the only rollback. Retention history is bounded to six named fallback endpoints in addition to current and previous.

### Debian supplicant helpers and toolkit revisions

In each root independently, `/etc/wpa_supplicant` may be absent, empty,
or contain precisely `action_wpa.sh`, `functions.sh`, and `ifupdown.sh`.
The directory must be ordinary local `root:root` mode `0755`. The three
files must be local, single-link `root:root` regular files with the exact
package modes (`0755`, `0644`, `0755`) and SHA-256 values pinned in
[`same-machine.ts`](/files/seedctl/same-machine.ts). The approved payload
is from [Debian snapshot `20261121T000000Z`, `wpasupplicant` `2:2.11-7` amd64](https://snapshot.debian.org/archive/debian/20261121T000000Z/pool/main/w/wpa/wpasupplicant_2.11-7_amd64.deb),
locked `.deb` SHA-256 `9047c31efebe502440b7f3ed7099efc7a34061aca03ef3f500ad958261d5c5c4`.
Verify the whole `.deb` against the trusted dependency lock before deriving
per-file hashes with `dpkg-deb --fsys-tarfile` and `tar -xOf`; do not derive
accepted checksums from a machine's installed files or conffile database.
The updater neither executes nor copies these helpers. Changed bytes, extra
files (including supplicant configuration and credentials), unsafe modes,
links, and unreviewed package revisions still refuse.

Refresh the maintenance-host toolkit **and** put the revised toolkit into
the incoming OS **before** `update prepare`; the candidate's own toolkit
runs `bridge-probe`. Rebuild from the pinned inputs or render the fix into
a separately named incoming generation, record its delta, then snapshot
and receive that new version. Do not patch the prepared root or rewrite a
ready record: a changed candidate requires fresh preparation and proof.
Keep pre-existing golden inputs and prior evidence intact.
