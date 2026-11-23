---
type: Design
title: Seedctl shape — stand-back assessment and command-modelling alternatives
description: What seedctl is shaped like at ecf85b13, whether the present design fits its purpose, its own intent and its setting, and the notable alternatives for modelling the command and subcommands.
resource: /design/seedctl/shape0.glm54.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.4', at: 2026-11-23}
sources:
  - resource: 'opencode://ses_df5e89bbaffe4HyBYrSx2HWE01'
    title: Parent assessment; first-hand reads of the core modules; synthesis of eight GLM research lanes
  - resource: /design/seedctl/primitives0.gpt62ast.md
    title: Stated intent, principles and the founding problems
  - resource: /design/seedctl/prepared0.gpt62ast.md
    title: Which operation owns which fact, and the two levels of policy
  - resource: /doc/mkosi/seedctl-roadmap.md
    title: Milestones, what the operator should feel, and graduation boundaries
  - resource: /doc/mkosi/toolkit.md
    title: Operator guide for each lane and the toolkit's guest commands
  - resource: /doc/mkosi/seedctl-update.md
    title: The update runbook and its retention policy
  - resource: /files/seedctl/cli.ts
    title: The dispatcher and the whole command surface
  - resource: /files/seedctl/pair.ts
    title: The single selector writer, its journal and record schemas
  - resource: /files/repart/repart.ts
    title: The sibling CLI's dispatch, exit codes and env precedence
---

# Seedctl shape: stand-back assessment

**The core of seedctl fits its purpose; the command layer does not yet.** Under one command name sit a rigorous storage core and a command surface that grew one vocabulary per milestone. The core is the right shape for the problem it solves, a paired selector change that cannot be atomic, and on that problem it goes further than any comparable tool checked for this assessment. The command layer, the dispatcher and the operator contracts lag behind it. None of that is a reason to touch the core. Most of it yields to contracts first, a declarative dispatcher second, and consolidation inside the composites third. Renaming commands comes last and is optional.

