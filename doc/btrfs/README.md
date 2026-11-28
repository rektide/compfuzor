---
type: Guide
title: Btrfs image delivery and root slots
description: How portable mkosi trees, repart-managed root slots, compression policy, and explicit boot activation fit together.
resource: /doc/btrfs/README.md
status: draft
modified: {by: 'model:openai/gpt-6.2-sol#xhigh', at: 2026-11-28}
sources:
  - resource: opencode://ses_ddea3ac5cffeN381JlPS7Zb1qE
    title: Adopt the rendered seedbuild command for native console and desktop tree builds
  - resource: opencode://ses_ddef448f4ffeBTh1mlmN2tUH8a
    title: Point to the generic mount-options utility shipped in the toolkit
  - resource: opencode://ses_e32716cfaffe6v8rL74zNWqxKK
    title: Linked the commissioned USB deployment and incremental APT replication trial
  - resource: opencode://ses_e5f71206effeDzieTUO8ZOUuzg
    title: Build slot/image tools with independent reviews, then adopt a native btrfs build profile separate from richer deployment workflows
  - resource: /mkosi.src.pb
    title: Portable desktop-tree build and disk-image configuration
  - resource: /files/mkosi/machine-install.ts
    title: Existing machine installation and tree replication mechanisms
  - resource: /repart.opt.pb
    title: Repart kit, slot scheme, disk drafts, and default selection
  - resource: /compress-etc-fstab.etc.pb
    title: Fleet compression declarations and fstab tooling
  - resource: /files/repart/README.md
    title: Implemented slot preparation, installation methods, and completion-record safeguards
  - resource: /doc/mkosi/toolkit.md
    title: Shared image include, private TypeScript runtime, mount-options, and isolated packaging checks
  - resource: /tests/integration/test_mkosi_toolkit.py
    title: Native profile composition, directory-build profile selection, and fail-closed subvolume behavior
  - resource: opencode://ses_e5377d8a3ffeXcHbgs6h58nZDi
    title: Independent midway and final scope reviews, plus confirmation that the empty-slot activation blocker was resolved
---

# Btrfs image delivery and root slots

**A build needs an OS subvolume, not a dated deployment slot.** Replication,
installation into a destination slot, target configuration, and activation are
separate operations that can compose into a deployment flow.

This guide records the toolkit's purpose and boundaries. Command-level usage
lives with the [repart kit](/repart.opt.pb) and [mkosi playbook](/mkosi.src.pb).
Work in this build run is not evidence that an installed slot boots on hardware.

The [workstation USB deployment receipt](/doc/btrfs/usb-deployment.md) records
the subsequent real-device installation and incremental APT snapshot trial,
with explicit distinctions between completed transfer and boot verification.

## The pieces

| Piece | Meaning and owner |
| --- | --- |
| Build tree | A complete OS directory produced by mkosi's `desktop-tree` variant. It has no final disk or deployment slot identity. |
| Filesystem top level | Btrfs subvolume ID 5. Mount this view to address the slot rack; a mount of the current OS root is not necessarily this view. |
| Root slot | A subvolume at filesystem path `/root/<flavor>/<arch>/<YYYYMMDD>`, following the repart kit's scheme. |
| Home slot | An optional subvolume at `/home/<flavor>/<YYYYMMDD>`. Creating it alone does not arrange for the OS to mount it at `/home`. |
| Installed tree | An OS tree populated into a destination root slot. Installation does not promise boot readiness. |
| Default selection | A filesystem property changed by `repart btrfs-default`; it is not a bootloader installation or a way to select a different physical drive. |
| Compression policy | Desired settings for new writes, represented by the compression toolkit's declarations and boot/mount configuration. |

For example, if the filesystem top level is mounted at `/mnt/target`, the
slot's host-visible location is:

```text
/mnt/target/root/superbfowle/amd64/20261105
```

The OS in that subvolume sees its own directory tree as `/` when mounted as
root. Its `/root` is the root user's home inside the OS; it is not the
filesystem's slot rack.

## Build an OS subvolume first

`sudo bin/seedbuild.ts build console` and `sudo bin/seedbuild.ts build desktop-tree` request mkosi's native
`btrfs` profile, which sets `UseSubvolumes=yes`. Mkosi creates build roots as
btrfs subvolumes and uses snapshots for tree copies where possible; the output is a
subvolume. There is no slot preparation, deployment date, or root-mount change
in this operation. Workspace and output locations need btrfs support; explicit
`yes` rejects failure rather than silently producing an ordinary directory.

