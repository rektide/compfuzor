---
type: Design
title: disk-usage — what deleting a path set actually reclaims
description: Design for a read-only disk-usage analysis tool in the disk-cleanup subsystem - two tiers (portable stat+FIEMAP, privileged btrfs-exact), what each existing measure really means, and the measurements that changed the brief's premises.
resource: /design/disk-cleanup/usage0.glm54.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.4', at: 2026-11-25}
sources:
  - resource: 'opencode://ses_deb906ae1ffeANPgBuDV4UzULg'
    title: Design note for the disk-usage analysis tool - all measurements and the design itself
  - resource: /design/disk-cleanup/usage-log.md
    title: Work log - commands, outputs and the order things were found
  - resource: /files/disk-cleanup/lib.ts
    title: House conventions of the disk-cleanup bins and the duBytes upper-bound claim this note proposes to correct
  - resource: /disk-cleanup.opt.pb
    title: How the subsystem deploys its bins, units and status - what a new tool would plug into
  - resource: /design/disk-cleanup/disk-cleanup.glm53.md
    title: Design history of the subsystem and the "upper bounds" wording carried by every bin
  - resource: /files/disk-cleanup/status-archive.ts
    title: The read-only status bin - where sizes are cached and reported, and the only bin that might consume the new tool
  - resource: /files/disk-cleanup/src-clean.ts
    title: Where "upper bound on what unlinking frees" is stated to the operator (excerpt)
  - resource: /files/disk-cleanup/rust-aggressive.ts
    title: Second consumer of duBytes and the upper-bound wording (excerpt)
  - resource: /files/disk-cleanup/archive-move.ts
    title: Third size path in the subsystem - shells out to du (excerpt)
  - resource: /files/disk-cleanup/pnpm-prune.ts
    title: Fourth consumer of du-based sizes (excerpt)
  - resource: /btrfs-backup.src.pb
    title: Precedent for shipping a Rust binary through a .src.pb playbook
  - resource: /layerfs.src.pb
    title: Precedent for a Rust lane with vendored dependencies and build notes
  - resource: /term-preserver.opt.pb
    title: Precedent for a first-party Rust binary shipped through an .opt.pb playbook with the Rust lane
  - resource: /isols.src.pb
    title: Small .src.pb shape with RUST_LOCKED and RUST_COPY
  - resource: /jj-waltz.src.pb
    title: .src.pb shape for a first-party fork
  - resource: /hyalo.src.pb
    title: Minimal .src.pb shape
  - resource: /wispctl.src.pb
    title: Playbook naming rule - filenames must stay dot-free in their last two segments
  - resource: /usage.src.pb
    title: Name-collision check - an unrelated playbook already called usage
  - resource: /vars/common.yaml
    title: The Rust lane scripts (build-rust.sh, install-rust.sh) and the directory bases they install into
  - resource: /vars/types/src.yaml
    title: Where .src.pb deployments live
  - resource: file:///home/rektide/archive/kdave/btrfs-progs/cmds/filesystem-du.c
    title: Column semantics of btrfs filesystem du, confirmed and cross-checked to the byte
  - resource: file:///home/rektide/archive/kdave/btrfs-progs/cmds/inspect.c
    title: How btrfs-progs resolves a logical address to inodes and an inode to paths
  - resource: file:///home/rektide/archive/kdave/btrfs-progs/common/tree-search.h
    title: Buffer layout btrfs-progs uses for the tree search ioctl
  - resource: file:///home/rektide/archive/kdave/btrfs-progs/common/filesystem-utils.c
    title: lookup_path_rootid - the unprivileged call that returns a file's subvolume id
  - resource: file:///usr/include/linux/fiemap.h
    title: FIEMAP UAPI structs and flag values
  - resource: file:///usr/include/linux/btrfs.h
    title: btrfs UAPI - search key, logical-inode and inode-paths argument structs
  - resource: file:///usr/include/linux/btrfs_tree.h
    title: On-disk format - file extent item, extent item and the two data-reference items
  - resource: file:///usr/local/src/linux/fs/btrfs/fiemap.c
    title: Kernel FIEMAP implementation (Linux 7.3 source) - fe_length is the uncompressed length
  - resource: file:///usr/local/src/linux/fs/btrfs/ioctl.c
    title: Capability checks on TREE_SEARCH, LOGICAL_INO and INO_PATHS
  - resource: file:///usr/local/src/linux/fs/btrfs/backref.c
    title: btrfs_is_data_extent_shared - what the SHARED flag does and does not mean
  - resource: file:///usr/local/src/linux/fs/btrfs/inode.c
    title: Where inode bytes grow by a delalloc range's logical length (st_blocks is uncompressed)
  - resource: file:///usr/local/src/linux/fs/ioctl.c
    title: Generic FIEMAP helper - flag synthesis and the SYNC flag
  - resource: file:///usr/local/src/linux/fs/iomap/fiemap.c
    title: Where the generic helper sets FIEMAP_EXTENT_SHARED (XFS reflink)
  - resource: https://docs.rs/btrfs-uapi/latest/btrfs_uapi/
    title: btrfs-uapi crate overview - license, dependencies, module list
  - resource: https://docs.rs/btrfs-uapi/latest/btrfs_uapi/fiemap/struct.FileExtentInfo.html
    title: What the crate's FIEMAP wrapper returns
  - resource: https://docs.rs/btrfs-uapi/latest/btrfs_uapi/inode/index.html
    title: Crate wrappers for logical-inode, inode-paths and subvolume id
  - resource: https://docs.rs/btrfs-uapi/latest/btrfs_uapi/tree_search/index.html
    title: Crate wrapper for the tree search ioctl
  - resource: https://docs.rs/crate/btrfs-uapi/latest/source/Cargo.toml
    title: Crate manifest - bindgen build-dependency, no feature flags
  - resource: https://crates.io/api/v1/crates/btrfs-uapi
    title: Crate index entry - release history and licenses per version
