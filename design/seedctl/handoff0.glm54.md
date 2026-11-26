---
type: ImplementationHandoff
title: Seedctl validation lane — handoff to a fresh session
description: Starting point for a new parent session to run the seedctl validation on the 64G USB seed - what is decided and committed, what must not be asked again, the facts that cost time to establish, and how to begin at step 0.
resource: /design/seedctl/handoff0.glm54.md
tags: [seedctl, handoff, validation, usb-seed, mkosi]
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.4', at: 2026-11-26}
verified: {by: 'model:zai-coding-plan/glm-5.4', at: 2026-11-26}
stale_after: 2026-11-29
sources:
  - resource: 'opencode://ses_de9002d93ffefmdhxT82C27yBj'
    title: The session that started from this note; added the pointer to the log and left the rest as the record of the starting state
  - resource: 'opencode://ses_dec2d2142ffeBOruLx3LTVF33X'
    title: The session that researched, planned and handed off; every measurement below was taken there unless a lane or a document is named
  - resource: /design/seedctl/validation0.glm54.md
    title: The plan this handoff starts from
  - resource: /design/seedctl/validation-log.md
    title: The lane log, opened 2026-11-25
  - resource: /files/seedctl/disk.ts
    title: The disk matcher that refuses the stick
  - resource: /doc/mkosi/toolkit.md
    title: The two-disk USB stick paragraph a fix must revise
  - resource: /tests/integration/seedctl-guest-proof.sh
    title: The committed harness that lacks 20 scratch-only lines
  - resource: /files/mkosi/seed-clean-build.sh
    title: The clean-build driver, its pins and its run-directory guard
  - resource: /design/disk-cleanup/usage0.glm54.md
    title: Why du sums mislead on this filesystem, with the measurements
---

# Starting point and budget

**When this note was written, no step of the validation had run.** The plan existed, the log was open, and the work item is `compfuzor-mkosi-seedctl-validate`. Steps 0 to 6 were all waiting.

**Read the [log](/design/seedctl/validation-log.md) for progress.** The statements in this note were true at 03:09 EST on 2026-11-26. They are kept as the record of that starting state and are not updated step by step.

This note moves the lane out of session `ses_dec2d2142ffeBOruLx3LTVF33X`, which ran long and now carries only the separate btrdu lane. Start in a fresh session with three documents: this note, the [plan](/design/seedctl/validation0.glm54.md) and the [log](/design/seedctl/validation-log.md). The plan holds the step table, the validation targets and the protocol. This note adds what the plan does not: what to re-check on arrival, what is off limits, the facts that were expensive to establish, and two mistakes to avoid.

Keep each delegate in its own fresh session with a short brief and a link to the plan. The design step of the btrdu lane reached 429,000 context tokens on one step. Budget about 250,000 per delegate step and hand off rather than push on.

# Check on arrival

The state below was true at 2026-11-26 03:09 EST. Other sessions are active in this working copy.

| Check | Expect |
| --- | --- |
| `lsblk -S` | the stick attached: `sda` 59.6G and `sdb` 32M, both `S-TalentST3U64SPS`, serial `P604230-SA12-120A07E` |
| `findmnt /dev/sda2 /dev/sda4` | nothing mounted (exit 1) |
| `sudo btrfs inspect-internal dump-super -f /dev/sda4` | `generation 78`, `log_root 0`: untouched and cleanly unmounted |
| `jj st` in the compfuzor checkout | only other sessions' changes; nothing under `design/seedctl`, `files/seedctl` or `tests/integration` |
| `df -h /` | 226G free at that moment. The clean recipe refuses to start under 80 GiB free on btrfs |
| `bd show compfuzor-mkosi-seedctl-validate` | open, child of `compfuzor-mkosi` |

If the stick is not attached, steps 0 to 3 still run. Step 5 needs it.

# Decisions already made

The operator chose these on 2026-11-25. Do not ask again.

1. **This is a validation, not a deploy.** The product is findings with evidence. The stick is expendable.
2. **Complete the disk identity.** Add the LUN instance to the durable selector. No force flag, and the uniqueness check stays.
3. **A mkosi `builds/` directory** becomes the scratch space for builds, with existing targets possibly reformulated as blessed names under it.
4. **Refresh every build input:** a new Debian snapshot, new third-party pins, a render at the revision under test.
5. **Cleanup:** the three 2026-11-22 clean-build images are already deleted. The VM proof scratch stays until a real deploy succeeds.
6. **Tracking** is the plan, the log and the bead. No other tickets exist for this lane.

