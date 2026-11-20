---
type: Design
title: What proves a switch, a boot, and a rollback
description: Integration gates for the paired selector and its first same-machine update consumer.
resource: /design/seedctl/pair-qualification0.gpt62ast.md
status: draft
generated: {by: 'model:openai/gpt-6.2-astra', at: 2026-11-20}
sources:
  - resource: 'opencode://ses_e0beb1e55ffeJ20lDaEciOpJeK'
    title: Operator commission for all remaining milestones and architecture review gates
  - resource: /design/mkosi-kernel-sync/pipeline0.gpt62sol.md
    title: Explicit-pin rollback, compatibility bridge, separate transport facts and peak budget
  - resource: /design/seedctl/primitives0.gpt62ast.md
    title: Durable pair intent, candidate record and reviewed-plan requirements
  - resource: /doc/mkosi/toolkit.md
    title: Prior disposable guest probe and limits of the before-activation fixture
  - resource: /files/mkosi/target-sync.ts
    title: Legacy configuration carry-forward and new-clone identity behavior
---

# What proves a switch, a boot, and a rollback

Use one pair writer for first install, forward update and rollback. The writer owns the disk's Btrfs default and its persistent ESP pin. A committed pair says what the writer read back; a guest probe says what firmware and the kernel actually did. Neither says which immutable snapshot is the parent for the next delta.

## Milestone 3: remove power between the writes

For an ordinary successful apply, test `received` → unmount → `ready` → unmount → `selected`. Use the **same saved plan** and check its owned postconditions before continuing. A receive with a matching filename but the wrong UUID, a replaced boot file, a new attempt after an interrupted write, and an unrelated partial install must not pass as deliberate stops. Across invocations, reacquire mounts and validate stable identities; within an invocation pin the attachment and mount IDs. `activate` must also serve a standalone checked ready record from milestone 1. Preserve read-only interpretation of v1 targets and avoid competing authoritative current records.

On a disposable disk, stop the process before and after each write: durable pending intent, default-root change, BLS entry publication, pin publication, receipt commit, pending removal. Preserve the distinction between *entry discoverable* and *pin present*. Status should describe both actual selectors even when no next action is safe. Explicit finish or restore requires an admissible observed combination, same target epoch, known file contents, and all dependencies of that direction; do not overwrite a third state. On a blank first installation, restoring means returning only to the reviewed unselected selectors. It cannot restore a working OS that never existed. If a precondition prevents restoration, say what remains and refuse. There is no pause offered between the selector writes.

For boot evidence, render the current guest entrypoints into **disposable** A; start A under OVMF, use the short reviewed-plan route to provision blank B, detach A, then start B with fresh firmware variables and only B attached. Capture the reviewed/selected identities, `status --live`, actual root subvolume and kernel release, expected entry, and named guest probe verdict. A serial-only override to the pin changes the test: label it, restore, verify, and identify what was exercised with the normal pin. Select the destination by a guest-visible stable disk ID. Prior qualification/run directories in the toolkit guide are inputs and examples, not evidence for this revision. Preserve them.

## Milestone 4: the old kernel must run with the new root

In both forward and rollback transitions there is one transient bootable pair: **old kernel + new root**. Forward sets the new root first; rollback sets the old pin first. Preflight both endpoints *and this bridge*. A modules directory with the right name isn't proof that required modules, initrds and userspace can boot. Bind any rehearsal evidence to the specific immutable kernel/initrd hashes and relevant root inputs, and invalidate it on drift. Exercise bridge compatibility on a disposable copy and require an explicit supported compatibility policy for production. A digest of a mutable pathname and the operator's recollection of an earlier boot cannot certify the bridge.

Define a named **same-machine update** profile. A first-install identity arm is never part of it. Read device config and identity from the observed, offline current slot, and carry only the declared target-specific allowlist; where regenerated config is safer (e.g. seed fstab), bind it to the same reviewed disk. Specify the policy for machine ID, D-Bus alias, SSH host keys, host credential secret, hostname, hosts, locale and network config, including missing values, unsupported links and copy permissions. Do not clone runtime entropy or journal trees from an arbitrary image. Reject or document unsupported layouts and persistent data requirements; two OS slots alone are not a general migration of `/home` or arbitrary `/var`. Do not put secret bytes in plans, receipts, logs or failure text. Compare sensitive values inside the fixture without printing them. Verify candidate and current identity/config **before selecting**; verify persistence again from the booted guest. The legacy [host sync](/files/mkosi/target-sync.ts) makes a fresh identity and only flips the root: it is not an implementation of this policy.

The retention report must explain dependencies: current and previous slot and complete boot closure, newer RO transport tip and any common parent needed on the sending side, pending candidates and their inputs, any retained fallback. Account for peak ESP bytes while both old and new and temporary files coexist, including FAT allocation granularity. Disjoint new paths or hash-identical existing files only. Protect current/previous entries, shared artifacts and the canonical EFI loaders. If staged files do not fit, refuse *before* selection; do not reclaim the only rollback to create space.

Qualification requires distinguishable real kernel releases as well as distinct RW slot UUIDs. Boot G1, prepare and select G2 without resetting identity, boot G2, roll back and boot G1. Record guest `uname -r`, root UUID/ID and entry at each boot. Demonstrate continuity of machine identity and declared device config. The target's newer RO tip must still be RO with the expected stream identity after rollback; use it as the actual destination parent for a subsequent tiny delta. Corrupt or remove a required old file on a disposable copy and simulate low peak capacity: refuse each switch without selector writes. Inject interruption in both switch directions and inspect/finish or restore only known states. Separate native receipt tests from boots, note any unavailable proof, and leave physical firmware qualification explicitly scoped.
