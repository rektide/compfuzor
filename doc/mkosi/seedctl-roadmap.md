---
type: Design
title: Next delivery milestones for seedctl
description: Proposed next slices from mounted first install to a short, inspectable booted-seed workflow, with an acceptance gate at each stop.
resource: /doc/mkosi/seedctl-roadmap.md
status: draft
generated: {by: 'model:openai/gpt-6.2-astra', at: 2026-11-19}
sources:
  - resource: opencode://ses_e0beb1e55ffeJ20lDaEciOpJeK
    title: Mounted candidate design, Sol handoff and review of milestone 1 delivery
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

# Next delivery milestones for seedctl

**Next: select a prepared pair, recover an interrupted selection, and boot B alone.** [Saved deployment plans and scoped disk access](/design/seedctl/planning0.gpt62sol.md) now work from a booted seed. A guest has installed to B using a saved plan; its selectors were read back offline. Independent boot and deliberate continuation of that same plan are the next gate.

| Order | Deliverable | Ready when… |
| --- | --- | --- |
| 1. Prepare a candidate — implemented | Shared slot installation with `repart`; separate commands for population, device configuration and staging the hashed boot files. | Verified on disposable disks: tagged writable child of the retained receive, matching staged files, unchanged default and pin. Existing repart copy/reflink consumers still work. |
| 2. Review once and return later — implemented | Offline target status, saved deployment plans, disk discovery and scoped mounts. | Detach/reattach at a different loop number and mountpoint preserved plan identity. A copied backing file, changed kernel, ambiguous parent or busy mount blocked apply. Review held no mounts. |
| 3. Select and verify | Give activation one owner for both selectors, a pending record and an explicit recovery path. Support intentional stops after receive, after preparation, and after selection. | Interrupt on either side of each selector write. Status says what the disk actually selects and whether finishing or restoring is safe. Boot A, provision blank B using the short path, disconnect A, then boot B alone and record its `status --live` plus the guest probe verdict. |
| 4. Update and roll back an installed machine | Reuse the pair selector for two generations. Declare the identity and target config that an update must preserve, and show the retention keep-set. | Rollback boots the old kernel **and** old slot while the newer RO transport tip remains usable. Loss of an old kernel's required files or insufficient peak ESP space is detected before the switch. |

The [milestone 1 build handoff](/design/seedctl/prepared0.gpt62ast.md) spells out which evidence allows each next step. An adjacent slot receipt can prove population; configuring a clone additionally requires the correct offline disk and slot, and staging requires checking the boot files against the writable child as well as its read-only parent.

### What this should feel like on the laptop

The operator chooses a destination, reviews a proposed layout **if erasure is needed**, reviews the source image and destination tag, and applies that reviewed deployment. Disk UUIDs, mountpoints and ESP filenames are facts the tool should carry between steps. An ambiguous source still needs a choice. A seed's portable source is its retained RO snapshot, not its running `/`.

`seedctl inspect --disk DEVICE --from live --tag workshop --save-plan` discovers the source and returns an install plan ID. `seedctl provision --plan ID --confirm GPT-UUID` reacquires mounts, revalidates and applies it. Formatting has its own `seedctl layout plan` and `layout apply`, with a different plan kind and confirmation. See the [operator guide](/doc/mkosi/toolkit.md#save-a-deployment-and-apply-it-later) for both workflows.

### What can graduate together

Move our own implementation into shared modules where two callers need the same result. Keep `systemd-repart`, `btrfs` and the boot tooling as native executors. Retire the host sync command only once its common-parent adoption, config carry-forward and transport modes have tested equivalents. Retire the legacy identity helper only once its remaining standalone consumers have an appropriate runtime; block-device rekeying is a separate operator decision. None of these migrations requires deleting a retained parent or test image.