# Hands off

- **The btrdu lane belongs to another session.** Do not edit or delete `/home/rektide/src/btrdu`, [design/disk-cleanup](/design/disk-cleanup/usage0.glm54.md) or `.test-agent/disk-usage/`.
- **Other sessions' working-copy changes are not yours.** On 2026-11-26 they were `.beads/interactions.jsonl`, a deleted `wisp.place-monorepo.src.pb` and an added `txcript.src.pb`.
- **Never write to `sdb`**, the 32 MiB companion, or to any disk except the reviewed target.

# Facts that cost time to establish

## The stick

One USB bridge with two LUNs and no WWN on either.

| | data disk | companion |
| --- | --- | --- |
| name on 2026-11-26 | `sda` | `sdb` |
| size | 63,989,685,760 bytes | 32 MiB |
| `lsblk` HCTL | `8:0:0:0` | `8:0:0:1` |
| udev `ID_USB_INSTANCE` | `0:0` | `0:1` |
| by-id link | `usb-S-Talent_ST3U64SPS_P604230-SA12-120A07E-0:0` | `usb-S-Talent_ST3U64SPS_P604230-SA12-120A07E-0:1` |
| contents | the seed | a DOS table with one vfat partition labelled `READ-ONLY` |

The shared alias `ata-S-TalentST3U64SPS_P604230-SA12-120A07E` resolves to the **companion**. Device letters can change between boots, so resolve by the by-id link every time.

What is on the data disk:

- Layout: 1 MiB BIOS boot, 640 MiB vfat `ESP`, 6 GiB swap, 53 GiB btrfs `root`. Filesystem UUID `4bef4744-126b-44b4-aabe-ba90d8217df0`; GPT disk UUID `b698cb89-64d2-440d-b882-e2a67cfb20be`.
- Three subvolumes: `replication/20261118` (ID 256, read-only receive), `root/superbfowle/amd64/20261118-active` (ID 258, the default), `snapshots/pre-sudo-repair-20261119` (ID 259).
- Only the legacy `.boot-pair.json` receipt. There is no `.seedctl/` anywhere: seedctl has never written to it.
- ESP: systemd-boot pinned to `debian-7.3.4+deb14-amd64.conf`, 320 MiB of 639 MiB used, plus a 250 MB 7.2.15 fallback UKI wired to a test-only serial entry.
- Last write 2026-11-18 23:50:03, by the pre-seedctl pipeline and a targeted sudo repair. Generation is `20261118`.

## Inspecting it safely

```sh
B=~/.cache/opencode/tmp/seedctl-inspect        # never /tmp: it is tmpfs and off-limits
mkdir -p "$B/root" "$B/esp"
sudo btrfs inspect-internal dump-super -f /dev/sda4 | rg '^(generation|log_root)'   # want log_root 0
sudo mount -o ro,nosuid,nodev,noexec,subvolid=5 /dev/disk/by-id/usb-S-Talent_ST3U64SPS_P604230-SA12-120A07E-0:0-part4 "$B/root"
sudo mount -o ro,nosuid,nodev,noexec          /dev/disk/by-id/usb-S-Talent_ST3U64SPS_P604230-SA12-120A07E-0:0-part2 "$B/esp"
mountpoint -q "$B/root" && echo mounted
while mountpoint -q "$B/root"; do sudo umount "$B/root"; done
```

Two mistakes were made here on 2026-11-25. Both were harmless, and both are easy to repeat.

- **`findmnt -S /dev/sda` prints nothing and exits 1 even when partitions are mounted.** That looked like a failed mount, the mount was repeated, and two mounts were stacked. Check with `mountpoint -q <path>` instead.
- **An `rm -rf` then ran against the live mountpoints.** The read-only mount refused every delete, and a full re-scan showed identical inodes and timestamps. Never clean a scratch directory until `mountpoint` says it is not mounted.

Also: this kernel rejects `nologreplay` under the new mount API (`Unknown parameter`). A plain read-only mount cannot write when `log_root` is 0, so check that instead.

## seedctl and the disk matcher

