---
type: Guide
title: Mounted btrfs slot preparation and tree installation
description: Install an independently built portable directory tree into an explicit dated root slot without formatting, activation, or automatic replacement.
resource: /files/repart/README.md
status: active
generated: { by: 'model:openai/gpt-6.1-sol#high', at: '2026-11-05' }
sources:
  - resource: opencode://ses_e150719e5ffefVD8Rt4TRLlE37
    title: Seed first-install format profile and two disposable layout writes
  - resource: opencode://ses_e537ac5d8ffeI5UMtKLgPM5BKA
    title: Implemented mounted-slot preparation and installation, retained attempt records, source-mount refusal, incomplete/empty-slot activation guards, and focused tests
  - resource: /files/repart/repart.ts
    title: CLI implementation and inline help
  - resource: /repart.opt.pb
    title: Toolkit deployment and full installed usage guide
  - resource: /tests/integration/test_repart_cli.py
    title: Mocked filesystem-operation safety tests and real archive-copy metadata tests
  - resource: /files/repart/defs/format.d/50-root.conf
    title: Existing fresh-filesystem profile precreates root and home skeletons
---

# Mounted btrfs slots

Build a portable directory tree independently, then **install it INTO** a
deliberate root slot. The toolkit owns the existing scheme:
`/root/<flavor>/<arch>/YYYYMMDD` and `/home/<flavor>/YYYYMMDD`.
It does not require building at the eventual installation path.

## Use

For a **fresh seed destination**, use `repart format TARGET --profile seed`.
It produces a reviewed draft for `repart write DRAFT --confirm TARGET`:
1 MiB BIOS reservation, 640 MiB ESP, 6 GiB swap, remaining space as a
discoverable Btrfs root (minimum 8 GiB). This profile starts with no slots;
the snapshot installer will create the first writable one from a received RO
parent. Ordinary `format` keeps the precreated dated root/home layout below.
Two 16 GiB sparse images were previewed, written and checked with `sfdisk`:
partition starts were 2048, 4096, 1314816 and 13897728 sectors (512 B).

Install [repart.opt.pb](/repart.opt.pb), or run `node files/repart/repart.ts`
from this checkout. The installed executable is `/opt/repart-main/bin/repart`.
Mount an existing btrfs filesystem yourself with `subvolid=5`, or attach an
existing image with `repart loop-mount IMAGE --subvol /`.

```sh
R=/opt/repart-main/bin/repart
sudo "$R" btrfs-prepare /mnt/target-top 20261105 --arch amd64
sudo "$R" btrfs-install /mnt/target-top 20261105 --arch amd64 --from /srv/build/desktop-tree
```

Mount and date are required positional arguments. Both verbs require an exact
writable top-level btrfs mount without nested mounts. Root-only is the default;
`btrfs-prepare --home` also creates the matching home slot, but neither installs
home contents nor mounts it in the root tree. Installation never prepares home.
Flags override matching `REPART_*` variables; `REPART_DATE` does **not** supply
the destination date. `--flavor` and `--arch` share `subvol-path` rules.

Preparation creates absent subvolumes or reuses empty writable subvolumes,
including [repart's precreated skeletons](/files/repart/defs/format.d/50-root.conf).
It refuses ordinary directories, occupied slots, symlinked path components,
and existing installation records. Preparation is optional: installation can
create an absent root slot itself. Successful preparation prints one absolute
path per slot; installation prints only the absolute root slot path.

## Transfer methods

| `btrfs-install --method` | Contract |
| --- | --- |
| `auto` (default) | GNU archive copy; reflinks where supported, otherwise real copy, including across filesystems. |
| `copy` | Archive copy with reflinks disabled. |
| `reflink` | Require reflinks; unsupported or cross-filesystem cloning fails, without fallback. |
| `snapshot` | Writable btrfs snapshot; source must be a subvolume on the same filesystem without nested subvolumes. Destination must be absent. |

Snapshot mode does not delete an empty prepared slot. Use a copy method for
that slot. Copy methods preserve ownership, modes, hardlinks, symlinks,
timestamps, and xattrs, including capability xattrs when permitted. Run with
the privileges required by the source. Copy includes unmounted nested btrfs
subvolume contents as ordinary directories; it does not preserve their
subvolume structure. Snapshot mode rejects nested subvolumes instead of
silently omitting their contents.

Every method refuses source trees with mounted descendants. Keep source and
target quiescent and trusted. Lexical paths and existing directory inode/device
ancestry are checked for overlap, including simple mount aliases; arbitrary
alias reachability and concurrent mount/rename attacks are not proven safe.

## Completion, failure, and selection

Before changing a slot, installation exclusively creates the sibling
`.YYYYMMDD.install.json`. It remains as `complete`, `failed`, or `installing`
(interrupted). Any existing record blocks installation/preparation, even for
an empty slot. Failure retains partial contents and the record; inspect and
explicitly remove/rename both before starting again. Preparation failure can
also leave already-created slots. There is no replacement, resumption, or
automatic pruning. Direct installation is **not atomic publication or a
power-loss transaction**; never consume an incomplete slot.

`btrfs-default MOUNT DATE|PATH|latest` now also requires a writable top-level
mount to read those sibling records. Failed, installing, or invalid records
cannot activate; empty slots are also refused regardless of installation
record state. `latest` skips these candidates with diagnostics and fails if
none remain eligible. Nonempty completed and legacy/untracked slots remain
eligible. Contents, a completed copy, or a missing legacy record are not proof
of boot readiness. The older `btrfs-subvols` TSV inventories matching scheme
slots, including incomplete ones; it is not an eligibility list.

Preparation and installation never format, change defaults, alter boot files,
or mount/unmount anything. Changing the btrfs default property is atomic,
**not a whole-system rollback or boot-configuration transaction**. Explicit
boot/mount root selectors such as `rootflags=subvol=...` or `subvolid=...`
override it. Separate home/data and boot readiness remain separate concerns.

## Verification boundary

[Focused tests](/tests/integration/test_repart_cli.py) mock mount discovery and
btrfs mutations and use real GNU copies in isolated scratch directories. They
cover top-level/read-write/mount-boundary gates, unsafe paths, empty versus
occupied slots, metadata and hardlinks, retained failure/interruption records,
snapshot constraints, method argv, and default-selection guards.

No real btrfs image, reflink ioctl, cross-filesystem transfer, or boot activation
was exercised in this slice. Snapshot/reflink behavior beyond the command
contract needs an isolated image-level test before operational adoption. No
host device/default was changed.