This is an assessment, not a review or a plan. It changes nothing in the tool, and its lean in [Lean and sequence](#lean-and-sequence) is not authorization.

## Scope and method

Read at `ecf85b13`, the parent of the working copy on 2026-11-23. seedctl itself was not executed, apart from `--help`.

- **Read first-hand by the parent:** `cli.ts`, `pair.ts`, `access.ts`, `plan-store.ts`, `plan-schema.ts`, `provision.ts`, `install-plan.ts`, `managed.ts`, `managed-worker.ts`, `update.ts`, `slots.ts` and `prepared.ts` in `files/seedctl/`; the dispatch and exit handling of `files/repart/repart.ts`; the roadmap, the built record, the toolkit guide and the update qualification report.
- **Researched by eight GLM lanes:** the remaining modules, tests and evidence, packaging and history, the design handoffs, first-party CLI conventions, and external precedents. Their notes, with per-claim citations, are untracked scratch in `.test-agent/seedctl-shape/`. Facts taken from a lane are marked "per the lane" where the parent did not read the cited lines.
- **Precedents:** the precedent lane verified thirteen tools from man pages, upstream documentation and local checkouts. It did not reach apt, dnf, kubectl, docker, lvm2, stratis, incus or parted.

## The shape as it stands

seedctl is about 5,600 lines of TypeScript in 31 files, plus one guest script. Every import is a Node builtin or a sibling file. It ships as bare source, run by a private Node 24 that the mkosi toolkit installs into the image.

### Four tools under one name

| Tool | Commands | Who runs it |
| --- | --- | --- |
| Read-only assessor | `status --live`, `status --disk`, `discover`, `plan show`, `layout show` | the booted seed, or an operator looking at an offline disk |
| First installer | `inspect`, `plan`, `provision`, `layout plan`, `layout apply` | a booted seed installing another disk, with saved plans |
| Standalone pieces | `replicate`, `slot install`, `slot configure`, `boot stage`, `activate`, `recover`, `identity`, `firstboot` | a rescue system, a backup job, or an operator walking the steps by hand |
| Offline updater | `update receive`, `prepare`, `rehearse`, `bridge-probe`, `select`, `rollback` | a maintenance system updating the machine it is attached to |

That is 27 commands: 14 top-level words, of which 8 are flat verbs and 6 are groups.

### The layers in the code

The code is layered more clearly than the commands suggest. Arrows below follow the operations each layer calls, not every import.

```mermaid
flowchart TD
  cli[cli.ts: 27 commands, hand-written dispatch] --> managed[managed lane: access.ts, managed.ts, managed-worker.ts]
  cli --> composite
  managed --> composite
  subgraph composite[Composites: one per lane, each carrying its lane's policy]
    provision[provision.ts, install-plan.ts]
    prepared[prepared.ts]
    update[update.ts, bridge-rehearse.ts]
    layout[layout.ts]
  end
  subgraph operations[Operations]
    slot[slots.ts installMountedSlot, seed-profile.ts configureSlot]
    stage[boot.ts stageEsp, update-esp.ts stageUpdateEsp]
    xfer[replicate.ts send and receive]
    machine[same-machine.ts: carry identity into an update]
  end
  provision --> operations
  prepared --> operations
  update --> operations
  provision --> writer
  prepared --> writer
  update --> writer
  writer[pair.ts writePair: the only writer of the root and pin pair]
  standalone[identity.ts, firstboot.ts: standalone, offline tree only]
  operations --> base
  writer --> base
  layout --> base
  standalone --> base
  subgraph base[Observation and trust]
    observe[devices.ts, disk.ts, btrfs.ts, offline.ts]
    records[plan-store.ts, plan-schema.ts]
  end
```

The read-only commands observe the same modules and never mount. `slots.ts` sits in two layers at once: it holds the slot operation shared with `repart`, and most of the tool's file and record helpers.

### The command surface

The surface arrived with the milestones, fast. Per the design-intent lane, which checked each commit, `status --live`, `plan`, `provision`, `identity` and `replicate` shipped on 2026-11-19. The commands of all four milestones, the pieces, saved plans, `layout`, `activate`, `recover` and the `update` family, landed the next day. `update rehearse` followed on 2026-11-22. Each group brought its own grammar.

| Naming scheme | Commands |
| --- | --- |
| Flat verb | `status`, `plan`, `provision`, `inspect`, `discover`, `replicate`, `activate`, `recover` |
| Noun group plus verb | `slot install`, `boot stage`, `layout plan`, `identity arm`, `firstboot reset`, `update select` |
| Verb plus a bare direction word | `recover finish`, `recover restore` |

Objects are passed by positional in two commands (`plan show ID`, `layout show ID`) and by flag in three (`provision --plan ID`, `layout apply --plan ID`, `activate --candidate ID`). `plan` is a top-level command and a sub-verb under three groups. The full matrix is in the [appendix](#appendix-command-matrix).

### Three ways to prepare a candidate

The first installer, the standalone pieces and the updater all turn a read-only tree into a selected, writable root. They share the operations and the writer. They do not share a shape.

| | First installer | Standalone pieces | Updater |
| --- | --- | --- | --- |
| Steps | receive, install slot, configure, stage, select (`provision.ts:227-286`) | `slot install`, `slot configure`, `boot stage`, `activate` | `update receive`, `prepare`, `rehearse`, `select` |
| Records on the target | `.seedctl/install/checkpoint.json` | `.seedctl/prepared/<slot uuid>/{configure,stage}/` | `.seedctl/transport/`, `.seedctl/update/<uuid>/` |
| Candidate identity | plan `install-v1-<hash>`, or none | `ready-v1-<hash>` (`prepared.ts:257`) | candidate UUID, bound to a rehearsal (`update.ts:105-112`) |
| Resuming a stop | `--until` plus a host acknowledgment (`install-plan.ts:88-102`) | phase claims that refuse replay (`prepared.ts:131-138`) | no resume; a partial attempt is preserved |
| Staging the ESP | `stageEsp` onto a blank ESP | the same | `stageUpdateEsp` onto a populated ESP (`update-esp.ts`) |

Three consequences follow. There are three authorities that re-check an "unchanged" candidate: the saved plan (`installIntent`, `assertInstall`), the on-target records (`observeInstalled`, `checkedPrepared`) and the install checkpoint (`verifyStop`). There are two freshness rules at consecutive boundaries: Btrfs generation at configure, record digests at stage. And records are published three ways: an exclusive link, a no-clobber move, and a replacing rename.

### Execution model

- **Two ways to get mounts.** The managed lane spawns `unshare --mount --propagation private` and a worker, verifies that the kernel produced each mount, and refuses to report success if teardown leaves anything behind (`access.ts:16-119`). The explicit lane takes caller mounts and validates them to the same strictness.
- **Privilege.** 17 of 27 commands require root, including the read-only `plan show`, `layout show` and `layout plan`, because the plan store is root-trusted. `update rehearse` refuses root.
- **Locks.** The managed lane locks on durable medium identity under `/run/seedctl-locks`. The explicit lane locks the open ID-5 directory and passes the descriptor to each mutating child, so the lock outlives the caller (`offline.ts`, per the execution-model lane). The two families are never taken together; keeping the lanes apart relies on scanning every namespace's mount table.
- **Identity.** A disk is bound by sysfs `diskseq`, loop backing inode, and WWN or serial, and is re-observed at every step. A stable `/dev/disk/by-id` path is advice in help text, not something the tool resolves.
- **Confirmation.** `--confirm` is the GPT disk UUID everywhere except `layout apply`, which takes the device path.

### How it ships

The toolkit installs five guest commands on the same private Node: `repart`, `seedctl`, `fstab-options`, `status-fstab-options` and `identity.sh`. Several concerns exist twice while the roadmap gates their retirement ([what can graduate together](/doc/mkosi/seedctl-roadmap.md#what-can-graduate-together)):

- formatting: `repart format` and `repart write`, beside `seedctl layout plan` and `layout apply`;
- arming a clone's identity: `identity.sh`, beside `seedctl identity arm`;
- slot update: the older `target-sync.ts`, beside `seedctl update`.

`repart` shares seedctl's slot library by shipping copies of five modules under `etc/slot-lib/` and choosing the copy by its install directory (`repart.ts:1185-1188`).

### Evidence

The evidence for behaviour is strong and expensive. The unprivileged Node tests cover pure functions. Everything end to end runs from opt-in root scripts on disposable loop images: `seedctl-native.sh`, `seedctl-pair-faults.sh`, `seedctl-update-ovmf.sh` with its fault-case matrix, and the rehearsal and guest-proof harnesses. Per the planning lane, nothing automated guards the managed lane's namespace contract.

## Fit

### Fit to the problem: strong

A pair is two selectors on two filesystems, and FAT cannot commit with Btrfs. The design answers that directly, and every part of the answer is visible in the code.

- **One writer.** `pair.ts:1` calls itself the "sole writer of the seed profile's persistent root/ESP pair". `update.ts:1` and `prepared.ts:1` say the same from their side. Every selector change in the tool passes through `writePair`.
- **A third state refuses.** `pairPosition` and `switchPosition` (`pair.ts:139-149`, `250-262`) compute the exact reachable prefix of writes. Anything else is "no writes permitted".
- **Journaled steps.** Each step re-checks the disk, mounts and directory identity before and after its effect and flush (`pair.ts:345-354`).
- **Closed records.** `record()` in `plan-schema.ts:19-26` rejects unknown and missing keys. Every persisted record has a schema.
- **One implementation, several policies.** `provision.ts` and `update.ts` call the same `installMountedSlot`, `configureSlot` and `writePair`. The handoff's claim of "one shared implementation, two levels of policy" ([prepared0](/design/seedctl/prepared0.gpt62ast.md#one-shared-implementation-two-levels-of-policy)) is literally true.

The design also makes some things impossible on purpose: changing a selector without evidence, retrying a failed phase, and deleting a retained generation. For a tool whose worst outcome is an unbootable disk with its fallback removed, those are the right impossibilities.

### Fit to its own intent: strong at the core, invisible at the surface

The founding statement is "install a seed, or use one piece" ([primitives0](/design/seedctl/primitives0.gpt62ast.md)). The code honours it. The command list does not show it.

- Nothing marks which commands are the paved road and which are the pieces. `update bridge-probe` is a step the guest runs inside the rehearsal, yet it sits in the operator's help beside `update select`.
- The roadmap wants the tool to carry "disk UUIDs, mountpoints and ESP filenames … between steps" ([what this should feel like on the laptop](/doc/mkosi/seedctl-roadmap.md#what-this-should-feel-like-on-the-laptop)). The first installer does. The updater does not: its runbook is a shell script that pipes receipts between commands by hand ([seedctl-update.md](/doc/mkosi/seedctl-update.md)).
- The roadmap's guard, "do not turn 'use native tools' into `seedctl` spawning three bespoke CLIs as its architecture" (`primitives0:178`), is honoured.

### Fit to its setting: weaker

- **The first-install lane has four names for one road.** `inspect`, `plan`, `plan show` and `provision` are one workflow under four names and two ways of passing its object. An inline `provision` without `--plan` cannot stop at `received` or `ready` (`cli.ts:400-402`).
- **There is no contract for scripts.** A usage error and a refused or failed operation both exit 1. `--json` is opt-in on 19 commands, the only output on 8, and accepted and ignored on the 6 update verbs. The update family's JSON-only output has no recorded reason: per the update lane, all 19 commits touching `cli.ts` and `update.ts` have empty bodies.
- **The sibling in the same image behaves differently.** `repart` exits 2 for a usage error and 1 otherwise, reads `REPART_*` variables, and dispatches through a table of handlers (`repart.ts:1213-1250`). seedctl exits 1 for everything, reads no environment, and dispatches through an if-chain.
- **The dispatcher costs the same effort per command.** `main` is one chain (`cli.ts:279-444`). Each command assembles its own option table and checks required flags in its own style; the surface lane counted seven or more message styles. Help text is maintained in constants and again inline, and doubles as the error message. `provision`'s success text exists twice (`cli.ts:438-443`, `managed-worker.ts:22-24`).
- **Vocabulary drifts below the surface.** Per the execution-model lane, "handles" has five spellings, "candidate" has three meanings, a disk's identity has three representations, and the "exact writable subvolid=5" check is written four times.

### Where seedctl is ahead of its peers

Most tools checked handle an interrupted operation by re-running it, rolling back, or cleaning up residue. bootc has an `ensure-completion` step at the end of its plumbing chain. None offers a journaled recovery with two explicit directions that admits only recognised prefixes. transactional-update makes the opposite trade and says so: an error deletes the snapshot. seedctl keeps the evidence and asks the operator to choose. For boot selectors, where automatic cleanup could remove the only fallback, that is the better trade.

seedctl also rehearses. A same-machine update must boot once under QEMU with the old kernel and the new root before it can be selected, and the selection re-checks that the proof binds that exact candidate. None of the tools checked requires a boot before a selector change. zsys comes closest from the other side: it commits a prepared boot only after that boot succeeds.

## Alternatives for the command and subcommands

Two things are being modelled, and they can be changed separately: the **surface**, which is what the operator types, and the **dispatcher**, which is how the surface is declared in code. A third set of **contracts** cuts across both.

### Surface grammar

All options keep the house rule of at most two levels, which every CLI in the house-conventions survey follows.

| Option | What it is | Buys | Costs |
| --- | --- | --- | --- |
| S1 | Leave the surface as it is | nothing to change, nothing to re-document | each new command picks its own grammar; help cannot be derived |
| S2 | Regularise the first-install names on one grammar | one road, one vocabulary | renames in docs, tests and runbooks |
| S3 | Make paved road and pieces explicit in help | the intent becomes visible | none, if done by grouping the help text |
| S4 | One candidate pipeline behind all three lanes | one readiness model, one resume story, one status | a redesign of the composites and their records |
| S5 | Separate binaries for the pieces | small tools | splits one library into several entrypoints for little gain |
| S6 | Declare desired state and reconcile | automation | removes the human checkpoints the design exists to keep |

**S2 has two candidate grammars.** Both are precedented at two levels. bootc uses a verb group with sub-verbs (`install to-disk`); rpm-ostree and systemd-repart lead with flat verbs; zsys does both, with verb aliases over noun groups.

| Today | S2a: noun, then plan, show, apply | S2b: verb first, object as sub-verb |
| --- | --- | --- |
| `inspect --disk D --from live --save-plan` | `install plan --disk D --from live --save` | `plan install --disk D --from live --save` |
| `plan <handles> --save` | `install plan <handles> --save` | `plan install <handles> --save` |
| `plan show ID` | `install show ID` | `show ID` |
| `provision <handles> --confirm GPT` | `install apply <handles> --confirm GPT` | `apply <handles> --confirm GPT` |
| `provision --plan ID --confirm GPT` | `install apply ID --confirm GPT` | `apply ID --confirm GPT` |
| `layout plan`, `layout show`, `layout apply --plan ID` | unchanged; `apply` takes the ID | `plan layout`, `show ID`, `apply ID` |
| `activate`, `recover finish`, `recover restore` | `pair activate`, `pair recover` | unchanged |

S2a is the pattern seedctl reached last, with `layout`, and it gives the single writer a visible home. It has one cost of its own: `pair recover finish` is three words, and stays within two levels only if the direction counts as an argument, as it does for `recover` today. Under S2a, `update select` and `update rollback` would stay in the paved road, so `pair` would show only the pieces' way in. S2b mirrors the code: a plan store with two kinds, told apart by the ID prefix (`plan-store.ts:18-26`), so one `show` and one `apply` serve both. S2b renames less, because `activate` and `recover` already lead with verbs.

**S3 costs little and composes with any grammar.** git's help lists porcelain before plumbing; zsys hides its boot-time commands under "System commands"; rpm-ostree puts unstable commands under `ex`. For seedctl the groups already exist in the table above: assessor, first installer, updater, pieces.

**S4 is the high-magnitude direction, not a next step.** The three lanes are three profiles of one pipeline: receive, populate, configure, stage, rehearse, select. The first installer runs it on a blank target with no rehearsal. The updater runs it on a selected target with a rehearsal and a rollback. The pieces are the first installer with stops between the steps. Unifying them would remove the three authorities, the two freshness rules and the two ESP stagers. It would also rewrite the composites whose refusal rules are backed by the SIGKILL and OVMF evidence. The roadmap already points this way: "move our own implementation into shared modules where two callers need the same result".

**S5 and S6 are noted to set them aside.** The toolkit's `machine-install.ts` already dispatches on its symlinked name, so S5 is available, but the writer, journal and schemas are one unit and would not divide. S6 is the transactional-update trade again.

### Dispatcher

| Option | What it is | Buys | Costs |
| --- | --- | --- | --- |
| D1 | Keep the if-chain | nothing to build | every cost in [fit to its setting](#fit-to-its-setting-weaker) |
| D2 | A table of handlers, as `repart` does | a lookup instead of a chain | parsing, validation and help stay hand-written per command |
| D3 | A declarative, dependency-free command table | derived help, one validation style, declared handle bundles, a listing a test can snapshot | about 300 lines of table and engine to write and test |
| D4 | gunshi | subcommands, typed options, lazy loading, completions | the tool's first runtime dependency, and a change to how it ships |
| D5 | Rust with clap derive | a static binary, and no private Node in the image | a port, requalification, and losing the shared slot library unless `repart` moves too |
| D6 | Commands as typed requests | requests become data that tests and scripts can hold | more machinery than the surface needs today |

**D3 is the house idiom without the dependency.** clap derive in the first-party Rust CLIs and gunshi in the first-party TypeScript ones are both "declare the commands as data, derive the help". In seedctl a table would hold, per command, its summary, its option groups, its output kind and its handler. Help, the top-level usage, required-flag errors and the `--disk --top --esp` bundles would follow from it. The command matrix in this document's appendix took a research lane to assemble by hand; under D3 the tool would print it.

**D4 follows the workspace guidance for a complex CLI, and hits packaging.** seedctl runs as bare `.ts` from `/opt/compfuzor-toolkit/seedctl/cli.ts`. gunshi would need `node_modules` in the image or a bundle, and the managed worker is a second entrypoint that a single-file bundle would have to keep.

**D5 is a toolkit question.** The same private Node runs `repart` and the compression tools. Moving seedctl alone leaves that runtime in the image.

**D6 extends a pattern seedctl already has.** The managed lane sends a typed request as JSON to its worker (`access.ts:13-14`). It is the natural next step after D3 if recorded, replayable requests are ever wanted for the update runbook.

### Contracts that cut across both

These are small, local to `cli.ts`, and testable without root.

- **Exit codes.** Distinguish "you typed it wrong, nothing happened" from "the tool refused or failed, inspect the evidence". `repart` already uses 2 and 1. rpm-ostree goes further with a third code meaning "nothing changed".
- **Output.** One rule. Either `--json` works on every command, or every mutating command prints exactly the record it wrote and text is a rendering of the same object. Today `update` prints raw JSON and `replicate` renders text from an equivalent object.
- **Handles.** Declare `--top`, `--disk --top --esp`, and the same plus `--confirm` once. Their help text is currently re-spelled per command.
- **Version.** There is no `--version`. Qualification reports identify the tool by commit instead.

## Lean and sequence

Leave the core alone. Take the cheap, independent steps first and the renames last.

1. **Contracts.** Two exit codes, a `--json` that means one thing, one required-flag message.
2. **Dispatcher as a declarative table (D3).** It makes step 1 mechanical and turns the command matrix into a derived, testable artifact.
3. **Consolidate the composites where two callers duplicate:** the blank-target check, the candidate re-check, and the two ESP stagers, which are deliberately different today, around one core. No surface change. The opt-in harness stays the gate for each step.
4. **Regularise the first-install names (S2),** once commands are thin, and group the help (S3).
5. **Keep S4 as a direction** with a design wave of its own, and **D5 as a toolkit decision**. D3 makes both cheaper if either is taken.

What would change this lean:

- scripts or other people already depend on the current names, which argues for stopping after step 3;
- the toolkit is going to Rust or static binaries anyway, which argues for skipping D3 and D4 and using the table as the port specification;
- the update lane is still moving, since the rehearsal admits x86-64 hosts only while the record schemas carry arm64, which argues for holding step 4.

## Decisions that are the operator's

1. Is the surface frozen now that the four milestones are delivered, or still open?
2. If it is open: S2a, S2b, or leave it? Is a `pair` group wanted, or should `activate` and `recover` stay top-level as the writer's front door?
3. Dispatcher: D3 (no dependency), D4 (gunshi, with packaging work), or D5 (Rust, with the toolkit)?
4. Should the three candidate models be consolidated in code now, later, or never?
5. Do the two exit codes get adopted, given `repart` in the same image already uses them?

Three things in this document are observations, not proposals. The two lock families are never taken together. `repart` ships copies of the shared modules. And `slot configure` requires `--top` and `--esp` although it only inspects the ESP, which the handoff already calls an intentional compromise.

## Appendix: command matrix

Compiled by the surface lane from `cli.ts` and verified against the parent's read. Every row exits 1 on a usage error and on a failure. The managed commands (`inspect`, `layout apply`, and `provision` from a saved live plan) propagate the worker's exit code instead, 130 on an interrupt.

| Command | Mounts | Root | Output | On bad arguments |
| --- | --- | --- | --- | --- |
| `status --live` | none | no | text, `--json` | whole help |
| `status --disk` | none; caller mounts optional | no | text, `--json` | whole help |
| `discover` | none | no | text, `--json` | the parser's message |
| `plan` | caller | no | text, `--json` | one line |
| `plan show` | none | yes | JSON only | whole help |
| `provision` | caller; managed for a saved live plan | yes | text, `--json` | one line |
| `inspect` | managed | yes | text, `--json` | whole help |
| `layout plan` | none | yes | text, `--json` | whole help |
| `layout show` | none | yes | JSON only | whole help |
| `layout apply` | managed | yes | text, `--json` | whole help |
| `replicate` | caller | apply only | text, `--json` | one line |
| `slot install` | caller, `--top` only | yes | text, `--json` | one line |
| `slot configure`, `boot stage` | caller | yes | text, `--json` | one line |
| `activate`, `recover finish`, `recover restore` | caller | yes | text, `--json` | whole help |
| `update receive`, `prepare`, `select`, `rollback` | caller | yes | JSON only; `--json` ignored | one line |
| `update rehearse` | none; QEMU on a private copy | refused | JSON only | one line |
| `update bridge-probe` | read-only caller views, inside the guest | not checked | JSON only | one line |
| `identity plan`, `identity arm` | offline tree | no | text, `--json` | one line |
| `firstboot list`, `plan`, `reset` | offline tree | no | text, `--json` | one line |

## Related reading

- [primitives0](/design/seedctl/primitives0.gpt62ast.md) states the intent and the principles this assessment tests the surface against. [prepared0](/design/seedctl/prepared0.gpt62ast.md#which-operation-owns-which-fact) assigns each fact to one operation; the three candidate shapes above show where that assignment stopped short of a single model.
- [planning0](/design/seedctl/planning0.gpt62sol.md), [pair0](/design/seedctl/pair0.gpt62sol.md), [pair-qualification0](/design/seedctl/pair-qualification0.gpt62ast.md) and [update0](/design/seedctl/update0.gpt62sol.md) are the qualification reports behind "the core fits". Their limits sections list what was not exercised: physical hardware, Secure Boot, arm64 rehearsal and power loss.
- [The pipeline review](/design/mkosi-kernel-sync/pipeline0.gpt62sol.md#state-ownership-and-stopping-points) reached the same three independent facts, what can be sent next, what the disk selects and what has booted, from the delivery side. S4 would give them one owner in the command layer.
- [Btrfs image delivery and root slots](/doc/btrfs/README.md#operations-stay-separate) keeps the operations separate; [the toolkit guide](/doc/mkosi/toolkit.md#interfaces) lists the guest commands seedctl sits among.
- The in-repo precedent for dispatch is `repart`'s [flat table of handlers](/files/repart/repart.ts). External precedents were read from each project's own documentation: [bootc](https://raw.githubusercontent.com/bootc-dev/bootc/main/docs/src/man/bootc-install.8.md), [rpm-ostree](https://raw.githubusercontent.com/coreos/rpm-ostree/main/man/rpm-ostree.xml), [transactional-update](https://raw.githubusercontent.com/openSUSE/transactional-update/master/man/transactional-update.8.xml) and [zsys](https://raw.githubusercontent.com/ubuntu/zsys/master/README.md).
