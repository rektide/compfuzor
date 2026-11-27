---
type: Design
title: Seedctl lineage — a rotating image sequence, the machine's own seed, and the sub-volume map
description: Replaces the replication directory with a typed, forward-rotating sequence of read-only image generations and an explicit retire step; states what the machine sub-volume is seeded from, how it drifts, and which bring-forward moves exist; gives the complete sub-volume maps for a single-user machine and for the builder; lists the seedctl renames in commit order. A design with a migration plan; nothing here is implemented.
resource: /design/seedctl/lineage0.glm54.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.4', at: 2026-11-28}
sources:
  - resource: 'opencode://ses_ddfa1b011ffezhdngxGvH4zn9u'
    title: This wave — read the update, pair and replication lanes and their evidence, verified the stream and parent rules against the kernel and btrfs-progs sources, and wrote the sequence, machine-seed, map and migration designs
  - resource: /files/seedctl/update.ts
    title: Receive, prepare, select, rollback and the non-destructive keep set
  - resource: /files/seedctl/pair.ts
    title: Endpoint and journal schemas, endpoint inspection, the switch writer
  - resource: /files/seedctl/replicate.ts
    title: Receive planning, the received-UUID and transaction checks, the into directory rule
  - resource: /files/seedctl/slots.ts
    title: Slot naming, the install record path, the snapshot operation and its parent check
  - resource: /files/seedctl/provision.ts
    title: 'First install: the blank-target rule, the receive, the deliberate stops'
  - resource: /files/seedctl/install-plan.ts
    title: The saved first-install intent and its retained-path check
  - resource: /files/seedctl/plan-schema.ts
    title: Segment and relative-path schemas that bound every recorded name
  - resource: /files/seedctl/btrfs.ts
    title: Floating-name resolution and the native transfer with its stream identity
  - resource: /files/seedctl/boot.ts
    title: Boot closure compared between a slot and its read-only parent
  - resource: /files/seedctl/same-machine.ts
    title: The allowlist carried from an old slot to a new one
  - resource: /files/seedctl/seed-profile.ts
    title: The generated fstab and its exact verification
  - resource: /files/seedctl/discover.ts
    title: A running seed resolving its own read-only generation to install another disk
  - resource: /files/seedctl/target-status.ts
    title: Read-only v1 receipt verification and the volume listing
  - resource: /files/seedctl/cli.ts
    title: Command surface, help text and the seed-again hint
  - resource: /files/seedctl/access.ts
    title: The managed lane's private mounts
  - resource: /files/seedctl/identity.ts
    title: First-boot arming on one offline slot
  - resource: /files/mkosi/seed-clean-install.sh
    title: How a run makes its two read-only snapshots, bundles, receiver image and golden image
  - resource: /files/repart/repart.ts
    title: The sibling CLI's use of the shared slot path
  - resource: /design/seedctl/findings0.glm54.md
    title: The shape under var/builds, the settled image and machine types, what a retained parent is, the stick's state
  - resource: /design/seedctl/validation-log.md
    title: What the install left on the stick, the rename that failed, the stream sizes, the floating names
  - resource: /design/seedctl/skel1.gpt62ast.md
    title: Homes on Btrfs with homed; persistent home and record-store sub-volumes; the fstab sketch
  - resource: /design/seedctl/shape0.glm54.md
    title: What the tool makes impossible on purpose, among them deleting a retained generation
  - resource: /doc/mkosi/seedctl-clean-build.md
    title: Sibling generations of one tree, the handoff boundaries, the relay consequence of 2026-11-22
  - resource: /doc/mkosi/seedctl-update.md
    title: The update runbook, retention policy and the rule that the candidate's own toolkit runs the probe
  - resource: /doc/mkosi/toolkit.md
    title: The floating source name and the portable parent path on every machine
  - resource: /tests/integration/seedctl-clean-qualification.gpt62sol.md
    title: The refused direct delta and the relay that worked, with both transaction ids
  - resource: /design/mkosi-incremental/draft0.gpt61sol.md
    title: Only the immediate parent is required for the next delta; the whole chain was an operational policy
  - resource: 'https://0pointer.net/blog/revisiting-how-we-put-together-linux-systems.html'
    title: Typed sub-volume names, read-only vendor trees, the sub-volume list as legible state
  - resource: 'file:///home/rektide/archive/torvalds/linux/fs/btrfs/send.c'
    title: At v7.4-rc3-921-g4843f6873f7c — the stream header takes its name, uuid and transaction from the root item
  - resource: 'file:///home/rektide/archive/kdave/btrfs-progs/cmds/receive.c'
    title: At v7.1-42-g6797ce76 — the receiver records the stream identity and looks a parent up by uuid and transaction
  - resource: 'file:///home/rektide/archive/torvalds/linux/fs/btrfs/super.c'
    title: mount_subvol refuses a path that is not a sub-volume root