---

# disk-usage: what deleting a path set actually reclaims

*Design only.* This note specifies a **read-only** analysis tool for the
[disk-cleanup subsystem](/disk-cleanup.opt.pb) and the decisions behind
it. No product code, playbook, or installation changed. Claims marked
**measured** come from a throwaway unprivileged probe run today on this
host (kernel `7.1.0-debplus.1`, `/` on btrfs with `compress=zstd:7`);
[the work log](/design/disk-cleanup/usage-log.md) records every command
and output, including the three places where the brief's premises did
not survive measurement.

## The operator's three questions

### Does `du` already handle holes and used space?

**Holes — yes.** `du` reports `st_blocks × 512`, and a hole is never
allocated. **Measured:** a 64 MiB file with one 4 KiB block written
reports 4,096 B; a truncate-only 16 MiB file reports 0. Across the
readable part of `.test-agent`, apparent size is 1,706 GiB and `du`
reports 1,022 GiB — `du` already ignores some 684 GiB of holes.

**Used space — one kind of it, with two large blind spots.**
`st_blocks × 512` is the size of a file's allocated extents,
*uncompressed*, counted *once per copy*:

- **Sharing.** Every reflink or snapshot copy is counted in full. That
  is the 1.46 TiB: the same on-disk extents, once per name.
- **Compression.** On btrfs `st_blocks` is the uncompressed size.
  **Measured:** a 64 MiB compressible text file reports 67,112,960 B —
  its uncompressed length rounded up to one 4 KiB block — while its
  extents span at most 19.7 MiB on disk.
- **Hardlinks** are counted once per `du` traversal, which is right, but
  `du` cannot say whether a name *outside* the set also holds the
  blocks.

So `du` is an upper bound on reclaim, as [`lib.ts`](/files/disk-cleanup/lib.ts)
already says — but for one more reason than its comment gives, and it
is a very loose one: 1,022 GiB against a physical footprint of at most
44.9 GiB in the part of `.test-agent` I could read.

### Must compression be btrfs-specific?

It splits in three:

| aspect | portable? | evidence |
|---|---|---|
| knowing an extent *is* compressed | yes — `FIEMAP_EXTENT_ENCODED` | set by btrfs and f2fs (kernel source); **measured** on btrfs |
| the extent's **on-disk size** | **no — btrfs-specific *and* privileged** | `fe_length` is the uncompressed length (**measured** + source); the exact figure is `disk_num_bytes`, readable through `BTRFS_IOC_TREE_SEARCH`, which returned `EPERM` unprivileged (**measured**) |
| which algorithm (zstd, zlib, lzo) | no — btrfs-specific | the file extent item's `compression` byte (UAPI header) |

Unprivileged, and on any filesystem, the tool can bound a compressed
extent's on-disk size from above — and no better.

### Can this be cross-filesystem, and how far?

**The core, yes.** `stat` and `FS_IOC_FIEMAP` are VFS-level calls. The
analysis that matters most for the motivating tree — *is this shared
space held by copies inside the set?* — needs nothing else, and it
works on any filesystem that reports `FIEMAP_EXTENT_SHARED` with
physical addresses.

| layer | works on | btrfs-specific? | privileged? |
|---|---|---|---|
| apparent / allocated / hardlink counts (`stat`) | everything **measured**: btrfs, vfat, tmpfs, NFSv4 | no | no |
| holes, preallocation, sharing, in-set dedup (FIEMAP) | filesystems implementing FIEMAP — see below | no | no |
| subvolume id (`BTRFS_IOC_INO_LOOKUP`) | btrfs | yes | no (**measured**) |
| exact on-disk size and algorithm of compressed extents | btrfs | yes | **yes** |
| *who else* holds a shared extent | btrfs | yes | **yes** |

FIEMAP is implemented by btrfs, ext4, XFS, f2fs, OCFS2, GFS2, EROFS,
nilfs2, NTFS/ntfs3, overlayfs and the SMB client (Linux 7.3 source:
every `.fiemap =` assignment). It is **not** implemented by vfat, tmpfs
or NFS — **measured**: all three returned `EOPNOTSUPP` here, which is
the fallback's trigger. Of those filesystems, `SHARED` is set only by
btrfs, OCFS2 and the generic iomap helper (which XFS uses for reflink
extents); `ENCODED` only by btrfs, f2fs, and that helper for encrypted
data.

No ext4 or XFS is mounted on this host, so their behaviour is cited
from source, not measured.

## Today's numbers, and why two tools mislead in opposite directions

The brief opened with `.test-agent`: `du` says 1.46 TiB,
`btrfs filesystem du -s` says Exclusive 18.34 GiB and Set shared
46.08 GiB.
Each figure is wrong in a different direction:

| figure | value | error |
|---|---|---|
| `du -s` | 1.46 TiB | **overstates** — one count per reflink copy, uncompressed |
| `btrfs fi du` Exclusive | 18.34 GiB | **understates** — space shared with a sibling *inside* the set counts as 0 |
| Exclusive + Set shared | 64.42 GiB | a valid upper bound; itself slightly high, because shared *compressed* extents are measured at logical length |