The profile lives at `mkosi.profiles/btrfs/mkosi.conf` and is independently
selectable with `mkosi --profile=btrfs`, including alongside other profiles.
`UseSubvolumes` is universal in mkosi: a main-level profile works and applies
across the selected build graph; an individual subimage cannot own that setting.
Other wrapper variants do not automatically select the profile. An explicit
CLI override can still change its setting.

The subvolume inherits the backing filesystem's effective compression policy
for new writes. The image's fstab does not control host-side build writes.
Creating a subvolume neither requires another compression configuration layer
nor justifies automatically remounting the builder filesystem.

## Install a tree into a destination slot

After installing [repart.opt.pb](/repart.opt.pb), with the destination
filesystem already mounted at `/mnt/target-top` using `subvolid=5`:

```sh
R=/opt/repart-main/bin/repart
# Optional: prepare an empty root slot; add --home only if wanted.
sudo "$R" btrfs-prepare /mnt/target-top 20261105 --arch amd64
# Populate that slot, or create it directly if preparation was skipped.
sudo "$R" btrfs-install /mnt/target-top 20261105 --arch amd64 \
  --from /usr/local/src/mkosi-git/var/output/mkosi-desktop-tree
"$R" btrfs-subvols /mnt/target-top --arch amd64
```

The date is an explicit destination identity, not an automatic build timestamp.
Use the intended target architecture; there is one slot per flavor, architecture,
and day. Default `--method auto` copies with reflinks where possible and real
copy otherwise. `--method snapshot` explicitly requests a same-filesystem
snapshot and requires an absent slot, not a prepared empty one.

Occupied slots are refused. Installation retains a sibling attempt record;
failed/interrupted installations are not silently overwritten, and
`btrfs-default` refuses their selection. It also refuses empty slots, including
prepared-empty and completed-empty slots, and skips those slots for `latest`.
Nonempty and successfully installed still do not mean boot-ready. See the
[slot command guide](/files/repart/README.md) for methods, record recovery,
source constraints, and the mocked-versus-real verification boundary.

## Operations stay separate

1. **Build:** `sudo bin/seedbuild.ts build desktop-tree` produces the portable OS subvolume.
   Native mkosi subvolume creation is not a deployment-slot or send/receive
   lifecycle contract.
2. **Prepare/install:** operate on an already-mounted, explicitly selected
   btrfs filesystem. Establish the scheme and populate a root slot. No disk
   formatting or implicit default selection belongs here.
3. **Configure for the target:** establish filesystem identity, mount policy,
   machine identity, and any separate home mounting. Do not copy the builder
   host's fleet mount declarations into an unidentified image.
4. **Prepare boot:** arrange the target's ESP/bootloader/kernel artifacts and
   kernel command line. This depends on the destination and boot method.
5. **Activate:** deliberately select a prepared slot. Explicit `subvol=` or
   `subvolid=` mount options, including `rootflags=`, can override the
   filesystem default and defeat a switch if they still select an old slot.

Fresh disks have an additional **partition/format** operation before slot
installation. The repart kit already separates its disk-layout preview from
the explicit write. Existing btrfs filesystems need not be repartitioned to
acquire a new root slot.

## Different uses of the same tools

| Situation | Useful assembly |
| --- | --- |
| Try a build locally | Install into a spare slot and inspect or run it without changing the default. |
| Install onto another btrfs disk | Copy the tree into that filesystem's slot; configure target identity and boot there. |
| Prepare a fresh disk | Use the repart disk-layout operation, then populate a slot, including a deliberately prepared empty slot. |
| Maintain an already-slotted system | Add a new slot, verify its configuration, and explicitly activate it. Retain old slots until deliberately removed. |
| Replicate to another host | Send/receive retained read-only snapshots, then make a writable deployment slot. A received snapshot is not automatically a boot-ready installed system. |
| Run a machined container | Use the machine store; a container does not need to become the disk's default root. |

## Copying is not always zero-copy

Same-filesystem subvolume snapshots can avoid copying file data. A directory
on the same filesystem can use reflinks. Across filesystems, installation
requires a real data copy or an independently managed send/receive operation.
Neither snapshots nor reflinks recompress existing extents.

