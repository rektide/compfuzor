---
type: Design
title: The seed toolkit — artifacts, capabilities, and state
description: Proposed end state for a host toolkit and an independent deployment tool, with self-describing portable artifacts, explicit composition, and a brief for the next design session.
resource: /design/seedctl/toolkit-system0.gpt62sol.md
status: draft
generated: {by: 'model:openai/gpt-6.2-sol', at: '2026-11-28'}
sources:
  - {resource: 'opencode://ses_ddf08c533ffeBT6OrxMSo2mLVD', title: 'Operator steers from a run pipeline to a composable toolkit and asks how descriptions can travel with content'}
  - {resource: /design/seedctl/toolkit-verdict0.gpt62ast.md, title: 'Independent verdict: shared system configuration is the missing host capability'}
  - {resource: /design/seedctl/seedbuild-assessment0.gpt62ast.md, title: 'Earlier independent assessment of the workbench and desktop placement'}
  - {resource: /doc/btrfs/usb-deployment.md, title: 'Provisioned source, writable edit branch, and incremental USB delivery'}
  - {resource: /doc/mkosi/seedctl-clean-build.md, title: 'Current run-oriented recipe and qualification boundaries'}
  - {resource: /files/mkosi/seedbuild.ts, title: 'Shared executor for the effective mkosi build graph'}
  - {resource: /files/mkosi/machine-install.ts, title: 'Existing host import, configuration, and transport operations'}
  - {resource: /tasks/mkosi/toolkit-files.yml, title: 'Shared static toolkit payload assembly'}
  - {resource: /files/seedctl/boot.ts, title: 'Inspection of the boot content and derivation of a generation entry'}
  - {resource: /files/seedctl/managed.ts, title: 'A running seed supplies its retained generation and archived toolkit, not its live root'}
  - {resource: /files/seedctl/machine-seed.ts, title: 'Machine seed is a separate installable and retained artifact'}
  - {resource: /files/seedctl/seed-profile.ts, title: 'OS mount policy and local machine, home, and homed lifetimes'}
  - {resource: /files/seedctl/pair.ts, title: 'Destination-local paired root and ESP transaction state'}
  - {resource: /files/seedctl/btrfs.ts, title: 'Observed Btrfs identities are distinct from release names'}
---

# The seed toolkit — artifacts, capabilities, and state

**Make the artifacts, not the run, the thing tools agree on.** A named tree, a
read-only OS generation, a machine archive, and an installed disk are all
useful in their own right. Someone who already has one should be able to use it
without replaying the steps that made it. A convenient flow should be a short
way to produce those same things, not a parallel interface with its own state.

I would keep one host-facing `seedbuild` and one deployment-facing `seedctl`.
This is not a builder/installer split based on which machine a process runs on.
It is a split based on **what the process owns**. The builder makes or changes
portable inputs; the installer changes a destination and owns the meaning of
its boot selection. They can run on the same host. A seed can still install
another seed with no build host, checkout, Ansible, or network in the loop.

The `os-release` analogy is good: **ask a finished artifact what it is by
reading the artifact itself**. I propose one small descriptor convention with
two initial kinds: OS generation and machine toolkit. If the operator has a
raw image instead, inspect its actual contents and selection; do not require a
third portable document to describe the disk. Installation also needs *local*
state, but that state has different owners and should never travel as OS
release metadata. No descriptor is an approval token to move to the next step.

## What the system has to make easy

```text
Ansible + mkosi ───► native build outputs ───► ordinary image use
                            │
                            ▼
                     writable system ◄──────── branch a retained generation
                       │          │
              configure in place  └── freeze ──► RO OS generation
                       │                                │
            local machine / workbench                 seedctl ──► disk or private raw
                                                        ▲
                                   assemble toolkit ────┘ machine archive (first install)
```

The generation and archive can also go directly to a human or a publication
channel. An update to an installed seed needs the artifact being updated,
not necessarily both.

