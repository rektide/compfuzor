---
type: ImplementationHandoff
title: Seedctl validation — recap and coverage
description: The offboarding account of the session that ran the seedctl validation and then, at the operator's direction, redesigned and implemented the seed's sub-volume shape; every thread with its disposition, the revision and version counters and their floors, what remains unverified, the open decisions, the reminders asked for, and where every artifact lives.
resource: /design/seedctl/recap0.glm54.md
tags: [seedctl, recap, coverage, offboarding, handoff]
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.4', at: 2026-11-28}
sources:
  - resource: 'opencode://ses_de9002d93ffefmdhxT82C27yBj'
    title: This session; the validation, the operator's reviews, the design waves' commissions, and this recap
  - resource: /design/seedctl/validation-log.md
    title: The dated record of every step, wave and landing
  - resource: /design/seedctl/findings0.glm54.md
    title: The findings, the shape, the rulings, the script-order need
  - resource: /design/seedctl/lineage0.glm54.md
    title: The lineage design, revised to the operator's corrections
  - resource: /design/seedctl/validation0.glm54.md
    title: The original plan and its steps
  - resource: 'opencode://ses_ddf46bd13ffelZbxCXd2am5kU0'
    title: The implementation phase; the uniform shape, the counters reset, the verified boot
---

# Recap and coverage

This session took the seedctl validation lane from [handoff0](/design/seedctl/handoff0.glm54.md) at 2026-11-26 03:36 EST and ran it through the operator's reviews, three commissioned design waves, and two implementation phases, ending at commit `4fc15f52` on 2026-11-28. Nothing is pushed. This document is the account the operator asked for at offboarding: every thread with its disposition, the counters, what is unverified, what is undecided, and where everything lives.

## The state at offboarding

- **Repository**: the lane's commits run from `7d914bb3` (the guest-proof promotion) through `4fc15f52` (the shape lane's provenance pin), plus this document's. Nothing pushed; `jj log` is the record.
- **On disk**: `/usr/local/src/mkosi-git/var/builds/` holds two retained runs — `run.McTV6g`, the shipped 2026-11-26 build whose image provisioned the stick, and `run.kGy7hk`, kept as the record of the umask defect — about 25 GB real, with roughly 195 GB free. The hand-made floating links from the earlier shape were removed at offboarding: the publication scheme is now per-run and versioned, and those links predated it.
- **The stick**: parked by the operator's instruction. It holds the 2026-11-26 install under the pre-landing names, has never been booted, and — per the no-legacy ruling — gets re-laid rather than migrated.
- **Tests**: 64 seedctl unit tests (60 pass, 4 skip), the resolver's 10 checks, the guest-proof driver's 8, and the native Btrfs harness green as of the implementation phase's run.

## The threads, and where each stands

**The validation plan, steps 0 through 6** — all done and in the [log](/design/seedctl/validation-log.md). Step 0 rescued the twenty guest-proof lines and classified all 83 scratch-only scripts. Step 1 gave the disk matcher a LUN instance, with an independent review finding no path to the wrong disk. Step 2 made `var/builds` the blessed home. Step 3 moved the pins to one file and then made pinning a capability. Step 4 built fresh, caught thirteen root-only files that every prior image carried, gated them, and booted the image green under OVMF. Step 5 laid out the stick twice — over the old seed and from a blank disk — and provisioned it through all three stops with setuid bits intact. Step 6 folded everything into [findings0](/design/seedctl/findings0.glm54.md) with six beads. #iterative throughout, on ground the [plan](/design/seedctl/validation0.glm54.md) had already surveyed.

**The recipe, through the operator's reviews** — the mirror moved from snapshot.debian.org to the rolling Debian mirror through this host's apt-cacher-rs (verified end to end, with the cacher serving every archive); apt retries rose to ten through the sandbox seam; the render tree became a `git archive` extraction, killing the worktree registrations; `prepare` became safe to run twice; each run's golden image got its own repart seed; `discover` reports `ptuuid`; and the golden image and its boot gate became optional, isolated steps with an honest `handoff.json` either way. #iterative on the recipe, #net-new in the step split.

