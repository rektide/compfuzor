---
type: Guide
title: Seedctl reimplementation reading guide
description: A reading order for rethinking the workstation toolkit's commands, boundaries, and state without replaying the old pipeline.
resource: /design/seedctl/reimpl-reading-guide0.gpt62sol.md
status: draft
generated: {by: 'model:openai/gpt-6.2-sol', at: '2026-11-30'}
sources:
  - {resource: 'opencode://ses_ddb9c5818ffe6uPs7Ef1pOkuNY', title: 'Operator request for a CLI reform reading guide grounded in whole-workstation replication'}
  - {resource: /design/seedctl/workstation-handoff0.gpt62ast.md, title: 'Operator decisions and implementation status'}
  - {resource: /design/seedctl/workstation-roadmap0.gpt62ast.md, title: 'Concrete changes to the working toolkit'}
  - {resource: /design/seedctl/shape0.glm54.md, title: 'Command and dispatcher alternatives'}
  - {resource: /design/seedctl/seedbuild-assessment0.gpt62ast.md, title: 'Three ways to organize the host tools'}
  - {resource: /design/seedctl/primitives0.gpt62ast.md, title: 'Independent disk and storage operations'}
  - {resource: /design/seedctl/io0.glm54.md, title: 'Observed script-facing problems and a proposed request/result contract'}
  - {resource: /design/runtime-direction/operation-survey0.gpt61sol.md, title: 'Compfuzor-wide comparison of native operation and composition boundaries'}
  - {resource: /design/seedctl/unified-seedctl0.gem4.md, title: 'First complete response: monolithic Btrfs-native unified seedctl'}
  - {resource: 'opencode://ses_dc7bcc0d9ffeoDmWVJo2uHqVoL', title: 'Point the reading guide at the unified-seedctl response'}
  - {resource: 'opencode://ses_dc79a2ea4ffeCmei2nROOjYSE4', title: 'Connect the reading guide to the integrated implementation sequence'}
---

# Seedctl reimplementation reading guide

The job to design for is **“put this workstation on that disk so the child can do it again.”** One operator action can move several Btrfs subvolumes: the chosen OS, the current machine setup by default, the seeding tools, and any selected mounts and home forks. The destination gets its own boot configuration and identity. Use this guide to rethink the tools around that job, not to port every existing command.

## Orient first

For implementation, use the [integrated build plan](/design/seedctl/reimpl-build-plan0.gpt62ast.md): it turns the layer proposal into two opening assignments, their first-install join, and an offline grandchild and rollback proof.

