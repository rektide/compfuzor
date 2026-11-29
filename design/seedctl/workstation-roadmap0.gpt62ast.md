---
type: Roadmap
title: From writable workbench to a workstation that can spawn another
description: Implementation order, code owners, and useful outcomes for whole-workstation replication.
resource: /design/seedctl/workstation-roadmap0.gpt62ast.md
status: draft
generated: {by: 'model:openai/gpt-6.2-astra', at: '2026-11-28'}
sources:
  - {resource: 'opencode://ses_ddb9c5818ffe6uPs7Ef1pOkuNY', title: 'Operator decisions on whole-workstation replication and request for a roadmap'}
  - {resource: /design/seedctl/workstation-handoff0.gpt62ast.md, title: 'Decisions, open implementation cuts, and session handoff'}
  - {resource: /design/seedctl/replicating-workstation0.gpt62ast.md, title: 'Detailed workstation and state ownership proposal'}
  - {resource: /doc/mkosi/seedctl-roadmap.md, title: 'Already delivered disk installation, paired boot selection, update and rollback'}
---

# Whole-workstation replication roadmap

**Deliver one operator job: “put this workstation on that disk.”** The child inherits working software, the current machine setup by default, chosen mounts and personal home forks. It acquires its own identity and carries the materials to repeat the operation offline. The [disk installer already handles first install, independent boot and rollback](/doc/mkosi/seedctl-roadmap.md); the milestones below are proposed changes on top of it.

| Milestone | Implementation | What the operator can do when it lands |
|---|---|---|
| **1. Configure the workstation as it will actually run.** Start here. | Pass the writable tree returned by [`buildVariant`](/files/mkosi/seedbuild.ts) directly to [`provisionMachine`](/files/mkosi/machine-install.ts), with an explicit machine store and plays. Use the [destination mount list](/files/seedctl/seed-profile.ts) for nspawn binds. Resolve the live checkout before sudo; use Debian Ansible. Let each play run its requested install before the next play consumes it. | Change a play in the checkout, apply it, and inspect or retry on the same workbench. After teardown, Debian files are in the OS and a program installed into `/usr/local` is in the machine store. A same-named machined instance remains untouched. |
| **2. Capture a workstation for another machine.** Builds on 1. | For an OS capture: take a private writable snapshot, **generalize that copy**, then freeze a named read-only snapshot. Reuse [identity arming](/files/seedctl/identity.ts); for an installed slot also remove recognized disk-specific settings written by `configureSlot`. For the machine store, capture **current** by default or resolve the retained **original**. Capture separately mounted volumes individually. | Keep using the donor while retaining a new seed with the intended `/usr/local` and a first-boot-ready OS. Relay of an already retained OS needs no recapture. **Design decision here:** distinguish installer-owned disk bindings from an operator-edited fstab or unit before changing the staging copy. |
| **3. Supply the seeding tools by native replication.** Can run alongside 1–2. | Render [`seed-machine.opt.pb`](/seed-machine.opt.pb) into a work subvolume and freeze it. Use the same [Btrfs receiver](/files/seedctl/replicate.ts) as the OS. Move runtime writes outside the read-only tools; replace tar lookup/extraction in install and live-donor discovery with a bound snapshot. | Use the received tools to seed the next disk. A toolkit update selects a new tool snapshot without copying the writable machine store. |
| **4. Spawn a child with the donor's machine setup.** Join 2 and 3. | Teach [`seedctl` first install](/files/seedctl/provision.ts) to take the captured machine baseline as well as the OS and tools. Retain the baseline and make its writable child. Install selected independent mounts, starting with `/opt/compfuzor` for an authoring profile. Use the existing slot, ESP and target identity logic. | Bootstrap A from the workbench. On A, add a local program, then spawn B with `current`: B boots with that program and its own machine identity. Choosing `original` instead gives B the baseline A started from. In either case what B receives is *B's* original. |
| **5. Carry people and their work.** Add to the child installation. | For a selected Btrfs-backed homed user, send a snapshot of the deactivated backing subvolume, retain a read-only receive and give the child a writable fork. Set up trust/adoption on the destination. Name backup branches by the machine that produced them; keep peer backups outside active `/home`. | The same user can log in on A and B; edits on each belong to its own fork. Each can back up to the other against a matching retained parent. Treat a closed LUKS `.home` file as a distinct follow-on. |
| **6. Put the second hop into use.** | With A detached and the builder and network absent, use B to spawn C on disposable media. Exercise the actual workstation profile: `/usr/local` program, named checkout mount, selected home, and installed seeding tools. Then use the existing same-machine update and rollback path on a child. | C boots, the selected user can work, and C can identify what it would pass on. OS rollback restores the older OS and its boot files while preserving the child's machine setup and home changes. |

**Next commit:** expose the explicit writable OS + machine-store target in the existing nspawn provisioner. Apply one real Compfuzor role across that mount boundary. That commit pays off for a local workstation immediately and gives capture the right inputs.
