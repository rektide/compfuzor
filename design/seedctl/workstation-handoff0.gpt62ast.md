---
type: Handoff
title: Replicating workstation — session checkpoint and next cut
description: What the operator settled, what the toolkit already does, and where to start the provisioning, capture, replication and home-fork work.
resource: /design/seedctl/workstation-handoff0.gpt62ast.md
status: draft
generated: {by: 'model:openai/gpt-6.2-astra', at: '2026-11-28'}
sources:
  - {resource: 'opencode://ses_ddb9c5818ffe6uPs7Ef1pOkuNY', title: 'Operator decisions about spawning a workstation from a workstation and request for a fresh handoff'}
  - {resource: /design/seedctl/replicating-workstation0.gpt62ast.md, title: 'Full proposal through e3fcbf0a'}
  - {resource: /design/seedctl/toolkit-verdict0.gpt62ast.md, title: 'Why one host configuration capability should serve local and distributable systems'}
  - {resource: /design/seedctl/toolkit-system0.gpt62sol.md, title: 'Useful stopping points and state ownership in the original toolkit handoff'}
  - {resource: /doc/mkosi/seedctl-built.md, title: 'Revision-specific evidence for independent child boot, update and rollback'}
  - {resource: /AGENTS.md, title: 'Landed play-author guidance on reusable deployment parameters'}
---

# Replicating workstation: start here next session

The [implementation roadmap](/design/seedctl/workstation-roadmap0.gpt62ast.md) orders the work below by dependency and gives an operator-visible result for each milestone.
For reform of the command surface and boundaries between tools, start with the [seedctl reimplementation reading guide](/design/seedctl/reimpl-reading-guide0.gpt62sol.md).

**The unit of replication is the whole configured workstation.** When B spawns C, C should boot the chosen OS with B's current machine setup by default, its selected named mounts and home forks, and the tools to spawn D offline. That is one operator job implemented with several Btrfs sends. The destination gets its own disk bindings, boot selection and machine identity.

**Start implementation with the system Ansible sees.** The installer already knows how to make a child that boots independently. The authoring tools do not yet give a play the same writable OS **and machine files** that child will see. The next cut is capturing that configured workstation for another disk without changing the donor.

## What this session actually delivered