The lower bound is the surprising one: it is far too low. **Measured**,
unprivileged, on the part of `.test-agent` my user can read (191,140
files, 9.3 s warm):

| | |
|---|---|
| what `du` counts (allocated) | 1,021.8 GiB |
| — of which preallocated, never written (`UNWRITTEN`) | 829.8 GiB |
| — of which compressed, by uncompressed length | 12.7 GiB |
| unique physical footprint (an upper bound) | 44.9 GiB |
| — referenced by nothing else | 6.27 GiB |
| — shared | 38.6 GiB |
|   …of which referenced **2+ times inside the set** | **38.4 GiB** |
|   …of which referenced exactly once in the set | 0.97 GiB |

Nearly all of the shared space is held by the tree's *own* copies. One
31.7 GiB extent set is referenced **17 or more times** inside
`.test-agent`; it is essentially the seed fixture's: all 76,499 of
`forward-fixture.raw`'s extents are referenced inside the readable set,
99.1% of them at least 17 times (at most 81), and 46 readable files
there have exactly the fixture's size. The two 32 GiB fixtures beside
each other in `seedctl-update/v2-native.Uvfa8x` are reflink twins:
76,452 extents, 31.988 GiB of common physical ranges. Each reports
Exclusive 0, as if a stranger held all of it; each is held by the
other.

## 1. The question the tool answers

> *If I delete this path set, how much space comes back, and why is the
> rest held?*

Deleting names frees an on-disk extent only when the **last reference**
to it goes away. References come in five kinds, and each is visible
differently:

| what holds an extent | `stat` / FIEMAP | with `CAP_SYS_ADMIN` |
|---|---|---|
| another hardlink of the same inode | **countable**: `st_nlink` exceeds the names found in the set | names via `BTRFS_IOC_INO_PATHS` |
| a reflink copy or dedup match, in any subvolume | only as `SHARED` | referencing (root, inode, offset) via the extent tree's `EXTENT_DATA_REF`, or `BTRFS_IOC_LOGICAL_INO` |
| a snapshot of an ancestor subvolume | only as `SHARED` | "through a shared tree block" via `SHARED_DATA_REF`; the roots via `LOGICAL_INO` |
| the set itself — two files in it share the extent | **countable**: the same `fe_physical` appears twice | same |
| an open descriptor on an already-unlinked file | never (not reachable by path) | never — outside this tool's scope |

**Measured:** a plain hardlink pair is *not* flagged `SHARED`, and
`btrfs filesystem du` calls it fully Exclusive although unlinking one
name frees nothing. Only a tool that compares names found with
`st_nlink` can see that. And `SHARED` is a boolean: btrfs sets it for
reflinks *or* when the leaf is shared through a snapshot
(`btrfs_is_data_extent_shared`), and never says who.

So the tool reports an **interval with named reasons**, per set:

| bucket | meaning | freed by deleting the set? |
|---|---|---|
| **exclusive** | allocated, no other reference, all hardlinks inside the set | certainly |
| **self-shared** | `SHARED`, and referenced at least twice inside the set | possibly — if nobody outside also holds it |
| **held** | `SHARED`, referenced exactly once inside the set | no — another holder is outside the set |

Reclaim lies between *exclusive* and *exclusive + self-shared*. The
unprivileged tier computes all three but cannot close the gap; the
privileged tier can, by naming the referencers.

**Where "who else" is knowable — and is not.** Unprivileged: nowhere.
Every call that reveals another referencer or an on-disk size is
gated on this kernel (**measured**, each `EPERM`; source agrees):

| call | needs | source |
|---|---|---|
| `BTRFS_IOC_TREE_SEARCH` / `_V2` | `CAP_SYS_ADMIN` | `fs/btrfs/ioctl.c:1624`, `:1655` |
| `BTRFS_IOC_LOGICAL_INO` / `_V2` | `CAP_SYS_ADMIN` | `:3290` |
| `BTRFS_IOC_INO_PATHS` | `CAP_DAC_READ_SEARCH` | `:3232` |

An independent confirmation: `compsize` itself refuses to run
unprivileged here (`SEARCH_V2: Operation not permitted`).

Two things no tier can know: space held by open descriptors on deleted
files, and holders that appear after the walk. The output is a
snapshot and should say so.

## 2. What each existing measure means

Everything below was **measured** on fixtures under
`.test-agent/disk-usage/fixtures/` unless marked *source* or *header*.
`filefrag` (e2fsprogs 1.47.4) agreed with the probe on every fixture.

| measure | what it is | holes | compression | sharing |
|---|---|---|---|---|
| apparent size (`st_size`) | file length | counted | ignored (logical) | ignored |
| `st_blocks × 512` — `du`, `lib.ts` `duBytes` | allocated extent length, **uncompressed** | excluded ✓ | **not handled** — reports uncompressed size | **not handled** — each copy counted |
| FIEMAP `fe_logical` | file offset of an extent | a hole is a gap, or nothing at all | — | — |
| FIEMAP `fe_length` | **uncompressed** length of the file extent item | excluded ✓ | **not handled** | not handled |
| FIEMAP `fe_physical` | on-disk address (`disk_bytenr + offset`) | — | identity only | **identity**: equal addresses are one extent |
| `FIEMAP_EXTENT_SHARED` | multiply referenced, or leaf shared with a snapshot | — | — | boolean only |
| `FIEMAP_EXTENT_ENCODED` | extent is compressed (or encrypted) | — | **detected**, not sized | — |
| `FIEMAP_EXTENT_UNWRITTEN` | preallocated; reads as zero; occupies disk | — | — | — |
| `FIEMAP_EXTENT_DELALLOC` (+`UNKNOWN`) | dirty; not yet allocated | — | — | — |
| `FIEMAP_EXTENT_DATA_INLINE` (+`NOT_ALIGNED`) | data inside a metadata leaf; no data extent | — | — | — |
| `BTRFS_EXTENT_DATA` → `btrfs_file_extent_item` | `num_bytes` (uncompressed) vs `disk_num_bytes` (on-disk); `disk_bytenr` 0 = hole; `compression` | explicit ✓ | **exact** | per reference |
| `BTRFS_EXTENT_ITEM` (`refs`) | total references to one on-disk extent | — | — | **count** |
| `BTRFS_EXTENT_DATA_REF` | (root, inode, offset, count) | — | — | **names** the referencer |
| `BTRFS_SHARED_DATA_REF` | (parent tree block, count) | — | — | says "via a snapshot", not who |

