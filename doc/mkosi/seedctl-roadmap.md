---
type: Design
title: Seedctl delivery milestones
description: Delivered first-install and same-machine update workflow, with the native and guest evidence for each milestone.
resource: /doc/mkosi/seedctl-roadmap.md
status: active
generated: {by: 'model:openai/gpt-6.2-astra', at: 2026-11-19}
sources:
  - resource: opencode://ses_e0beb1e55ffeJ20lDaEciOpJeK
    title: Architecture, staged Sol handoffs and review of all four deliveries
  - resource: /design/seedctl/update0.gpt62sol.md
    title: Final normal-pin boots, update refusals and post-rollback incremental transfer
  - resource: opencode://ses_e053a077dffeQ4PJaPTDmpwgSP
    title: Sol's returned implementation and disposable-loop qualification
  - resource: /design/seedctl/prepared0.gpt62ast.md
    title: Three independently verifiable preparation stops and their release checks
  - resource: opencode://ses_e150719e5ffefVD8Rt4TRLlE37
    title: Operator workflow and integration priorities
  - resource: /design/seedctl/primitives0.gpt62ast.md
    title: Detailed proposed interfaces, ownership and migration constraints
  - resource: /doc/mkosi/seedctl-built.md
    title: Starting point and verification boundary after increments A and B
---

# Seedctl delivery milestones

**All four milestones are implemented and qualified on disposable disks.** A booted seed can install B from a saved plan and B can boot independently. A seedctl-owned machine can then update and roll back both its kernel and its writable root while keeping its identity and its latest read-only snapshot for incremental transfers. See the [first-install rehearsal](/design/seedctl/pair0.gpt62sol.md) and [same-machine update runbook](/doc/mkosi/seedctl-update.md). Guest boot evidence is for amd64 OVMF; physical USB firmware, Secure Boot and loss of power were not exercised.

| Milestone | Deliverable | What was verified |
| --- | --- | --- |
| 1. Prepare a candidate — implemented | Shared slot installation with `repart`; separate commands for population, device configuration and staging the hashed boot files. | Verified on disposable disks: tagged writable child of the retained receive, matching staged files, unchanged default and pin. Existing repart copy/reflink consumers still work. |
| 2. Review once and return later — implemented | Offline target status, saved deployment plans, disk discovery and scoped mounts. | Detach/reattach at a different loop number and mountpoint preserved plan identity. A copied backing file, changed kernel, ambiguous parent or busy mount blocked apply. Review held no mounts. |
| 3. Select and verify — implemented | One pair writer, explicit finish/restore, and deliberate stops after receive, preparation and selection. | Process-death tests interrupted each selector transaction step. B booted alone under OVMF with fresh firmware variables; `status --live` matched the selected root and entry. |
| 4. Update and roll back — implemented | Same-machine identity and config preservation, paired selection and rollback, and a report of which files and slots must be retained. | [G1 → G2 → G1 booted](/design/seedctl/update0.gpt62sol.md#guest-evidence); the intermediate old-kernel/new-root combination also booted on a clone. After rollback the G2 snapshot served as the parent of a G3 delta. Missing old boot files or a full ESP blocked the switch before selector writes. |

The [milestone 1 build handoff](/design/seedctl/prepared0.gpt62ast.md) spells out which evidence allows each next step. An adjacent slot receipt can prove population; configuring a clone additionally requires the correct offline disk and slot, and staging requires checking the boot files against the writable child as well as its read-only parent.

### What this should feel like on the laptop

The operator chooses a destination, reviews a proposed layout **if erasure is needed**, reviews the source image and destination tag, and applies that reviewed deployment. Disk UUIDs, mountpoints and ESP filenames are facts the tool should carry between steps. An ambiguous source still needs a choice. A seed's portable source is its retained RO snapshot, not its running `/`.

`seedctl inspect --disk DEVICE --from live --tag workshop --save-plan` discovers the source and returns an install plan ID. `seedctl provision --plan ID --confirm GPT-UUID` reacquires mounts, revalidates and applies it. Formatting has its own `seedctl layout plan` and `layout apply`, with a different plan kind and confirmation. See the [operator guide](/doc/mkosi/toolkit.md#save-a-deployment-and-apply-it-later) for both workflows.

### What can graduate together

Move our own implementation into shared modules where two callers need the same result. Keep `systemd-repart`, `btrfs` and the boot tooling as native executors. Retire the host sync command only once its common-parent adoption, config carry-forward and transport modes have tested equivalents. Retire the legacy identity helper only once its remaining standalone consumers have an appropriate runtime; block-device rekeying is a separate operator decision. None of these migrations requires deleting a retained parent or test image.
