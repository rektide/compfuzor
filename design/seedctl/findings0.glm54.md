---
type: Design
title: Seedctl validation — findings from the 64G USB seed
description: What a from-scratch regeneration of the 64G USB seed showed about seedctl, the clean-build recipe and the host; each finding with its evidence, its state, and where it was fixed or why it is still open.
resource: /design/seedctl/findings0.glm54.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.4', at: 2026-11-26}
sources:
  - resource: 'opencode://ses_de9002d93ffefmdhxT82C27yBj'
    title: The session that ran the validation steps and folded the log into these findings
  - resource: /design/seedctl/validation-log.md
    title: The step-by-step record these findings come from
  - resource: /design/seedctl/validation0.glm54.md
    title: The plan, its declared gaps and the steps these findings answer
  - resource: 'opencode://ses_de726b227ffeVHJnQWXJXAdRH8'
    title: Independent review of the LUN instance commit
  - resource: /doc/mkosi/seedctl-roadmap.md
    title: The roadmap's own conditions for retiring the host sync command and the legacy identity helper
---

# Seedctl validation: findings from the 64G USB seed

The validation regenerated the 64G S-Talent USB seed from scratch to find out whether seedctl works as a toolkit on real hardware. The [plan](/design/seedctl/validation0.glm54.md) set the steps and the [log](/design/seedctl/validation-log.md) records them. This document is the product the operator asked for: findings with evidence. The stick was expendable and nothing on it was kept.

State on 2026-11-26: steps 0 to 4 are done and step 5 has laid out the stick twice. The provisioning of the stick and its physical boot are recorded in the last section.

## Fixed during the validation

| What was wrong | Evidence | Fix |
| --- | --- | --- |
| A stick that exposes two LUNs under one model and serial was refused by every lane. | `bindDisk` could not tell the data disk from its 32 MiB companion. | The hardware medium records a LUN instance, `channel:target:LUN` of lsblk's `HCTL` with the host number dropped; a saved plan binds only an equal instance; the plan schema requires the field. `f20acaee`, with the answers to an independent review in `118ab976`, `82867f3d`, `8cbf9e45`. |
| Every lane that scans peers refused on this host with `invalid /proc/self/mountinfo record`. | The sandbox of Steam's web helper is in another user namespace and shows an empty mount table to readers outside it; the scan took the empty read for a corrupt record. | The scan enters such a namespace with `nsenter` and reads it with the host's own `cat`, executed by descriptor. As root the hidden namespace read as 320 mounts, none naming the stick. `74169bbc`. |
| Thirteen files that a clean-built image generates were readable by root alone, among them `/usr/lib/os-release`, which `/etc/os-release` points at, and twelve kernel module metadata files. | Present in the trees of 2026-11-22 and 2026-11-26. The recipe's `umask 077` is inherited by root's mkosi; files unpacked from packages keep their modes, generated ones do not. | The build uses `umask 022`, and the evidence step now compares every regular file an installed package's archive ships with the tree and refuses to write `handoff.json` when one that the archive ships readable has become readable by its owner alone, or has lost a setuid or setgid bit. `8e22631d`. |
| The clean recipe's second-kernel check could never match a valid pin. | It built a regular expression from the package filename unescaped, so `+deb13` was a quantifier. The committed script was last edited at the end of the 2026-11-22 run. | It compares the whole line. `49d0addd`. |
| One pin was copied by hand into four scripts and into a private profile. | A refresh edited every copy. | `files/mkosi/seed-clean.pins` holds every pin. File names and URLs are derived, the second kernel's version, path and digest are read from the signed index, G1's kernel is read from the built tree, and `prepare` passes the Node pin to the render. `f499f8c9`. |
| The stick's shared ATA by-id alias was recorded as naming the companion. | Repartitioning the data disk moved the alias to the data disk. It names either LUN. | The [toolkit guide](/doc/mkosi/toolkit.md) and the by-id test say it must never be used to select a LUN. `204e1ff3`. |
| The clean recipe's run-directory guard existed in two scripts, and clean builds had no blessed home. | The handoff named one guard. | `var/builds/` is created by the playbook for the rendering user, both scripts accept a run directory only under it, and the guide names the path. `7a7c0de4`. |
| Twenty lines of the OVMF guest-proof harness existed only in a scratch copy. | The scratch harness was the one delivered to the guest on 2026-11-22. | Promoted unchanged; `bash -n` and the driver's tests pass. `7d914bb3`. |