Reading notes — fixture behaviour **measured** today; the remarks on
`btrfs filesystem du` are from its source:

- **Plainly: no portable measure handles compression.** `du`, FIEMAP
  and `btrfs filesystem du` all report the uncompressed size. Only the
  file extent item's `disk_num_bytes` is on-disk, and it is privileged.
- **Holes are handled by `st_blocks`, and by FIEMAP only implicitly.**
  A hole is the absence of an extent: a 64 MiB file with one written
  block maps to one 4 KiB extent, and a truncate-only file maps to
  **zero extents**. A consumer must pair "no extents" with `st_size`.
- **`UNWRITTEN` is allocated.** `fallocate -l 16M` reports 16 MiB in
  `du` and in FIEMAP; deleting frees it. 829.8 GiB of the readable
  `.test-agent` is this.
- **Dirty data is invisible to `btrfs filesystem du`.** Its
  `SKIP_FLAGS` drops `DELALLOC` from *both* columns. **Measured:** a
  4 MiB file still dirty reports Total 0 there and 4,194,304 in `du` —
  an *under*count until flushed. `FIEMAP_FLAG_SYNC` resolves it by
  forcing writeback.
- **Inline data.** A 36-byte file maps to one extent with
  `physical 0, length 4096` and flags `ENCODED|DATA_INLINE`: inline
  data can be compressed too (this one is), so `ENCODED` must be read
  *after* excluding `DATA_INLINE`. `du` charges 4 KiB; `btrfs fi du`
  charges 0; the data lives in a metadata leaf.
- **Hardlinks did not set `SHARED`** on a plain pair.

One correction to the brief's framing: `BTRFS_EXTENT_DATA` items (key
108) — the ones carrying `num_bytes` versus `disk_num_bytes` — live in
each subvolume's **file tree**, keyed by inode. The **extent tree**
holds `EXTENT_ITEM` (168) and the two reference items (178, 184), keyed
by on-disk address (`/usr/include/linux/btrfs_tree.h`).

`btrfs filesystem du`'s columns, confirmed from
`cmds/filesystem-du.c`: Total = Σ `fe_length` skipping `UNKNOWN`,
`DELALLOC` and `DATA_INLINE`; Exclusive = Total − Σ `fe_length` of
`SHARED` extents; a directory's Set shared = the union of its `SHARED`
extents' physical ranges (for a single-file argument it is simply the
Σ of that file's `SHARED` lengths). Nowhere does it ask whether another
referencer lies inside the set.

## 3. Tiers

### (a) Portable — `stat` + FIEMAP

**Calls.** `lstat`, directory reads, `FS_IOC_FIEMAP`; optionally
`BTRFS_IOC_INO_LOOKUP` for the subvolume id (btrfs only; skipped on
`ENOTTY`).

**Computes, per set.** Apparent and allocated bytes; holes (the
difference); preallocated, compressed, inline and pending bytes; every
file's extents; then, over the union of physical addresses, the three
buckets of section 1 with a count of in-set references per shared
extent. One FIEMAP per inode, hardlinks deduped.

**Degrades.** FIEMAP → `EOPNOTSUPP`: fall back to `st_blocks` only,
with holes inferred from `allocated < apparent`, and say so in the
output. On a filesystem that never sets `SHARED` (ext4) every bucket
but exclusive is empty, correctly.

**Answer it gives.** *Frees at least E; up to E + S if nobody outside
the set holds S; H stays.* For compressed extents the byte counts are
upper bounds.

**Cost.** Metadata reads only. **Measured:** 5.8–15.8 s wall,
unprivileged, for 191,140 files and 40,500 directories holding 1,021
GiB of references; 4.5 s for a single 32 GiB file of 76,499 extents.

### (b) btrfs-exact — the extent tree, privileged

**What it adds over (a):**

1. **Exact on-disk size** of every compressed extent, with its
   algorithm — turning "12.7 GiB by uncompressed length" into a number,
   and enabling a per-algorithm ratio table.
2. **Referencer identity.** `EXTENT_DATA_REF` gives (root, inode,
   offset); a referencer is in-set when its (root, inode) was visited —
   no path lookup needed. `SHARED_DATA_REF` says "through a snapshot";
   `LOGICAL_INO` names the roots.
3. **Closing the interval.** Self-shared resolves into *freed with the
   set* (every reference in-set) or *held*, with the holder named.
4. **True reference counts** (`EXTENT_ITEM.refs`) — the one blind spot
   of tier (a): an extent referenced twice in-set *and* once outside.

**What it costs:**

