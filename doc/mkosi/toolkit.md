---
type: Guide
title: Shared mkosi image toolkit
description: Repart and generic compression tools on desktop, desktop-tree, and disk without adopting builder host policy or changing boot layout.
resource: /doc/mkosi/toolkit.md
status: draft
modified: {by: 'model:openai/gpt-6.2-sol', at: 2026-12-01}
sources:
  - {resource: 'opencode://ses_dcc6264b5ffete2WcjHDNS9H6h', title: 'Document the workstation baseline and use level 5 for new seeds while retaining existing seed policy during updates'}
  - {resource: 'opencode://ses_ddea3ac5cffeN381JlPS7Zb1qE', title: 'Replace both mkosi build callers; verify summary, native-root admission, and raw kit rendering'}
  - {resource: 'opencode://ses_ddeb2e429ffe9bW9f2CgmrbyEi', title: 'Share the static toolkit render and verify both staging layouts and ETC bypasses'}
  - {resource: 'opencode://ses_ddf46bd13ffelZbxCXd2am5kU0', title: 'Typed volumes, installed machine packages and generated ESP entries'}
  - resource: 'opencode://ses_ddfa27412ffekXEt1J15sZdAkX'
    title: Mount units for the persistent stores, replacing fstab; the /efi automount; the homed storage default; verified by a green boot
  - resource: 'opencode://ses_de9002d93ffefmdhxT82C27yBj'
    title: Seedctl validation lane; LUN instance in the disk matcher, confirmed read-only on the two-LUN stick
  - resource: 'opencode://ses_dfa80fa4cffe1L6IEG1cdOyK6R'
    title: Read-only diagnosis of an attached two-LUN USB device and comparison of disk-binding paths
  - resource: 'opencode://ses_e0beb1e55ffeJ20lDaEciOpJeK'
    title: Clean-build walkthrough and operator guidance on ambiguous USB aliases
  - resource: 'opencode://ses_e04e5e096ffebvxZCZN2WfrSeK'
    title: Paired first-install selector and recovery, saved stops, and B-alone OVMF rehearsal
  - resource: 'opencode://ses_e0511467effecChHYPyVag8ntc'
    title: Saved seed deployment, read-only status, private access, and layout qualification
  - resource: 'opencode://ses_e053a077dffeQ4PJaPTDmpwgSP'
    title: Implement and qualify the three mounted prepared-slot stops
  - resource: /design/seedctl/prepared0.gpt62ast.md
    title: Prepared-slot boundaries and custody of evidence
  - resource: 'opencode://ses_e0c34931bffeJht4tXudwkdQ8q'
    title: Implement and verify standalone seedctl storage and identity operations
  - resource: opencode://ses_e150719e5ffefVD8Rt4TRLlE37
    title: Operator clarification, first seedctl live assessment and shared host/guest packaging
  - resource: /design/mkosi-kernel-sync/pipeline0.gpt62sol.md
    title: Review of deployment state, receipts, mount ownership and safe stopping points
  - resource: opencode://ses_e0deb7e87ffeFYzbod7lqvrcWV
    title: Ship the offline identity reset helper and document native first-boot regeneration
  - resource: opencode://ses_e537a36fbffeTNOJvoiIZjySqo
    title: Implement shared image toolkit packaging and isolated render, parser, runtime-boundary, and offline compression tests
  - resource: /mkosi.src.pb
    title: Shared mkosi include, canonical payload wiring, and image wrapper
  - resource: /files/mkosi/toolkit.postinst.sh
    title: Private Node installation and actual guest executable probes
  - resource: opencode://ses_ddef448f4ffeBTh1mlmN2tUH8a
    title: Ship mount-options through both toolkit paths
  - resource: /doc/mount-options/README.md
    title: Bounded fstab and systemd mount options interface
  - resource: /tests/integration/test_mkosi_toolkit.py
    title: Isolated packaging and runtime-boundary checks
---

# Shared mkosi image toolkit

