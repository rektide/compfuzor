---
type: Design
title: Next delivery milestones for seedctl
description: Proposed next slices from mounted first install to a short, inspectable booted-seed workflow, with an acceptance gate at each stop.
resource: /doc/mkosi/seedctl-roadmap.md
status: draft
generated: {by: 'model:openai/gpt-6.2-astra', at: 2026-11-19}
sources:
  - resource: opencode://ses_e0beb1e55ffeJ20lDaEciOpJeK
    title: Mounted candidate design and Sol implementation handoff for milestone 1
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

**Next: make a prepared slot a useful place to stop.** We can already [replicate a snapshot and arm an offline clone](/doc/mkosi/seedctl-built.md). A caller should also be able to turn a verified RO receive into a writable dated or tagged slot, inspect it, and leave the running machine's next boot untouched. That gives both the operator and future update tooling a reusable operation that is currently buried inside `provision`.

| Order | Deliverable | Ready when… |
| --- | --- | --- |
| 1. Prepare a candidate | Factor slot installation into an importable operation shared with `repart`. Keep installation, device configuration, and staging the hashed boot files distinct. | A caller can install `YYYYMMDD-workshop` from an existing receive and inspect its parent and completion receipt. Preparing its fstab and boot files leaves the current Btrfs default and ESP pin alone. Existing repart copy/reflink consumers still work. |
| 2. Review once and return later | Show offline target status; save and display a deployment plan bound to the target disk, source stream, tag and boot files. Then add scoped mount ownership and discovery of the booted seed's retained parent and ESP. | Unplug/replug and a different mountpoint still allow the same plan to be checked. A different disk, changed kernel bytes, ambiguous parent or busy mount blocks apply and explains why. No mounts are held while the operator considers the plan. |
| 3. Select and verify | Give activation one owner for both selectors, a pending record and an explicit recovery path. Support intentional stops after receive, after preparation, and after selection. | Interrupt on either side of each selector write. Status says what the disk actually selects and whether finishing or restoring is safe. Boot A, provision blank B using the short path, disconnect A, then boot B alone and record its `status --live` plus the guest probe verdict. |
| 4. Update and roll back an installed machine | Reuse the pair selector for two generations. Declare the identity and target config that an update must preserve, and show the retention keep-set. | Rollback boots the old kernel **and** old slot while the newer RO transport tip remains usable. Loss of an old kernel's required files or insufficient peak ESP space is detected before the switch. |

The [milestone 1 build handoff](/design/seedctl/prepared0.gpt62ast.md) spells out which evidence allows each next step. An adjacent slot receipt can prove population; configuring a clone additionally requires the correct offline disk and slot, and staging requires checking the boot files against the writable child as well as its read-only parent.

### What this should feel like on the laptop

The operator chooses a destination, reviews a proposed layout **if erasure is needed**, reviews the source image and destination tag, and applies that reviewed deployment. Disk UUIDs, mountpoints and ESP filenames are facts the tool should carry between steps. An ambiguous source still needs a choice. A seed's portable source is its retained RO snapshot, not its running `/`.

Today `repart format DEVICE --profile seed` and `repart write DRAFT --confirm DEVICE` already separate layout preview and write. The **proposed** `seedctl inspect --disk DEVICE --from live --tag workshop --save-plan` would do the discovery and return an install plan ID. `seedctl provision --plan ID --confirm GPT-UUID` would revalidate and apply it after reacquiring mounts. Formatting stays a separate, explicitly reviewed operation. See [Astra's design](/design/seedctl/primitives0.gpt62ast.md) for the plan schema, mount lifetime, and compatibility obligations.

### What can graduate together

Move our own implementation into shared modules where two callers need the same result. Keep `systemd-repart`, `btrfs` and the boot tooling as native executors. Retire the host sync command only once its common-parent adoption, config carry-forward and transport modes have tested equivalents. Retire the legacy identity helper only once its remaining standalone consumers have an appropriate runtime; block-device rekeying is a separate operator decision. None of these migrations requires deleting a retained parent or test image.
