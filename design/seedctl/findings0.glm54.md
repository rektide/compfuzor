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

State on 2026-11-26: steps 0 to 4 are done, and step 5 has laid out and provisioned the stick from the host. The physical boot is the operator's and has not happened.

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
| The clean recipe left a git worktree registration behind on every run, `prepare` could not run twice in one run directory, golden images from one host shared all their disk, partition and file-system ids, and `discover` mislabelled a table id. | Each is in the log and in the delegate's proofs. | The render tree is a `git archive` extraction, checked for the playbook's presence and refused if it is a checkout (`0512d9aa`); `prepare` is safe to repeat, with one appended environment block and no nested repart copy (`46c10cd5`); each run's image is partitioned with a seed drawn from the kernel and recorded in `handoff.json` (`f819f42b`); `discover` reports `ptuuid` (`943dd1b7`). |
| The recipe pinned everything, built from the snapshot archive the cacher could never cache across runs, and made the golden image and its boot part of every build. | The operator's direction of 2026-11-27. | Unpinned by default with the capability kept and every derived value recorded (`4828836d`); the rolling mirror over http through the cacher (`10029505`); the image and boot as optional isolated steps with an honest `handoff.json` either way (`83daeadb`); Debian's own apt sources plus a switched-off cacher entry in the image, checked by the evidence step (`0f9cb869`). |

One consequence to know: every plan saved before the LUN instance existed is now refused, for every disk and not only USB, because the plan id hashes the whole content.

## Open

Items that are a bug or a decision carry a bead under `compfuzor-mkosi-seedctl-validate`.

| Finding | State |
| --- | --- |
| `prepare` could not run twice in one run directory: it created its directories without `-p` and appended the environment block again. | Fixed (`46c10cd5`): a second run in a scratch directory passed with one appended block, and the old script was shown failing at `mkdir`. |
| One archive among about 2100 reset its connection four times inside seven seconds; apt's default of three retries had already been spent, so the transaction aborted. The run's package cache made the second attempt take five minutes. | Open, `compfuzor-mkosi-seedctl-apt-retry`: raise retries through the recipe's `SandboxTrees=` seam, and retry the build step on the fetch-failure signature. A persistent package cache is the real answer for speed, and is not safe as it stands: apt accepts a cached archive after a name-and-size check only — verified, four changed bytes in a cached `.deb` were kept and the next run printed "Need to get 0 B" — so verification would move to the evidence step, after maintainer scripts have run as root. A shared read-only store reflinked into each run and digest-checked before the build, or the host cacher over plain HTTP with the snapshot mirror, would keep each run's own verified archives. |
| `discover` reported a disk's partition-table id under the key `gpt` even for a DOS table. | Fixed: the JSON key is `ptuuid`, with `table` beside it, and the text output is honest. The only in-repo consumer was the text output itself (`943dd1b7`). |
| Each clean run registered a git worktree and nothing removed it. | Fixed at the source: the render tree is now a `git archive` extraction, so no new registration is made (`0512d9aa`). Five stale registrations remain for deliberate removal: two from `run.NJWsWp`, one each from `run.kGy7hk` and `run.McTV6g`, and a prunable `/tmp/opencode/cf-baseline`. |
| A device that exposes LUN 0 on two USB interfaces gets one instance for both and stays refused. udev's `ID_USB_INSTANCE`, or the USB interface number, would cover it. | Open; a design input. |
| A replug into another port has not been exercised, so the instance's durability rests on how the kernel derives it, not on observation. | Needs the operator. |
| `wipefs --backup`, run through sudo from a shell that had changed directory, wrote its eight backup files under `/root`. | Observed, not investigated. |
| A read-only Btrfs subvolume cannot be renamed, so a retained parent cannot be adopted into `var/replication/` by moving it after the build. The golden image and the boot bundles move; the two parents do not. | Resolved by design on 2026-11-27, below. Wiring the names into the recipe is `compfuzor-mkosi-seedctl-adopt-parents`. |
| Every clean-built golden image from one build host had the same GPT disk id, partition ids and file-system UUIDs. `systemd-repart --offline=yes` with no seed takes the build host's machine ID as its seed; the id is the HMAC of `"disk-uuid"` under it, which reproduces `451ad068-…` exactly. Two such images cannot be attached at once. | Fixed: each run now partitions its image with a fresh seed, recorded in `handoff.json` (`f819f42b`). The two retained images of 2026-11-26 keep their shared ids. |
| `provision --help` says that a saved mounted plan takes explicit handles without naming them. It takes five: `--disk`, `--top`, `--esp`, `--source` and `--boot`. | Fixed in the help text on 2026-11-26; the guide's example was already right. |

