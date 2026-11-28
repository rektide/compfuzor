---
type: Design
title: Seedctl lineage — a rotating image sequence, the machine's own seed, and the sub-volume map
description: Replaces the replication directory with typed directories and a version-named sequence of read-only image generations that retire explicitly at depth three; makes the machine's seed an install of the compfuzor toolkit into machine/opt; derives the boot payload from the generation instead of a separate bundle; maps every sub-volume of a single-user machine and of the builder; and lists the clean-break renames in commit order. A design with a migration plan; nothing here is implemented.
resource: /design/seedctl/lineage0.glm54.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.4', at: 2026-11-28}
sources:
  - resource: 'opencode://ses_ddfa1b011ffezhdngxGvH4zn9u'
    title: This wave, two passes — read the update, pair and replication lanes and their evidence, verified the stream and parent rules against the kernel and btrfs-progs sources, and wrote the sequence, machine-seed, map and migration designs; revised to typed directories, versions, a clean break, an installed seed and no builder state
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
  - resource: /files/seedctl/boot.ts
    title: What a boot payload is checked against — the generation's kernel, modules and loader
  - resource: /files/seedctl/btrfs.ts
    title: The native transfer and the stream identity it reads back
  - resource: /files/seedctl/same-machine.ts
    title: The short list of files carried from an old slot into a new one
  - resource: /files/seedctl/discover.ts
    title: A running seed resolving its own read-only generation to install another disk
  - resource: /files/seedctl/target-status.ts
    title: Read-only v1 receipt verification
  - resource: /files/seedctl/cli.ts
    title: Command surface, help text and the seed-again hint
  - resource: /files/seedctl/identity.ts
    title: First-boot arming on one offline slot
  - resource: /files/seedctl/bridge-rehearse.ts
    title: The rehearsal's cold comparison and the objects it names
  - resource: /files/mkosi/seed-clean-install.sh
    title: How a run makes its two read-only snapshots, the boot bundles, the receiver image and the golden image
  - resource: /files/mkosi/toolkit.postinst.sh
    title: The postinst that installs mise and Node inside a build
  - resource: /mkosi.src.pb
    title: The toolkit extra tree, its wrappers and the postinst the playbook renders
  - resource: /files/compress/fstab-options.ts
    title: One of the fstab-option tools, shipped today as opt/compress-tools
  - resource: /AGENTS.md
    title: How a compfuzor playbook chooses the directory it renders into
  - resource: /files/repart/repart.ts
    title: The sibling CLI's use of the shared slot path
  - resource: /design/seedctl/findings0.glm54.md
    title: The shape under var/builds, the settled image and machine types, what is under /opt in the clean image
  - resource: /design/seedctl/validation-log.md
    title: What the install left on the stick, the rename that failed, the stream sizes, the floating names
  - resource: /design/seedctl/skel1.gpt62ast.md
    title: Homes on Btrfs with homed; persistent home and record-store sub-volumes
  - resource: /design/seedctl/shape0.glm54.md
    title: What the tool makes impossible on purpose, how the toolkit runs, that it has no version
  - resource: /doc/mkosi/seedctl-clean-build.md
    title: Sibling snapshots of one tree, the bundles, the handoff boundaries, the relay consequence of 2026-11-22
  - resource: /doc/mkosi/seedctl-update.md
    title: The update runbook, retention policy and the rule that the candidate's own toolkit runs the probe
  - resource: /tests/integration/seedctl-clean-qualification.gpt62sol.md
    title: The refused direct delta and the relay that worked, with both transaction ids
  - resource: /design/mkosi-incremental/draft0.gpt61sol.md
    title: Only the immediate parent is required for the next delta; unrelated trees give a near-full stream
  - resource: 'https://0pointer.net/blog/revisiting-how-we-put-together-linux-systems.html'
    title: Typed sub-volume names, read-only vendor trees, the sub-volume list as legible state
  - resource: 'file:///home/rektide/archive/torvalds/linux/fs/btrfs/send.c'
    title: 'At v7.4-rc3-921-g4843f6873f7c — the stream header takes its name, uuid and transaction from the root item'
  - resource: 'file:///home/rektide/archive/kdave/btrfs-progs/cmds/receive.c'
    title: 'At v7.1-42-g6797ce76 — the receiver records the stream identity and looks a parent up by uuid and transaction'
  - resource: 'file:///home/rektide/archive/torvalds/linux/fs/btrfs/super.c'
    title: mount_subvol refuses a path that is not a sub-volume root