- **There is no installed seedctl.** `/usr/local/src/mkosi-git/bin/` was last rendered 2026-11-18 16:15, before seedctl entered the playbook. Run it as `node files/seedctl/cli.ts` from the checkout.
- **Why the stick is refused.** In [/files/seedctl/disk.ts](/files/seedctl/disk.ts), `sameHardware` (lines 33–36) treats two disks as one when their WWN or their serial and model match, and `bindDisk` (lines 83–117) then throws "weak or ambiguous hardware identity". `findDisk` (lines 125–131) requires exactly one match.
- **Every lane goes through it.** `layout.ts` lines 88, 104 and 126; `install-plan.ts` lines 48 and 111; `access.ts` line 46; `managed.ts` lines 34 and 57; `pair.ts` line 528; `prepared.ts` line 315; `update.ts` line 30. Only `target-status.ts` line 145 treats the handle as optional. So `layout plan` cannot start on this stick today.
- **Where the LUN is.** The `columns` constant at line 20 has no `HCTL`; lsblk's `HCTL` ends in the LUN, and udev's `ID_USB_INSTANCE` gives `0:0` or `0:1`.
- **The documented paragraph to revise:** [the toolkit guide](/doc/mkosi/toolkit.md), lines 145–155.
- **Tests** are `tests/integration/seedctl-*`: unit tests as `*.test.ts`, native harnesses as `.sh`, run on loop devices and scratch images.

## The build lines and the host

- **Two lines.** The host line is canonical in `/usr/local/src/mkosi-git/var/`: `output/` for trees, `replication/<name>/<date>` for retained read-only parents, `qemu/<run>` for VM receipts. The clean line renders a private copy of the playbook inside its run directory.
- **The clean recipe is pinned to scratch and to one day.** [/files/mkosi/seed-clean-build.sh](/files/mkosi/seed-clean-build.sh) line 8 exits 2 unless the run directory matches `*/.test-agent/seed-clean-build/run.*`. Lines 11–20 hold the pins; line 92 sets `MKOSI_DATE=20261122`. Step 2 widens the guard; step 3 replaces the pins.
- **It needs a private profile.** `prepare` renders with `ansible-playbook -i localhost, -c local mkosi.src.pb -e @<profile>`, using a mode-0600 file under `~/.ansible/private/`, symlinked into the clean checkout. The template is in [the clean-build guide](/doc/mkosi/seedctl-clean-build.md), lines 101–120. The root password is locked on purpose.
- **The documented reproduce commands live at lines 92–127 of the same guide.**

## Scratch: what is where, and how to measure it

| Directory under `.test-agent/` | `du` on 2026-11-25 | What it holds |
| --- | --- | --- |
| `seedctl-guest-proof` | 758G | raw VM proof disks, and the only copy of the 20-line harness extension |
| `seedctl-update` | 635G | fault-injection copies of two 32 GiB fixtures |
| `seed-clean-build` | 65G, now about 57G | the 2026-11-22 run; images deleted, `handoff.json` and all 40 evidence and log files kept |
| `seed-rehearse-overlay` | 33G | qcow2 overlays whose backing paths are `/proc/<pid>/fd/N` of dead processes |
| `seed-bridge-tool` | 3.3G | bridge tooling scratch |
| `seedctl-planning`, `seedctl-pair`, `seedctl-qualification` | 1–2G each | loop and OVMF qualification runs |
| `seedctl-vendor-helpers` | 0 | root-owned and empty |

**Do not trust `du` sums here.** `/` is btrfs with `compress=zstd:7`. `du` reports the uncompressed size and counts every reflink copy in full. All of `.test-agent` is 1.46 TiB by `du`, but `btrfs filesystem du -s` shows 18.3 GiB exclusive and 46.1 GiB shared, so deleting everything frees between 18 and 64 GiB. One fixture and two of its copies are 96 GiB to `du` and about 32 GiB on disk. The [btrdu design note](/design/disk-cleanup/usage0.glm54.md) has the full measurements.

Fourteen subvolumes sit inside `.test-agent`, and this filesystem needs root to delete a subvolume.

# Step 0 in detail: the rescue

An audit on 2026-11-25 hashed the committed tree and 2,258 scratch files. Its hash lists are in `~/.cache/opencode/tmp/audit-a/`, which may not survive. The classification is therefore recorded here.