- The [workstation proposal](/design/seedctl/replicating-workstation0.gpt62ast.md) is the detailed design. Its initial draft (`c29c1e87`), source-based cuts (`c83bde73`), composed machine mounts and identity cleanup (`0c5b1ab8`), and final spawn defaults (`e3fcbf0a`) are separately committed. The original verdict (`2162256f`) and system map (`6c6f2d7c`) explain the motivations; where they prescribe a machine tar or omit personal home forks, use the later decisions below.
- [Reusable parameters in `AGENTS.md`](/AGENTS.md#parameters-worth-keeping-for-a-rerun) landed in `b96e1929`. Use `ENV` or `ENV_LIST` for useful non-secret choices. These files help someone rebuild; private Ansible profiles still own site inputs. Plays with no useful parameters need nothing extra.
- **Runtime status:** this session changed documentation. Today OS delivery uses Btrfs, toolkit delivery still uses a tar, and the clean build still skips the house provisioning list. The [existing implementation report](/doc/mkosi/seedctl-built.md#evidence-and-deployment-status) records A installing B, B booting alone with a different identity, and a newer receive remaining usable for a delta after OS rollback. Those are working foundations, not evidence that the proposed two-snapshot toolkit or home-fork flow has landed.

## What the next session can take as decided

| When B spawns C | What crosses and what C owns |
|---|---|
| **OS and seeding tools** | Send a retained read-only OS with its boot files and an independently selectable read-only toolkit using native Btrfs send/receive. C retains both so it can seed again offline. A descriptive release label does not establish a valid delta parent. |
| **Machine setup** | Default to **current**: capture B's writable machine setup, including `/usr/local`. **Original** means the retained machine baseline from which B was initialized. Whichever B supplies becomes C's original; C gets a writable child. `current` here is a choice about machine contents, not a request to copy B's running `/` or machine ID. |
| **Personal homes** | Each selected homed user's backing and signed record travel as an independent **fork**. The login may stay `ada` on both machines. Name backup branches by the machine that produced them; keep peer receives out of homed's active `/home`. Passwords and files may diverge. Same-machine OS updates continue using that machine's own homes and homed state. |
| **Authoring material** | Use the live Compfuzor checkout, including local edits, and Debian's installed `ansible` package. `COMPFUZOR_CHECKOUT` or the operator's projects directory identifies the checkout before elevation. A separately mounted `/opt/compfuzor` is a candidate for an authoring profile; as a separate subvolume it must be captured and sent separately. |

There is no legacy tree or run to migrate. The operator accepts occasional application-level mismatches and expects source to be available for rebuilding. Keep real disk identity, boot selection and interrupted-write recovery. Skip a compatibility matrix, password synchronization, and a supervisor for optional home or backup work.

## Where to spend the work

### 1. Configure a composed workstation — first assignment

Read [`buildVariant`](/files/mkosi/seedbuild.ts), [`provisionMachine`](/files/mkosi/machine-install.ts), and [`machineTrees` / `mountUnits`](/files/seedctl/seed-profile.ts) side by side. The first already returns the writable directory; the second already runs guest-local Ansible with nspawn; the third already defines the machine paths. **Connect these three contracts.** Give configuration an explicit writable OS, writable machine store, live checkout and chosen plays. Bind `machine-work/{opt,srv,etc/opt,var/local,usr/local}` at their guest paths. An installed machine with the same name must never redirect the operation.

Let each play perform its chosen system install while it still knows its actual `BINS_DIR`. The [greeter installer](/noctalia-greeter.src.pb) and [DM cutover](/noctalia-greeter-dm.etc.pb) show why: the latter checks for the installed wrapper during the play. Rendering every play first and guessing install scripts afterward is already too late. Offline direct exec is sufficient for file installation. Use a booted named machine for a play that actually needs PID 1 or a user manager; use firmware boot for installed-disk questions.

**Useful stopping point:** hand the operator a configured, still-writable OS and machine store. Show one actual role's paths with the mounts present and after teardown: a system file belongs to the OS; a deployed `/usr/local` file belongs to the machine store; the underlying OS mountpoint is empty. An uncommitted change from the selected checkout should be visible. That is a complete deliverable even before freeze or disk construction.

### 2. Capture and generalize — hardest ownership boundary

Expose one operator action with three internal steps: **writable snapshot → generalize that copy → final named RO snapshot**. Reuse [`identity('arm', …)` and `verifyIdentity`](/files/seedctl/identity.ts). The workbench keeps its own identity. The seed carries the `uninitialized` marker; first boot occurs later on each child's writable slot. A donor may instead relay an already-retained generation without recapturing it.

**The open cut:** capturing a used, installed OS has more to unwind than capturing a fresh mkosi tree. [`configureSlot`](/files/seedctl/seed-profile.ts) writes target fstab, mount units and enablement links and arms identity. The identity helper handles identity alone. Define the inverse for *recognizable installer-owned disk bindings* on a private copy; state how an operator-edited fstab or unit is treated. Keep this out of general playbook reruns. Name each separately mounted volume captured alongside the OS: a Btrfs snapshot of a parent does not contain its mounted children. No cross-volume atomicity claim is needed to offer useful quiescent captures.

### 3. Deliver the whole workstation — bring toolkit transfer onto the shared path

[Toolkit assembly](/seed-machine.opt.pb) already writes the complete tree beneath a supplied root. Give it a work subvolume and return a named RO snapshot. Use the [existing receiver](/files/seedctl/replicate.ts) for it. The work is at the joins: [`install-plan.ts`](/files/seedctl/install-plan.ts) binds an archive size/hash today; [`provision.ts`](/files/seedctl/provision.ts) and [standalone preparation](/files/seedctl/prepared.ts) expect extracted package subvolumes; [`managed.ts`](/files/seedctl/managed.ts) finds the tar on a booted donor. Give all three installation paths the same selected toolkit snapshot. Move [repart's writable state](/files/repart/repart.ts) outside the RO tools, and select a new toolkit without [snapshotting the writable site store](/files/seedctl/machine-rotate.ts).

This can proceed independently of the Ansible work. The useful outcome is B running its tools from a received toolkit, retaining that exact source for C, and rotating it without touching B's site additions. Keep the existing OS/ESP pair writer and update logic for their own job.

### 4. Fork homes and back them up — separate from installing the OS

First handle a single deactivated native Btrfs homed subvolume: snapshot the user's backing itself, receive a retained RO copy and create the child's writable home. The destination owns its machine signing key and authorizes/adopts the user's signed record on its own terms. A LUKS `.home` is a closed file, a distinct transport case. Use the [home-fork section of the proposal](/design/seedctl/replicating-workstation0.gpt62ast.md#freeze-a-first-boot-ready-os-carry-users-independently) for details. For reciprocal backups, the [existing btrfs-backup play](/btrfs-backup.src.pb) is a place to reuse tooling; it stages a manual CLI, not jobs or retention policy. The remaining design choice is how the profile names a home, its origin, and any nested subvolumes to carry. Login identity and backup branch names serve different purposes.

## Recommended opening for the next session

> Start with **focus 1: explicit composed provisioning**. Trace one real house play from the live checkout through `provisionMachine` into the writable OS and machine store. Give the operator the invocation and resulting paths, identify the source changes that remove target and install-path guessing, and stop at the configured workstation. Take up capture next; the portable toolkit receiver is the independent second workstream. Use the documented install/update capabilities as the baseline.