| Job | Start here | Useful stop or output | Work it does not imply |
|---|---|---|---|
| Build an ordinary mkosi variant | Rendered mkosi config and chosen variant | Native directory, OCI, cpio, or disk artifact | Seed naming, machine tar, or target layout |
| Configure a system | Explicit writable tree or named machined target and a set of system roles | The configured system at the same path | Rebuilding its base, enrolling users, or packaging it |
| Edit a seed already on hand | Writable tree, or a writable Btrfs snapshot of a retained generation | Inspect the change, then produce a new named read-only generation | `prepare`, mkosi, new machine toolkit, or VM boot |
| Refresh the installer's tooling | Toolkit source and verified runtime assets | One machine archive; can be installed independently | Replacing the OS, or distributing the machine's site files |
| Make media | Chosen generation and machine archive | An installed raw file, ready to test or keep | Proof that it booted, or publishing it anywhere |
| Test media | A selected cold image or disposable destination | Observations about **that** subject | Recreating the release inputs, or changing the retained image |
| First install, relay, update or rollback | Actual target and the portable input(s) the operation needs | A destination with an inspectable retained source, candidate, or selected pair | Any builder-side step; rollback does not roll back the user's files |

The first acceptance test is deliberately cross-workflow: **one retained OS
generation serves as a branch point, an input to raw creation, and a direct
input to `seedctl`.** A machine archive made on another day pairs with it by
explicit choice. A local console user can stop at a configured container and
never know what a seed is. A boot-test change can be tried on an existing raw
without repeating any other work. These are better tests of the toolkit than
whether one command can replay the clean-seed demonstration end to end.

## Capabilities and their owners

| Owner | Capabilities | What to share, and what not to absorb |
|---|---|---|
| Compfuzor playbooks and role actions | Describe contents, role inputs, install actions, and desired site or system policy | One role's system actions should work in a named tree and on a local machined instance. The role declares what to run and where the result belongs; no seed-only copy of the role list or guessing from `install.sh` filenames. Don't add a general role-runner language to seedbuild. |
| Mkosi and Debian tools | Build a base and refresh it from packages, optionally using `BaseTrees=`; own package authentication and transaction behavior | [`buildVariant`](/files/mkosi/seedbuild.ts) is the common executor, not a seed release process. A branch/edit is a distinct, cheaper operation. Don't make “yesterday” a requirement to use a compatible local base, or promise delta size from the mere fact of branching. |
| Host `seedbuild` | Build a selected mkosi variant; configure an explicit writable system; inspect, normalize, and freeze a seed tree; assemble a machine archive; make private media; publish a chosen artifact or pair | Share payload assembly, offline guest execution, and artifact observations. Use native Btrfs to branch or send, native mkosi to build, and the installer for actual first install into media. No special run ancestry to accept a named input. |
| `machine-install` and native admin tools | Import a tree into machined, manage named local instances, and perform independent tree-copy/transport work | Share nspawn execution and package/tree admission with the host configuration operation where their contracts match. Preserve useful standalone import, arbitrary tree placement, and SSH delivery until they have real replacements or are deliberately retired. `repart` still does independent layout and definition rendering; `mount-options` stays usable outside all of this. |
| `seedctl` | Inspect real media; lay out an explicitly selected destination; receive; prepare/configure a writable slot; stage boot; select, update, recover, rotate the machine toolkit, retire | Share the release reader, boot-content inspection, and the first-install routine used for both a private raw and a real disk. The caller determines how the blank medium is obtained; neither CLI should reimplement the other one's decisions. Seedctl must not import host build dependencies. |
| Independent qualification | Check the declared behavior of a named subject: package-mode audit, second-kernel/delta experiments, guest first boot, or an update bridge | Share low-level facts where helpful, keep an independent verdict. Builder qualification is optional and not traded for any update rehearsal required by target policy. No successful-build or published flag implies that a guest booted. |

Sharing is about actual policy and routines, not removing every repeated call
to `btrfs` or `mount`. Building a native OS tree and installing a received tree
are different jobs. A media constructor should share destination logic, but it
still owns creation and cleanup of the file and loop that **it** created. A
host command invoking the independent proof harness is not the kind of
forwarding we should remove; an umbrella CLI forwarding every action to the
old builder scripts without owning any of them is.