- **Privilege.** `CAP_SYS_ADMIN` on this kernel, so it runs as root over
  user-owned trees — symlink and race hygiene become real requirements
  (`O_NOFOLLOW`, never trusting a path twice).
- **Decoding the on-disk format.** Little-endian, `__packed__` structs.
  My probe got four hand-written values wrong on the first attempt
  (section 5).
- **Runtime.** One tree search per distinct shared on-disk extent —
  about 115,000 in the readable `.test-agent` — plus `LOGICAL_INO` for
  snapshot-held ones.
- **Cannot be exercised unprivileged**, so its tests need a privileged
  runner.

**Recommendation.** Build (a) first and ship it; add (b) behind an
`--exact` flag as a second slice. Tier (a) already answers the largest
part of the motivating question.

## 4. Compression: `fe_length` is not on-disk

**The brief's inference is refuted.** That `du` and `btrfs fi du`
agreed to 0.01% was never evidence that `fe_length` is on-disk: both
report the *uncompressed* size, so they agree by construction.

**Measured**, on `zstd-big.txt`, 64 MiB of compressible text on the
`compress=zstd:7` root filesystem:

| | bytes |
|---|---|
| `st_size` | 67,108,884 |
| `st_blocks × 512` | 67,112,960 |
| Σ FIEMAP `fe_length` (513 extents, 512 of them `ENCODED`) | 67,112,960 |
| `btrfs filesystem du -s --raw` Total | 67,112,960 |
| physical-range union (an upper bound on on-disk) | 19.7 MiB |
| free space consumed, two further 64 MiB files of the same kind (noisy; see the [log](/design/disk-cleanup/usage-log.md)) | on the order of 20 MiB each; ceilings 26.0 and 22.6 MiB |

The raw extents show it directly: extents that are neighbours in the
file can sit 24–28 KiB apart on disk while each reports a 128 KiB
length.

**Source** (Linux 7.3 tree, `fs/btrfs/fiemap.c`, `extent_fiemap()`):
`extent_len = extent_end - key.offset` (line 734) is what every regular
extent emits (lines 781–783); a compressed extent only gains
`FIEMAP_EXTENT_ENCODED` (747–748). The on-disk length is never
reported. That `st_blocks` matches is consistent with
`fs/btrfs/inode.c:2732`, which adds a delalloc range's *logical* length
to the inode's bytes.

**Consequences for the design:**

- Report compressed extents in three columns: *uncompressed length*
  (portable), *on-disk upper bound* (portable: the physical-range union,
  clipping each range at the next physical start), *on-disk exact*
  (`--exact` only).
- Never sum `fe_length` of `ENCODED` extents into an on-disk total. The
  physical-range union is an upper bound and can sit well below the
  uncompressed figure: on my fixtures directory the union of non-shared
  ranges is 213.3 MB against 303.1 MB of uncompressed length, because
  compressed files' logical-length ranges overlap. It is still only a
  bound, never a measurement.
- An unprivileged estimate exists but I would not ship it as fact:
  where a file's extents were allocated back-to-back, the distance
  between consecutive physical starts *is* the on-disk size (24–28 KiB
  per 128 KiB here, about 5:1). It is an inference with an assumption,
  and the free-space measurement is too noisy on this host (±19 MB per
  30 s from other activity) to confirm it to better than a factor of
  two.

**Scope of the evidence.** Semantics were read in 7.3 source and
measured on the running 7.1 kernel only.

## 5. Implementation shape

### The options

| | **A. first-party Rust binary** via a `.src.pb` playbook | **B. TypeScript bin** in `files/disk-cleanup/` wrapping external commands | **C. hybrid** — A, plus TS bins consuming its JSON |
|---|---|---|---|
| can detect self-sharing | yes — reads physical addresses directly | **no** — `btrfs fi du --raw` prints no addresses; `filefrag -v` does, one process per file | yes |
| dependencies | none for tier (a) — **measured**: the probe is std-only | the tools it wraps; `compsize` is root-only here | A's |
| speed | one process; **measured** 5.8–15.8 s over 191k files | ~190k `filefrag` spawns, plus text parsing | A's |
| fits the house pattern | yes — 77 `.src.pb` playbooks use the Rust lane | yes for style ("stdlib only"), no in substance | partly |
| cost | a new repo, publication, a second deployment path | none to speak of | A's, plus coupling |
| failure mode | a second binary to keep in step with the bins | silently weaker report | bins must fall back when the binary is absent |

**Recommendation: A**, built so that C is possible later — the binary
emits JSON, and the existing bins go on using `duBytes` until someone
chooses to wire it in.

**Why not B.** I know of no ioctl binding in Node core and did not
find one, so a TypeScript bin cannot call FIEMAP itself (unverified by
test), and the subsystem's "stdlib only" rule forbids a native addon.
It could only wrap `filefrag`/`btrfs filesystem du`, which costs a
process per file and still cannot see in-set sharing without parsing
`filefrag -v`. It is the quickest route to a *weaker* report.

### Shipping

The house pattern for Rust binaries is a `.src.pb` playbook: it clones
`REPO` under `/usr/local/src/<name>`, and the Rust lane's
`build-rust.sh` / `install-rust.sh` build with `cargo build --release`
and place the binary in `/usr/local/bin` (a symlink, or a copy with
`RUST_COPY: true`) — see [btrfs-backup.src.pb](/btrfs-backup.src.pb)
and [vars/common.yaml](/vars/common.yaml). A first-party alternative
exists: [term-preserver.opt.pb](/term-preserver.opt.pb) ships a
`rektide/` Rust binary through an `.opt.pb` with the same lane. I
recommend `.src.pb`, as the brief framed it; folding the build into
`disk-cleanup.opt.pb` would make a subsystem that needs only Node also
need a Rust toolchain.

