---
type: Report
title: What was built in seedctl
description: Operator-visible commands, implementation revisions, and evidence for the offline identity and Btrfs replication extraction.
resource: /doc/mkosi/seedctl-built.md
status: active
generated: {by: 'model:openai/gpt-6.2-astra', at: 2026-11-19}
sources:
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

Two parts of the first installer are now usable by themselves: a rescue system can arm an offline clone, and a backup job can deliver a Btrfs snapshot. `seedctl provision` calls the same TypeScript functions as the individual commands. This implements increments A and B of the [design handoff](/design/seedctl/primitives0.gpt62ast.md).

| Job | Command | What success establishes |
| --- | --- | --- |
| Prepare a copied OS to acquire a new identity | `seedctl identity plan --root /mnt/clone`, then `sudo seedctl identity arm --root /mnt/clone` | The offline clone has the exact `uninitialized\n` marker. An existing machine-ID file retains its inode, owner and mode. Copied host SSH keys, D-Bus ID, entropy seed, host credential secret and journal contents are cleared. The next boot owns identity generation. |
| Deliver a full snapshot | `sudo seedctl replicate --source /mnt/src/base --top /mnt/dest --into archive --full` | `archive/base` is a verified RO receive on the destination. Its filesystem default is unchanged. |
| Deliver the next delta | `sudo seedctl replicate --source /mnt/src/next --top /mnt/dest --into archive --parent /mnt/src/base --received-parent /mnt/dest/archive/base` | The source and destination parents match the required stream identity. Both transfer processes succeeded and the received snapshot passed the RO, UUID and transaction checks. |

`replicate --dry-run` checks explicit inputs, including the receive-time compression policy. The transfer uses plain protocol 2. If a receive fails halfway, inspect the reported attempt and partial path; the tool does not promote a partial receive. The separate [firstboot catalog](/doc/mkosi/firstboot.md) remains the way to selectively clear settings such as hostname or timezone. Those settings are preserved by `identity arm`.

### Where these fit in a seed install

The existing [first-install procedure](/doc/mkosi/toolkit.md#first-install-from-a-booted-seed) still takes a reviewed, formatted destination with its Btrfs top and ESP mounted. It now uses `replicate`'s implementation for the full receive and `identity`'s implementation to configure the writable slot. It still delegates slot creation to `repart btrfs-install`. Its `.seedctl-first-install/` receipt remains readable. Host `target-sync.ts` also uses the new identity command; it still has its own incremental transport and root-only activation. The legacy identity shell still serves consumers without the seed toolkit runtime.

### Evidence and deployment status

| Revisions | Checked result |
| --- | --- |
| `f8b927a7` (identity) | Checked machine-ID inode and content, preserved files, RO and live-root refusals, and unsafe symlink, hardlink and mount cases. |
| `a35befd8` (replication), `5b4b943e` (fixture) | Native non-OS full send **17,125 B**, sibling incremental **469 B**, full re-send **17,129 B**. Contents matched, outputs were RO and selectors unchanged. A re-send preserved its upstream UUID while producing a new transaction ID. A simulated failed receiver left a partial without a success receipt; a changed mount blocked completion. |
| Composite using both primitives | Disposable GPT/ESP fixture selected Btrfs root ID 257 and `fixture.conf`; legacy `target-sync --no-flip` subsequently armed another slot without changing the selected pair. This fixture used nonbootable payloads. |

Sol reported 18 Node tests, 32 Python tests, typecheck, rendered-wrapper, Ansible syntax and document checks passing. Run evidence is under `.test-agent/seedctl-primitives/native.z6ggxv/` and `native.log` in its parent. The **earlier** [A → B QEMU qualification](/doc/mkosi/toolkit.md#first-install-from-a-booted-seed) demonstrated independent boot and fresh identity before this extraction; this revision was tested through selector readback. The physical USB was not refreshed by this build. See the [next delivery milestones](/doc/mkosi/seedctl-roadmap.md) for what remains before a shorter laptop workflow can be exercised on it.