### Useful stops and useful shortcuts

Use small operations at decisions people can make: inspect without mutation;
normalize a named writable tree and review its changes; freeze a tree at a
chosen versioned destination; inspect the actual frozen result; assemble the
toolkit alone; publish by request. Normalization may prune just the confined
BLS entries and known empty skeleton paths it needs to touch; no recursive
cleanup of site content. A convenience freeze may normalize a private staging
copy with an explicit choice, rather than silently editing the workbench.
Neither inspecting nor snapshotting needs an approval file from the other.

Examples of flows worth having, with names only illustrative:

- **Fresh seed:** render/build a seed-capable mkosi variant, optionally apply a
  named system profile, freeze, and offer the machine archive requested by the
  caller. Accept an existing archive. Print the paths as they become useful;
  no raw, publish, or test unless separately requested.
- **Local workstation:** build or start with a chosen conventional tree,
  import it into machined, then apply the selected system roles. A failed role
  leaves an addressable instance, not a reason to remake the base.
- **Try this seed:** use the chosen generation and archive to make a scratch
  raw, then ask the guest harness to probe it. Stop after raw if that is what
  the operator wanted; if it already exists, call the proof directly.

A flow calls the same operations and reports the last useful result on
failure. Nothing owns a permanent workflow journal just to remember the next
command. Finish exposing a named output only when that operation completes;
private staging is enough when a builder chooses to distinguish half-built
output. Somebody pointing at an existing tree is making a deliberate choice.
The tool checks that the tree is suitable, not that it was born in its pipeline.

## The two portable descriptions

**Recommendation: a single `seed-release.json` convention, rooted at the
artifact, with `kind` saying which artifact it describes.** For an OS tree, the
candidate location is `<tree>/seed-release.json`. For a machine seed archive it
is the root tar member `seed-release.json`. For a directory-shaped non-OS
artifact we later decide to support, the same rooted convention works without
inventing an `/etc`. For a Btrfs top-level mount, read the selected *child's*
descriptor, not the filesystem top level's; for raw media, inspect its selected
slot. A naked Btrfs stream is not a directory: inspect after receiving it, or
use the transfer tool's own inspection. Do not put a copy in each transport
envelope just to make it instantly readable everywhere.

`/etc/seed-release` would be friendly to operators of mounted OS roots, but it
looks like local configuration and does not generalize to the machine archive.
`/usr/lib/seed-release.json` more clearly signals vendor-owned OS content but
has the same generalization problem. A root leaf is direct in all the cases
that matter here. Use JSON as data, not a file to source. Don't duplicate
`os-release`; it remains the distro's description, including inside a seed.
Start with one canonical location per kind, not aliases and search precedence.

| Kind | What it describes | Minimal first-reader fields to explore |
|---|---|---|
| `os-generation` | One versioned image's contents, including the `/boot` closure that travels with it | Format revision, kind, image family or flavor, architecture, generation name. Optionally a source revision when known; no claim it accounts for every edit. A single named boot/layout profile only if it actually selects between supported interpretations. |
| `machine-toolkit` | One independently assembled toolkit payload, not a snapshot of an installed machine | Format revision, kind, architecture, toolkit revision. A name/version for the install contract only once a consumer needs to tell supported layouts apart. Toolkit identity must not repeat the OS generation. |

These are proposals for meaning, not ratified field spellings. For example the
small OS file could be just:

```json
{
  "format": 1,
  "kind": "os-generation",
  "flavor": "desktop",
  "arch": "amd64",
  "generation": "20261128-1530"
}
```

**The name is the handle; the descriptor is the label on the thing.** If the
filename and embedded name disagree, inspection should show both. Moving the
artifact to a different shelf doesn't change its release. Give a new release a
new label when intentionally freezing it; don't silently rewrite a label on
ordinary inspection or infer a new branch from a renamed file. Existing Btrfs
and deploy naming rules still apply to send/install; a descriptor is not a way
around them. Some artifacts will not have a label at all: show what can be
observed, let an operator supply the relevant name/options for legacy or
ad-hoc input, and don't introduce an adoption registry. If a future operation
needs a field to make a decision, say which one, and fail clearly on an
unsupported format rather than let metadata silently pick a destructive action.