---

# Seedctl lineage: a rotating sequence, the machine's seed, and the map

A design, not a change. What is described as fact was read in this tree at `3bab5fc3`. The
mount-unit work in flight owns `files/seedctl/*`, `files/compress/*` and `mkosi.src.pb`; I did not
read it, and the migration at the end starts after it lands.

This is the second pass. The first used colon-typed names, numbered its generations `g1`, `g2`,
kept the old names readable, and proposed several small records on the builder. The operator
rejected each of those, and this version follows their direction: typed directories, versions
instead of numbers, no old names anywhere, three generations kept, the toolkit installed into the
machine, and no state on the builder beyond what the names already say.

## The words

- **Build.** One run of the image recipe. It produces an operating-system tree.
- **Generation.** The read-only copy of a build as it left the builder. It is sent to machines and
  is never written to.
- **Slot.** A machine's writable copy of one generation. A slot is what boots as `/`.
- **ESP.** The small FAT partition a UEFI firmware reads. It holds the boot loader, one boot entry
  per slot, and each entry's kernel and initrds.
- **Boot entry.** One small text file on the ESP that names a kernel and its initrds.
- **Full receive** and **delta.** Two ways to move a generation to a machine. A full receive
  copies everything. A delta copies only what differs from a generation the machine already has.
- **Retire.** Deleting a generation together with its slot and its boot entry.
- **Machine.** The parts of this computer that belong to it and outlive every slot: what it has
  under `/opt`, `/srv`, `/var/local` and `/etc/opt`, its users' homes, and homed's records.
- **Seed install.** Installing into the machine's `/opt` from a compfuzor checkout.

## The problem as the operator stated it

> replication/ still exists? where, for what? … this is like a sequence, that rotates forwards.
> at some point we delete replication, we go from g1-ro and then have g2-ro as the new snapshot
> to move forward then g3-ro so we can delete g1-ro too then. replication is too special a
> concept that doesn't feel like it really actually exist. i think we need to provision onto
> machine, as a seed, but then expect it to drift, but then ideally we could also move those
> forward independently too.

`replication/` names a way of moving bytes. It is not a thing a disk holds. What a disk holds are
generations and slots, and they should be named for what they are and listed together.

## What is true today

### The replication directory

Both lanes that deliver an image receive it into `replication/`: the first install
([provision.ts](/files/seedctl/provision.ts), lines 31, 35–46 and 85) and the update
([update.ts](/files/seedctl/update.ts), lines 51–61). Three schemas insist on that path: the pair
intent ([pair.ts](/files/seedctl/pair.ts), line 270), the saved install intent
([install-plan.ts](/files/seedctl/install-plan.ts), line 38) and the v1 receipt
([target-status.ts](/files/seedctl/target-status.ts), lines 68–70).

### Four things use a generation, and one decides how it may be deleted

| Who | Where | What it needs from the generation |
| --- | --- | --- |
| The next delta | `update.ts` line 50 | It is still there and unchanged |
| The slot | [slots.ts](/files/seedctl/slots.ts) line 294 | The slot is a snapshot of it |
| The boot check | [boot.ts](/files/seedctl/boot.ts) lines 169–174; `pair.ts` 161–172 | The slot's boot files still equal the generation's |
| A running seed installing another disk | [discover.ts](/files/seedctl/discover.ts) lines 52–84 | It is on this disk |

The third row matters most. Every check of a slot opens its generation too. So **a slot cannot
outlive its generation**: they are deleted together, with the slot's boot entry, or not at all.

### How btrfs knows which generation a delta is against

By two things together: the generation's UUID and a transaction number.