## Ergonomics, as input to the redesign

- `status` exits 0 and reports a failed identity or layout check only as a note. A caller has to read the notes to know the disk was refused.
- Refusals name the kernel's device name, `/dev/sdb`, not the by-id link the operator selected. Only the two identity refusals also list by-id links.
- Plans, layout attempt records and locks land in three places: `/var/lib/seedctl/plans/`, `/var/lib/seedctl/layouts/` and `/run/seedctl-locks/`.
- `layout plan` cannot say ahead of time that a mount namespace on the host cannot be inspected; the operator learns it from the refusal.

## The declared gaps, answered

| Declared gap | What was tried | Result |
| --- | --- | --- |
| Physical USB firmware and loss of power were never exercised | `layout plan` and `layout apply` on the real stick, over its old layout and then on a blank disk; then a full first install onto it | Both applies take two to three seconds and produce the four partition ids the plan proposed. The install ran its three stops on real hardware. A physical boot and loss of power are still untried. |
| SIGKILL is not a power cut | Nothing | Untried. |
| Nothing guards the managed lane's namespace contract | The peer scan on a desktop host | It refused, for the wrong reason, on a hidden mount namespace. Fixed in `74169bbc`; see the log. |
| Two-LUN sticks are refused by the disk matcher | The matcher on this stick | Fixed. The replug is untried. |
| No `--version`; every failure exits 1 | Use | `status` is the exception that matters: it exits 0 with a note. |
| The install lane has not been rendered on the host since seedctl existed | The host was not re-rendered | The host ran seedctl from the checkout throughout and provisioned the physical stick with it. What a host render would ship is unchanged since 2026-11-18. |

Access-time updates before `slot configure`, and `/home` across an OS rollback, were not reached.

## Whether `target-sync` and the legacy identity helper can retire

Not yet, by the [roadmap](/doc/mkosi/seedctl-roadmap.md)'s own conditions.

- **The host sync command, `target-sync`.** The roadmap retires it once its common-parent adoption, its config carry-forward and its transport modes have tested equivalents. This validation exercised the first: seedctl's install produced the golden image's retained `replication/g1-ro`. The other two were not tried. `tests/integration/seedctl-native.sh` still drives `target-sync` as the comparison fixture, and the host's retained parents carry its `.tree-sync.last` markers.
- **The legacy identity helper, `identity.sh`.** The roadmap retires it once its remaining standalone consumers have an appropriate runtime. One remains outside the toolkit: `pivot-bdr.srv.pb` ships it as `clone-reset.sh`.

## The shape under `var/builds`

At the operator's direction of 2026-11-27, all images live under `var/builds`. Each run stays an immutable directory, `run.<id>`, and one directory per flavor holds the floating names that point at the current run's artifacts:

```text
var/builds/desktop/
  g1-ro, g2-ro       the read-only snapshots; the -ro suffix is the floating part
  bundle-g1, bundle-g2
  handoff.json
  golden.raw         optional: present only when the image step ran
```

A floating name is a relative symlink to the current run. Repointing it moves the lineage forward without moving any subvolume, which is what the earlier plan to adopt the parents into `var/replication` could not do: a read-only Btrfs subvolume cannot be renamed. `seedctl` now resolves a floating `--source` to the subvolume it names, and a plan pins that subvolume's identity and re-checks it at apply, so a name that moved between review and application is caught rather than silently followed. The names for `run.McTV6g` were created by hand and verified: `btrfs subvolume show` and `sourceSnapshot` both resolve them, and the golden image, bundles and handoff read through them.