---

# Seedctl lineage: a rotating sequence, the machine's seed, and the map

A design, not a change. Every "is" below is read from the tree at `3bab5fc3`; every "would" is a
proposal. The mount-unit work in flight this week owns `files/seedctl/*`; I did not read it and
the migration below starts after it lands.

## The problem as the operator stated it

> replication/ still exists? where, for what? … this is like a sequence, that rotates forwards.
> at some point we delete replication, we go from g1-ro and then have g2-ro as the new snapshot
> to move forward then g3-ro so we can delete g1-ro too then. replication is too special a
> concept that doesn't feel like it really actually exist. i think we need to provision onto
> machine, as a seed, but then expect it to drift, but ideally we could also move those forward
> independently too.

Three things are being said.

1. `replication/` names a mechanism, not a thing. What a disk holds are images: read-only as
   shipped, writable once instantiated. The directory should not exist as a separate concept.
2. The read-only images are one forward-moving sequence. The newest is the base for the next
   delta; an older one stops mattering once the machine has moved two steps past it and should go.
3. The machine's own material is written once, as a seed, and then changes on its own. That change
   is normal. Advancing that material separately from the operating system is the wish.

## The ground as verified

### What `replication/` is today

It is the receive directory of both lanes that deliver an image, and nothing else.

- First install: the full receive goes `into: 'replication'`
  ([provision.ts](/files/seedctl/provision.ts), line 31); the blank-target rule tolerates that one
  directory (lines 35–46); the retained path is `replication/<source name>` (line 85); the
  deliberate stops expect the top level to list exactly `.seedctl` and `replication` (lines
  153–155).
- Update: `into: 'replication'` and `relative = 'replication/' + basename(received)`
  ([update.ts](/files/seedctl/update.ts), lines 51–61).
- Schemas: a provision-origin pair intent must have a parent path matching
  `/^replication\/[^/]+$/` ([pair.ts](/files/seedctl/pair.ts), line 270); a saved install intent
  must have `retained === replication/${source.name}`
  ([install-plan.ts](/files/seedctl/install-plan.ts), line 38); a v1 receipt is read the same way
  ([target-status.ts](/files/seedctl/target-status.ts), lines 68–70).
- On the builder the same word appears for the run's own receiver image and in the golden image's
  evidence ([seed-clean-install.sh](/files/mkosi/seed-clean-install.sh), lines 103 and 260–264).

The stick holds `replication/g1-ro` as sub-volume 256 beside the slot
`root/desktop/amd64/20261126` as 257 ([validation-log](/design/seedctl/validation-log.md), step 5).

### What consumes a read-only generation on a target

Four things, and a design that deletes one must satisfy all four.

| Consumer | Where | What it needs |
| --- | --- | --- |
| The next delta | `update.ts` line 50: `parent = prior?.path ?? selected.parentPath` | The generation exists, is read-only, and is byte-identical to the sender's parent |
| The slot's origin | [slots.ts](/files/seedctl/slots.ts) line 294: `child.parentUuid !== parent.uuid` | The slot is a snapshot *of that sub-volume* |
| The boot closure's reference | [boot.ts](/files/seedctl/boot.ts) lines 169–174; `pair.ts` lines 161–172 | The slot's kernel, initrds and loader bytes equal the read-only parent's manifest |
| A relay | [discover.ts](/files/seedctl/discover.ts) lines 52–84 | A running seed installs a blank disk from its own generation |

The third row decides the shape of deletion: **a journaled slot cannot outlive its read-only
parent**, because every endpoint inspection opens both. A generation is therefore never removed
alone; it goes with its slot and its boot entry, or not at all.

### What identifies an incremental parent

A pair: the received UUID and the send transaction.