A new playbook would be `disk-usage.src.pb`. `usage.src.pb` is already
taken by an unrelated project, and playbook names must stay dot-free
in their last two segments ([wispctl.src.pb](/wispctl.src.pb) records
why).

### `btrfs-uapi`, and what using it would take

The operator's understanding was that the crate is in the local archive.
It is not (nothing matching under `~/archive`, `~/wiki`, `~/src`). From
its documentation and index entry:

| | |
|---|---|
| version, license | 0.13.0; MIT OR Apache-2.0 (0.6.0 onward — earlier 0.x were GPL-2.0-only) |
| age | first released 2026-03-25; 13 versions since; pre-1.0 |
| dependencies | `nix`, `btrfs-disk`, `bitflags`, `uuid`; an **unconditional `bindgen` build-dependency** (no feature flags) — libclang at build time |
| relevant modules | `fiemap`, `inode` (`lookup_path_rootid`, `logical_ino`, `ino_paths`, `subvolid_resolve`), `tree_search` (`tree_search`, `_v2`, `_auto`) |

**Assessment.** It is a good fit for tier (b) and for nothing else:

- Its `inode` and `tree_search` wrappers cover exactly the privileged
  calls, with cursor handling and safe types.
- Its FIEMAP wrapper returns only `total_bytes`, `shared_bytes` and the
  shared ranges — `btrfs filesystem du`'s semantics, so it inherits both
  problems above (the self-sharing blind spot and uncompressed lengths). It
  exposes no per-extent flags, so a tool needs its own FIEMAP call
  regardless.
- For tier (a) it is the wrong dependency: btrfs-only, and it drags
  `bindgen` into a cross-filesystem binary.

**Using it would take:** adding `btrfs-uapi` and `btrfs-disk` as
pinned dependencies; a committed `Cargo.lock` with `RUST_LOCKED: True`
in the playbook; libclang declared in `PKGS` (present on this host:
versions 21–23); Rust ≥ 1.88; and accepting a crates.io fetch at build
time or vendoring (the [layerfs.src.pb](/layerfs.src.pb) precedent
vendors under the repo).

**Versus hand-written structs.** My probe is the evidence. With no
crate at all the portable tier is real and small: one `extern "C"`
`ioctl` declaration, two one-line `unsafe` calls, two ioctl numbers and
the FIEMAP field offsets — about 65 lines. But the layouts for the
*privileged* calls produced four wrong values on the first attempt
(search-args size 104 vs 112, which yields a wrong ioctl number; two
64-vs-56 struct sizes; and the `__packed__` `btrfs_file_extent_item`
offsets, 21/29/37/45, not 24/32/40/48). One surfaced, as a misleading
`ENOTTY`; the other three only by cross-checking against the installed
UAPI headers with a 60-line C program.

**Lean.** Hand-write tier (a) — with that C cross-check kept as a test.
For tier (b), do not hand-write: take `btrfs-uapi` + `btrfs-disk`
behind a cargo feature, or, if a dependency is unwelcome, commit
`bindgen` output generated once from `/usr/include/linux/btrfs*.h`
(`bindgen` is on this host). I would choose the crate and pin it; the
countervailing risk is its youth and API churn.

## 6. Interface sketch

One binary, no subcommands needed. **There is no `--apply` and no deletion path**;
the first output line says so.

```
disk-usage [OPTIONS] [PATH]...            read-only: what deleting PATH... would free
  --json            machine-readable (schema below)
  --bytes           raw byte counts instead of binary units
  --top N           list the N largest self-shared and held files
  --per-dir[=DEPTH] roll the summary up per directory
  --one-file-system stop at mount and subvolume boundaries (st_dev changes)
  --sync            FIEMAP_FLAG_SYNC: flush dirty data before mapping (default off)
  --exact           btrfs extent-tree tier: on-disk sizes and who holds shared extents
                    (needs CAP_SYS_ADMIN; otherwise explains and exits 1)
```

Human output — the real figures from the readable part of
`.test-agent`, in the layout I would ship:

```
disk-usage — read-only: reports what deleting a path set would free; it deletes nothing
set: /home/rektide/src/compfuzor/.test-agent   btrfs, subvolume 260, FIEMAP, exact: off
191,140 files, 40,500 directories; 6,580 hardlinked names counted once
512 unreadable entries are in no total (169 root-owned directories)

what is there                      uncompressed bytes
  apparent                                  1706.1 GiB
  allocated (what du reports)               1021.8 GiB
    preallocated, never written              829.8 GiB
    compressed (on disk smaller; --exact)      12.7 GiB
    pending (dirty) or inline                  0.46 GiB
  holes (apparent minus allocated)           684.2 GiB

what deleting this set frees        uncompressed bytes; an upper bound where compressed
  certainly            no other reference        6.27 GiB
  possibly, with set   shared inside the set   38.39 GiB
  never                held from outside        0.97 GiB
  between 6.27 and 44.67 GiB — du would have said 1021.8 GiB
```

Conventions follow [`lib.ts`](/files/disk-cleanup/lib.ts): long flags
in kebab-case, binary units (KiB, MiB, GiB) as its `human()` prints
them, and exit **0** ok (including a partial result, always flagged),
**1** runtime failure (nothing measured; `--exact` without privilege),
**2** usage error.

JSON, one object per run (sketch):