One consequence to know: every plan saved before the LUN instance existed is now refused, for every disk and not only USB, because the plan id hashes the whole content.

## Open

| Finding | State |
| --- | --- |
| `prepare` cannot be run twice in one run directory: it creates its directories without `-p`, so a failed first attempt has to be removed by hand. | Unchanged. |
| One connection reset among two thousand archives aborts the whole APT transaction; nothing asks apt to retry. The run's package cache made a second attempt take five minutes. | Unchanged. A retry setting is a decision about the build, not a fix. |
| `discover` reports a disk's partition-table id under the key `gpt` even for a DOS table. The text output now names the table type first; the JSON key is unchanged because harnesses may read it. | Open. |
| Each clean run registers a git worktree and nothing removes it. Two from the 2026-11-22 run are still registered. | Open. |
| A device that exposes LUN 0 on two USB interfaces gets one instance for both and stays refused. udev's `ID_USB_INSTANCE`, or the USB interface number, would cover it. | Open; a design input. |
| A replug into another port has not been exercised, so the instance's durability rests on how the kernel derives it, not on observation. | Needs the operator. |
| `wipefs --backup`, run through sudo from a shell that had changed directory, wrote its eight backup files under `/root`. | Observed, not investigated. |

## Ergonomics, as input to the redesign

- `status` exits 0 and reports a failed identity or layout check only as a note. A caller has to read the notes to know the disk was refused.
- Refusals name the kernel's device name, `/dev/sdb`, not the by-id link the operator selected. Only the two identity refusals also list by-id links.
- Plans, layout attempt records and locks land in three places: `/var/lib/seedctl/plans/`, `/var/lib/seedctl/layouts/` and `/run/seedctl-locks/`.
- `layout plan` cannot say ahead of time that a mount namespace on the host cannot be inspected; the operator learns it from the refusal.

## The declared gaps, answered

| Declared gap | What was tried | Result |
| --- | --- | --- |
| Physical USB firmware and loss of power were never exercised | `layout plan` and `layout apply` on the real stick, over its old layout and then on a blank disk | Both apply in two to three seconds and produce the four partition ids the plan proposed. A physical boot and loss of power are still untried. |
| SIGKILL is not a power cut | Nothing | Untried. |
| Nothing guards the managed lane's namespace contract | The peer scan on a desktop host | It refused, for the wrong reason, on a hidden mount namespace. Fixed in `74169bbc`; see the log. |
| Two-LUN sticks are refused by the disk matcher | The matcher on this stick | Fixed. The replug is untried. |
| No `--version`; every failure exits 1 | Use | `status` is the exception that matters: it exits 0 with a note. |
| The install lane has not been rendered on the host since seedctl existed | The host was not re-rendered | The host ran seedctl from the checkout throughout. What a host render would ship is unchanged since 2026-11-18. |

Access-time updates before `slot configure`, and `/home` across an OS rollback, were not reached.

## Whether `target-sync` and the legacy identity helper can retire

Not yet, by the [roadmap](/doc/mkosi/seedctl-roadmap.md)'s own conditions.

- **The host sync command, `target-sync`.** The roadmap retires it once its common-parent adoption, its config carry-forward and its transport modes have tested equivalents. This validation exercised the first: seedctl's install produced the golden image's retained `replication/g1-ro`. The other two were not tried. `tests/integration/seedctl-native.sh` still drives `target-sync` as the comparison fixture, and the host's retained parents carry its `.tree-sync.last` markers.
- **The legacy identity helper, `identity.sh`.** The roadmap retires it once its remaining standalone consumers have an appropriate runtime. One remains outside the toolkit: `pivot-bdr.srv.pb` ships it as `clone-reset.sh`.

## The stick

To be completed when the stick is provisioned.