`desktop`, `desktop-tree`, and `disk` normally include the same
`mkosi.toolkit/` directory. Mkosi's directory include discovers its
`mkosi.extra/` and `mkosi.postinst`; this was checked against the installed
mkosi parser, not assumed from the configuration spelling. The clean recipe's
`MKOSI_SEED_TREE` variant gives `desktop-tree` the native prerequisites but
omits that extra tree and postinst. It installs the toolkit separately from
the [machine seed archive](/doc/mkosi/seedctl-clean-build.md#steps).

The [static toolkit tasks](/tasks/mkosi/toolkit-files.yml) own the `seedctl`,
`repart`, and `mount-options` package files for both layouts. The generic
image uses eight repart definitions and its postinst installs the runtime
and public `repart` symlink. The [machine play](/seed-machine.opt.pb) uses the
full definitions and a regular public `repart` wrapper, with the staged Node
and mise archives supplied by the caller. Identity and live-transfer helpers
remain specific to the generic image.

For a booted workstation, the [mkosi workstation baseline](/doc/mkosi/workstation-baseline.md)
lists the scheduler and host Btrfs compression policies to apply separately.
The generic toolkit supplies tools, not the builder's runtime policy.

## Interfaces

| Guest command | Payload | Purpose |
| --- | --- | --- |
| `/usr/local/bin/repart` | `files/repart/repart.ts`, shared mounted-slot library, and eight layout definitions | Layout and independent mounted Btrfs administration |
| `/usr/local/bin/mount-options` | `files/mount-options/` on private Node | Plan, edit or check mount options in explicit fstab files and native `.mount` units |
| `/usr/local/bin/identity.sh` | Canonical `files/mkosi/identity.sh` | Clear clone identity and arm systemd first boot on an offline target |
| `/usr/local/bin/seedctl` | [seedctl source](/files/seedctl/cli.ts) and private Node | Inspect the running seed, provision a blank mounted seed, or use independent identity, replication, slot and boot staging commands |

Repart's existing `/opt/repart-main/bin/repart` entrypoint remains available;
it invokes the opaque source at sibling `repart.ts` through the private runtime.
Definitions stay under `/opt/repart-main/etc/defs/`; the mounted-slot library is
packaged with standalone repart too, under `etc/slot-lib/`. Durable state stays under
`/opt/repart-main/var/`. `seedbuild.ts build` preserves the entire shared extra tree
while rendering build-time partition definitions. Guest `@TOKEN@` strings are
not accidentally bound to the builder's date, architecture, or source mount.

In the rendered host kit, use `bin/seedbuild.ts build [VARIANT] [-- MKOSI-ARGS…]`
with TypeScript-capable Node on your trusted `PATH` and the independent renderer
from [`repart.opt.pb`](/repart.opt.pb) (`REPART_DIR` selects its installation).
With no variant the kit builds its default OCI dependency. An explicit variant
adds a dependency; further mkosi configuration options go after `--`.
For example, `sudo bin/seedbuild.ts build desktop-tree -- --profile=extra`
adds the native `extra` profile to the builder's Btrfs profile. The builder
checks every effective directory image for native root and `ForeignUIDRange=no`
before executing mkosi. To version outputs, set `--image-version` explicitly:
mkosi's automatic bump is not applied in `summary` and can change the graph
between the check and the build. The builder removes its token-rendered scratch
config after use; keep the configured output directory separate from it.
This command builds mkosi artifacts; it does not seal or publish a seed.

The shared package list explicitly includes `btrfs-progs`, `systemd-repart`,
`util-linux`, `fdisk`, `mount`, and `coreutils`, plus shell/download dependencies.
Having `systemd` installed alone is not proof that Debian's split-out
`systemd-repart` executable exists. Individual operations can still require
newer systemd versions or optional boot-specific tooling; their own checks
remain authoritative.

## Live assessment and seed deployment

For the implementation record see [what was built in seedctl](/doc/mkosi/seedctl-built.md);
the [roadmap](/doc/mkosi/seedctl-roadmap.md) tracks the proposed shorter install path.

A booted seed should be able to answer **what am I running, what is selected
for next boot, and do they agree?** The commands above give pieces of that
answer. `mount-options status` compares files; it cannot tell which subvolume
became `/`. Likewise the `systemd-boot-efi` payload provides firmware binaries;
the recipe also requests `systemd-boot-tools` for the guest `bootctl` executable.

Run `seedctl status --live` in the guest, `bin/seedctl status --live` in the
rendered host kit, or `node files/seedctl/cli.ts status --live` in the checkout.
Add `--json` for scripting. The report names the running kernel and its module
directory, root filesystem UUID and mounted subvolume, and the entry selected
by the loader for **this** boot. It compares the mounted root to the Btrfs
default and the booted entry ID to the default reported by `bootctl list`.
The ESP must already be mounted at `/efi` for that probe. Missing evidence
is `null` in JSON with a diagnostic when a probe fails. Exit zero means the
report was produced, not that a generation is ready to deploy. Differences
can be intentional (pending reboot, kernel root override or manual boot).
Selector equality alone does not verify the payloads. Offline `status` can
recheck current, historical v1 and prepared evidence with both filesystem views; neither
status command certifies a successful boot rehearsal.

### Save a deployment and apply it later

From a booted seed with a matching current or historical v1 receipt, select the destination yourself
(prefer its `/dev/disk/by-id/` alias). A plan only applies to an already-laid-out,
empty seed destination. Do not mount or activate swap on it.

```sh
seedctl discover
sudo seedctl inspect --disk "$DEST_DEVICE" --from live --tag workshop --save-plan
# Review the proposed receive, clone policy, boot hashes, selectors, ID and GPT UUID.
sudo seedctl plan show "$INSTALL_ID"
# Later, with the same target connected and this seed still running:
sudo seedctl provision --plan "$INSTALL_ID" --confirm "$DEST_GPT_UUID"
```

To stop on purpose, replace the final command with these commands on separate
visits. Reuse **the same ID, confirmation, and host store**; managed commands
release all their mounts before returning (caller-owned mounts are yours to release).

```sh
sudo seedctl provision --plan "$INSTALL_ID" --confirm "$DEST_GPT_UUID" --until received
sudo seedctl provision --plan "$INSTALL_ID" --confirm "$DEST_GPT_UUID" --until ready
sudo seedctl provision --plan "$INSTALL_ID" --confirm "$DEST_GPT_UUID" --until selected
```

`received` means the RO receive is verified; no writable slot exists yet.
`ready` means the child is configured and boot files are staged, with neither
selector changed. Neither is a bootable stop. `selected` (the default) means
both selectors were read back, not that the guest booted. You can skip a stop,
but cannot replay it or go backward. A stop is resumable only after a matching
acknowledgment in the initiating store, written after managed mount teardown
or after release of the writer lock for caller-owned mounts. An interrupt,
an apparently complete file, or an unacknowledged checkpoint is not a stop.
There is no pause between selector writes.

`discover`, `plan show` and `status --disk` never mount anything. `inspect`
mounts read-only views privately and releases them before returning an ID; no
process or lock waits for your confirmation. Apply rebinds the stable disk and
snapshot identities, verifies the entry, kernel, initrds and loaders again,
checks the blank selectors or verified stop and the layout, then reacquires writable destination
views. It does not send the running writable `/`. If the source receipt, EFI
evidence, running/default pair, parent or ESP is missing or ambiguous, use the
explicit mounted lane. A different chassis disk, copied image, changed bytes,
wrong target, active use or occupied destination is not accepted.

**USB sticks that expose two disks:** One observed stick exposed a 59.6 GiB
data disk and a 32 MiB companion under the same model and serial, with no WWN
on either. Its shared ATA alias must never be used to select either: it named
the companion from 2026-11-18 and then the data disk on 2026-11-26, as soon
as the data disk was re-partitioned. Each LUN has a link of its own, ending in
its USB instance.
The [disk matcher](/files/seedctl/disk.ts) tells such LUNs apart by a **LUN
instance**: the `channel:target:LUN` part of lsblk's `HCTL`, with the SCSI host
number dropped because it is new at every attach. The tool reads it from the
device you named and records it in every saved plan as `instance` (null for a
disk that is not on USB). A plan binds only to a disk whose instance is equal.
Inspect both whole disks with `lsblk -S` or `seedctl discover --json`, and
resolve the exact `/dev/disk/by-id/` link with `readlink -e`. A refusal lists
the by-id links of every disk the tool could not tell apart. Two physically
distinct disks that share a model and serial are still refused, whichever
instances they report, and so is any LUN whose sibling reports no instance. A
plan saved without an instance is refused by the schema rather than guessed
at. That refusal covers every plan saved before 2026-11-26, for any disk and
not only USB, because the field is required and a plan's id is the hash of its
whole content. The missing field is reported at the medium, the same place as
a weak one (`intent.target.medium` in a saved plan), and a stop journal or
layout attempt record that names such a plan no longer matches it: an
interrupted install from an older plan cannot resume, so inspect and review
afresh. This was confirmed read-only on the observed stick on 2026-11-26, with
`status --disk` and `discover`; a reattach into another port has not been
exercised.

With the explicit mounts and `args` from the next section. This is also the
route from a builder host: mount the destination yourself, and pass the same
handles to `provision --plan`. The `--source` may be a published link from
`var/builds/<flavor>/<arch>/`; the saved plan binds the real subvolume and the
supplied machine archive's digest.

```sh
sudo seedctl plan "${args[@]}" --save
sudo seedctl plan show "$INSTALL_ID"
sudo seedctl provision --plan "$INSTALL_ID" --confirm "$DEST_GPT_UUID" \
  --disk "$DEST_DEVICE" --top "$DEST_TOP" --esp "$DEST_ESP" \
  --source "$SOURCE_SNAPSHOT" --machine-seed "$MACHINE_SEED_TAR"
```

The path arguments above are current handles, not the reviewed identity. You
may supply new exact mountpoints for the same objects. Apply needs destination
Btrfs mounted with `subvolid=5,compress=zstd:5` and the matching VFAT ESP RW.
Old level-3 first-install plans remain inspectable; review a new plan before
applying with this policy.
Preview also accepts existing RO views (it does not remount them). The store is
`/var/lib/seedctl/plans/` on the initiating system, or use `--store ROOT` on each
saved-plan command. Root must own every ancestor and none may be group/other
writable; keep the store off the destination. The full ID detects edits, not
authenticity. Never install someone else's plan into the trusted store.

```sh
sudo seedctl status --disk "$DEST_DEVICE" --top "$DEST_TOP" --esp "$DEST_ESP" --json
```

Omit either mounted path to leave that view unknown. Read `truth` (selectors,
published entry names, pin file presence, RO objects, free bytes), `evidence`
(the current pair journal, install checkpoint, v1 and prepared records), and
`checked` (readback, not a boot verdict) separately. After a failure, a pending
record, or a mismatch, inspect; do not replay or use a root-only flip to
recover the pair. A selected pair still needs a boot test.

### Review destructive partitioning separately

Only use this lane after deciding to **erase the selected disk**. It supports an
unpartitioned or GPT disk with a strong hardware/backing identity, not imported
MBR or stacked layouts. The fixed seed profile requires roughly 15 GiB and
reserves BIOS space without installing BIOS GRUB.

```sh
sudo seedctl layout plan --disk "$DEST_DEVICE" --profile seed --save
sudo seedctl layout show "$LAYOUT_ID"
sudo seedctl layout apply --plan "$LAYOUT_ID" --confirm "$DEST_DEVICE"
```

Confirm the whole device again, not a GPT UUID. The distinct `layout-v1-…` draft
binds the pre-format fingerprint, fixed seed, definition and argument digests,
and native proposed map. Apply verifies the new partition identities and empty
filesystems; it intentionally leaves a nonbootable disk. Keep the host attempt
and completion evidence under `layouts/`. A failure means inspect the disk and
review afresh; neither a layout draft nor a failed attempt is a deployment plan.

### First install from a booted seed

`repart format DEVICE --profile seed` previews a fresh layout with an empty
Btrfs root. Review the draft before `repart write DRAFT --confirm DEVICE`.
Mount the destination's root at its top level (`subvolid=5,compress=zstd:5`)
and its ESP at a separate mountpoint. Mount the **source's** Btrfs top level
separately to expose the retained RO snapshot. Keep these mounts quiescent.

```bash
args=(--disk "$DEST_DEVICE" --top "$DEST_TOP" --esp "$DEST_ESP"
      --source "$SOURCE_TOP/image/desktop/amd64/20261128-0615-ro"
      --machine-seed "$MACHINE_SEED_TAR" --generation 20261128
      --flavor desktop --arch amd64 --tag 0615)
seedctl plan "${args[@]}"
sudo seedctl provision "${args[@]}" --confirm "$DEST_GPT_UUID"  # from plan
```

The example selects `image/desktop/amd64/20261128-0615` alongside its adjacent
`-ro` generation. The version must match the source basename and does not set
the hostname. To relocate the same generation, keep its version unchanged.

The command reads the sole native Type-1 entry from the actual source. It
verifies the full receive, prepares a writable dated slot with the same library
as `repart btrfs-install`, resets
identity on that slot, stages and checks the UEFI payload, then selects the
root and pins `debian-<version>.conf`. A running seed can relay its retained
generation and original machine seed archive; no ESP bundle is needed. The working/checkpoint record
lives under `DEST_TOP/.seedctl/install/`; `DEST_TOP/.seedctl/pair/current.json`
owns the committed selector pair. This path requires a blank destination.
For updates see the [update guide](/doc/mkosi/seedctl-update.md) and the
[pipeline review](/design/mkosi-kernel-sync/pipeline0.gpt62sol.md).
The [E qualification handoff](/design/seedctl/pair0.gpt62sol.md#rehearsal-evidence)
records the short-road guest and disposable recovery checks.

### Recover a pending first-install pair

Keep the destination offline. Mount its Btrfs ID 5 and ESP, then use
`status --disk … --top … --esp … --json` to see what is actually on disk.
For a matching `pending.json`, choose **one** of the two directions and use
its exact reviewed GPT disk UUID. Recovery needs caller-owned writable mounts;
it needs neither the original sender nor the saved plan.

```sh
sudo seedctl recover finish --disk "$DEST_DEVICE" --top "$DEST_TOP" \
  --esp "$DEST_ESP" --confirm "$DEST_GPT_UUID"
# Or, before committing selection:
sudo seedctl recover restore --disk "$DEST_DEVICE" --top "$DEST_TOP" \
  --esp "$DEST_ESP" --confirm "$DEST_GPT_UUID"
```

The only recognized states are ID 5 with neither file published, candidate ID
with neither, candidate ID with a discoverable entry but no pin, and candidate
ID with both. Recovery also checks the target epoch, slot/parent and actual
boot files. A different root, file content, missing artifact, competing
entry, or inconsistent journal is a refusal, not permission to overwrite.
Do not boot while pending: a published entry may already be discoverable
even without `loader.conf`. `finish` completes or finalizes selection;
before commit it checks that the offline clone is still armed and does not
reset identity. `restore` unpublishes the pin and entry, then restores ID 5.
It leaves the staged bytes and subvolumes; it does **not** restore an OS or make
the disk blank. If the terminal `current.json` or `restored.json` has already
been written and pending still exists, only that outcome can be finalized.
Without durable pending intent there is nothing for `recover` to do. Do not
delete a claim/checkpoint merely to force a retry.

**Prior boot qualification (2026-11-19):** A minimal Debian A booted under OVMF and
ran its installed `repart`, `seedctl plan` and `seedctl provision` against
disposable B. B then booted with A detached. Both `seedctl status --live`
reports matched the running slot and entry to their defaults, with matching
kernel modules; both guest probes returned `USB_BOOT_CHECK_FAILURES=0`.
Root FS UUIDs and generated machine IDs differed; both retained RO receives
had stream UUID `04218a06-23f9-c14c-b40b-39790caf0fe3`. Receipts are in
`.test-agent/seedctl-qualification/runs/{from-A1,B-alone}`. The fixture used
the real 7.3.4 kernel and staged initrd. `systemd-firstboot.service` was
masked for unattended qualification: this tests PID 1 identity generation,
not the service's interactive questions. The physical stick was not involved.

## Runtime handling

The shared postinst replaces the duplicated desktop/desktop-tree mise installers.
It installs mise publicly for later provisioning and installs official Node
through mise into `/opt/compfuzor-toolkit/`. `MKOSI_TOOLKIT_NODE` defaults to
major `26` (it was `24` until 2026-11-26); operators can pin a full release.
Major-only selection and latest
mise are not reproducible release pins.

Wrappers use `/opt/compfuzor-toolkit/bin/node` directly, without changing the
system Node or depending on root's/user's PATH, shell activation, or sudo-user
runtime discovery. Mise installation uses isolated config/data/install/state
paths and a toolkit working directory.
Config loading, environment loading, and hooks are disabled for these explicit
mise install/where commands.

The postinst runs a typed expression inside the guest with
`--input-type=module-typescript`, then runs the shipped command wrappers'
`--help` paths and verifies required system executables. A Debian Node version
string alone would miss builds without native TypeScript support. A failing
probe fails the build. Mise downloads support x86-64 and arm64; other
architectures fail explicitly. The existing default package sets remain
amd64-oriented; this is not a claim of full arm64 image support.

Actual image construction needs network access to GitHub and Node downloads;
`seedbuild.ts build` enables network for these variants. This work did not download,
build, provision, mount, format, or boot an image.

## Mount options before target identity

The generic utility is useful before an image has a final filesystem UUID
or machine identity. Select the **target file and target policy** explicitly:

```sh
mount-options plan --fstab /mnt/target/etc/fstab --mount / --assert compress=zstd:7
mount-options status --fstab /mnt/target/etc/fstab --spec /path/to/target-policy.json
```

The policy file is a JSON object keyed by target mount point, for example:

```json
{"/": {"assert": ["compress=zstd:7"]}}
```

The editor requires existing fstab entries or an explicit `.mount` fragment
and declared lookup paths. It does not discover or invent target identity or
apply options live. Both this include and `seed-machine.opt.pb` install the
same command and `/opt/mount-options` sources, with no desired policy. See
[mount-options](/doc/mount-options/README.md) for the supported unit subset.

The [fleet compression playbook](/compress-etc-fstab.etc.pb) uses this utility.
Its install/apply/uninstall lanes are not added to image provisioning: they can
carry fleet-specific rootflags and live remount behavior. Boot cmdline policy,
including any `rootflags=`, is a separate target-specific action.

## Copy a Btrfs snapshot without installing a system

Create an ordinary `archive` directory on the destination's mounted Btrfs top
level (ID 5). Use distinct single-device filesystems, canonical absolute paths,
and trusted, quiescent RO snapshots. Append `--dry-run --json` to preview with
no writes. Apply requires root:

```sh
sudo seedctl replicate --source /mnt/src/nov18 --top /mnt/dest --into archive --full
sudo seedctl replicate --source /mnt/src/nov19 --top /mnt/dest --into archive \
  --parent /mnt/src/nov18 --received-parent /mnt/dest/archive/nov18 --json
```

Transfer is plain protocol 2. `--compress any` (the default) requires a
receiver mount compression policy; `--compress zstd:3` requires that exact
setting, and `--compress none` waives the check rather than changing the mount.
Both parents must be immutable and match by stream identity; incremental never
falls back to full. The verified RO destination is the product. No ESP, OS
files, selector changes, marker or writable slot are needed. Inspect the
attempt under `TOP/.seedctl/replicate/` after failure; nothing is automatically
pruned or retried. For a deployed seed use the [paired update lane](/doc/mkosi/seedctl-update.md),
not a root-only selector change.

## Prepare a slot without selecting it

Start with a read-only subvolume already on the destination, for example the
completed `replicate` output above. Use canonical absolute paths and keep the
trees, devices and mounts quiescent. Each command flushes and verifies its own
work, releases the lock and exits; you can unmount between commands. Do not
edit or expose the candidate as a live root while preparing it.

**1. Populate a writable slot.** This works on bare, single-device Btrfs with
no GPT, ESP, OS files or `repart` installation. Mount the Btrfs top level
read-write (`subvolid=5`); the RO source must be below that same mount. An
ordinary RO subvolume is enough, not necessarily a receive or a snapshot.

```sh
sudo seedctl slot install --top "$DEST_TOP" --from "$DEST_TOP/image/superbfowle/amd64/20261119-workshop-ro" \
  --generation 20261119 --flavor superbfowle --arch amd64 --tag workshop --json
SLOT="$DEST_TOP/image/superbfowle/amd64/20261119-workshop"
```

Check the observed default IDs, the local RO parent UUID, the distinct RW slot
UUID/ID, and the adjacent `.20261119-workshop.install.json` record. `complete`
means populated, not configured or bootable. Neither an existing slot nor a
record is overwritten. If you only needed a writable data tree, stop here.

**2. Personalize a fresh seed candidate.** Only for a caller-mounted seed GPT
disk (BIOS reservation, vfat ESP, swap and architecture root), currently
unselected (Btrfs default ID 5, no published entry or pin). Mount the ESP
read-write at a separate path, even though configure only inspects it. Pass
the reviewed whole disk, preferably by its stable `/dev/disk/by-id/` alias.
No other mounts, active swap or holders on that disk. The slot must be
unchanged since the standalone install, with the
recorded local RO parent at the recorded relative path. The freshness check
uses the Btrfs generation, so even access-time updates can look like edits.
Use a `noatime` top-level mount if you need to browse the fresh slot before
configuring it.

```sh
sudo seedctl slot configure --disk "$DEST_DEVICE" --top "$DEST_TOP" \
  --esp "$DEST_ESP" --slot "$SLOT" --profile seed-first-install \
  --machine-seed "$MACHINE_SEED_TAR" --json
```

This creates `/efi` and the persistent machine, home and homed stores when
absent. Each uses `<type>/<flavor>/<arch>/<version>`; home and homed keep their
creation version across image changes. Machine packages are installed into
their own subvolumes from the separately rendered archive, not copied from
the slot. The machine mount uses the family-local `current` link. Configure masks the Btrfs
healer, replaces `/etc/fstab` with the root and swap lines, writes the mount
units for the persistent stores into the slot's `/etc/systemd/system/` with
their enablement symlinks, and arms first boot **in the child only**. Review
the [identity losses](#arm-first-boot-on-a-clone) before running
it. This is not an update policy or a way to re-identify an existing machine.

On an installed seed, use `seedctl machine install` with the offline disk,
ID-5 and ESP handles, its GPT confirmation, a newer `--version`, and a
trusted `--machine-seed` archive. It snapshots the previous machine store,
recreates the three package subvolumes and their public command files, and
then advances `current`. It preserves ordinary local drift and leaves the old
machine revision intact. It refuses extra nested machine subvolumes rather
than silently omitting them from the nonrecursive snapshot. It changes neither
the image selection nor the home/homed stores.

### The mount policy: what is a unit and what stays fstab

seedctl expresses the slot's mounts as systemd unit files, which
`systemd.mount`(5) itself prefers for tooling: direct units remove the
`systemd-fstab-generator`(8) translation layer without changing the
mechanism underneath. What `What=` names is the same durable identity the
fstab spells `PARTUUID=`, written as udev's `/dev/disk/by-partuuid/` link so
systemd's device unit exists and the mount waits for the partition instead
of racing udev.

Two entries cannot leave fstab. The root line, because the initrd mounts the
selected Btrfs default sub-volume before the main manager runs — a mount
unit never establishes `/` — and `systemd-remount-fs.service`(8) applies
this line's options to the already-mounted root afterwards. Swap, because
`systemd-fstab-generator` maps the one line onto swap.target activation
exactly, while a `.swap` unit's file name would embed the device identity in
the name itself, and the fstab file must exist for the root line anyway.

Everything else is a unit, each enabled under
`/etc/systemd/system/local-fs.target.requires/` so a missing or broken store
fails the boot loudly rather than shadowing it with an empty directory:

| Unit | What it mounts | Hard or lazy, and why |
| --- | --- | --- |
| `run-machine.mount` | the dated machine subvolume at `/run/machine`, with `compress=zstd:5,ssd,noatime` on new installs | Hard; the staging mount the five binds require |
| `opt.mount`, `srv.mount`, `var-local.mount`, `etc-opt.mount`, `usr-local.mount` | binds of the corresponding trees in `/run/machine` | Hard: machine-local tools, data and configuration; a failure must not leave services writing into the slot's empty mountpoints |
| `home.mount` | the `home` sub-volume at `/home`, `nodev,nosuid` | Hard: `systemd-homed`'s own units are `After=home.mount`, homed is activated at unpredictable times and PAM needs the store present; a failed mount must block login, not look like missing homes |
| `var-lib-systemd-home.mount` | the `homed` sub-volume at `/var/lib/systemd/home`, `nodev,nosuid,noexec` | Hard: homed's records and signing keys must exist before the daemon, or first boot synthesizes them in the slot's `/var/lib` and the next slot change loses them |
| `efi.mount` + `efi.automount` | the ESP at `/efi`, `umask=0077` | Lazy: the ESP is touched only by boot-loader updates; this keeps the automount semantics the previous fstab line's `x-systemd.automount` had, and vfat I/O stays out of the boot path |

The bind mounts inherit the staging mount's Btrfs options, so writes through
`/opt` compress exactly as the root filesystem does. The per-user homes homed
creates are nested inside `/home` and activated by homed itself; only the
backing mounts are seedctl's.

**3. Stage the exact boot closure onto an empty ESP.** The generation's own
Type-1 entry supplies the kernel and ordered initrds. Seedctl writes a new
version-named entry without a cmdline. The kernel, modules and loader must
match in the slot and its RO parent.

```sh
sudo seedctl boot stage --disk "$DEST_DEVICE" --top "$DEST_TOP" \
  --esp "$DEST_ESP" --slot "$SLOT" --json
```

Keep the returned `ready-v1-…` ID and record path. Readiness records the
observed target, configuration, and hashed staged files (including temporary
entry/pin); it does **not** select a pair or prove boot. The default remains
ID 5, no `.conf` entry or `loader.conf` pin is published, and no EFI variables
are written. The canonical fallback EFI executable **is** discoverable by
firmware, so leave this disk out of the boot order until selection.

**4. Select the ready pair.** Keep the disk offline and confirm its GPT disk
UUID. This accepts a checked standalone C-ready record and uses the same pair
writer as `provision`. It does not arm identity a second time.

```sh
sudo seedctl activate --candidate "$READY_ID" --disk "$DEST_DEVICE" \
  --top "$DEST_TOP" --esp "$DEST_ESP" --confirm "$DEST_GPT_UUID"
```

An ordinary local RO parent suffices to activate. To use this disk as a future
automatic live seed, its checked parent must also satisfy live discovery's
immutable send-source and uniqueness requirements. When it does not, prepare
and supply an explicit sendable, complete RO generation. Do not flip
the root alone using `repart` or rerun `provision` to adopt a prepared slot.

**Inspect after a stop or interruption.** Use the printed record paths and
these read-only probes on the re-mounted target (replace `$RO` with the
recorded parent under `$DEST_TOP`):

```sh
sudo btrfs subvolume show "$RO"
sudo btrfs property get -ts "$RO" ro
sudo btrfs subvolume show "$SLOT"
sudo btrfs subvolume get-default "$DEST_TOP"
sudo ls -la "$DEST_ESP/loader" "$DEST_ESP/loader/entries"  # may not exist yet
sudo jq . "$RECORD_PATH"
```

Compare the reported staged SHA-256 and byte counts with `sha256sum` and
`stat -c %s` on each ESP-relative path. Configure and stage keep separate
`intent.json`, `complete.json` and, on observed errors, `failure.json` under
`TOP/.seedctl/prepared/SLOT-UUID/{configure,stage}/`. Intent without completion,
or any failure, blocks that phase and is not success; the tool retains partial
files and does not retry, roll back, or clean up. Inspect the actual default,
loader state and affected paths before deciding what to do; do not delete
evidence merely to force a rerun. A record is evidence, not a restart plan.

## Arm first boot on a clone

From the builder or a rescue system, mount the intended **writable, offline root
slot** (not the Btrfs top level or a read-only receive parent) and run:

```sh
seedctl identity plan --root /mnt/target
sudo seedctl identity arm --root /mnt/target
```

This writes `uninitialized` to the target's `/etc/machine-id` and removes its
copied D-Bus ID, SSH host keys, random seed, systemd credential secret, and
persistent journals. Back up anything you need first. SSH clients will see a
new fingerprint; encrypted credentials tied to the old host secret must be
reissued. The reset preserves account passwords, `authorized_keys`, hostname,
locale, the cloud-init enable/disable policy, and disk UUIDs.

Keep the target quiescent. The tool refuses unsafe path components, mounted
descendants, hardlinked cleanup files, and read-only roots on apply. A failed
apply may have removed some stale data; inspect the report. Do not re-arm a
slot that may have booted. The legacy standalone `identity.sh` remains shipped
for other consumers; do not use its `--generate` mode as a synonym for arming.

Unmount and **boot normally**. PID 1 sees `uninitialized`, generates a machine
ID, and evaluates `ConditionFirstBoot=yes`. On the provisioned Debian desktop,
the SSH socket pulls in `sshd-keygen.service`, and D-Bus's tmpfiles rule recreates
its machine-ID symlink. `first-boot-complete.target` is an ordering milestone,
not a trigger. An empty machine-ID file doesn't arm first-boot units, and
`systemd-firstboot --reset` isn't needed. `systemd-firstboot.service` may still
prompt for settings the image didn't supply. After boot, check
`systemd-id128 machine-id`, `systemctl status sshd-keygen.service ssh.socket`,
and `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` (with OpenSSH installed).

## Layout and upgrade boundaries

**Desktop's raw image stays flat btrfs.** Shipping repart does not adopt the
dated-slot layout, change the filesystem default, rewrite a bootloader, or alter
its ESP/root/first-boot growth definitions. `desktop-tree` remains an OS directory,
not a boot-ready deployment. The existing `disk` sample keeps its universal-kit
layout. See [btrfs delivery and root slots](/doc/btrfs/README.md) for how portable
trees, explicit slot installation, target configuration, and activation differ.

Compfuzor regeneration does not prune old output. Existing generated configs can
retain the obsolete disk-local repart and identity payloads and desktop-local postinsts; these
could mask the shared tools or execute duplicate installers. `seedbuild.ts build`
refuses those known stale locations. Inspect and explicitly retire them, or
render into a fresh kit. On an in-place upgrade, also retire any previously
generated `bin/image.sh` yourself. A new render ships no alias and does not
delete old installation files.

## Verification

Run the focused suite without building images:

```sh
python3 -m pytest -q tests/integration/test_mkosi_toolkit.py
node --test tests/seed-clean/build.test.ts
python3 -m pytest -q tests/integration/test_mkosi_identity.py
ansible-playbook mkosi.src.pb --syntax-check
sh -n files/mkosi/toolkit.postinst.sh
```

The opt-in [native integration](/tests/integration/seedctl-native.sh) uses only
new sparse loop images in a private mount namespace. It checks non-OS full,
incremental and re-send replication, bare Btrfs slot install, the configured
and ready standalone stops, and `provision` through paired selection on a
separate blank disk. This test uses nonbootable fixture payloads; the earlier
OVMF run above is separate evidence.

```sh
sudo unshare --mount --propagation private bash tests/integration/seedctl-native.sh "$(node -p process.execPath)"
sudo unshare --mount --propagation private bash tests/integration/seedctl-access-native.sh "$(node -p process.execPath)"
```

The suite renders into isolated scratch roots with fetch/install/run/service/link
lanes bypassed; checks canonical payloads and shared prerequisites; uses mkosi's
actual parser for include discovery; exercises the real repart renderer through
`seedbuild.ts build` with mkosi execution mocked; checks postinst success/failure with downloads and
chroot mocked; and runs the actual compression processors on an explicit fixture.
These checks establish packaging and safety boundaries, not successful downloads,
guest runtime installation, hardware boot, or a real target's compression state.
