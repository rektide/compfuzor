---
type: Report
title: What was built in seedctl
description: Operator-visible commands, revisions and evidence for offline identity, snapshot replication and preparing an unselected seed slot.
resource: /doc/mkosi/seedctl-built.md
status: active
generated: {by: 'model:openai/gpt-6.2-astra', at: 2026-11-19}
sources:
  - resource: opencode://ses_e0beb1e55ffeJ20lDaEciOpJeK
    title: Prepared-candidate architecture and review of the returned selector evidence
  - resource: opencode://ses_e053a077dffeQ4PJaPTDmpwgSP
    title: Sol's implementation and qualification of the three mounted preparation stops
  - resource: opencode://ses_e150719e5ffefVD8Rt4TRLlE37
    title: Commission, integration and evidence review
  - resource: opencode://ses_e0c34931bffeJht4tXudwkdQ8q
    title: Sol implementation and disposable native qualification
  - resource: /design/seedctl/primitives0.gpt62ast.md
    title: Astra design and acceptance criteria A and B
  - resource: /files/seedctl/provision.ts
    title: First installer consuming both operations
  - resource: /tests/integration/seedctl-native.sh
    title: Reproducible loop fixture and assertions
---

# What was built in seedctl

**A prepared slot is now a supported stopping point.** Starting with a read-only tree on the destination, use `slot install` to make a writable child, `slot configure` to personalize that child for the disk, and `boot stage` to verify and stage its boot files. You can stop and unmount after any step. The [operator guide](/doc/mkosi/toolkit.md#prepare-a-slot-without-selecting-it) gives the commands, required mounts, receipts and interruption behavior. A separate invocation of `provision` cannot activate a prepared candidate; it still requires a blank destination.

Two other operations are available independently: a rescue system can arm an offline clone, and a backup job can deliver a Btrfs snapshot.

| Job | Command | What success establishes |
| --- | --- | --- |
| Prepare a copied OS to acquire a new identity | `seedctl identity plan --root /mnt/clone`, then `sudo seedctl identity arm --root /mnt/clone` | The offline clone has the exact `uninitialized\n` marker. An existing machine-ID file retains its inode, owner and mode. Copied host SSH keys, D-Bus ID, entropy seed, host credential secret and journal contents are cleared. The next boot owns identity generation. |
| Deliver a full snapshot | `sudo seedctl replicate --source /mnt/src/base --top /mnt/dest --into archive --full` | `archive/base` is a verified RO receive on the destination. Its filesystem default is unchanged. |
| Deliver the next delta | `sudo seedctl replicate --source /mnt/src/next --top /mnt/dest --into archive --parent /mnt/src/base --received-parent /mnt/dest/archive/base` | The source and destination parents match the required stream identity. Both transfer processes succeeded and the received snapshot passed the RO, UUID and transaction checks. |

`replicate --dry-run` checks explicit inputs, including the receive-time compression policy. The transfer uses plain protocol 2. If a receive fails halfway, inspect the reported attempt and partial path; the tool does not promote a partial receive. The separate [firstboot catalog](/doc/mkosi/firstboot.md) remains the way to selectively clear settings such as hostname or timezone. Those settings are preserved by `identity arm`.

### Where these fit in a seed install

The [first-install procedure](/doc/mkosi/toolkit.md#first-install-from-a-booted-seed) still takes a reviewed, formatted destination with its Btrfs top and ESP mounted. `provision` now calls the shared slot operation directly, uses the same configuration and staging helpers, then selects the root and boot entry and writes its v1 `.seedctl-first-install/` receipt. Independent `repart btrfs-install` retains its prepared-empty copy/reflink/auto methods. Host `target-sync.ts` uses the identity command but retains its own incremental transport and root-only activation. The legacy identity shell still serves consumers without the seed toolkit runtime.

### Evidence and deployment status

**Saved-plan deployment:** A mounted deployment plan retained its ID across detach/reattach of the same backing disk at a new device number and mountpoint. A second, booted-guest test used `inspect --from live` on A and applied the saved plan to blank B; independent offline readback verified B's root ID 257, entry and closure. This run did not boot B. The [planning handoff](/design/seedctl/planning0.gpt62sol.md#evidence-and-limits) records both runs, layout checks, and the SIGTERM and mount-failure teardown tests.

For the prepared-slot implementation (`8fad516c`, `b4279e04`), Sol's disposable native fixtures (`b10e4567`) exercised both a bare Btrfs tree and a real receive on a seed GPT layout. After remounting at different paths, the staged candidate's `ready.json` still reported default root ID **5**, **no pin**, and **no published entries**. All eight staged ESP file hashes were checked. Killing configure after edits left intent without completion; failing the ESP flush left staged files without a ready record. Both blocked replay. A separate blank-target run produced the v1 selected receipt. Local evidence: `.test-agent/seedctl-primitives/native.HrfJdL/`. Payloads were nonbootable; these runs did not exercise firmware or refresh a USB.

Earlier identity and replication extraction:

| Revisions | Checked result |
| --- | --- |
| `f8b927a7` (identity) | Checked machine-ID inode and content, preserved files, RO and live-root refusals, and unsafe symlink, hardlink and mount cases. |
| `a35befd8` (replication), `5b4b943e` (fixture) | Native non-OS full send **17,125 B**, sibling incremental **469 B**, full re-send **17,129 B**. Contents matched, outputs were RO and selectors unchanged. A re-send preserved its upstream UUID while producing a new transaction ID. A simulated failed receiver left a partial without a success receipt; a changed mount blocked completion. |
| Composite using both primitives | Disposable GPT/ESP fixture selected Btrfs root ID 257 and `fixture.conf`; legacy `target-sync --no-flip` subsequently armed another slot without changing the selected pair. This fixture used nonbootable payloads. |

Sol reported 18 Node tests, 32 Python tests, typecheck, rendered-wrapper, Ansible syntax and document checks passing. Run evidence is under `.test-agent/seedctl-primitives/native.z6ggxv/` and `native.log` in its parent. The **earlier** [A → B QEMU qualification](/doc/mkosi/toolkit.md#first-install-from-a-booted-seed) demonstrated independent boot and fresh identity before this extraction; this revision was tested through selector readback. The physical USB was not refreshed by this build. See the [next delivery milestones](/doc/mkosi/seedctl-roadmap.md) for what remains before a shorter laptop workflow can be exercised on it.