| Scratch-only script | Verdict to confirm |
| --- | --- |
| `.test-agent/seedctl-guest-proof/cold-v2.NJWsWp.Zb9ZCY/desktop-proof.sh` | **Promote.** Identical to the committed harness for 162 lines, then 20 more: a stock-services read-out and a wrong-bridge probe. They go after line 162 of `tests/integration/seedctl-guest-proof.sh`. |
| `.test-agent/seedctl-pair/ovmf.oVJRfm/`: `run.sh`, `setup.sh`, `guest.sh`, `guest-B-*.sh`, `verdict.py` | The A/B pair-qualification harness. Its evolved descendants are committed as `seedctl-update-ovmf.sh`, `seedctl-update-guest.sh` and `seedctl-update-verdict.py`. Probably superseded; read before deciding. |
| Clean-build drivers: `clean…/{offline,downstream}.sh`, `cold-v2…/offline.sh`, `qualify-after-rehearsal.sh`, `refusals.sh`, `vendor-proof-v1/run.sh` | Loop and relay orchestration for that run family. `seedctl-guest-proof.py` covers the evidence modes, and the run is recorded in `seedctl-clean-qualification.gpt62sol.md`. Probably one-off. |
| `seedctl-io/{mutation-check,schema-corpus,schema-corpus-diff,union-dispatch-check}.ts`, `fixtures-gen.py` | Evidence tools whose outcome is committed as `seedctl-schema.test.ts`. One-off. |
| `seed-rehearse-overlay/check-trace.py` | Counterpart committed as `seedctl-rehearse-loop.sh`. |
| `primitives/native.*/{retain,managed,kill-at}.mjs`, `planning/access.*.mjs` | Stale copies; the committed tests regenerate them. |
| `seed-clean-build/…/host-repart/bin/repart.ts` | Differs from `files/repart/repart.ts` by a trailing newline. |

The step is done when each row has a final verdict in the log and the 20 lines are committed or explained. Nothing is deleted in step 0.

# Step 1 in detail: the identity

The shape the operator approved, as a starting point for the brief:

- Add `HCTL` to the `columns` constant and an `instance` field to the hardware `Medium`.
- `sameHardware` compares the instance when both sides have one. Two LUNs of one bridge then differ; two physically distinct sticks with one serial and one instance still collide, correctly.
- `findDisk` filters on it. Raise the plan schema so a plan saved without an instance is refused rather than guessed at.
- Refusal messages list the candidate by-id links.
- No new flag. The tool reads the LUN from the device the operator already named and records it.
- Cover, in tests: a unique serial, a shared serial with distinct instances, a shared serial with one instance, a WWN disk, and a plan saved without an instance.
- Confirm read-only on the real stick: `status --disk /dev/sda` and `discover` accept it.

# Protocol for delegates

The plan's section has the full list. The four that matter most:

- One step per return. The delegate comes back with commands, outputs and paths; the parent decides whether to continue.
- Every step gets a log entry, and only owned paths are committed, by explicit path.
- Anything that writes to the stick needs the operator's go for that step, relayed by the parent.
- Do not script against the request and envelope interface. The redesign is at slice 1 of 6.

# Session bookkeeping

- **Your own session id, for frontmatter `sources`.** Open `file:/home/rektide/.local/share/opencode/opencode-local.db?mode=ro` as a sqlite URI and read the `session_v2` row with your directory and creation time. New sessions are not in `storage/session/*/info.json`. Delegates get their id from the harness when dispatched; look it up by the title you gave them.
- **Times in records are UTC.** The opencode database, and agents that read it, report UTC. Convert before quoting.
- **Beads.** `bd create` refuses `--id` together with `--parent`. Create with `--id`, then add the edge: `bd dep add <child> <parent> --type parent-child`. `.beads` is gitignored, but `.beads/issues.jsonl` is tracked and changes by exactly one line per new issue.
- **Check documents before committing:** `cargo run --quiet --manifest-path ~/src/rekon/tool/rust/Cargo.toml -- check --okf <files>`.
- **No pushes.** Nothing in this lane has been authorized to leave the machine.

# Open questions

Raise these with the operator when the step they belong to begins.

- Step 2: does `builds/` sit at `/usr/local/src/mkosi-git/var/builds/`, beside `output/` and `replication/`? The handing-off session leaned that way, because the playbook already creates build state there. Which existing directories become blessed names?
- Step 3: does the image's guest toolkit carry the revision under test? That decides the render commit.
- Step 4 onward: how does the install lane get validated, given the host has not rendered `mkosi.src.pb` since seedctl existed?
- Step 5: which machine boots the stick, and who is at the keyboard.

# Sources

Everything measured here was measured by the handing-off session on 2026-11-25 and 2026-11-26. Four research lanes fed the plan and are listed in its frontmatter; their findings were re-checked where this note relies on them.