**The naming being settled.** The operator wants the sub-volumes typed the way the [0pointer scheme](https://0pointer.net/blog/revisiting-how-we-put-together-linux-systems.html) types them, with two types of our own: `image:` for the OS image — the slot, today `root/<flavor>/<arch>/<date>` — and `machine:` for the local additions: one sub-volume holding `opt`, `srv`, `var/local` and `etc/opt` — named as it is mounted, not flattened — mounted into the boot at `/opt`, `/srv`, `/var/local` and `/etc/opt`, belonging to no particular `image:` generation and surviving every slot change. The read-only generations that replaced `replication/` take the same type with an `-ro` marker: the full sequence, the `retire` policy, the machine's seed-and-drift, and the single-user map are designed in [lineage0.glm54.md](/design/seedctl/lineage0.glm54.md). On homes, decided 2026-11-27: **homed with `--storage=subvolume`** — on this host's systemd 262 that is "a btrfs subvolume for each user, also located in /home/*.homedir… no encryption, but good quota support", with PAM activation at login and `homectl adopt` for subvolumes that already exist. LUKS is the *other* homed mode — a LUKS2 image file or block device, the strongest option, and by construction not a subvolume — so encryption stays a per-user choice. `/home` and homed's record store must themselves be persistent sub-volumes so slot changes touch neither. Precedent the operator named: Steam's narrow ext4 home with bind-mounted children is *not* the model; home and local additions stay split.

**The rulings of 2026-11-28.** The operator settled the revision's questions. `machine` and `home` take the same complete shape as `image` — `<type>/<flavor>/<arch>/<datestamp>[-<extra>]` — one uniform practice for every volume, not special rules per type; machine seed revisions are dated sub-volumes that rotate forward like image generations. Same-day builds get hour-and-minute versions, 24-hour, with the newest either carrying the bare name or a floating pointer to it. Rollback moves exactly one step; settled, not a question. `/usr/local` moves to the machine: the machine sub-volume is the compfuzor-installed tree entire — `usr/local`, `opt`, `srv`, `var/local`, `etc/opt` — mounted at all five points, and the image bakes nothing under a machine-mounted path; wrappers are kept only where a case genuinely needs one. Builds can be clean or start from the previous generation, at the user's choice, at any point. The `files/compress` rename the operator takes elsewhere. The implementation phase, after the mount-unit work lands, is assigned to `sol` at `#xhigh`.

**What "retained parent" means.** An install receives the builder's `g1-ro` onto the target as a read-only subvolume and keeps it there (`replication/g1-ro` on the stick; `sender/g1-ro` in the run). The next update is sent as `btrfs send -p <that parent> <the next snapshot>`, so the parent must exist, be read-only, and be byte-identical on both sides: it is the base the delta is computed against. It is retained because deleting it breaks the incremental chain, which is why the 2026-11-22 guidance told downstream receivers to keep their receives.

## The in-machine provisioning chain

The operator's review called this a huge loss, and it is: the clean seed carries the OS and the shared toolkit, and none of the workstation. The playbooks that build the rest — mise's own configuration and channels, zim, the shell and terminal configs, jj-waltz, atgc, hex, term-preserver, opencode, vit, umbriel with its portal and configuration, vicinae, the noctalia greeter, resolved-mdns, ssh-key — run neither at first boot nor at build time. They run through a third lane, `machine-install-provision` in `files/mkosi/machine-install.ts`: an operator-run step on the builder that executes each playbook inside the built tree with systemd-nspawn and then each deployment's `bin/install.sh`. The clean recipe never calls it. The sticks of 2026-11-12 and 2026-11-18 carried these things because their trees were provisioned through that lane.

The README that `mkosi.src.pb` embeds now lists every addition, what drives it, and what the clean seed carries today (`b245d9ba`). What that lane does not do, and any wiring must answer: its unit-file generation is bypassed, so no compfuzor-authored unit lands and vicinae's is installed but not enabled; its user wiring lands in `/root` and only through each `bin/install.sh`; its inputs are online and loosely pinned; and it bakes root's `authorized_keys` while the clean recipe locks root.

Decisions on 2026-11-27: the operator approved wrapping the existing lane as a named step between the tree and the `g1-ro` snapshot, with the installs actually running so units land and are enabled, and the Noctalia shell joins the additions. The desktop-user question went to a commissioned design wave, now landed ([`skel0.gpt62ast.md`](/design/seedctl/skel0.gpt62ast.md), `5878c8b3`): it generates the two designs asked for — installing a relocatable `/etc/skel`, and an ordered first-login script — and prefers a third, preparing the enrolled user's home after the installer commissions the account and before the greeter opens. Its prerequisites for any design: an enrolled account with a stated rollback policy for identity and credentials, and the build lane turned into an installation contract. The first decision it puts to the operator is persistence: a home outside the replaceable slot, and a policy that preserves current account identity, credentials and revocations across rollback. No regeneration until the operator chooses.

**Script order, named as a need on 2026-11-28.** The operator: "we have a bunch of random sh and py. we need to get our shit in order script wise." The count grounds it: outside the seedctl tool and the ansible machinery there are roughly **150 tracked shell scripts** — 17 under `files/kernel`, 10 under `files/mkosi`, 8 each under `files/opencode` and `files/hw-sama5d3`, 7 each in `tests/integration` and `files/k3s-server`, and a long tail of singles sitting directly in `files/` (`block-status.sh`, `build-deb-kernel.sh`, `extract-from-tar.sh`, `config-processor.sh`…) — plus ~40 Python scripts in `library/` and `tests/` plugin trees and a scatter in `files/config`, `files/donor-*`, `files/coredns-lan`. What has never existed is a convention: where a script lives, how it is named, what it may assume (`set -euo pipefail`? shebang? language choice between sh, py and ts), and which of the old one-offs are dead. That is a lane of its own, not part of this one, and it is recorded here so the offboarding carries it.

## The stick

**Result.** The 64G stick holds the generation built on 2026-11-26: Debian Forky at snapshot `20261126T000000Z`, kernel `7.3.5+deb14-amd64`, the toolkit on Node `26.13.1`. Its Btrfs default subvolume is the slot `root/desktop/amd64/20261126`, its loader pins `debian-7.3.5+deb14-amd64.conf`, and it keeps `replication/g1-ro` as the read-only parent for later updates. `status` reports the pair matching with no notes. The setuid bits and group ownership that the 2026-11-18 stick lost are intact. The 32 MiB companion was never touched. The stick has not been booted.

**How the image reached it.**

1. **Inputs and tree.** `prepare` checks the snapshot's signed indexes and three digest-checked archives, then renders the playbook into the run directory. The build runs mkosi on that render and produces the OS tree `mkosi-desktop-tree`, 7.0 GB, as a subvolume of the run directory.
2. **Two generations.** `seed-clean-install.sh` takes a read-only snapshot of the tree, `g1-ro`, and a second one, `g2-ro`, in which the Trixie kernel `6.12.117+deb13-amd64` is installed before it too is made read-only. `g2-ro` is the update candidate for later. The script also lifts each kernel's boot bundle: the type-1 entry, the kernel and its ordered initrds.
3. **The golden image.** A 32 GiB sparse file is partitioned by systemd-repart with the seed definitions, and seedctl provisions it as the first install of all: it receives `g1-ro` as `replication/g1-ro`, makes a writable slot from that receive, configures it, stages its boot files and selects it. The evidence step writes `handoff.json` only if every file from every package is as accessible as its archive. A reflinked copy is then booted under OVMF and compared with the pair recorded at install. That image is the gate and the reference; it is never booted itself.
4. **The stick's layout.** On the stick, `layout apply` made the BIOS-boot partition, the ESP, swap and an empty Btrfs root. It was done once over the old seed and again on a blank disk.
5. **The install, from the host.** With the stick's empty root and ESP mounted, `plan --save` recorded the target, the source, the slot and the boot bundle. `provision --until received` ran `btrfs send` on the host's `g1-ro` into the stick's root as a read-only `replication/g1-ro`: one stream of 7.17 GB. `--until ready` made the writable slot from that receive, wrote its `fstab` and armed first boot, and staged systemd-boot, the kernel and three initrds on the ESP. `--until selected` set the Btrfs default subvolume to the slot and wrote the loader pin.

No file was copied to the stick on its own. The operating system there is one received subvolume and a local snapshot of it, which is why modes, owners and flags arrive as the build made them.

**Still to do on the stick.** Boot it and run `seedctl status --live`; then, if wanted, an update to `g2-ro` and a rollback, an interrupted write followed by `recover`, and a replug into another port.