**The designs** — three commissioned waves. The user-land wave's first document was rejected by the operator for solving a single bespoke user; its redo, [skel1](/design/seedctl/skel1.gpt62ast.md), designed per-user first-login installers on homes that survive the slot, homed-on-btrfs worked out, and was then largely superseded by the operator's rulings. The lineage wave designed the rotating generation sequence, was revised once for naming and cruft, and was implemented. #net-new in both.

**The mount system** — the persistent stores moved from fstab to systemd `.mount` units: `machine` staged once and bind-mounted at `/opt`, `/srv`, `/var/local`, `/etc/opt`; `/home` and `/var/lib/systemd/home` hard; `/efi` lazy; root and swap staying in fstab for documented reasons. Verified by a green boot reading nine units out of the guest. `homed.conf` ships `DefaultStorage=subvolume`, inert until the `systemd-homed` package joins the image. #net-new.

**The uniform shape** — the implementation phase, fifteen commits through `4fc15f52`: `image/<flavor>/<arch>/<YYYYMMDD-HHMM>` slots beside their `-ro` generations; `machine/<flavor>/<arch>/<datestamp>` seeded by install (each package rendered into its own sub-volume from a compfuzor archive, `/usr/local` the fifth mount, the image baking nothing under a machine-mounted path); `home` and `homed` shaped and persistent; explicit boot-gated `retire` at depth three, four mid-update; the boot bundle cut, the ESP payload derived from the generation with version-named entries; `clean` and `from-previous` build modes; the builder publishing only names — a versioned `-ro` link and the handoff — with no lineage state file. Verified by a scratch boot: the typed names on a real guest, all ten mount units active, the machine binds from the dated store. #net-new; the older floating-name shape it replaces is #background.