### How a descriptor can live with its content

- **The producer writes it before finalization.** A frozen OS label belongs in
  the exact bytes sent. Freeze can snapshot a named workbench into a private
  writable child, stamp that child, then make it read-only and expose its name.
  The caller's work tree remains reusable. The release format does not depend
  on this particular staging mechanism. Local Btrfs relationships are observed
  from the actual finished snapshot, not predicted in its JSON.
- **A writable copy may inherit an old label.** On an installed slot it means
  “derived from this release,” not “these bytes are pristine,” and after editing
  a work tree it is the last stamped release, not a description of every new
  change. `inspect` can show writable/read-only alongside the label. Freezing
  under a new name writes a fresh descriptor to the new product. Do not require
  a live service to keep release metadata in sync with filesystem edits.
- **The archive has one label for the package that was assembled.** Inspect it
  without extracting arbitrary members. Keep the original archive for offline
  relay. Installed machine/package revisions can be read back from that
  retained archive and the local selection; don't keep a second mutable copy
  under `/etc` claiming to be the truth. The existing extractor has an
  allowlist and does not currently install such a label by itself; adding the
  member must not widen the extraction surface to arbitrary paths.
- **An embedded descriptor cannot certify its own container.** No self-hash of
  the archive, Btrfs UUID, stream transid, device or mount path, target ESP
  selection, test result, secret, credential or local machine ID. Boot payloads
  are inspected where they live; don't restate generated ESP filenames as a
  second boot plan. When a caller needs to bind exact bytes, it hashes the
  actual artifact at that boundary. Signing or attestation, if later required,
  is a separate claim about identified bytes, not an effect of naming them.

External metadata still makes sense when facts arrive after the bytes are
finished, or concern more than one artifact. Examples are a channel's chosen
pair, a detached signature, a transfer record, or a VM verdict. It is not how
an OS declares its own flavor, and shouldn't be required just to inspect that
OS. If a command can't cheaply see through a container, a catalog may cache
the description for navigation; opening the artifact remains the way to read
its own declaration. A missing cache isn't a broken artifact.

## What state goes where

| Question | Source of truth | Travels with the payload? |
|---|---|---|
| What was released? | The OS or toolkit descriptor, and the files in that artifact | Yes, with that artifact alone |
| Which two artifacts are being offered together now? | Explicit user paths, or an explicitly published directory/selection of two named artifacts | Only when requested. Use an ordinary directory or references resolved once. Do not embed a required partner path in either artifact and do not require a third manifest for ordinary use. |
| Can I send a delta? | Actual Btrfs send/receive identity and destination's retained parent | Btrfs carries its own facts. A matching label is not a matching parent; copying by another mechanism may mean a full receive. |
| What is this disk booting, and which versions can it recover? | Actual GPT, subvolumes, Btrfs default, ESP/loader and seedctl's local pair/recovery records | No. A whole-disk copy contains these as state of that installation, not portable source metadata. A fresh install generates its own. |
| What is persistent across the OS slots? | The destination's machine selection and home/homed stores, with the machine archive retained for relay | The toolkit archive can travel; the selected machine store, private data, accounts and keys do not become part of a seed export. |
| What was built or proved, under which conditions? | Builder recipe/logs and optional proof outputs; record exact subject bytes when a claim needs them | Optional evidence, separate from both labels. Not used to find or approve ordinary builder inputs. |

The useful distinction is **two portable descriptions, one local installation
view**. The local view does not mean one more format or a new state directory.
Let `seedctl status` join the existing pair and machine facts with observations
from the disk and the selected release's description. The kernel and filesystem
own what is happening now; the journal owns what an interrupted selector
change intended. Neither an embedded label nor a builder handoff can replace
those. Keep real disk/recovery state where the deployment subsystem needs it;
remove the builder half's imitation of that state machine.

