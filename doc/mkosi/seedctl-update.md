---
type: Guide
title: Update a seedctl disk without changing its machine identity
description: Offline receive, prepare, bridge rehearsal, selection, rollback and recovery for the paired type-1 seed profile.
resource: /doc/mkosi/seedctl-update.md
status: active
generated: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-20}
sources:
  - resource: 'opencode://ses_df91d0651ffeU73r0ALcwkT9HG'
    title: Pinned qcow2 scratch and offline whole-disk rehearsal qualification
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
- Plan to rehearse from the offline prepared disk or a private cold whole-disk raw image of it. Both contain machine identity and secrets. Keep the scratch and evidence private, ideally on encrypted local storage. Do not boot duplicates of this identity on a network or publish them. Arm/reset identity only for **new** machines, not here.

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

Use either the trusted, **prepared** whole disk or its byte-for-byte raw image. Confirm the reviewed GPT UUID and candidate from `ready.json`. Run `rehearse` **without sudo** on an x86-64 Linux maintenance host; create a mode `0700` working directory you own. The default is a transient qcow2 **whole-disk** overlay created by the command. You do not supply the overlay. There is no fallback to a raw copy, nor any commit, merge or pivot into the original.

### Private raw image

Keep the original detached. `--image` takes a private, singly linked raw regular file you own (no symlink, block device, running VM, attached loop, or qcow2 input). A read-only mode such as `0400` is fine. Point to the original raw file as before:

```bash
seedctl update rehearse --image "$prepared_raw" --confirm "$gpt" \
  --candidate "$candidate" --work-dir "$private_work"
```

Add `--scratch-format raw` to explicitly request the old independent raw clone. This option is **only** for `--image`; with GNU `cp` it reflinks when supported by both source and workspace, otherwise it makes a sparse copy. Allow space for the occupied source extents and time for a full read/copy on a non-reflink setup.

### Offline whole disk

`--disk` takes an absolute `/dev` whole-disk node (512-byte logical sectors) or a stable alias such as `/dev/disk/by-id/...`, not a partition. After preparation, unmount the ESP and Btrfs views, turn off any target swap, remove mappers/holders, stop all VMs and other raw consumers, and disable automount/autoactivation for the target. Do not leave another attachment with the same GPT/partition/filesystem IDs. Attach the target exclusively to the maintenance host; no other host or VM may use it. Do not unplug, repartition, or change the alias or device access until rehearsal ends. If you cannot keep it offline or grant narrow read-only access, use a cold private image instead.

An administrator must put the reviewed whole disk and all its partitions in kernel read-only mode and give only the rehearsal UID temporary read access to the **whole-disk node**. For example, on a normal ACL-capable `/dev`, after verifying the canonical node and that the UID has no pre-existing ACL on it:

```bash
disk=/dev/disk/by-id/REVIEWED-WHOLE-DISK
node=$(readlink -e -- "$disk")
lsblk -o NAME,TYPE,MAJ:MIN,RO,LOG-SEC,PTUUID,MOUNTPOINTS -- "$node"
# Stop here unless this is the reviewed GPT, all users are offline, and no partition is mounted.
sudo blockdev --setro "$node"
lsblk -o NAME,TYPE,RO,LOG-SEC -- "$node"  # all RO=1; confirm 512-byte logical sectors
getfacl -p -- "$node"
sudo setfacl -n -m "u:$(id -u):r--" -- "$node"  # preserve existing ACL mask; verify effective access
seedctl update rehearse --disk "$disk" --confirm "$gpt" \
  --candidate "$candidate" --work-dir "$private_work"
# On success or failure, verify the same attachment before revoking the temporary access:
sudo setfacl -x "u:$(id -u)" -- "$node"
```

If a partition still reports writable, set only that reviewed partition read-only or stop. Do not add the UID to `disk`, widen node permissions, grant access to all partitions, or run the probe/VM with elevated privileges. Revoke the grant even after interruption; leave kernel RO in place until the administrator deliberately reopens the target for maintenance or detaches it. Prefer a dedicated maintenance UID; the grant exposes the whole disk's secrets to that UID and is not a sandbox against another process under it.

Rehearsal holds a Linux read-only exclusive block claim until its scratch is deleted. A mount, swap or stacked holder of the whole disk or a partition conflicts with the claim even across mount namespaces. It checks the canonical node, alias, attachment sequence and partition topology, kernel RO state and any visible mounts/swap/holders, other attachments with matching udev IDs, and a live Btrfs filesystem with the same UUID. The claim is not a lock against a privileged or uncooperative **nonexclusive** raw opener, shared storage from another host, or a rogue process writing the regular file underneath a loop. The offline and no-alias requirements are operator responsibilities as well as preflight checks. Do not turn a busy disk read-only as a substitute for shutting it down.