- The sender writes the stream's name from the root back-reference — the real directory entry —
  and its UUID and transaction from the root item, and the parent's likewise
  ([send.c](file:///home/rektide/archive/torvalds/linux/fs/btrfs/send.c), lines 2474–2508).
- The receiver records the stream's UUID and transaction on the sub-volume it created, and finds an
  incremental parent by received UUID and transaction
  ([receive.c](file:///home/rektide/archive/kdave/btrfs-progs/cmds/receive.c), lines 92–121,
  228–241 and 305–315).
- seedctl checks the same two coordinates itself
  ([replicate.ts](/files/seedctl/replicate.ts), lines 83–101 and 116–125).

So the transaction a receiver holds for a generation is the one *its own sender* held. That is the
2026-11-22 guidance, observed: the builder's G1 carried transaction `1312960`; B's copy, relayed
through A, carried A's `15`; the builder's direct G1→G2 delta was refused before a byte moved
([the qualification](/tests/integration/seedctl-clean-qualification.gpt62sol.md), lines 78–97;
[the guide](/doc/mkosi/seedctl-clean-build.md), line 502).

### What exists on the builder

- Each run is one immutable directory. Its `senders` step snapshots the built tree twice:
  `g1-ro` read-only from the tree, `g2-ro` writable, one kernel installed, then made read-only
  (lines 188–207). Both have the same parent UUID (lines 217–218): **siblings of one tree**, not a
  parent and a child.
- The full G1 stream was 7,172,950,374 bytes and the sibling delta 120,208,346
  ([validation-log](/design/seedctl/validation-log.md), 2026-11-26 step 4). On the stick the full
  receive took 1 minute 43 seconds, about 70 MB per second (step 5).
- Two runs of one day exist, `run.kGy7hk` and `run.McTV6g`, and the recipe gives every run the
  same two snapshot names (lines 161–162).
- One directory per flavor holds the floating names as relative symlinks
  ([findings0](/design/seedctl/findings0.glm54.md), lines 92–100).
- A read-only sub-volume cannot be renamed — `mv` returned `Read-only file system` — but its
  parent directory and anything pointing at it can move
  ([validation-log](/design/seedctl/validation-log.md), 2026-11-26 step 4 and 2026-11-27).

### What nothing does today

No command deletes a sub-volume. The only removals in the tool are of its own pending and
temporary records. The keep set is "non-destructive; unlisted objects are never classified as
deletable" (`update.ts`, line 175); fallbacks accumulate to six and the seventh update is refused
(line 81). Earlier work already put the boundary in the right place: "All historical ancestors are
not technically required for the next `-p` receive. Current tooling deliberately retains the whole
chain as a stronger operational policy"
([the incremental draft](/design/mkosi-incremental/draft0.gpt61sol.md), lines 484–491).

## The sequence

### Naming

**Recommendation: the generations take the `image:` type, with the `-ro` marker.**

| Object | Name | State |
| --- | --- | --- |
| A generation, as the builder shipped it | `image:<flavor>:<arch>:<generation>-ro` — `image:desktop:amd64:g2-ro` | read-only, received |
| A slot, the machine's instance of one | `image:<flavor>:<arch>:<YYYYMMDD>[-<tag>]` — `image:desktop:amd64:20261126` | writable |

Why this and not the others:

- Against `parent:`. It names a relation that is true of one neighbour and from one point of view.
  The same sub-volume is parent to the next delta and origin to its own slot. It is "replication"
  again — a mechanism in the name.
- Against plain `g<N>-ro`. In a typed top level it would be the only object without a type.
- For one type in two states. The settled decision makes `image:` the slot
  ([findings0](/design/seedctl/findings0.glm54.md), line 102). The 0pointer scheme types the
  vendor tree and the instance apart because its instance has no `/usr` of its own; our slot is a
  whole copy of the generation, bound to it as a snapshot. One type, marked by state, says that.
- For `-ro`. It is already the builder's convention, and it is checked against the sub-volume's
  real property, never trusted.

The stream carries the real name, so the type travels with the image: a received generation is
typed wherever it lands. That is the legible state the 0pointer post wanted —
`btrfs subvolume list` becomes the machine's inventory.

Two costs. `btrfsSegment` admits no colon today
([btrfs.ts](/files/seedctl/btrfs.ts), line 11), and every recorded name is built from it
([plan-schema.ts](/files/seedctl/plan-schema.ts), lines 20–27). And a real name is fixed when the
snapshot is taken, so only new runs can produce typed names; the retained runs and the stick keep
theirs. The alternative spelling, typed directories — `image/desktop/amd64/g2-ro` — changes no
character and no builder name, at the price of putting the type in the path instead of in the
sub-volume. That choice is the operator's (question 3); the rest of this document is written in
the colon form and reads the same in either.

### How many, and when deletion happens

**At rest a target holds two generations: the one selected and the one selected before it. While
an update is in flight it holds three. Deletion is an explicit, journaled `retire`; the receive
never deletes, and neither does the select.**

The life of one generation, from first install:

| Stage | Generations | Slots | What references the oldest |
| --- | --- | --- | --- |
| Installed | g1 | g1 | slot's origin, send base, boot reference |
| g2 received | g1, g2 | g1 | slot's origin, boot reference |
| g2 selected | g1, g2 | g1, g2 | the rollback slot's origin |
| g3 selected | g1, g2, g3 | g1, g2, g3 | nothing that is still needed |
| retired | g2, g3 | g2, g3 | — |

- **Not at receive.** A receive is transport. Between its completion and the select, g1 is still
  the only proven rollback; deleting it there would spend the fallback to save space before the
  new image has been rehearsed.
- **Not at select either.** The selector writer is the one part of the tool whose refusal rules are
  backed by SIGKILL and OVMF evidence
  ([shape0](/design/seedctl/shape0.glm54.md), lines 153–159), and select's present guarantee is
  that it never removes a boot path. Deletion is irreversible and spans three kinds of object. A
  generation that has just been selected has been rehearsed on a cold copy, not booted on the
  machine.
- **`retire`, once the new generation has booted.** Depth is a declared number, default two, in
  the order of selection: selected, previous, then fallbacks. `--keep 3` keeps one more, for a
  generation that was rolled back from and is still wanted for looking at.
- **Quota is never a trigger.** Space is reported and does not decide. Nor is it much of a reward:
  a slot shares its extents with its generation, and two sibling generations share most of theirs,
  so retiring g1 frees little while g2 lives. The reasons to rotate are a bounded fallback set and
  a list a person can read.

What `retire` would do. It takes the same handles as the update lane and refuses while a switch
is pending, while another retire is open, while a ready candidate names the endpoint, or for the
tip. It removes two classes: an endpoint beyond the depth, and a generation that is neither the
tip nor any endpoint's parent — a receive that was never selected.

The order matters, because no order is clean. `inventory` refuses any entry the journal does not
name (`pair.ts`, lines 185–189), and `inspectEndpoint` refuses a journaled endpoint whose entry is
gone. So the retire is journaled, like a switch:

1. write a retiring intent under `.seedctl/pair/`, naming the endpoints and the position;
2. remove the ESP entry and every boot file no other endpoint's closure needs;
3. rewrite `current.json` without the endpoint;
4. delete the slot;
5. delete the generation;
6. clear the intent.

While the intent is open, a listed endpoint may be present or absent on either side, is not a
permitted fallback, and only `status` and a continued `retire` may run. The selected pair, its
selectors and its pin are never touched, so the disk boots throughout. A re-run continues from the
position; nothing else is retried.

One benefit worth stating: the ESP then holds at most three closures — selected, previous and the
candidate — where today it may hold eight endpoints besides the candidate (`pair.ts`, line 94).

### The first install, with exactly one generation

One generation is at once the slot's origin and the send base. There is no tip record; the first
`update receive` falls back to the selected endpoint's parent (`update.ts`, line 50), and the keep
set names it "the initial transport parent before first independent tip" (line 190). Nothing is
retire-able. Under the new names the top level after `--until received` lists `.seedctl`, the one
generation and the persistent sub-volumes, not `.seedctl` and `replication`.

### The builder

The builder keeps every run whole, and the flavor directory holds only names.

```text
var/builds/desktop/                 floating names and one record; no sub-volume lives here
  lineage.json                      the sequence, oldest first
  tip             -> g2-ro
  g1-ro           -> ../run.McTV6g/sender/g1-ro
  g2-ro           -> ../run.McTV6g/sender/g2-ro
  bundle-g1       -> ../run.McTV6g/bundle-g1
  bundle-g2       -> ../run.McTV6g/bundle-g2
  golden.raw      -> ../run.McTV6g/A.raw          optional
  handoff.json    -> ../run.McTV6g/handoff.json
var/builds/run.McTV6g/              immutable
  sender/g1-ro, sender/g2-ro        the generations themselves, today's real names
  bundle-g1/, bundle-g2/
  A.raw, handoff.json, evidence/
  receive.raw                       the run's own receiver image
```

- **How the names track the sequence.** `g<K>-ro` is one generation each; ordinals only grow and
  are never reused; `tip` points at the highest and is the send base; `handoff.json` and
  `golden.raw` follow the tip's run. Today's two fixed names are the first two entries of the
  general rule.
- **The record.** `lineage.json` lists, per ordinal, the run, the snapshot path, the stream UUID,
  the send transaction, and the parent ordinal or null.
- **Ordinals must be unique across runs.** Two runs already share the names `g1-ro` and `g2-ro`,
  and a target that starts a new chain while it still holds an older `g1-ro` would collide. A run
  claims its ordinals at `senders` time from the record, records them in its evidence, and uses
  them as the real snapshot names. A run that is never published leaves a gap; gaps are harmless.
- **A lineage is made of segments.** Two generations of one run share a tree and delta in 120 MB.
  Two runs build unrelated trees; send compares by inode and extent, so a delta between them has
  nothing to reuse and is close to a full stream — unmeasured here, but it follows from
  construction. A lineage entry that begins a run has `parent: null`: a **chain start**. A target
  crosses it with a full receive, never a delta.
- **Retention is the builder's to declare.** Nothing prunes a run automatically. A run is
  removable when none of its generations is the tip, a rollback's parent, or the base a
  downstream still needs.

### What breaks when the sequence is pruned under a downstream

Nothing is damaged; what breaks is the next delta.

1. **A downstream still at the pruned generation.** It holds g_k as its tip; the sender no longer
   has g_k and can only compute against a later one. The stream names a parent the receiver does
   not have, and seedctl refuses before sending. The downstream needs a full receive of a
   generation the sender still holds. The update lane cannot do that today: `receive` is
   incremental-only (`update.ts`, line 51, and `stream.parent!` at line 65), although the tip
   record can already express a receive with no parent (`used: null`, line 26). Until it can, such
   a machine is stuck on its generation.
2. **A relayed downstream.** Its g_k carries the relay's transaction, so only the relay, or a byte
   copy of it, can serve it g_k+1. The builder cannot stand in. If the relay rotates past g_k while
   the downstream is still there, the downstream is stranded as in the first case *and* the
   builder's copy is useless to it. A relay therefore keeps one generation beyond its own depth
   for each downstream it serves. The tool cannot see downstream machines; the operating rule is
   **update the downstream before the relay rotates**.
3. **The tip.** Prune it on a target and the next receive can only be full. `retire` never takes
   the tip.
4. **A generation alone.** Prune it while its slot is journaled and every endpoint inspection
   fails, so every update command refuses. This is why the unit of retirement is the endpoint.

## The machine's own seed

### What the seed is

`machine` is one writable sub-volume at the top level, named by its type alone, holding four
directories named as they are mounted: `opt/`, `srv/`, `var/local/`, `etc/opt/`. It belongs to no
image generation and survives every update, rollback and retire.

It is seeded **from the image generation being installed**: its own four directories, reflink-copied
out of the received read-only generation at install.

- Not an empty sub-volume. The approved seam runs the provisioning chain on the writable tree
  before the snapshot ([findings0](/design/seedctl/findings0.glm54.md), line 112), so the
  additions are in the image at `/opt`; an empty `machine` mounted over `/opt` would hide them.
- Not a seed generation of its own. The bytes are already on the target, inside the generation; a
  second lineage would be a second stream for content the first one carries. The image generation
  *is* the machine's seed generation.
- The journal records where the seed came from — the generation's path and stream UUID — as
  provenance only. Nothing compares `machine` to it afterwards.

### Drift is expected

After install `machine` changes: tools are added under `/opt`, `/srv` fills, `/etc/opt` gains
configuration. That is the machine's own state, and the tool leaves it alone.

- No stamping. No record of "what the seed should be" is kept beyond provenance.
- No re-sync. `update`, `rollback` and `retire` never write to `machine`. It is outside the
  same-machine allowlist, which carries a short list of files from the old slot into the new one
  ([same-machine.ts](/files/seedctl/same-machine.ts), line 13) and nothing else.
- A rehearsal copies the whole disk, so a candidate is rehearsed against the machine's real,
  drifted `/opt`. That is the right test, and the rehearsal's cold comparison should say so.

An honest limit: **the clean image has almost nothing to seed `machine` with today.** `/opt` holds
only the toolkit, and `/etc/opt` is empty ([findings0](/design/seedctl/findings0.glm54.md), lines
83–85). The seed becomes real when the provisioning chain is wired in, and only for what lies under
the four trees.

### The toolkit, under a mounted `/opt`

This follows from the settled shape and nobody has named it. `/usr/local/bin/seedctl` runs
`/opt/compfuzor-toolkit/seedctl/cli.ts` on a private Node
([shape0](/design/seedctl/shape0.glm54.md), line 233). If `/opt` is mounted from `machine`, the
slot's own copy is hidden at boot and the machine's copy runs — a copy that no image update ever
refreshes. The rule that the *candidate's own* toolkit runs the bridge probe
([the update guide](/doc/mkosi/seedctl-update.md), lines 155–161) could not hold.

The toolkit is operating-system software: the disk's own maintenance depends on it. It should be
image-owned and never shadowed. The clean way is to move its payload under `/usr` in the image,
with the `/usr/local/bin` wrappers pointing there, and leave `/opt` entirely to `machine`. The
other ways — a second bind stacked over the machine's mount, or one mount per entry under `/opt` —
depend on mount order or on a generated list of mounts. This is the operator's call (question 4).

### Moving the machine forward independently

| Move | Standing | Mechanism, or the missing piece |
| --- | --- | --- |
| Add-only bring-forward | Real; a small new step | The seed is already on the disk. For each entry under the four trees of a read-only generation — `opt/<name>`, `srv/<name>`, … — copy it in by reflink if `machine` lacks it; if `machine` has it, leave it and report it. No selector, slot, ESP or pair record changes. Missing: the `machine` record in the journal, the operation, and a receipt listing what was added and skipped |
| A machine revision without touching the slot | Partly real | As the bring-forward, from any generation on the disk, including a tip that was received but not selected. It cannot deliver anything outside the four trees: units, users, `/usr/local` and the rest of `/etc` are image-only and arrive with a slot change |
| A machine delta sent like an image delta | Transport real, apply aspirational | `seedctl replicate` already delivers any read-only snapshot into any safe directory, so a machine-seed lineage could be received. `btrfs receive` only ever builds a new read-only sub-volume; nothing applies a stream onto a sub-volume that has diverged. Applying to a drifted `machine` would mean replacing it, losing the drift, or a merge tool that does not exist |
| The additions advancing on their own, apart from the image | Aspiration | Needs the additions buildable and shippable apart from the image and relocatable into a live machine — the hard part [skel1](/design/seedctl/skel1.gpt62ast.md) names at lines 145–149 |

## The complete maps

### A single-user machine

One user, `ada`. Flavor `desktop`, architecture `amd64`. Paths are from the Btrfs top level.

| Name | What it is | Read-only | Mounted at | Lives |
| --- | --- | --- | --- | --- |
| `image:desktop:amd64:g<N>-ro` | a generation as the builder shipped it | yes | nowhere | until retired |
| `image:desktop:amd64:<date>[-<tag>]` | a slot, the machine's instance of one | no | `/`, as the Btrfs default sub-volume | until retired |
| `machine` | `opt/`, `srv/`, `var/local/`, `etc/opt/` | no | `/opt`, `/srv`, `/var/local`, `/etc/opt` | always |
| `home` | the backing volume for homes | no | `/home` | always |
| `homed` | homed's record store | no | `/var/lib/systemd/home` | always |
| `home/ada.homedir` | one user's home, made and activated by homed | no | `/home/ada`, while logged in | always |
| `.seedctl/` | the journal — an ordinary directory, not a sub-volume | — | nowhere | always |

How the persistent ones are mounted. `home` and `homed` are each mounted whole, as
[skel1](/design/seedctl/skel1.gpt62ast.md) sketches at lines 88–91. `machine` cannot be: its four
directories are not sub-volume roots, and Btrfs refuses `subvol=` for anything else
([super.c](file:///home/rektide/archive/torvalds/linux/fs/btrfs/super.c), `mount_subvol`). It is
mounted once where the mount profile stages it, and its four directories are bound into place. The
mount units themselves belong to the work in flight.

| Stage | Generations | Slots | Selected | ESP | Journal |
| --- | --- | --- | --- | --- | --- |
| **After install** | `g1-ro` | `20261126` | it | one entry, pinned | first pair; no tip |
| **After first boot** | `g1-ro` | `20261126`, now drifted | it | unchanged | unchanged |
| **After one update** | `g1-ro`, `g2-ro` | `20261126`, `20261128-update` | the new slot | two entries, both published, pinned to the new | selected and previous; tip at `g2-ro` |
| **After one rollback** | unchanged | unchanged | `20261126` | unchanged; pin back to the old entry | selected is the old slot; both endpoints kept; tip still `g2-ro` |
| **After the next update and one retire** | `g2-ro`, `g3-ro` | `20261128-update`, `20261130` | `20261130` | two entries | selected and previous |

At every stage: `machine`, `home`, `homed` and the user's home are present and untouched. The
per-user home appears when the account does — at install, if the installer enrolls it, otherwise at
`homectl create`.

What each stage adds that is not a sub-volume:

- **ESP.** Per slot: its entry, its kernel and initrds. The new slot must also carry the old
  kernel's bytes on its root, which is the bridge.
- **First boot.** The slot gains a machine ID and host keys
  ([identity.ts](/files/seedctl/identity.ts)); `homed` gains its signing pair and the user's
  record; these are files.
- **The update.** `.seedctl/transport/tip.json` and `.seedctl/update/<id>/`.

What persists and what does not:

- **Always:** `machine`, `home`, `homed`, the homes, the journal.
- **Across one update, by copying:** the allowlisted identity files, from the selected slot into
  the new one (`update.ts`, line 98). A rollback requires both slots still to agree on them.
- **Never:** everything else in a slot's `/etc` and `/var`. A package installed into a slot, a
  journal, a container's data — the next update does not carry them and the retire deletes them.
  This is the existing contract ("OS slots, not a backup or migration of `/home` or `/var`"),
  and rotation makes it bite sooner.

### The builder

Under `/usr/local/src/mkosi-git/var/builds/`, as in [the builder](#the-builder) above:

- `desktop/` — symlinks and `lineage.json`. `tip`, one `g<K>-ro` and one `bundle-g<K>` per
  generation, `handoff.json`, and `golden.raw` when the image step ran.
- `run.<id>/` — immutable. The read-only generations under `sender/` (today `g1-ro`, `g2-ro`; new
  runs the typed name), the bundles, `A.raw`, the evidence, and `receive.raw`, a sparse file that
  holds a filesystem with the run's own copy of both generations.

A golden image is a first install like any other, so after the change it holds the typed names.

### Things the lanes require that had no name

- **A home for the install record.** It is a hidden file beside the slot
  ([slots.ts](/files/seedctl/slots.ts), line 38). With flat names there is no "beside"; it moves
  under `.seedctl/`. `repart` writes the same record through its copies of the slot library.
- **The chain-start receive.** A full receive onto a disk that is not blank.
- **The retiring intent.** A new closed record in `.seedctl/pair/`.
- **The `machine` record.** Identity and seed provenance, read at every stop and every switch.
- **Three more expected sub-volumes.** The first-install stop checks the exact list of sub-volume
  ids ([provision.ts](/files/seedctl/provision.ts), lines 158–161), the blank-target rule lists the
  top level, and the rehearsal's cold comparison names its objects
  ([bridge-rehearse.ts](/files/seedctl/bridge-rehearse.ts), lines 106–126). All three must learn
  `machine`, `home` and `homed`.
- **One mount profile on both sides of a rollback.** `prepare` verifies the *old* slot's fstab
  against the *current* policy text (`update.ts`, line 90). If the mount profile ever changes
  between generations, an older slot stops verifying and no update can be prepared. The profile
  must be identical across the generations a disk may roll back between, or be carried to the old
  slot the way the allowlisted files are.
- **Not sub-volumes, but on the disk:** a LUKS home image for a user who chose encryption, a file
  inside `home`; and quota groups, if homes are to be bounded.

## The migration

Nothing here touches the tool this week. The order is chosen so that each commit leaves every
existing disk readable, and so the names are written only after they are read.

**Step 0.** The mount-unit work lands — mount units, homed configuration, and the var-in-place
documents. Everything below re-reads the mount profile it leaves.

| # | Commit | What changes |
| --- | --- | --- |
| 1 | Read both, write old | A typed-name module. Every reader accepts `image:…` and the legacy `replication/<x>` and `root/<f>/<a>/<n>`: the pair intent and endpoint schemas (`pair.ts` lines 46, 57, 162–164, 270–276), the install intent (`install-plan.ts` lines 37–40), the v1 receipt (`target-status.ts` 68–70), the live binding (`discover.ts` 77–79), `schemePath` and the record path (`slots.ts` 34–38). No written name changes; the existing schema tests pass unchanged |
| 2 | `retire` | The intent record, the writer with its six positions, `status` reporting what is retire-able and why, the depth flag replacing the six-fallback ceiling. Its fault cases join the pair-fault harness, since an interrupted deletion is the case that must not lose the fallback |
| 3 | Generations | `provision` and `update receive` write typed generation names at the top level; `replicate` gains a receive into the top level (its `into` rule, lines 41–49, forbids that today); the blank-target rule and both stops list the new top level; `receive --full` writes a chain start. The record kinds `replication-plan` and `replication-receipt` keep their names: they are in saved evidence, and a kind is not a path |
| 4 | Slots | `schemePath` emits the typed slot name; the install record moves under `.seedctl/`; endpoint parsing stops splitting on `/`. With it, `repart` (`repart.ts` line 1086) and the copies under `etc/slot-lib` |
| 5 | The machine | The `machine` record; the seed copy at install, in the same step that creates `home` and `homed`; `machine update`. It needs question 5 answered |
| 6 | The builder | Typed real names at `senders`, ordinals claimed from `lineage.json`, `tip`, and the publication of the floating names after the gate — the bead `compfuzor-mkosi-seedctl-adopt-parents`. The `--into replication` calls at lines 261–263 change with step 3 |
| 7 | Guides and harness prose | By their owners: the toolkit guide (lines 238, 245–248), the clean-build guide (254, 365, 377–382), the update guide's retention section, and `skel1`'s example view |

Harnesses and tests that name the old paths by hand: `seedctl-update-ovmf.sh` (111–139),
`seedctl-native.sh` (231–232, 561–565, 614), `seedctl-bridge-rehearse.test.ts` (16–17),
`seedctl-provision.test.ts` (34) and `seedctl-schema.test.ts` (60, 98–99, 136, 171, 183, 189).
The `replication/fixture` of `seedctl-native.sh` line 695 is the old `target-sync` line and stays.

What is never done: removing the legacy readers. The stick, the golden images and every journal
already written name `replication/g1-ro` and `root/desktop/amd64/20261126`, and a read-only
sub-volume cannot be renamed. An existing disk converges by rotating: its first receive under the
new names lands beside the old object, and its first retire removes the old one.

## Open questions only the operator can answer

1. **Rotate when?** An explicit `retire` once the new generation has booted, as recommended, or
   automatic rotation inside `select`?
2. **How deep, and what about a rejected generation?** Two, as recommended? When a generation has
   been rolled back from, does the next select retire it, or is it kept for looking at?
3. **The on-disk spelling.** Colon-typed flat names, or typed directories?
4. **Where does the toolkit live** once `/opt` is `machine`'s? Under `/usr` in the image, as
   recommended — or a stacked bind, or one mount per entry?
5. **Whose territory is `/opt`?** If the additions are copied into the seed at install they drift
   with the machine and an image update no longer refreshes them. If they are the image's, they are
   replaced at every generation and `machine` seeds from next to nothing. Which is wanted?
6. **What does a builder or a relay owe a downstream?** Is "update the downstream before the relay
   rotates" the rule, and how many generations must the builder still serve a delta from?
7. **Existing disks.** They keep their legacy names until they rotate. Is a one-time adoption
   acceptable that makes a read-only generation writable to rename it? I recommend no: it changes
   the object the chain is built on.