Subvolume snapshots are not recursive snapshots of nested subvolumes. Separate
home/data subvolumes, live mounts, and source/destination overlap need explicit
handling rather than an assumption that a directory-shaped source is a fully
self-contained artifact.

## Compression tools are not activation

The [shared image toolkit](/doc/mkosi/toolkit.md) packages `repart` and
[`mount-options`](/doc/mount-options/README.md) for `desktop`, `desktop-tree`, and
`disk`. It uses the canonical source payloads and a private official Node
runtime, with build-time guest executable/TypeScript probes. Existing generated
configs can retain older per-image payloads; the image wrapper refuses those
known conflicting locations rather than deleting them. Use the packaging guide
for deliberate regeneration and runtime details.

The [compression playbook](/compress-etc-fstab.etc.pb) currently declares known
fleet hosts and edits options on existing fstab entries. Its processor accepts
an explicit fstab path, allowing offline file edits without a live remount.
Shipping those processors in an image does not establish its root fstab entry,
final hostname, boot arguments, or a target-specific compression declaration.

Compression controls new writes; it does not rewrite old data. Btrfs mount
policy also needs filesystem-wide consideration: slots sharing one filesystem
are not independent compression-policy sandboxes. Do not remount a shared
host filesystem merely to configure an offline slot.

## Build-run boundaries

Commissioned here: safe preparation/installation into repart-compatible slots,
and useful repart/compression tools inside the images. Verification starts with
mocked command tests and isolated rendering, not writes to live host disks.

Further work remains explicit: boot-readiness checks and ESP deployment,
target-specific fstab creation, home/data layout policy, received-snapshot
promotion, and real disposable-filesystem/boot testing. Automatic deletion,
snapshot pruning, formatting during installation, and default changes during
installation are not part of this toolkit slice.

### Existing image variants and entry points

The `disk` sample already declares dated root/home subvolumes through the
canonical repart definitions. **The `desktop` raw image still uses a flat
btrfs root in this slice.** Shipping the maintenance toolkit there does not
move that OS into a slot or change its boot layout. Aligning the raw desktop
layout remains separate work; the slot-installer path here serves directory
tree delivery.

Use the repart toolkit as the root-slot installation entry point. The older
`tree-install` multicall mode in `machine-install.ts` is an arbitrary-path
installer, not a scheme-aware root deployment workflow; its backing check and
snapshot/reflink assumptions still need attention before wider use. Machined
installation remains distinct and does not need to select a filesystem default.

### Independent review and verification

[Astra's independent midway and final reviews](opencode://ses_e5377d8a3ffeXcHbgs6h58nZDi)
supported the separation of portable builds, slot installation, and activation.
It identified source mount boundaries and selection of incomplete slots as
pre-completion safety requirements; these were returned to the slot builder.
The final review also required refusal of empty root slots, including those
created by preparation or by copying an empty source. All three safeguards are
implemented. Astra inspected the last correction and closed its blocker; no
further scope/purpose blocker was identified for this bounded toolkit slice.

- Slot builder: **78 CLI tests passed**, with mocked btrfs operations and real
  archive copies; Node/Ansible syntax and guide checks also passed.
- Image toolkit builder: **nine focused tests passed** covering isolated Ansible
  rendering, native mkosi include parsing, token preservation, stale-overlay
  refusal, mocked guest runtime probes, and real offline compression processing.
- Parent: reran those nine packaging tests after concurrent changes to the
  canonical compression processor and generation helpers; all passed. Those
  other changes were left untouched. Checked the installed mise CLI supports
  the installer's configuration/environment/hook isolation flags, and checked
  this guide and the root reading map for links and provenance.

These checks do not demonstrate real btrfs snapshot/reflink ioctls, an actual
cross-filesystem deployment, successful toolkit downloads/guest installation,
or boot readiness. No real image build, btrfs/boot exercise, or toolkit runtime
download was performed in this run. Those are the next operational evidence
steps before relying on this toolkit for a machine cutover.

The subsequent build-subvolume correction uses native mkosi profiles rather
than embedding build policy in the shell wrapper. **13 packaging/profile tests
passed**, including actual mkosi parsing of `btrfs` alone and composed with a
second profile through comma-separated and repeated flags, wrapper selection
for both directory variants, and native
mkosi's refusal to fall back on a simulated non-btrfs filesystem. This still
does not substitute for a real image build.
