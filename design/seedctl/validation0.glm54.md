---
type: Design
title: Seedctl validation — from-scratch regeneration of the 64G USB seed
description: Plan and home for validating seedctl as a toolkit on real hardware by regenerating the 64G USB seed from scratch; records the verified ground, the operator decisions of 2026-11-25, where the work lives, and the step-by-step protocol for delegated work.
resource: /design/seedctl/validation0.glm54.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.4', at: 2026-11-25}
sources:
  - resource: 'opencode://ses_de9002d93ffefmdhxT82C27yBj'
    title: The session that ran steps 0 to 3 from the handoff and recorded dispositions for the open questions
  - resource: 'opencode://ses_dec2d2142ffeBOruLx3LTVF33X'
    title: Parent session; state research on seedctl and the 64G stick, read-only stick inspection, usage measurement, and the operator decisions recorded here
  - resource: 'opencode://ses_dec2aff7effexJV2Tfdd4b29yN'
    title: Research lane; seedctl source, roadmap and design timeline
  - resource: 'opencode://ses_dec2aff6fffdSgIvZf8FC5urA4'
    title: Research lane; session and shell records of writes to the stick
  - resource: 'opencode://ses_debd13560ffeFq4RPiSu9JKZiN'
    title: Research lane; scratch-versus-committed audit of the seedctl and mkosi harnesses
  - resource: 'opencode://ses_debd13558ffe0buogknBVv7D5Q'
    title: Research lane; declared gaps, in-flight redesign, and from-scratch procedure
  - resource: /doc/mkosi/seedctl-roadmap.md
    title: Delivery milestones and what was never exercised
  - resource: /doc/mkosi/seedctl-clean-build.md
    title: Clean-build recipe, its pins, and the recorded 2026-11-22 run
  - resource: /doc/mkosi/toolkit.md
    title: Operator guide, including the two-disk USB stick paragraph
  - resource: /doc/btrfs/usb-deployment.md
    title: The stick's 2026-11-18 deployment and 2026-11-19 sudo repair
  - resource: /design/seedctl/io0.glm54.md
    title: The six-slice data-driven redesign now in flight
  - resource: /design/seedctl/tasks0.glm54.md
    title: Tasks as ordered request sequences
  - resource: /files/seedctl/disk.ts
    title: The disk matcher that refuses a shared model and serial
  - resource: /files/mkosi/seed-clean-build.sh
    title: The clean-build driver and its run-directory guard
  - resource: /mkosi.src.pb
    title: The playbook that defines the mkosi install, its bins and the guest toolkit
---

# Seedctl validation: from-scratch regeneration of the 64G USB seed

**This is a validation of seedctl as a toolkit, not a deployment.** The operator's words: there is nothing on the flash drive, and the point is to find bugs, gaps and improvements by redoing it completely. Success is a list of findings with evidence, a recipe that works on real hardware, and a stick that seedctl itself built from a blank layout. The stick is expendable; the findings are the product.

A fresh session starts from [the handoff](/design/seedctl/handoff0.glm54.md), which records the arrival checks, what is off limits, and the facts behind this plan.

**Status on 2026-11-26.** Steps 0 to 4 are done and step 5 has provisioned the stick from the host. The physical boot, an update and rollback cycle and a replug are the operator's. The [log](/design/seedctl/validation-log.md) has each step, and the [findings](/design/seedctl/findings0.glm54.md) fold them up.