### Host prerequisites and what is checked

From a source checkout use `node files/seedctl/cli.ts` in place of `seedctl`; a previously rendered kit must be refreshed. Install `guestfish` (functional unprivileged libguestfs appliance with readable compatible kernel/modules), `qemu-img` (also needed for read-only source inspection in raw scratch mode), QEMU x86-64 and Debian-style `/usr/share/OVMF/{OVMF_CODE_4M,OVMF_VARS_4M}.fd`, util-linux `losetup`, and GNU `cp` for raw scratch. Whole-disk admission also needs modern Linux sysfs `diskseq` and util-linux `lsblk --properties-by udev` with settled udev device information; use `blockdev` and ACL tools for the access setup above. A private `/run/user/UID` and working same-UID `/proc/PID/fd` access are required. If the appliance cannot launch, test it independently, without the prepared source. The optional `--timeout SECONDS` sets the OVMF boot limit (default 600); the appliance has its own limit.

Qcow2 starts small and grows with guest writes (including filesystem and boot bookkeeping). The appliance cache, firmware variables, and private receipt channel also use workspace space. Reads still hit the backing source, so slow disks, TCG CPU, appliance startup, and the proof's readbacks can dominate total time. Prefer private encrypted local storage. You may point `--work-dir` at a mode `0700` subdirectory of a private, **already provisioned**, size-limited tmpfs if you have room for both scratch and the VM; `seedctl` does not mount or allocate RAM for scratch. Check available space and swap policy; move the final receipt off volatile storage before selecting. See [qualification measurements](/tests/integration/seedctl-rehearse-overlay.gpt62sol.md).

**Before boot**, `rehearse` pins the original read-only and reads it only through that descriptor's proc path, never by reopening the supplied image or disk path. The overlay names that pin as a raw backing; the guestfish disk format and QEMU block graph are explicit, with only scratch writable. In an isolated libguestfs appliance it compares the cold scratch view to the ready record: disk/partition/filesystem IDs and sizes, old/new slots and RO parents, the prepared RW and new RO generations, staged entry and boot payload bytes, and the image kernel, loader and module directory for each required boot combination. It changes only the scratch default root and verifies the ESP stays byte-identical. The boot VM sees only the virtual scratch disk, fresh OVMF variables, NVMe and **no network**; nothing overrides the EFI entry or kernel command line.

**After boot**, a volatile systemd timer and one-shot probe require `multi-user.target`, check actual `uname` release, EFI-selected entry and ESP, and the mounted Btrfs root ID/UUID. The probe verifies the relevant closures and privately compares the two slots' declared identity and device configuration. It does not compare a tree-wide `/etc` or `/usr` checksum to preboot state; the system can perform normal startup writes. The compatible guest needs systemd 256 or newer with SMBIOS credentials and `systemd-debug-generator`, the v2 guest toolkit at `/usr/local/bin/seedctl`, `efi.mount`, and old-kernel `virtio_console` support. Nothing is installed in the guest or ESP during rehearsal. The host requires a run-matched verdict over its private virtio channel and a QMP-confirmed guest poweroff; QEMU exit zero is not enough.

Success prints absolute `receipt` and `selectors` paths. Keep `bridge.json` private: its v2 `cold` section binds the checked preparation and run, and its separate `guest` section records what actually booted. The ready fingerprint binds metadata, not secret contents. `selectors.json` records the original pre/post readbacks, the scratch disk's preboot selectors, and scratch allocation/creation observations. `rehearse` deletes its overlay or clone, firmware variables and raw channel; it publishes no usable receipt on refusal or a catchable interruption. After SIGKILL or power loss, stop any orphaned workers, discard the abandoned private run directory and start fresh. Never attempt to reuse its overlay or trust any partial receipt.

This is **trusted operator evidence, not cryptographic attestation**, workload testing, physical firmware or Secure Boot qualification. Use only the proof emitted by the one-command rehearsal, never a hand-edited receipt, a direct `bridge-probe` verdict or a v1 receipt. There is no bypass for guests without the supported probe. Legacy v1 ready records require a fresh preparation and rehearsal. Existing committed v1 journals remain readable and eligible for rollback with the current kit; a pending v1 forward switch that did not commit can only be restored, not finished as a new selection. Use current maintenance tooling to read v2 journals; a rolled-back OS may retain an older reader.

Reacquire the untouched original with the same reviewed IDs. For a block source, revoke the temporary read grant and return the device to normal maintenance access before setting up the read-write views. When satisfied:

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