- The sender writes both into the stream, for the generation and for the generation it is compared
  with ([send.c](file:///home/rektide/archive/torvalds/linux/fs/btrfs/send.c), lines 2474–2508).
- The receiver records them on what it created, and will only accept a delta whose parent matches
  both ([receive.c](file:///home/rektide/archive/kdave/btrfs-progs/cmds/receive.c), lines 92–121,
  228–241 and 305–315). seedctl checks the same two itself
  ([replicate.ts](/files/seedctl/replicate.ts), lines 83–101 and 116–125).

The transaction number a machine holds for a generation is the one *its own sender* held. This is
the 2026-11-22 guidance, observed: the builder's generation carried transaction `1312960`; a copy
of it relayed through a running seed carried that seed's `15`; the builder's own delta was refused
([the qualification](/tests/integration/seedctl-clean-qualification.gpt62sol.md), lines 78–97).

### The builder

- Each run is one directory that is never changed afterwards. Its `senders` step takes two
  snapshots of the tree it built: `g1-ro`, read-only, and a writable one that gets a second kernel
  installed and is then made read-only as `g2-ro`
  ([seed-clean-install.sh](/files/mkosi/seed-clean-install.sh), lines 188–207). Both are snapshots
  of the same tree.
- The full send of the first was 7,172,950,374 bytes. The delta from it to the second was
  120,208,346 ([validation-log](/design/seedctl/validation-log.md), 2026-11-26, step 4). On the
  USB stick the full receive took 1 minute 43 seconds (step 5).
- Two runs were made on 2026-11-26, and the recipe gives every run the same two snapshot names
  (lines 161–162).
- A read-only sub-volume cannot be renamed: `mv` answered `Read-only file system`
  ([validation-log](/design/seedctl/validation-log.md), 2026-11-26, step 4). A writable one can.
- One directory per flavor holds relative symlinks to the current run
  ([findings0](/design/seedctl/findings0.glm54.md), lines 92–100).

### Nothing deletes

No command deletes a sub-volume. Slots pile up as "fallbacks" to six, and the seventh update is
refused (`update.ts`, lines 81 and 175).

### The toolkit

- A compfuzor render writes the toolkit into the build's extra tree
  ([mkosi.src.pb](/mkosi.src.pb), lines 132–141 and 242–308): `/opt/compfuzor-toolkit` (the
  `seedctl/` sources), `/opt/repart-main` (`repart.ts`, its copies of five seedctl modules and its
  partition definitions), `/opt/compress-tools/bin` (the fstab-option tools), and thin wrappers in
  `/usr/local/bin` that call them. The `seedctl` wrapper is one line: run
  `/opt/compfuzor-toolkit/bin/node` on `/opt/compfuzor-toolkit/seedctl/cli.ts` (line 250).
- A postinst then installs mise and a verified Node into `/opt/compfuzor-toolkit/` *inside the
  build* ([toolkit.postinst.sh](/files/mkosi/toolkit.postinst.sh), lines 12–28).
- The toolkit has no version. Qualification reports name it by commit
  ([shape0](/design/seedctl/shape0.glm54.md), lines 243–246).

### The boot payload

Beside each snapshot the run makes a directory, the bundle, holding what the ESP needs: the boot
entry, the kernel, and the initrds in order
([seed-clean-install.sh](/files/mkosi/seed-clean-install.sh), lines 160–206). seedctl takes the
kernel and the loader from the generation, not from the bundle, and checks that the bundle's kernel
equals the generation's. It takes the initrds from the bundle and checks them against nothing
([boot.ts](/files/seedctl/boot.ts), lines 118–168).

For a build that mkosi made, those initrds are copies of files already in the generation's own
`/boot`. For the second-kernel snapshot they are not: one of them, the kernel's module overlay, is
built by the recipe after the kernel is installed, because the kernel was installed with initrd
generation switched off (lines 190–206).

## The design

### Names

Everything a disk holds sits at the top of its Btrfs filesystem, in a directory named by its type.

| Path | What it is | Writable | Mounted at |
| --- | --- | --- | --- |
| `image/<flavor>/<arch>/<version>-ro` | a generation | no | nowhere |
| `image/<flavor>/<arch>/<version>` | the slot for that generation | yes | `/` |
| `machine` | this computer's own additions | yes | `/opt`, `/srv`, `/var/local`, `/etc/opt` |
| `home` | the volume that holds the users' homes | yes | `/home` |
| `homed` | homed's records | yes | `/var/lib/systemd/home` |
| `home/<login>.homedir` | one user's home, made by homed | yes | `/home/<login>` while logged in |
| `.seedctl/` | the journal: an ordinary directory, not a sub-volume | — | nowhere |

This is the 0pointer scheme's shape, `usr:<vendor>:<arch>:<version>`, with `/` where it writes
`:`, and with two types of our own, as the operator settled
([findings0](/design/seedctl/findings0.glm54.md), line 102): `image` and `machine`.

**A generation is named by its version.** A version is a short name made of letters, digits, dots,
dashes and underscores. By default it is the build date, because the recipe already resolves one
for every run: `date=20261127` in the run's `inputs/resolved.txt`
([the guide](/doc/mkosi/seedctl-clean-build.md), lines 76–80). A flavor with real releases can use
a release number instead. There are no `g1`, `g2`: a number that only counts would say nothing,
and something would have to keep count.

**A generation and its slot sit side by side.** `image/desktop/amd64/20261126-ro` is the
generation; `image/desktop/amd64/20261126` is this machine's writable copy of it. Listing that one
directory shows the whole sequence in order:

```text
image/desktop/amd64/
  20261124        20261124-ro
  20261125        20261125-ro
  20261126        20261126-ro
```

**Two builds on one date.** The date is a name, not a counter. Two builds on one date therefore
have the same version, and nothing pretends otherwise. A disk can hold only one of them: a second
receive of `20261126-ro` is refused because the name is taken
([replicate.ts](/files/seedctl/replicate.ts), line 110). If two images from one day must be
different images, they need different versions, and that is chosen when they are built.

### Deltas and full receives, in plain words

A generation moves to a machine as a stream of files. The stream can carry the whole generation, or
only what is different from a generation the machine already has.

Whether "only what is different" is small depends on one thing: whether the two generations share
their files on the builder's disk.

- **Two snapshots of one build share their files.** Both were made from the same tree. Every file
  the second did not touch is the very same bytes on disk for both. `btrfs send` can see that and
  leaves those files out. That is why the recipe's two snapshots are 120 MB apart when the whole
  generation is 7.17 GB.
- **Two builds do not share files, however alike they are.** Each build wrote its own copy of
  everything. To `btrfs send`, a file in one build and an identical file in the other are two
  files. There is nothing to leave out, so the "delta" is nearly a full copy. This follows from how
  send matches files, by their inode numbers and disk extents; nobody has measured a delta between
  two builds here, and the first-party reading agrees
  ([the incremental draft](/design/mkosi-incremental/draft0.gpt61sol.md), lines 484–487).

A machine can take a delta only from the sender that gave it the generation the delta is against
(see the transaction number above). And a delta names one parent. Nothing older is needed: the
generation before is enough.

### A week on one machine

- **Monday.** The machine is laid out and installed from Monday's build. It holds one generation
  and one slot.
- **Tuesday.** A new build. Today's recipe builds each day's tree from nothing, so Tuesday's
  generation arrives as a full receive: about 7 GB, 1 minute 43 seconds on the USB stick, less on
  an internal disk. A new slot is made from it and configured. The machine is rebooted once under
  a simulator with the old kernel and the new slot, to prove the new slot boots. Then it is
  selected. Two generations, two slots.
- **Wednesday.** The same again. Three of each. This is the resting depth; nothing is deleted.
- **Thursday.** A fourth generation arrives. Until the operator retires Monday's, the machine holds
  four of each.
- **Friday.** After Thursday's slot has booted on the real machine, the operator retires. Monday's
  slot, Monday's generation and Monday's boot entry are deleted. Three of each again.

Two facts about that week:

- The full receive every day is the recipe's choice, not btrfs'. If a day's tree were built by
  copying the day before's generation and changing it, each day's update would be a delta. That is
  a builder change and is not designed here (question 6).
- An update is refused unless the new generation still carries the previous kernel's image and
  modules, because the new slot must boot once on the old kernel (`update.ts`, line 88). If Debian
  ships a new kernel mid-week, Thursday's build must include Wednesday's kernel too.

### How many are kept, and retire

**Three generations at rest; four while an update is on its way.**

Retirement is an explicit command. Nothing is deleted when a generation is received, and nothing
when it is selected. The operator runs `retire` after the new slot has booted on the real machine:
the rehearsal is done on a copy, and a rollback that was deleted to save space is not a rollback.

`retire` takes the same handles as the update commands. It refuses while a switch is pending,
while another retire is open, while a prepared candidate still names the slot, and for the newest
generation. It removes two kinds of thing: a slot that is fourth or older in order of selection,
and a generation that was received but never selected. It keeps the newest three in order of
selection: the one selected, the one before it, and the one before that. `rollback` moves back one
step; the third keeps its boot entry on the ESP.

Because a slot and its generation must go together, retire deletes three things for a slot, in an
order it journals first:

1. it writes down what it is about to remove, under `.seedctl/pair/`;
2. it removes the slot's boot entry from the ESP, and any boot file no other slot needs;
3. it rewrites the pair record without the slot;
4. it deletes the slot;
5. it deletes the generation;
6. it removes what it wrote in step 1.

The journal is needed because the ESP and the Btrfs volume cannot be changed together. While a
retire is open, a slot being removed may be present or absent on either side and is not a fallback.
The selected slot, its entry and its pin are never touched, so the machine boots throughout. A
`retire` that is interrupted is continued by running it again.

Space is reported and never decides. Retiring an old generation frees little: its slot shares the
generation's files, and a delta generation shares most of its parent's.

The operator has mentioned a "seedctl toolkit" as a someday, very low priority idea. It is not
designed here.

### The first install

One generation is at once the slot's origin and the base for the next delta. There is no tip
record yet; the first `update receive` uses the selected slot's generation as the base
(`update.ts`, line 50). Nothing can be retired.

### The builder

Nothing is tracked. The names are the state.

```text
var/builds/desktop/
  20261126-ro     -> ../run.McTV6g/sender/20261126-ro
  handoff.json    -> ../run.McTV6g/handoff.json
var/builds/run.McTV6g/            never changed after the run
  sender/20261126-ro              the generation itself
  handoff.json, evidence/, logs/
  A.raw                           the golden image, when that step ran
```

- A run still writes its snapshots where they are made, because a read-only sub-volume cannot be
  moved. Their real names are now `<version>-ro`.
- The flavor directory holds two names for the current run: its generation and its handoff. The
  newest generation is the highest version in the listing. There is no `tip` and no record of the
  sequence: `ls` is the record.
- The golden image stays inside its run. The handoff says where it is.

### The boot payload: derive it, and cut the bundle

**The bundle can be derived from the generation when a machine is provisioned, so it is cut.**

Reasoning:

- The kernel is already taken from the generation and checked against it.
- The boot loader is already taken from the generation.
- The boot entry is a few lines that seedctl can write itself: a title, the version, the
  architecture, and the paths of the kernel and initrds.
- The initrds are the only files taken from the bundle alone. For a build that mkosi made, they are
  copies of files in the generation's own `/boot`. For the recipe's second-kernel snapshot, one of
  them does not exist in the generation, because the recipe builds it after taking the snapshot.

So the one thing the design asks of a build is: **a generation is complete before it is made
read-only.** Its own `/boot` holds the kernel, the initrds in order, and an entry that lists them,
for the kernel it boots. mkosi's builds already do. The recipe's second-kernel step must write its
module overlay into the snapshot and add the entry before it sets the snapshot read-only.

Then provisioning needs no bundle. seedctl reads the generation's entry, copies the files it names
from the generation onto the ESP, and writes its own entry without a kernel command line. The
floating names on the builder shrink to the generation and the handoff.

Two things follow that have to be built:

- **Boot entries are named by version, not by kernel.** Today an entry is `debian-<kernel>.conf`.
  Two day-to-day builds usually carry the same kernel, and two slots may not have the same entry
  name (`pair.ts`, line 422). So an entry becomes `debian-<version>.conf`.
- **The entry's files are staged straight from the generation.** `inspectBundle` reads them from a
  staging directory today; it would read them from the generation's `/boot`.

### What breaks when a generation is pruned under a downstream

Nothing is damaged. What breaks is the next update.

1. **A machine still on the deleted generation.** It holds that generation as its base. The sender
   no longer has it and can only make a delta against a later one. seedctl refuses before sending
   a byte. The machine needs a full receive of a generation the sender still holds. The update
   lane cannot do that today: `receive` is delta-only (`update.ts`, lines 51 and 65), although its
   record can already describe a receive with no parent (line 26). A full receive onto a laid
   machine is one of the things to build.
2. **A machine that was installed or updated by another machine.** Its base carries that
   machine's transaction number, so only that machine can send it a delta; the builder cannot
   stand in. If the relaying machine retires the base while the other still needs it, the other is
   stuck as in the first case. So: **update the downstream machine before the machine that feeds
   it retires.**
3. **The newest generation.** Delete it and the next receive can only be full. `retire` never
   takes it.
4. **A generation on its own.** Delete it while its slot is still recorded and every check of that
   slot fails. This is why retire deletes the slot too.

## The machine's own seed

### What `machine` is

One writable sub-volume holding four directories, named as they are mounted: `opt/`, `srv/`,
`var/local/` and `etc/opt/`. It is mounted into every slot. It belongs to no generation and outlives
every update, rollback and retire.

`machine` cannot be mounted with `subvol=` at four places at once: Btrfs only accepts a
sub-volume's own root for that ([super.c](file:///home/rektide/archive/torvalds/linux/fs/btrfs/super.c),
`mount_subvol`). It is mounted once, and its four directories are bound into place. `home` and
`homed` are each mounted whole, as [skel1](/design/seedctl/skel1.gpt62ast.md) describes. The mount
units belong to the work in flight.

### Seeding is an install

The image stops putting the toolkit under `/opt`. Nothing is copied from the generation into
`machine`. Instead, the toolkit is **installed** into `machine/opt` when the machine is laid out,
from a compfuzor checkout, and the same install can be run again later.

What the install does, for each package — `compfuzor-toolkit`, `repart-main`, and the fstab-option
tools:

1. makes a new, empty sub-volume under `machine/opt/`;
2. renders the package into it with its compfuzor playbook;
3. gives the sub-volume the package's name. The one that had the name is deleted.

Renaming works because these sub-volumes are writable. A fresh sub-volume each time means no file
from an older render is left behind, and a failed render leaves the working package untouched.

For `compfuzor-toolkit`, rendering includes Node: the playbook downloads the release, checks it
against the signed checksum list, and unpacks it into the package, as the postinst does inside a
build today. The machine's toolkit therefore has no parent among the generations and needs none.

What exists, and what does not:

| Piece | Today |
| --- | --- |
| The playbook content: `seedctl/`, `repart.ts` and its module copies and definitions, the fstab-option tools, the wrappers | Exists, inside `mkosi.src.pb`, where it renders into the build's extra tree |
| Choosing where a playbook renders | Exists: a playbook writes under a base directory set by the profile ([AGENTS.md](/AGENTS.md)) |
| The mise and Node install | Exists as a script that runs inside a build |
| Playbooks that render these packages straight into an `/opt` | Would be built: the toolkit's part of `mkosi.src.pb`, split out |
| The Node install run against a directory, not inside a build | Would be built |
| The seed install itself: make the sub-volumes, run the playbooks, swap the names | Would be built, as a step of `provision` and as a command to run again |
| A way to tell which compfuzor revision a package came from | Would be built: one line in the README a playbook already writes |

At first install the order is: receive the generation, create `machine`, `home` and `homed`, run
the seed install, make the slot, stage the ESP, rehearse, select. The seed install comes before the
rehearsal because the rehearsal boots a copy of the disk and that copy runs the toolkit it finds.

**The record.** None outside the packages. Each package directory holds what a compfuzor playbook
already writes there, plus the revision it was rendered from. `machine/opt/compfuzor-toolkit/README.md`
says which compfuzor made it. That is the whole record.

### Fall behind, then bring forward

The machine's toolkit is whatever the last seed install rendered. The image moves on; the toolkit
does not. That is allowed, because the toolkit can be regenerated from compfuzor at any time.

In practice:

- **To bring it forward,** run the seed install again from a current compfuzor checkout, with the
  machine's disk mounted on the maintenance host. Each package becomes a new sub-volume from
  today's checkout.
- **Before an update is prepared,** the toolkit should be at least as new as the one the incoming
  generation was tested with. The rehearsal runs *the machine's* toolkit, through the image's
  wrapper, so that is the toolkit being trusted with the update.

That last point changes a rule. Today the *candidate's own* toolkit runs the bridge probe, and a
host-only upgrade is not enough ([the update guide](/doc/mkosi/seedctl-update.md), lines 155–161).
With the toolkit in `machine`, it is the machine's toolkit in every slot. seedctl has no version
today, so the check cannot be written until it has one.

### The wrappers

The image keeps one thing: the thin wrappers in `/usr/local/bin`. `/usr/local` is the image's, and
`/opt` is the machine's. A wrapper is one line that calls a fixed path, such as
`/opt/compfuzor-toolkit/bin/node`, so the image and the machine agree on paths and nothing else. If
`machine` is not mounted, a wrapper fails plainly.

### Drift

After the seed install, `machine` changes on its own: tools are added under `/opt`, `/srv` fills,
`/etc/opt` gains configuration. The tool leaves it alone. No record says what `machine` should
contain. `update`, `rollback` and `retire` never write to it. It is outside the short list of files
carried from an old slot into a new one ([same-machine.ts](/files/seedctl/same-machine.ts), line 13).

The toolkit is the exception: it is not drifted content but a rendered package, and bringing it
forward replaces it.

### Everything else under /opt

The in-machine additions — the mise toolchains, zim, atuin and the rest — are baked into the image
under `/opt` today, where the `machine` mount hides them. The seed install is the same mechanism
that would install them into `machine/opt` instead. Whether they move is the operator's decision
(question 3).

### The source directory `files/compress`

It holds the fstab-option tools, shipped as `opt/compress-tools`. `compress` names one of the
mount options those tools manage. Proposed: `files/fstab-options`, named for the two commands it
ships, `fstab-options` and `status-fstab-options`, as `files/seedctl` and `files/repart` are named
for theirs; and the package becomes `machine/opt/fstab-options`.

## The complete maps

### A single-user machine

One user, `ada`. Flavor `desktop`, architecture `amd64`. Paths are from the top of the Btrfs
filesystem.

| Stage | `image/desktop/amd64/` holds | Boots | `machine/`, `home/`, `homed/` |
| --- | --- | --- | --- |
| **After install** | `20261124`, `20261124-ro` | that slot | `machine` seeded with the toolkit; `home` and `homed` empty |
| **After first boot** | the same; the slot has changed (machine ID, host keys) | the same | `homed` has its signing keys and, if the installer enrolled the user, her record; `home/ada.homedir` exists |
| **After one update** | `20261124`, `20261124-ro`, `20261125`, `20261125-ro` | `20261125` | untouched |
| **After one rollback** | the same | `20261124` | untouched |
| **Two more days on** | three generations and three slots at rest; four while the next one arrives | the newest | untouched |

`home/ada.homedir` appears when the account is created: at install, if the installer enrolls it,
otherwise at `homectl create`.

On the ESP, per slot: its boot entry, its kernel and its initrds. The newest generation also
carries the previous kernel's files in its slot, so it can boot once on the old kernel.

What persists and what does not:

- **Always:** `machine`, `home`, `homed`, the homes, the journal.
- **Across an update, by copying:** the machine ID, host keys, hostname, locale and network files,
  from the selected slot into the new one (`update.ts`, line 98). A rollback requires both slots
  still to agree on them.
- **Never:** everything else in a slot's `/etc` and `/var`. A package installed into a slot, its
  journals, a container's data: the next update does not carry them, and retire deletes them.

### The builder

Under `/usr/local/src/mkosi-git/var/builds/`:

- `desktop/` — two symlinks, `<version>-ro` and `handoff.json`, both to the current run.
- `run.<id>/` — never changed after the run. The read-only generation under `sender/`, the
  evidence, the logs, and `A.raw` when the golden image was made.

A golden image is a first install like any other, so it holds the same names as a machine.

### Things the lanes need that had no name

- **A full receive onto a laid machine**, for a machine whose base was retired.
- **The retire journal** under `.seedctl/pair/`.
- **Three more expected sub-volumes.** The first-install stop checks the exact list of sub-volume
  IDs ([provision.ts](/files/seedctl/provision.ts), lines 158–161), and the rehearsal's comparison
  names its objects ([bridge-rehearse.ts](/files/seedctl/bridge-rehearse.ts), lines 106–126). Both
  must learn `machine`, `home` and `homed`.
- **One mount setup on both sides of a rollback.** `prepare` checks the *old* slot's fstab against
  the *current* text (`update.ts`, line 90). If the mounts ever change between generations, the old
  slot stops matching and no update can be prepared.
- **Not sub-volumes, but on the disk:** a LUKS home image for a user who chose encryption, a file
  inside `home`; and quota groups, if homes are to be bounded.

## The migration

This is a clean break. No disk exists that has to keep working, so no code reads an old name, and
nothing is renamed on a disk. The stick and the golden images are laid again from a new build.

The order lets each commit leave the tool working on freshly laid disks.

| # | Commit | What changes |
| --- | --- | --- |
| 1 | Generations and slots move | `provision` and `update receive` into `image/<flavor>/<arch>/<version>-ro`; the slot beside it (`schemePath`, [slots.ts](/files/seedctl/slots.ts) lines 34–36); the blank-target rule and both stops list the new top level; the three schema checks that name `replication`; `repart` ([repart.ts](/files/repart/repart.ts), line 1086) and its module copies |
| 2 | `retire` | The journal, the six steps, depth three, and its interrupted cases in the pair-fault harness |
| 3 | Full receive | `receive` onto a laid machine, for a machine with no usable base |
| 4 | The boot payload is derived | `boot.ts` stages from the generation's `/boot`; entries are named by version; the recipe stops making bundles and completes its second-kernel snapshot before freezing it |
| 5 | The toolkit leaves the image | The packages become playbooks that render into `machine/opt`; the seed install in `provision` and as a command; the wrappers alone stay in `mkosi.src.pb`; `files/compress` becomes `files/fstab-options` |
| 6 | The builder | Snapshots are named `<version>-ro`; the flavor directory keeps two names |
| 7 | The old readers go | The v1 receipt check, the `.seedctl-first-install` state, the help text; then the guides and harnesses |

Harnesses and tests that name the old paths: `seedctl-update-ovmf.sh` (111–139),
`seedctl-native.sh` (561–565, 614), `seedctl-bridge-rehearse.test.ts` (16–17),
`seedctl-provision.test.ts` (34) and `seedctl-schema.test.ts` (60, 98–99, 136, 171, 183, 189).

## Open questions only the operator can answer

1. **Versions.** Is the build date the version, with the rule that two images from one day get
   different versions when they must be different?
2. **How far back a rollback goes.** Three are kept. Should `rollback` move one step or two?
3. **Everything else under `/opt`.** Do the in-machine additions stay in the image, where the
   mount hides them, or does the seed install render them into `machine/opt`?
4. **The wrappers.** The image keeps the thin wrappers as its only tie to the machine's toolkit.
   Is that acceptable?
5. **How new the toolkit must be.** Before an update is prepared: any version, or at least the
   revision the incoming generation was tested with?
6. **Day-to-day deltas.** Does each day's tree keep being built from nothing, so every update is a
   full receive? Or should a day's tree start from the day before's generation, so that updates
   are deltas?
7. **The name.** `files/fstab-options` and `machine/opt/fstab-options`, or something else?