**Script order** — a need the operator named at the end and nothing has implemented: roughly 150 tracked shell scripts and dozens of Python ones with no convention for home, name or assumptions. Recorded in the findings and opened as [compfuzor-script-order](#the-beads). #forward-looking.

## The revision and version counters

The operator ruled there are no earlier versions anywhere — deployed nowhere, no saved plans, no disks to migrate — so compatibility-only counters went to their floor, and the implementation phase ([`8a6fe6fd`](/design/seedctl/validation-log.md)) reset them and removed the dead decoders:

- **Install `policyRevision` and the standalone slot policy revision: reset to 1** (the mount-unit work had raised 2 for old-fstab disks that do not exist). Layout policy was already 1.
- **Cold-bound update-ready, guest verdict, and rehearsal receipt formats: reset to 1**, one decoder each; the policy is `ovmf-rehearsed` with no compatibility suffix.
- **At their 1 floor and unchanged**: layout and install intents, first-install stops and acknowledgments, the initial pair journal, standalone slot records, the replication plan and receipt, the identity report, retirement records, builder evidence and handoff, and the guest-proof receipt. The plan-id prefixes `layout-v1-`, `install-v1-` and `ready-v1-` are unchanged.
- **Genuinely 2, and why**: switched pair journals and switch recovery — the distinct initial-pair shape coexists with them — and Btrfs send protocol 2, which is a transport version, not a seedctl compatibility counter.

No accepting reader of any pre-landing seed name, schema or policy survives in the seedctl or repart code or the active harnesses; old strings remain only in rejection tests and historical documentation, which is history, not support.

## What remains unverified, in priority order

1. Boot the final pinned revision with the generated version-named ESP entry and a complete second kernel — the scratch boot preceded the bundle cut and the counter reset.
2. Exercise `retire` after a normal fourth-generation boot, and interrupt its journal steps.
3. Run two real builds and measure the `from-previous` delta — the cross-build delta smallness is inference, unmeasured.
4. Test homed account activation, not just its mount — and install the `systemd-homed` package, without which the storage default is inert.
5. The stick: re-laid under the new names and booted, with `status --live`, an update and rollback, and a replug — parked by the operator, and the reason the validation bead stays open.

## The open decisions

- **The provisioning chain** ([compfuzor-mkosi-seedctl-provision-chain](#the-beads), P1): wrapping `machine-install-provision` into the build is approved and not implemented; the user-land material is designed in skel1 and largely settled by the rulings — per-user installers, homed subvolumes — leaving who creates accounts and when, which login paths wait for setup, linger policy, and distinct endpoints for concurrent opencode users.
- **target-sync's retirement**: the mount units changed its question — it carries fstab forward but not units, so its "config carry-forward" equivalence now has a gap to close or declare.
- **Script order** ([compfuzor-script-order](#the-beads)): the convention and the keep/move/retire verdict per family.
- **Identity block ids** ([compfuzor-mkosi-seedctl-identity-block-ids](#the-beads)): arming a clone should randomize its disk and partition GUIDs, with the file-system UUID decision made explicit.

## The reminders the operator asked for

**The fstab-options rename, and how it meets the mount system.** The rename is the operator's to take: `files/compress/` holds the fstab-option tools (`fstab-options.ts`, `status-fstab-options.ts`, their apply/install/uninstall scripts), shipped into the image as `opt/compress-tools/bin` — a name that no longer says what the tools do. The reconciliation suggestion: with the persistent stores on `.mount` units, fstab carries only root and swap, so the tool family should become **mount-unit-aware** — reading and verifying the `Options=` of the units, where `compress=zstd:3` actually lives now, alongside the two remaining fstab lines — and take a name that says that: `files/mount-options/`, `opt/mount-options/bin`. The mount-unit work already pointed the tools' headers at the new world; the rename is the moment to make the name honest too.

**The counters** — the inventory above, with what was reset and what genuinely carries a 2.

## Where everything lives

| What | Where |
| --- | --- |
| This lane's record | [validation-log.md](/design/seedctl/validation-log.md), one entry per step, wave and landing |
| Findings, shape, rulings, script-order need | [findings0.glm54.md](/design/seedctl/findings0.glm54.md) |
| The lineage design, revised | [lineage0.glm54.md](/design/seedctl/lineage0.glm54.md) |
| The user-land design | [skel1.gpt62ast.md](/design/seedctl/skel1.gpt62ast.md) (its rejected predecessor, `skel0`, is history) |
| The original plan and handoff | [validation0.glm54.md](/design/seedctl/validation0.glm54.md), [handoff0.glm54.md](/design/seedctl/handoff0.glm54.md) |
| Retained runs | `/usr/local/src/mkosi-git/var/builds/run.McTV6g` (shipped build), `run.kGy7hk` (umask-defect record) |
| The stick | unbooted, holding the 2026-11-26 install, to be re-laid |
| seedctl's own state | `/var/lib/seedctl/` (plans, layouts, records), `/run/seedctl-locks/` |
| Clean-run profiles | `~/.ansible/private/seed-clean-*.yml`, mode 0600, no secrets |
| Scratch, with READMEs | `.test-agent/seedctl-validation/{step0,step1,step2,step3,step4,step5,g1,g2,g3,gl,sol}` |
| Delegate sessions | research `ses_debd13560ffeFq4RPiSu9JKZiN`, review `ses_de726b227ffeVHJnQWXJXAdRH8`, README `ses_de59c51f1ffenJLaGuOvjVeie4`, recipe `ses_de59c51ebffewWBarcY0JWOYEQ`, recipe again `ses_de177ffe2ffefDcX8ZldZI0L2K`, user-land `ses_de503a658ffedtlSL0bDTGvJ66`, mounts `ses_ddfa27412ffekXEt1J15sZdAkX`, lineage `ses_ddfa1b011ffezhdngxGvH4zn9u`, implementation `ses_ddf46bd13ffelZbxCXd2am5kU0` |

## The beads

| Bead | Status |
| --- | --- |
| `compfuzor-mkosi-seedctl-validate` | open — the unverified list above is its remainder |
| `compfuzor-mkosi-seedctl-provision-chain` | open, P1 — the chain wiring and the user-land decisions |
| `compfuzor-mkosi-seedctl-identity-block-ids` | open |
| `compfuzor-script-order` | open, under the mkosi epic |
| `compfuzor-mkosi-seedctl-adopt-parents` | closed at offboarding — the publication scheme landed with the shape |
| rerun-prepare, apt-retry, discover-table-id, golden-ids | closed, fixed in the lane |

The floating names the adopt-parents bead asked for arrived as the implementation's publication step: the recipe publishes the current generation's versioned `-ro` link and the handoff per flavor, with no state file.