```json
{
  "schema": 1,
  "paths": ["/home/rektide/src/compfuzor/.test-agent"],
  "filesystem": { "type": "btrfs", "fiemap": true, "exact": false },
  "files": 191140, "directories": 40500, "errors": 512, "partial": true,
  "bytes": {
    "apparent": 1831882429832,
    "allocated": 1097181847552,
    "unwritten": 890997329920,
    "encoded_logical": 13583917056,
    "pending_or_inline": 490651648,
    "freed": 6737068032,
    "self_shared": 41222930432,
    "held_outside": 1038917632,
    "footprint_upper": 48210325504
  }
}
```

The numbers are the prototype's real output for that run; the field
names are the proposed schema.

`--per-dir` exists because one number for a 191k-file tree does not say
*where* to look; `--top` names the files worth a human's attention.

## 7. How it plugs in

- **`disk-cleanup.opt.pb` — no functional change.** The Rust binary
  ships through its own playbook. Add one README bullet under a new
  "Analysis" heading so the subsystem's documentation points at it, and
  note that it is built elsewhere.
- **`lib.ts` "upper bounds" — correct the reason, keep the claim.**
  `st_blocks × 512` is an upper bound on reclaim for two independent
  reasons, and today's comment gives one. Proposed wording for the
  header and `duBytes`:
  > sizes are block usage (`st_blocks × 512`, `du -s` parity) — upper
  > bounds on reclaim, because shared (reflink or snapshot) copies are
  > each counted in full and because, on btrfs, `st_blocks` is the
  > **uncompressed** size. For a tighter answer run `disk-usage`.
- **Status bins — leave alone in the first slice.** `status-archive.ts`
  is the read-only bin that reports sizes, and its `.du+jsonl` caches
  would need a schema version to carry anything new.
  The later step, if wanted, is C: a `reclaim` field from
  `disk-usage --json` via the existing `capture()` helper, falling back
  to `duBytes` when the binary is absent.
- **New:** `disk-usage.src.pb`.

Nothing here touches a deletion path or the pnpm-prune timer.

## 8. Verification plan

**Fixtures**, made by a test script in scratch on a `compress=` btrfs
filesystem, each with its expected result (**measured** today):

| fixture | how | expected |
|---|---|---|
| plain | write incompressible data | allocated = Σ `fe_length` = footprint; `SHARED` only if copied |
| sparse | `truncate`, write one block | one extent; `du` = block size |
| all-hole | `truncate` only | zero extents; allocated 0 |
| prealloc | `fallocate` | one `UNWRITTEN` extent; allocated |
| compressed | write compressible text | every extent `ENCODED`; Σ `fe_length` = `st_blocks × 512` ≫ footprint |
| reflink | `cp --reflink=always` | both `SHARED`; same `fe_physical`; *self-shared* |
| hardlink | `ln` | same inode, `nlink` 2; **not** `SHARED`; exclusive only when both names are in the set |
| inline | 36-byte file | `DATA_INLINE`; excluded from totals |
| dirty | write, map immediately | `DELALLOC`, reported as pending; resolved by `--sync` |
| snapshot | privileged step — a snapshot of a throwaway subvolume | `SHARED` with exactly one in-set reference → *held* |

**Cross-checks**, each against an independent implementation:

| property | checked against | result today |
|---|---|---|
| per-file Total | `btrfs filesystem du -s --raw` | equal to the byte on 8 files individually, and on the 22-file directory total |
| set "Set shared" | same, third column | equal to the byte (38,252,544) |
| allocated | `du -B1` | equal to the byte (475,504,640) |
| flags and addresses | `filefrag -v` | equal on every fixture |
| self-shared lower bound | the forward/rollback fixture pair | 31.988 GiB in common |
| in-set multiplicity | the fixture's own extent list | all 76,499 extents present; 99.1% referenced 17+ times |
| `--exact` on-disk sizes | `sudo compsize` (operator-run) | not yet exercised |
| `--exact` referencers | `sudo btrfs inspect-internal logical-resolve` | not yet exercised |
| on-disk of a fixture set | delete it in a throwaway subvolume; compare the free-space change | not yet exercised |
| no deletion | `strace -f -e trace=unlink,unlinkat,rmdir,rename,renameat` over a full run | `strace` is installed |

**A regression test I would insist on.** My probe's first version
resumed multi-batch FIEMAP at `fe_logical + fe_physical` instead of
`fe_logical + fe_length`, and silently truncated every file with more
than 128 extents. Any file with more extents than one buffer must be in
the suite, and its Total must equal `btrfs filesystem du`'s.

**Degrade path.** vfat, tmpfs and NFS each return `EOPNOTSUPP` here
(**measured**) and are usable as live fallback tests without creating
anything.

Also worth testing: the interval-union arithmetic against a brute-force
oracle, and that a walk interrupted mid-tree reports `partial` rather
than a smaller total.

## 9. Risks and open decisions for the operator

**Decisions**

1. **Privilege.** Is tier (b) wanted at all, given it means running as
   root over user-owned trees? My lean: ship tier (a) unprivileged and
   make `--exact` an explicit `sudo` invocation — as
   `btrfs filesystem du` was used today.
2. **Dependency policy** for a first-party Rust crate. Tier (a) needs
   none. For tier (b): `btrfs-uapi` (pinned, locked, libclang at
   build) or committed `bindgen` output. This also decides whether
   `clap` and friends are acceptable, against the bins' "stdlib only"
   rule.
3. **Name and publication.** `disk-usage` is a working name; the repo
   would live under `~/src/` and, by the house default, publish to
   public GitHub before a playbook can clone it.