What rolls back matters more than which directory a role installs into:
software that is meant to move **with** the OS goes in that generation;
operator/site additions intended to survive OS changes live with the machine;
per-user settings and credentials belong to the user. `/usr` versus
`/usr/local` may be the immediate way a profile expresses that, not the design
rule for all software. A role that must be installed in both settings can
declare two placements, using the same install action when that works.
Compatibility across independently changing OS and toolkit releases is real,
but don't add a version matrix to the descriptors until a concrete pair needs
one. Name the actual required capability then, rather than hard-wire every
release to the exact toolkit bytes that happened to accompany it at creation.

### One trip through the system

Start with `desktop/amd64/20261128-1530-ro` and yesterday's machine tar. A
developer can inspect the former in place, clone it writable with Btrfs, apply
system roles, and freeze tomorrow's OS with a new label. The untouched tar can
make media with either generation. The builder can optionally publish the
chosen pair, but a recipient can use those two inputs directly. First install
keeps a read-only receive and a writable configured slot, plus the original
archive in the machine store. A booted seed relays the retained objects, not
the live filesystem. The operator updating that seed later chooses just a new
OS generation; a toolkit-only change chooses just a new machine archive. An
OS rollback restores the older OS and its boot closure, not the user's home or
the machine's independently selected toolkit. If the exact stream parent
isn't on the target, the same newer generation is still useful by full receive.

## Handoff to the next design session

This document is a proposed destination, **not a patch order or approval to
implement**. [Astra's separate verdict](/design/seedctl/toolkit-verdict0.gpt62ast.md)
puts more emphasis on portable role actions as the missing connection; this
design puts more emphasis on artifact interfaces and the state they do and
don't carry. Both can be true. The next pass should resolve the points where
that difference actually changes a cut. In particular, don't take the
build-receipt design in the earlier [cutover review](/design/seedctl/seedbuild-cutover-review0.gpt62ast.md)
as a prerequisite: it assumes cooperating stages in a run, not independent
use of an existing tree.

1. **Draw the current-to-proposed map for real jobs, not old stage names.**
   Use the current clean guide, host `buildVariant`, machine provisioner, and
   seedctl's actual install/update interfaces. Identify the last consumer of
   `prepare`'s input reports, `senders`, `evidence`, and the optional raw/proof
   arms. Show which useful outputs survive and when the old paths can be
   deleted. Keep the shared mkosi executor and toolkit renderer; don't port the
   old pipeline merely to preserve its sequence.
2. **Test the descriptor idea against concrete readers.** Sketch one OS and
   one toolkit label. Ask what `inspect`, media construction and offline relay
   actually consult in each, what is observed natively, and what is only a
   convenience. Walk absence, name mismatch, mounted RW copy, RO receive, tar,
   and whole-disk image. Decide the root filename and minimal fields from
   those examples. If the archive case has no useful reader yet, introduce the
   OS label first rather than forcing two migrations.
3. **Decide what needs composition.** Choose the smallest independently useful
   commands from the table, then show one real use of each shortcut. Include
   stopping before freeze, reusing a machine archive, and testing an existing
   raw. Reject steps whose only result is a receipt required by a later step.
   Separately identify target-local recovery records that must stay.
4. **Choose a first proof that pays without another build.** On a named fixture
   tree, do read-only inspection, one bounded normalization if necessary, and
   produce/reuse a generation description. Show that the same artifact contract
   feeds media and target-install inputs without `RUN` and that the normal path
   opens no APT cache and launches no VM. Fixture proof is not native Btrfs or
   guest qualification. Don't turn a particular workstation role or install
   prefix into the gate for that first proof.

Remaining questions worth discussing: is publication normally one OS pointer
or a curated pair? Which existing role actions genuinely share an offline
execution interface? Are there multiple boot or machine install contracts to
name yet, or only one? If operating becomes easier using native commands for
some actions, leave those actions native. Reconsider a release driver only
when exact replay or unattended publication has an actual recurring user;
ordinary work should stay useful without it.