- The first complete response to this guide is the [unified `seedctl` proposal](/design/seedctl/unified-seedctl0.gem4.md): one monolithic `seedctl` with an offline `core/` and an authoring `host/` tier, one typed Btrfs volume set, and replication as pure `btrfs send | receive` — closing this guide's two standing gaps (the toolkit tar and the unreceived machine store). It keeps the [primitives](/design/seedctl/primitives0.gpt62ast.md#primitives-and-the-boundaries-they-enforce)' boundaries and adopts the [I/O envelope](/design/seedctl/io0.glm54.md#one-envelope), but rejects the peer-tool split the [seedbuild assessment](/design/seedctl/seedbuild-assessment0.gpt62ast.md#three-viable-ways-to-organize-the-host) had compared and the [tasks](/design/seedctl/tasks0.glm54.md) DSL, using `--until` stops instead. It answers the four jobs below end to end, proposes a six-cut deletion roadmap, and leaves four operator decisions open (CLI name, `/usr/bin` toolkit symlinks, `--capture` for a live-machine spawn, first-user enrollment).
- [Session handoff](/design/seedctl/workstation-handoff0.gpt62ast.md) separates operator decisions from open questions. [Whole-workstation roadmap](/design/seedctl/workstation-roadmap0.gpt62ast.md) traces a real play through nspawn and names the installer changes. Read the [full proposal](/design/seedctl/replicating-workstation0.gpt62ast.md#state-we-really-need) when a question turns on who owns state.
- [What was built](/doc/mkosi/seedctl-built.md#evidence-and-deployment-status) records independent child boot, same-machine rollback and a delta after rollback. [The USB deployment](/doc/btrfs/usb-deployment.md) gives the operator's earlier build/edit/send/boot loop. Use these to understand working responsibilities, not as a requirement to keep old names or migrate old runs. Today the OS uses native send/receive; the toolkit still travels as a tar, and first install does not receive the donor's populated machine store.

## Core reading order

| Read | Take into the redesign |
|---|---|
| **1. [Seedctl shape](/design/seedctl/shape0.glm54.md#alternatives-for-the-command-and-subcommands)** | Separate operator grammar, command contracts and dispatcher implementation. Its [command matrix](/design/seedctl/shape0.glm54.md#appendix-command-matrix) inventories an earlier revision. Compare it with [`cli.ts`](/files/seedctl/cli.ts) rather than preserving every row. Look for a short path to inspect, install or update, with standalone operations still discoverable. |
| **2. [Seedbuild assessment: three ways to organize the host](/design/seedctl/seedbuild-assessment0.gpt62ast.md#three-viable-ways-to-organize-the-host)** | Compare a native recipe, an integrated release runner and a small host toolkit. Keep commands for operator decisions; reuse `buildVariant`, role-owned actions and native Btrfs underneath. The later [workstation roadmap](/design/seedctl/workstation-roadmap0.gpt62ast.md) supersedes the tar and adds machine capture. |
| **3. [Seedctl primitives](/design/seedctl/primitives0.gpt62ast.md#primitives-and-the-boundaries-they-enforce)** | A snapshot receive is not installation; a prepared slot is not selected; selecting is not proving boot. These distinctions are worth keeping even if the command names and compositions change. Read the [repart guide](/files/repart/README.md) for disk and slot operations that make sense independently of a seed. |
| **4. [Seedctl I/O: what stands today](/design/seedctl/io0.glm54.md#what-stands-today)** | The observed problems are the useful starting point: inconsistent JSON, paths tied to temporary mounts, and refusals interpreted from stderr. Compare [the proposed envelope](/design/seedctl/io0.glm54.md#one-envelope) with a smaller contract for concrete Shell, Python or Ansible callers. The request-file interface is an alternative, not a prerequisite. |

## Follow the question you have

- **Should a role publish an action, or should a CLI infer it?** [Audience action families](/doc/actions/README.md) is existing system/user machinery. [Public operations as bound native programs](/design/runtime-direction/operation-survey0.gpt61sol.md) compares it with CONFIG and neighboring Compfuzor systems. Start with an action owned by the play, not a new action runtime.
- **Should automation be able to ask what comes next?** [Seedctl tasks](/design/seedctl/tasks0.glm54.md) proposes named sequences, review gates and structured successors. Read it if actual callers need to compose or stop mid-flow. A helper can compose capture and first install without making a task registry part of the ordinary path.
- **Which tools overlap, and which should stay separate?** [Scope and neighboring scripts](/design/seedctl/scope0.glm54.md#wider-growth) and the [original toolkit verdict](/design/seedctl/toolkit-verdict0.gpt62ast.md) are useful comparisons. Scope predates the `target-sync` removal; use it for the distinction between transport, clone policy and activation, not as a plan to revive that command. The [original system map](/design/seedctl/toolkit-system0.gpt62sol.md) is useful for artifact lifetimes and stops, not its older tar proposal.
- **What hurts during real operation?** [USB validation ergonomics](/design/seedctl/findings0.glm54.md#ergonomics-as-input-to-the-redesign) names concrete failures in status, disk naming and record discovery. Read the [update runbook](/doc/mkosi/seedctl-update.md) before trying to simplify disk-local recovery or merge it with build state.

## What to bring back from a reimplementation pass

Sketch these four invocations before choosing a parser or moving code. The labels below name jobs, not approved command spellings.

| Job | Start the source trace here | Question the new surface must answer |
|---|---|---|
| Configure this workbench | [`machine-install.ts`](/files/mkosi/machine-install.ts), [`seedbuild.ts`](/files/mkosi/seedbuild.ts), [`seed-profile.ts`](/files/seedctl/seed-profile.ts) | Which OS tree, writable machine mounts, live checkout and plays will be used? Can I stop and retry without rebuilding? |
| Capture this workstation | [`identity.ts`](/files/seedctl/identity.ts), [`boot.ts`](/files/seedctl/boot.ts), [`seed-clean-install.sh`](/files/mkosi/seed-clean-install.sh) | What is captured together, what is generalized on a private writable copy, and which final RO paths can I reuse? |
| Spawn onto that disk | [`managed.ts`](/files/seedctl/managed.ts), [`install-plan.ts`](/files/seedctl/install-plan.ts), [`provision.ts`](/files/seedctl/provision.ts), [`replicate.ts`](/files/seedctl/replicate.ts) | What exactly is offered, which destination is about to change, and what does the child retain so it can spawn again? Which operations can stop before selection? |
| Update this machine | [`update.ts`](/files/seedctl/update.ts), [`pair.ts`](/files/seedctl/pair.ts) | What changes now, what survives boot and rollback, and which observations and receipts does recovery actually need? |

For each job record the input and result, the read-only preview versus the write, the owner of lasting state, and one error the operator must be able to act on. Then name what stays a native call, what should share an implementation, what the CLI genuinely lacks, and what old branch can go. **The first useful implementation slice remains explicit OS + machine-store provisioning for a real Compfuzor play.** The command survey helps shape that work; it does not require rewriting all CLIs first.