Facts below were verified on 2026-11-25 by the parent session unless a [research lane](#sources) is named. Lanes were not re-read by the parent beyond the items marked checked.

## Ground

| Fact | Evidence |
| --- | --- |
| The stick was last written 2026-11-18 23:50:03 and never by seedctl. It holds generation `20261118` (kernel `7.3.4+deb14-amd64`), three subvolumes, and only the legacy `.boot-pair.json` receipt. | Read-only mount of `sda4`; zero inodes newer by mtime or ctime; [deployment record](/doc/btrfs/usb-deployment.md) |
| seedctl's four roadmap milestones are implemented and qualified on disposable disks and OVMF guests only. No physical USB has been touched. | [Roadmap](/doc/mkosi/seedctl-roadmap.md) |
| The redesign is at slice 1 of 6 (schemas as data). The envelope, exit codes and `run`/`schema`/`request` commands do not exist yet. | [I/O design](/design/seedctl/io0.glm54.md) (lane) |
| The VM and qcow2 rehearsal work is committed: product code, `tests/integration/seedctl-*` harnesses and docs. Nothing seedctl-related is pending in the working copy. | `jj st`; audit lane (the 20-line gap below was checked by the parent) |
| `tests/integration/seedctl-guest-proof.sh` lacks 20 lines that exist only in `.test-agent/seedctl-guest-proof/cold-v2.NJWsWp.Zb9ZCY/desktop-proof.sh` (stock-services read-out, wrong-bridge probe). | `diff`, checked |
| `bindDisk` refuses any disk whose model and serial another disk shares. Every lane that binds a disk passes through it, so `layout plan` cannot start on this stick. | [/files/seedctl/disk.ts](/files/seedctl/disk.ts) lines 83–117; callers in `layout.ts`, `install-plan.ts`, `access.ts`, `managed.ts`, `pair.ts`, `prepared.ts`, `update.ts` |
| The stick is one bridge with two LUNs: `sda` is the 59.6 GiB disk (`0:0`), `sdb` a 32 MiB read-only companion (`0:1`, DOS and vfat). Neither has a WWN. The shared `ata-…` by-id alias resolves to the companion. | `lsblk -S`, `udevadm info`, `/dev/disk/by-id` |
| The host install is stale. `/usr/local/src/mkosi-git/bin/` was last rendered 2026-11-18 16:15, before seedctl entered the playbook: there is no `bin/seedctl`, and the guest toolkit copy has no `seedctl/`. Sessions run `node files/seedctl/cli.ts` from the checkout. | Directory listings; [/mkosi.src.pb](/mkosi.src.pb) |
| There are two build lines. The host line is canonical in `/usr/local/src/mkosi-git/var/` (`output/`, `replication/<name>/<date>`, `qemu/<run>`). The clean line must run under `*/.test-agent/seed-clean-build/run.*` and renders a private copy of the playbook inside the run. | [/files/mkosi/seed-clean-build.sh](/files/mkosi/seed-clean-build.sh) line 8; [clean-build guide](/doc/mkosi/seedctl-clean-build.md) |
| `/` is mounted `compress=zstd:7`. `.test-agent` is 1.46 TiB by `du`, but only 18.3 GiB is exclusive and at most 64.4 GiB is reclaimable, because `du` counts each reflinked extent once per copy. | `du`, `btrfs filesystem du`; column semantics read from `cmds/filesystem-du.c` in the archived btrfs-progs |
| The root filesystem had 247 GiB free before today's deletion and 251 GiB after. | `df` |

## Decisions of 2026-11-25

The operator chose each of these when asked.

1. **Complete the disk identity; do not drop the check and do not add a force flag.** The durable selector for a multi-LUN bridge is model, serial and LUN instance. The tool can read the LUN itself, so no flag is needed to supply it; a plan records it, and a reattached disk must match it.
2. **A mkosi `builds/` directory** becomes the scratch space for builds, with existing targets possibly reformulated as blessed names under it.
3. **Cleanup:** the 2026-11-22 clean-build images were deleted today. The VM proof scratch stays until a real deploy succeeds. A disk-usage analysis tool is commissioned as its own lane under the disk-cleanup subsystem.
4. **Refresh every input** for the fresh build: a new Debian snapshot, new third-party pins, and a render at the revision under test.
5. **Tracking:** this plan, the [log](/design/seedctl/validation-log.md), and bead `compfuzor-mkosi-seedctl-validate` under the `compfuzor-mkosi` epic.

## Where the work lives

| Concern | Home |
| --- | --- |
| Plan | this document |
| Running log, one entry per step, newest first | [/design/seedctl/validation-log.md](/design/seedctl/validation-log.md) |
| Work item | bead `compfuzor-mkosi-seedctl-validate` |
| Code under test | [/files/seedctl](/files/seedctl), run from the checkout as `node files/seedctl/cli.ts` until the install lane is itself validated |
| Tests | `tests/integration/seedctl-*` |
| Build scratch | `/usr/local/src/mkosi-git/var/builds/`, introduced in step 2 |
| Golden image, read-only parents and bundles | `/usr/local/src/mkosi-git/var/builds/<flavor>/`: the floating names `g1-ro`, `g2-ro`, `golden.raw`, `bundle-g1`, `bundle-g2` and `handoff.json`, pointing at the current run |
| VM run receipts | `/usr/local/src/mkosi-git/var/qemu/<run>` |
| Plans and locks, owned by the tool | `/var/lib/seedctl/plans/`, `/run/seedctl-locks` |

## Steps

Each step is one delegated unit. The delegate returns to the parent after each one.

| Step | Work | Done when |
| --- | --- | --- |
| 0. Rescue | Classify every scratch-only script from the audit lane as promote, superseded, or one-off. Promote the 20-line guest-proof extension, or record why not. | Each script has a verdict in the log, and the 20 lines are committed or explained. |
| 1. Multi-LUN identity | Add the LUN instance to the hardware medium in `disk.ts`; use it in `sameHardware`, the `bindDisk` ambiguity check and `findDisk`; raise the plan schema. Cover unique serials, shared serials with distinct instances, shared serials with one instance, WWN disks, and plans saved without an instance. Refusal messages list the candidate by-id links. Update the two-disk paragraph in [the toolkit guide](/doc/mkosi/toolkit.md). | Tests pass; `status --disk /dev/sda` and `discover` accept the stick read-only; docs and code are committed. |
| 2. Build home | Introduce `var/builds/` as the blessed scratch root and widen the clean recipe's run-directory guard to accept it. List the existing ad-hoc state directories (`scratch-basetrees`, `kernel-sync-trial`, `deploy`, `qemu`, `tmp`) and propose blessed names. Move nothing without the operator's approval. | The clean-build guide's reproduce section names the canonical path and the playbook creates it. |
| 3. Refresh pins | New Debian snapshot timestamp, new render commit at the revision under test, new Node, mise and second-kernel pins, each digest-checked. Record the pin table. Note whether refreshing pins should become a tool command. | `seed-clean-build.sh prepare` passes input verification in the canonical location. |
| 4. Fresh build and VM gate | Run prepare, build, install and evidence. Check that setuid bits and package group ownership survived in the built tree before anything ships; the 2026-11-18 stick lost them. Boot a reflinked copy under OVMF with the existing harness. Adopt the golden image and parents into `var/replication/`. | `handoff.json` exists, the VM boot is green, and the metadata check passed. |
| 5. Physical from-scratch | On the stick, in order: `status` and `discover`; `layout plan`, review, `layout apply`; `inspect` and `provision`, stopping at `received`, then `ready`, then `selected`; read-only verification of receipts, ESP entries and setuid bits. The operator then boots the stick and runs `status --live`. If feasible, an update and rollback cycle on real hardware, a `recover` after an interrupted write, a reattach check, and a teardown audit for mounts, loop devices and locks. | Every sub-step is logged with its command and output, and each of the four checkpoints has a verdict. |
| 6. Findings | Fold the log into a findings document. Open beads for real bugs under `compfuzor-mkosi-seedctl-*`. Fix documents that cite scratch paths. Report whether `target-sync` and the legacy identity helper are ready to retire. Feed ergonomics findings back into the redesign. | Findings are committed and each one is a ticket, a doc fix, or a design input. |

## What to aim at

These are gaps the project has already declared for itself (gaps lane), turned into things to try.

| Declared gap | What to try on the stick |
| --- | --- |
| Physical USB firmware and loss of power were never exercised | First install, `status --live`, update, rollback and interruption on real hardware |
| SIGKILL is not a power cut | Interrupt a real-disk run and use `recover`; record what a real cut would need |
| Nothing guards the managed lane's namespace contract | Run `inspect` and `provision` through the managed lane; confirm teardown leaves nothing mounted |
| Two-LUN sticks are refused by the disk matcher | Step 1, then replug into another port and confirm the plan still rebinds |
| No `--version`; every failure exits 1 | Record ergonomics bugs as they bite |
| Access-time updates can look like edits before `slot configure` | Browse the slot, then configure |
| OS rollback does not restore application data | Confirm `/home` expectations around a rollback |
| The install lane has not been rendered on the host since seedctl existed | Decide whether and when to re-render `mkosi.src.pb`; report what ships |

## Protocol for delegated work

- Work one step at a time and return to the parent with evidence: commands, outputs and file paths. The parent decides whether to continue.
- Add an entry to the log for every step: what was tried, what happened, what was learned, what stays open.
- Commit only owned paths with `jj commit -m "<description>" <paths>`. No squash, no push, no `Co-Authored-By` trailers.
- Anything that writes to the stick, including `layout apply` and `provision`, needs the operator's go for that step, relayed by the parent. Read-only inspection needs no go.
- Never write to `sdb`, the 32 MiB companion, or to any disk other than the reviewed target.
- Do not script against the future request and envelope interface. Today's interface is flags and stderr.
- Read disk usage with `btrfs filesystem du`, not with `du` sums.

## Out of scope

Secure Boot, which stays off with unsigned artifacts. arm64. Production use of the stick. Retiring `target-sync` or the legacy identity helper; report readiness only. Slices 2 to 6 of the redesign.

## Open questions

Dispositions of 2026-11-26 are in italics; the [log](/design/seedctl/validation-log.md) has the detail.

- Does `builds/` sit at `/usr/local/src/mkosi-git/var/builds/`, beside `output/` and `replication/`, or beside `var/`? The parent leans to `var/builds/` because the playbook already creates build state there. *Confirmed by the operator on 2026-11-27: all images live under `var/builds`, with floating names per flavor.*
- Which existing directories become blessed names, and which stay as they are? *Answered for the clean line on 2026-11-27: floating symlink names under `var/builds/<flavor>/`. The legacy `var/replication` entries belong to the target-sync line and wait for its retirement.*
- Does the image's guest toolkit carry the revision under test? That decides the render commit in step 3. *Yes. Step 3 renders at `7a7c0de4`, which contains the step 1 matcher.*
- How does the install lane get validated? *Still open. Step 5 will show whether the host can provision through the explicit mounted lane without a host render.*
- The disk-usage lane has no bead yet.
- When exactly the VM proof scratch is deleted; the operator said after a successful real deploy.
- Should the Node line move from 24 to 26? *Decided by the operator on 2026-11-26: Node 26. The playbook defaults to 26 and the pins file holds `26.13.1`.*

## Sources

The four research lanes ran on 2026-11-25 and are listed in the frontmatter. The parent re-read the disk matcher, the clean-build driver, the playbook, the deployment record and the guest-proof diff, and measured the stick and the scratch itself.