4. **Deployment path:** a separate `.src.pb` (recommended) or the Rust
   lane inside `disk-cleanup.opt.pb` (`term-preserver.opt.pb`
   precedent).

**Findings that may change cleanup plans** — the operator's to act on,
not this tool's:

5. **The 32 GiB fixtures are reflink twins**, and the fixture's extent
   set appears 17+ times inside `.test-agent`. Deleting *all* the
   copies together reclaims real space; deleting one reclaims almost
   none. Whether anything outside `.test-agent` also holds those
   extents is unknown.
6. **829.8 GiB of the readable `.test-agent` is preallocated, never written** extent.
   If those images need not be preallocated, that may be the largest
   lever in the tree.
7. **169 directories under `.test-agent` are root-owned** and were
   invisible to this walk. The rest of the parent's 1.46 TiB — some
   440 GiB beyond my 1.02 TiB — was not visible to me; I did not
   establish that those directories account for all of it.

**Risks**

8. **A snapshot is not a promise.** Holders can appear after the walk;
   an open descriptor keeps deleted space alive. The output must carry
   its timestamp and say "at the time of the walk".
9. **Subvolumes inside a set.** `.test-agent` contains 14. Deleting
   them needs `btrfs subvolume delete` as root — this filesystem is
   mounted without `user_subvol_rm_allowed` — so part of the "possible"
   reclaim needs a step `rm -rf` cannot perform. The tool should list
   them.
10. **Kernel-version variance.** `fe_length` semantics were read in 7.3
    and measured in 7.1; older kernels may differ, and the tool should
    detect rather than assume.
11. **Privileged walking** (tier (b) only): symlink races and
    `TOCTOU` over millions of user-controlled paths.
12. **Scope creep toward deleting.** The tool's value is that it cannot
    delete; keep it that way, and let the existing bins keep their
    `--apply`.
13. **qgroups** are, as I understand them and did not check today, the
    kernel's own per-subvolume exclusive accounting — in *logical*
    bytes, and only when quotas are enabled. I would not enable quotas
    for this.

## What was verified, inferred, and not determined

**Verified by measurement on this host**

- The permission boundary: `EPERM` unprivileged for tree search (own
  subvolume and extent tree), logical-to-inode and inode-to-paths;
  FIEMAP, `stat` and subvolume-id lookup work.
- `fe_length` and `st_blocks` are the uncompressed size; the Total of
  `btrfs filesystem du` equals both to the byte.
- Every FIEMAP flag class on a fixture; holes are unreported; a
  fully sparse file returns zero extents.
- A plain hardlink pair is not `SHARED` and is called Exclusive by
  `btrfs filesystem du`.
- The probe reproduces `btrfs filesystem du`'s Total and Set shared to
  the byte on a mixed directory.
- FIEMAP returns `EOPNOTSUPP` on vfat, tmpfs and NFSv4.
- The forward/rollback fixtures are reflink twins; the readable
  `.test-agent` is 99.4% self-shared; the in-set multiplicity
  histogram, and the fixture's own extents in it (all 76,499 present,
  99.1% at 17+).
- Hand-writing the ABI produced four wrong values: one surfaced as a
  misleading `ENOTTY`, the rest only through a cross-check.
- `filefrag` and `compsize` are installed (the brief said not).

**Inferred — from source, not exercised**

- What the extent-tree items would return: every call that reads them
  was `EPERM`, so the tier (b) design rests on the UAPI headers and
  btrfs-progs' source.
- ext4, XFS, f2fs and OCFS2 behaviour: which filesystems implement
  FIEMAP and set `SHARED`/`ENCODED` comes from the Linux 7.3 source;
  none is mounted here.
- The on-disk size of a compressed extent: bounded above by FIEMAP,
  estimated by free space to within about a factor of two, never read
  exactly.

**Could not determine**

- Whether anything *outside* `.test-agent` holds its shared extents.
- The contents of the 169 root-owned directories.
- Behaviour on kernels other than 7.1, or on ext4/XFS.
- Snapshot sharing as a measured fixture: creating one would have left
  a subvolume only root can delete.
- Peak memory of the full walk (the shell's figure was not credible).

## References

- Work log: [usage-log.md](/design/disk-cleanup/usage-log.md)
- Subsystem: [disk-cleanup.opt.pb](/disk-cleanup.opt.pb),
  [lib.ts](/files/disk-cleanup/lib.ts), history in
  [disk-cleanup.glm53.md](/design/disk-cleanup/disk-cleanup.glm53.md)
- Rust lane: [vars/common.yaml](/vars/common.yaml),
  [btrfs-backup.src.pb](/btrfs-backup.src.pb),
  [term-preserver.opt.pb](/term-preserver.opt.pb)
- btrfs-progs (archived, commit `6797ce76`):
  `cmds/filesystem-du.c`, `cmds/inspect.c`
- Kernel source, local Linux 7.3 tree at `/usr/local/src/linux`:
  `fs/btrfs/fiemap.c`, `fs/btrfs/ioctl.c`, `fs/btrfs/backref.c`,
  `fs/btrfs/inode.c`, `fs/ioctl.c`
- UAPI headers on this host: `/usr/include/linux/fiemap.h`,
  `/usr/include/linux/btrfs.h`, `/usr/include/linux/btrfs_tree.h`
  (package `linux-libc-dev` 7.3.4-1)
- [`btrfs-uapi` on docs.rs](https://docs.rs/btrfs-uapi/latest/btrfs_uapi/)
- Probe and fixtures: `.test-agent/disk-usage/` (gitignored scratch)
