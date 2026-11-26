---
type: Design
title: disk-usage design — work log
description: Dated log of the design-only step for the disk-usage analysis tool - what was tried, what happened, what was learned, and what stays open.
resource: /design/disk-cleanup/usage-log.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.4', at: 2026-11-25}
sources:
  - resource: 'opencode://ses_deb906ae1ffeANPgBuDV4UzULg'
    title: Design step for the disk-usage analysis tool - every reading and measurement logged here
  - resource: 'opencode://ses_dec2d2142ffeBOruLx3LTVF33X'
    title: Parent session; operator decisions for the build, recorded in the 2026-11-26 entry
  - resource: 'opencode://ses_de92ad2b3ffeYyIFUc3rGnMwxS'
    title: Build step for the portable tier - the btrdu crate, its tests and cross-checks, the smoke test, and the Tangled publication, recorded in the 2026-11-26 build entry
  - resource: /design/disk-cleanup/usage0.glm54.md
    title: The design note this log supports
  - resource: file:///usr/local/src/linux/fs/btrfs/fiemap.c
    title: Kernel FIEMAP implementation in the local Linux 7.3 source tree - what fe_length, fe_physical and the ENCODED/SHARED flags mean
  - resource: file:///usr/local/src/linux/fs/btrfs/ioctl.c
    title: Capability checks on TREE_SEARCH, LOGICAL_INO and INO_PATHS
  - resource: file:///usr/include/linux/fiemap.h
    title: FIEMAP UAPI structs and flag values the spike was checked against
  - resource: file:///home/rektide/archive/kdave/btrfs-progs/cmds/filesystem-du.c
    title: Column semantics of btrfs filesystem du, cross-checked against the spike to the byte
  - resource: file:///home/rektide/src/rekon/tool/rust/src/check.rs
    title: Read only to learn what the document checker requires of frontmatter and sources
---

# disk-usage design — work log

Newest first. One session on 2026-11-25, times UTC, on kernel
`7.1.0-debplus.1` with `/` on btrfs (`compress=zstd:7`, subvol `/root`,
id 260). The design note is [usage0.glm54.md](/design/disk-cleanup/usage0.glm54.md).

Every measurement came from a throwaway probe under
`.test-agent/disk-usage/` (gitignored scratch; see
[Left behind](#left-behind)). Outputs are quoted inline below so the
evidence outlives the scratch. Nothing was deleted, mounted, or
written outside that scratch directory and the two design documents —
apart from the build artifacts of the mandated `rkt check` run in the
rekon checkout. `sudo` was used only for two commands from the brief's
allow-list: `btrfs subvolume list /` (five times) and
`btrfs inspect-internal dump-super /dev/nvme0n1p6` (once, first five
lines only — read-only and allow-listed by command, but it is a block
device, so it is recorded here; nothing below depends on it).

## 2026-11-26 ≈07:50–08:45 UTC — the crate and the portable tier, built

Written by a third session, in `~/src/btrdu`. Nothing below used `sudo`.
No block device was touched and nothing was mounted. Times UTC.

**Tried.** Build the portable tier of
[usage0.glm54.md](/design/disk-cleanup/usage0.glm54.md) as the crate
`btrdu`: `stat` plus `FS_IOC_FIEMAP`, unprivileged, falling back to
`st_blocks` where FIEMAP is not answered. Make the fixtures in the tests,
cross-check them against `du -B1`, `btrfs filesystem du -s --raw` and
`filefrag -v`, run a read-only smoke test on `.test-agent`, and prove with
strace that the binary writes nothing but stdout.

**Happened.** Six commits in `~/src/btrdu`: `init`, the scaffold removal,
the crate, the tests, one fix to the output, the README. `cargo nextest
run`: 19 passed, 0 skipped. `cargo clippy --all-targets`: no warnings.
Fixtures live under `~/.cache/opencode/tmp/btrdu-tests/` and are removed
by the test that made them; the fallback test reads an existing file on
the tmpfs under `/run/user/1000`; nothing was written to `/tmp`.

Cross-checks, each equal to the byte:

- The design session's fixtures, read-only (23 names, 21 inodes):
  `allocated` 479,698,944 = `du -B1`; `written + unwritten +
  encoded_logical` 479,686,656 = `btrfs filesystem du` Total;
  `self_shared + held_outside` 38,252,544 = Set shared.
- The tests' own fixtures (plain, sparse, all-hole, preallocated,
  compressed, reflink, hardlink, inline, dirty): each equals both tools.
  `filefrag -v` agrees on every address and flag, including the inline
  extent it prints in bytes.
- The regression the note insists on: 300 extents, more than one buffer
  of 256, report 1,228,800 B, the same as `btrfs filesystem du`'s Total.

The smoke test, read-only, on the readable part of `.test-agent`:

| | prototype | `btrdu` |
|---|---|---|
| files, directories, errors | 191,140; 40,500; 512 | 190,945; 40,500; 512 |
| allocated | 1097181847552 | 1097186050048 |
| unwritten, encoded | 890997329920, 13583917056 | the same |
| footprint, at most | 48210325504 | 48214519808 |
| certainly freed | 6737068032 | 6741262336 |
| union of shared extents | 41473257472 | 41473257472 |
| possibly freed, held | 41222930432, 1038917632 | 40770912256, 702345216 |

The three differences of exactly 4,194,304 B are one 4 MiB file that
appeared in the live tree between the runs. Wall time: 25.6 s for the
first, cold run; 5.2–5.4 s warm (0.45 s user, 4.7 s sys). Peak RSS 60.8
MiB, by `getrusage`; zsh's `time` said 60 KiB, which is as unbelievable
as the figure the design session declined to quote.

Under strace, tracing only `unlink`, `unlinkat`, `rmdir`, `rename`,
`renameat`, `renameat2`, `openat`, `openat2`, `truncate`, `fallocate`
and `write`, over `src tests Cargo.toml`: 24 `openat`, every one
`O_RDONLY` (4 from the loader, 17 files, 3 directories); one `write`,
686 B to stdout; and nothing else.

**Learned.**

- `statfs` cannot identify a filesystem across its subvolumes on this
  kernel. `f_fsid` ends in `4315` for subvolume 260, `431c` for 269,
  `431e` for 271: the high word is XORed with the subvolume id.
  `BTRFS_IOC_FS_INFO` asks no privilege and returns one fsid for 260 and
  271. That matters here: `.test-agent` holds a nested subvolume, 411, so
  the smoke-test set already spans two.
- The buckets are a partition of the union of physical addresses:
  certainly + possibly + held = footprint. The prototype summed distinct
  shared extents without taking their union, so its 38.39 + 0.97 GiB
  (39.36) exceeded the shared union, 38.63 GiB, by the overlap of
  compressed extents' address ranges. `btrdu` gives 37.97 + 0.65 GiB.
- An inode with a name outside the set keeps every extent, shared or not.
  That is a third way to be *held*, and unlike the shared ones it is
  certain.
- Hand-written constants were wrong again before any Rust ran. I had
  `BTRFS_IOC_FS_INFO` as ioctl 17, `_IOWR`, 4096 bytes; the header says
  31, `_IOR`, 1024. `SQUASHFS_MAGIC` is 0x73717368; 0x517b is SMB.
  `tests/abi.rs` compiles a C probe against the headers and compares
  every value by name, 56 of them.
- The first build sent FIEMAP with `fm_extent_count` 0. The kernel
  answered "1 mapped" and wrote no extent, so every file failed with
  "no progress". strace showed it in one line; the compiler could not
  have.
- `--per-dir PATH` took the path as the depth. The value now has to be
  written `--per-dir=2`.
- The address-range union is a loose bound on a compressed file's size:
  0.82 of `st_blocks` for an 8 MiB file whose extents sit 12 KiB apart on
  disk. Section 4's clipping at the next physical start would make it
  tight, around 0.09. It is not built.
- Of the 512 walk errors, 66 are on entries that are neither a directory
  nor a regular file. The output now says so instead of a total that did
  not add up. The set also holds 5,264 symlinks, which no total counts.

**Published, on the operator's instruction.** This supersedes the
"Nothing may be pushed" line in the entry below, for the `main` bookmark
of `~/src/btrdu` on Tangled and for nothing else. `origin` and `voodoo`
were not pushed to. `atgc repo create btrdu` added the remote `tangled`
(`ssh://jauntywunderkind.bsky.social@tangled.org/did:plc:fdbvlgax2cxyu3onj5md4xp4`)
and pushed the bookmark `main`, at `5929d2f4e6e033b49e0ec554a4c6c8ae5ae411c0`,
six commits. Verified: `git ls-remote tangled` shows `HEAD` and
`refs/heads/main` at that commit; `atgc repo view
jauntywunderkind.bsky.social/btrdu` shows the repository owned by
`did:plc:zjbq26wybii5ojoypkso2mso` on knot1.tangled.sh, default branch
`main`, one branch; the working copy is clean; `/.test-agent` and
`/target` are ignored and not in what was pushed. The tool changed four
things in the checkout: the remote, `core.sshCommand` (now
`~/.ssh/tangled`), the tracking of `main` (it followed `origin`, it
follows `tangled` now), and a `.git/hooks/commit-msg`. It offered to
rewrite the six commits' authorship to the Tangled identity; that was
refused and they were pushed as authored. `atgc` refuses a detached HEAD
even with `--no-push`, so `git checkout main` attached it first.

**Open.** For the `--exact` tier: the buckets are resolved after the walk,
in `src/measure.rs`, where each inode becomes deletable or not and each
shared key gets its bucket; the exact tier replaces that bucket with what
the extent tree says, and `encoded` lengths with `disk_num_bytes`. A key
is the FS_INFO fsid, an address and a length. Not verified: any behaviour
on ext4 or XFS (not mounted), `--one-file-system` against a real boundary
(it needs a mount or subvolume this step could not make), and a snapshot
pair. The 277 files and 169 directories of `.test-agent` are as unreadable
as before.

## 2026-11-26 02:49 EST (07:49 UTC) — operator decisions for the build

Written by the parent session, not by the design session below.

**Decided by the operator.**

- Build both tiers: the portable one and the root-only `--exact` one.
- The crate is `~/src/btrdu`, created by the operator on 2026-11-26. The binary is `btrdu`. The design note's working names, `disk-usage` and `disk-usage.src.pb`, become `btrdu` and `btrdu.src.pb`.
- Deploy through a separate `btrdu.src.pb`, so disk-cleanup stays a Node-only subsystem.
- Nothing may be pushed. The repository has remotes `origin` (GitHub `rektide/btrdu`) and `voodoo`, and no push has been authorized.

**Found in the repository.** A jj workspace colocated with git. One commit, `init`, holding a `pnpm init` scaffold: an empty `README.md`, an empty `btrdu.ts`, a default `package.json` and a `pnpm-lock.yaml`. The working copy deletes the three TypeScript files, uncommitted; the parent read that as the operator clearing the scaffold for Rust. The active toolchain is nightly (`rustc 1.102.0-nightly`); `cargo-nextest 0.9.122` and `clippy` are installed.

**Steps from here.** One fresh session each.

1. The crate and the portable tier, with fixtures and cross-checks against `du`, `btrfs filesystem du` and `filefrag`.
2. The `--exact` tier, with `btrfs-uapi` pinned behind a cargo feature, as the operator first suggested.
3. `btrdu.src.pb`, a README pointer in the disk-cleanup playbook, and the corrected reason in `lib.ts` for why its sizes are upper bounds.

**Open.** Whether the playbook builds from the local checkout or waits for a push. The crate's dependency policy beyond the CLI parser and JSON.

## ≈21:06–21:30 UTC — the readable part of `.test-agent`, as a path set

**Tried.** Run the FIEMAP-only set prototype over all of `.test-agent`
to check the design claim that the unprivileged tier is practical at
this scale and can attribute shared space to in-set holders.

**Happened.** Three attempts before the numbers could be trusted. The
first exited on the first root-owned file (the prototype's `open`
helper called `exit`); fixed to count the error. The second ran
unprivileged in 15.76 s wall (0.72 s user, 6.21 s sys) and matched
`btrfs filesystem du`'s Total — but proofreading showed its `st_blocks`
and apparent sums still counted every hardlinked *name*, because I had
placed the skip after those additions. Fixed (6,580 extra names are now
skipped); the FIEMAP-derived figures did not move. The last run, the
dataset the design note quotes, took 9.26 s wall (0.81 s user, 6.12 s
sys) for 191,140 regular files and 40,500 directories, 512 walk errors
(169 directories under `.test-agent` are root-owned: the mkosi
workspaces and the seed-test bundles/snapshots). Output, verbatim:

```
set: 1 path(s); regular files 191140 (17811 with SHARED extents), directories 40500, walk errors 512
apparent (sum st_size)                        = 1831882429832 B
st_blocks x 512 (du parity)                   = 1097181847552 B
sum fe_length, SKIP_FLAGS excluded (per ref)  = 1096691195904 B
fe_length in skipped (delalloc/inline/unk)    = 490651648 B
unique physical union (footprint)             = 48210325504 B
unique physical union of SHARED extents       = 41473257472 B
footprint - shared  (freed regardless)        = 6737068032 B
SHARED extents referenced >= 2 times INSIDE the set: 94668 extent(s), 41222930432 B
inodes with hardlinks outside the set: 0
hardlinked inodes fully inside the set: 6565 (extra names skipped: 6580)
of the references: UNWRITTEN (preallocated) 890997329920 B | ENCODED (compressed, logical length) 13583917056 B
reference list "fwd.extents": 76499 keys; 76499 seen in set; max in-set multiplicity Some(81); 661 with multiplicity < 17
shared extents referenced     1 (held from OUTSIDE the set only) time(s) in-set:    20135 extent(s), 1038917632 B
shared extents referenced                                      2 time(s) in-set:     2759 extent(s), 561856512 B
shared extents referenced                                      3 time(s) in-set:     2943 extent(s), 1046028288 B
shared extents referenced                                      4 time(s) in-set:     1472 extent(s), 192888832 B
shared extents referenced                                    5-8 time(s) in-set:     4601 extent(s), 719527936 B
shared extents referenced                                   9-16 time(s) in-set:     6888 extent(s), 4649574400 B
shared extents referenced                                    17+ time(s) in-set:    76005 extent(s), 34053054464 B
```

In GiB: apparent 1706.1, allocated 1021.8, references 1021.4 — of
which unwritten 829.8 and compressed 12.7; footprint 44.9; non-shared
6.27; shared 38.6, of which self-shared 38.4 and held-from-outside
0.97. Multiplicity: 1× 0.968, 2× 0.523, 3× 0.974, 4× 0.180, 5–8×
0.670, 9–16× 4.330, 17+× 31.714 GiB. Runs differ by a few MB: the tree
is live, and my own scratch lies inside it.

To check that the 17+ bucket really is the seed fixture, I fed the
prototype the fixture's own extent list (`fwd.extents`, from the entry
below): all 76,499 of its extents are referenced inside the readable
set, all but 661 of them (99.1%) at least 17 times, at most 81 times.
A `find -size 34359738368c -readable` counts 46 files of exactly the
fixture's size under `.test-agent` (38 in `seedctl-guest-proof`, 7 in
`seedctl-update`, 1 in `seed-rehearse-overlay`).

**Learned.** In the part of `.test-agent` my user can read, 38.4 of the
38.6 GiB of shared space (99.4%) is referenced at least twice *inside*
it; only about 0.97 GiB has no second holder in the readable set. And
829.8 GiB of what `du` counts, 81%, is preallocated, never-written
extent. So "Exclusive" is a severe understatement of what deleting the
whole tree would free, and `du` is a 23× overstatement of the
footprint.

**Open.** The 169 root-owned directories were not walked at all; and
"referenced ≥ 2 times in-set" cannot prove the absence of holders
outside `.test-agent` (needs `CAP_SYS_ADMIN`). The shell-reported peak
RSS was not credible enough to quote.

## ≈21:07 UTC — hardlinks, and subvolume boundaries

**Tried.** Two gaps I was about to assert from memory: whether a plain
hardlink pair (no reflink) is flagged `SHARED`, and whether a nested
subvolume is visible from `stat` alone.

**Happened.** A 1 MiB file plus a hardlink (`nlink 2`) maps after sync
to one extent with flags `LAST` only:

```
TOTAL (sum fe_length, btrfs-progs SKIP_FLAGS excluded) = 1.000 MiB
SHARED (sum fe_length where SHARED)                    = 0 B
     Total   Exclusive  Set shared  Filename
   1048576    1048576           0  hl-only.bin
   1048576    1048576           0  hl-only.link      (btrfs filesystem du)
```

`st_dev` across a real subvolume pair on this host:

```
dev=106 ino=256 /home/rektide/src/btrfs-bot/.test-agent          (subvol 269)
dev=218 ino=256 /home/rektide/src/btrfs-bot/.test-agent/snap-1   (subvol 271)
dev=30  ino=160710815 /home/rektide/src/btrfs-bot/README.md      (root subvol)
```

**Learned.** Hardlinks did not set `SHARED` on this pair, and
`btrfs filesystem du` reports such a file as fully Exclusive even
though unlinking one of its two names frees nothing — only a set-aware
tool comparing names found in the set with `st_nlink` can see that.
Nested subvolumes get their own `st_dev`, so "stop at subvolume
boundaries" is a `stat`-level rule (the same signal `du -x` uses), not
a btrfs ioctl.

## ≈21:03 UTC — `filefrag` and `compsize` are installed

**Tried.** The brief said neither is installed. I checked `command -v`.

**Happened.** Both exist: `/usr/sbin/filefrag` (e2fsprogs 1.47.4) and
`/usr/sbin/compsize`. `filefrag -v` agreed with my walker on every
fixture — same physical addresses, same flags, and the same 32-block
(128 KiB) *logical* length on encoded extents. `compsize`, run
unprivileged on my own files:

```
zstd-big.txt: SEARCH_V2: Operation not permitted      (exit 1)
```

**Learned.** The earlier "not installed" result almost certainly came
from a PATH without `/usr/sbin`. `compsize` refuses to run without
privilege on this kernel, which independently confirms the permission
boundary below.

## ≈21:00 UTC — the motivating 32 GiB fixtures

**Tried.** Read-only FIEMAP on `forward-fixture.raw` and
`rollback-fixture.raw` in `.test-agent/seedctl-update/v2-native.Uvfa8x`
(both owned by my user), then compare their physical extent addresses.

**Happened.** `forward-fixture.raw` (34,359,738,368 B): 76,499 extents,
Σfe_length 31.998 GiB, in 4.46 s wall.

```
flag UNWRITTEN   extents  53911 fe_length   27.616 GiB
flag ENCODED     extents    893 fe_length   30.008 MiB
flag SHARED      extents  76499 fe_length   31.998 GiB
gaps between extents (holes) 1.980 MiB
```

`rollback-fixture.raw` has the same profile (76,523 extents). Comparing
distinct `(physical, length)` extents:

```
forward 76469, rollback 76493, common 76452
bytes in common extents: 34347032576 B = 31.988 GiB
forward-only 0.010 GiB; rollback-only 0.010 GiB
```

**Learned.** The two fixtures are reflink twins. Each alone reports
Exclusive = 0 — it looks entirely held by someone else — yet almost all
of each one's space is held by the other, in the same directory. 27.6
GiB of each is preallocated-but-unwritten extent. The two root-owned
"fault" directories next to them could not be read.

## ≈20:58 UTC — the degrade path on other filesystem types

**Tried.** Read-only FIEMAP on one existing readable file on each
non-btrfs filesystem type this host has. Skipped the two `fuseblk`
mounts deliberately: they may be backed by the USB seed disk.

**Happened.**

| filesystem | file | FIEMAP | `stat` |
|---|---|---|---|
| vfat | `/efi/initrd` | `EOPNOTSUPP` (95) | size 30,245,799, blocks 30,253,056 |
| tmpfs | `/run/motd.dynamic` | `EOPNOTSUPP` | size 110, blocks 4,096 |
| nfs4 | `/mnt/bitblaster/backup/random-256g-sd/AB350Gaming3.F53` | `EOPNOTSUPP` | size 16,777,216, blocks 16,777,216 |

**Learned.** `stat` works everywhere; FIEMAP fails cleanly with
`EOPNOTSUPP`, which gives the fallback its trigger.

**Open.** No ext4 or XFS is mounted on this host, so their behaviour is
cited from the kernel source (which filesystems implement `.fiemap`),
not measured.

## ≈20:57 UTC — delalloc, holes, inline, empty

**Tried.** Force each FIEMAP flag class on fixtures and read the raw
extent records.

**Happened.**

| fixture | extents reported |
|---|---|
| `sparse.img` — 64 MiB, one 4 KiB written at 32 MiB | one: `logical 33554432 physical 55946579968 length 4096 flags LAST` |
| `allhole.img` — truncate-only, 16 MiB | **none**; `st_blocks × 512` = 0 |
| `midhole.img` — 8 KiB at 0 and at 8 MiB | two; 7.992 MiB gap between them |
| `prealloc.img` — `fallocate -l 16M` | one: `UNWRITTEN`, 16 MiB |
| `inline.txt` — 36 B | `physical 0 length 4096 flags LAST\|ENCODED\|NOT_ALIGNED\|DATA_INLINE` |
| `delalloc.bin` while dirty | `physical 0 length 16777216 flags LAST\|UNKNOWN\|DELALLOC` → 0 under `btrfs fi du`'s rule |
| `delalloc.bin` with `FIEMAP_FLAG_SYNC` | real physical address, `LAST` |
| `empty.bin` | none |

**Learned.** Holes are not reported at all — a fully sparse file returns
zero extents, so consumers must pair "no extents" with `st_size`. A
dirty file counts as 0 under `btrfs fi du`'s skip rule (an *under*count)
until flushed — confirmed against the real tool later, on a 4 MiB file
still dirty: `btrfs filesystem du --raw` printed `0 0 0` while
`du -B1` printed 4,194,304, and `4194304` once flushed. The 36-byte
inline file carries `ENCODED` too (inline data can be compressed; this
file's is), so `ENCODED` must be read after excluding `DATA_INLINE`;
`du` charges it 4,096 B, `btrfs fi du` 0.

## ≈20:56 UTC — what a compressed file really occupies

**Tried.** Without the extent tree (privileged), measure on-disk size by
the filesystem's free-space delta: write 64 MiB of incompressible data
and then 64 MiB of compressible text, twice. Second run polled until
free space looked stable.

**Happened.** Run 1: random cost 92,254,208 B, text 10,768,384 B — but
18.6 MiB came back by itself within 30 s. Run 2 (polling): random
88,207,360 B, text 14,721,024 B, control drift 0 — yet 23 s later free
space rose another 17.4 MiB, and with nothing of mine writing it then
**fell 19,030,016 B in 30 s**. FIEMAP for reference: `delta-text.txt`
and `delta-text2.txt` each report Σfe_length 67,112,960 B with
physical-range unions of 26.0 and 22.6 MiB.

**Learned.** Free space on this host moves by about ±19 MB per 30 s
from other activity, and each write leaves a transient reservation that
releases over tens of seconds. The method is good to roughly a factor
of two: the two text files occupy on the order of 20 MiB each, with a
hard ceiling of 48.6 MiB for the pair, against the 64 MiB `du` reports
for each. That is enough for the design claim (`du` is not on-disk for
compressed files) and not enough to quote a compression ratio.

**Open.** Exact on-disk size per extent needs `disk_num_bytes` from the
extent tree, i.e. `CAP_SYS_ADMIN`. I chose not to write a ~1 GiB sample
for a tighter figure: it would have left that much more undeletable
scratch.

## ≈20:53 UTC — the permission boundary, measured

**Tried.** Call each candidate ioctl as the unprivileged user on files I
own.

**Happened.**

| call | unprivileged result |
|---|---|
| `stat` | works |
| `FS_IOC_FIEMAP` | works |
| `BTRFS_IOC_INO_LOOKUP` (subvolume root id) | works — root 260 |
| `BTRFS_IOC_TREE_SEARCH_V2`, tree 0 (own subvolume) | `EPERM` |
| `BTRFS_IOC_TREE_SEARCH_V2`, tree 2 (extent tree) | `EPERM` |
| `BTRFS_IOC_LOGICAL_INO_V2` | `EPERM` |
| `BTRFS_IOC_INO_PATHS` | `EPERM` |

Source agrees (Linux 7.3 tree): `btrfs_ioctl_tree_search` and `_v2`
return `-EPERM` without `CAP_SYS_ADMIN` (`fs/btrfs/ioctl.c:1624`,
`:1655`); `btrfs_ioctl_logical_to_ino` likewise (`:3290`);
`btrfs_ioctl_ino_to_path` requires `CAP_DAC_READ_SEARCH` (`:3232`).

**Learned.** Everything that names *other* referencers of an extent, or
its on-disk size, is privileged on this kernel. The portable tier is
genuinely unprivileged; the exact tier is genuinely root-only.

## ≈20:50 UTC — `btrfs-uapi`, from docs.rs and the crate index

**Tried.** Read the documentation and the crates.io index entry (no code
fetched).

**Happened.** 0.13.0, MIT OR Apache-2.0, `rust-version` 1.88, edition
2024, repo `github.com/rustutils/btrfsutils`; first release 2026-03-25,
13 versions. Dependencies: `bitflags`, `btrfs-disk`, `nix` (ioctl, fs),
`uuid`; an unconditional `bindgen` build-dependency (the release has no
feature flags). Modules `fiemap`, `inode` (`lookup_path_rootid`,
`ino_paths`, `logical_ino`, `subvolid_resolve`), `tree_search`
(`tree_search`, `_v2`, `_auto`). Its FIEMAP wrapper returns only
`total_bytes`, `shared_bytes` and the shared ranges.

**Learned.** The crate fits the privileged tier well and nothing else:
it is btrfs-only, brings `bindgen` (libclang at build time; present
here, versions 21–23), and its FIEMAP summary has exactly the
semantics of `btrfs filesystem du` — so it inherits both problems found
below.
`rustix` has no FIEMAP module at the path I checked (docs.rs returned
404); I did not look further.

## ≈20:49 UTC — `fe_length` is the uncompressed length; and a bug of mine

**Tried.** FIEMAP on a 64 MiB compressible text file.

**Happened.** First run reported 128 extents covering only 16 MiB of a
64 MiB file. Starting the walk at 16 MiB returned more. The cause was
mine: the resume offset added `fe_logical + fe_physical` instead of
`fe_logical + fe_length`, so any file with more than one batch of
extents was silently truncated. After the fix:

```
== zstd-big.txt (sync=false) extents: 513
  flag ENCODED     extents  512 fe_length 64.000 MiB
  TOTAL (sum fe_length, btrfs-progs SKIP_FLAGS excluded) = 64.004 MiB
  unique physical union of SHARED extents (Set shared)    = 19.676 MiB
stat: size 67108884 blocks_bytes 67112960
btrfs filesystem du -s --raw zstd-big.txt:  67112960  0  67112960
```

Consecutive extents are 24–28 KiB apart on disk while each reports a
128 KiB length, so `fe_length` cannot be on-disk.

Source (Linux 7.3 tree, `fs/btrfs/fiemap.c`, `extent_fiemap()`):
`extent_len = extent_end - key.offset` (line 734) is emitted for every
regular extent (lines 781–783); compressed extents only gain
`FIEMAP_EXTENT_ENCODED` (747–748). `fs/btrfs/inode.c:2732` adds the
delalloc range's logical length to the inode's bytes.

**Learned.** The brief's inference was wrong: `du` and `btrfs fi du`
agree to 0.01% because *both* report the uncompressed size, not because
`fe_length` is on-disk.

## ≈20:48 UTC — hand-written constants were wrong four times

**Tried.** Write the ioctl structs by hand in a zero-dependency Rust
probe, then cross-check every number against the installed UAPI headers
with a 60-line C program.

**Happened.** `TREE_SEARCH` returned `ENOTTY` at first. The C
cross-check showed four hand-written values were wrong:

```
BTRFS_IOC_TREE_SEARCH_V2 0xc0709411  search_key=104 args_v2=112   (I had 104)
BTRFS_IOC_LOGICAL_INO_V2 0xc038943b  args=56                     (I had 64)
BTRFS_IOC_INO_PATHS      0xc0389423  args=56                     (I had 64)
offsetof btrfs_file_extent_item: disk_bytenr 21 disk_num_bytes 29 offset 37 num_bytes 45
                                                             (I had 24/32/40/48: the struct is __packed__, 53 bytes)
```

**Learned.** Hand-writing kernel ABI layouts produced four wrong
values. Only one had been exercised at that point, and it surfaced as a
misleading error — `ENOTTY`, which reads as "ioctl not supported"
rather than "you built the request wrong". The other three were found
by the cross-check before they could mislead. This is the strongest
input to the `btrfs-uapi`-versus-hand-written decision.

## ≈20:46 UTC — the spike

**Tried.** A single-file Rust probe with no dependencies at all (no
`libc`, no `btrfs-uapi`): hand-written structs and a variadic `ioctl`
extern, built with plain `rustc` (no Cargo.toml, lockfile or `target/`).

**Happened.** It compiles and runs: subcommands `stat`, `fiemap`,
`fext`, `extref`, `logical-ino`, `ino-paths`, `set`. On a directory
mixing hardlinks, reflinks, compressed, sparse, preallocated and inline
files it reproduces `btrfs filesystem du -s --raw` and `du` exactly
(figures from the final version of the prototype, 22 files):

```
mine:        sum fe_length 475492352   shared union 38252544   st_blocks 475504640
btrfs-progs: Total 475492352  Exclusive 303067136  Set shared 38252544
du -B1 -s:   475504640   (= Total + 12,288 for three inline files)
```

The 90 MB gap between btrfs-progs' Exclusive and my union of
non-shared ranges (213,340,160) is the compressed files, whose
logical-length ranges overlap. Two bugs of mine lived in this
prototype and were caught only by such cross-checks: the resume
offset (next entry) and, much later, hardlinked names counted twice
in the `stat` sums.

**Learned.** The portable tier needs roughly sixty lines of `unsafe`
(struct definitions and two ioctl numbers). The rest of the probe —
tree search, logical-to-inode, inode-to-paths — is the privileged tier
and is dead code without `CAP_SYS_ADMIN`.

## ≈20:35–20:45 UTC — reading before measuring

**Tried.** Read the subsystem, its history, the Rust lane, btrfs-progs'
`filesystem-du.c` and `inspect.c`, the UAPI headers, and (once found)
the kernel's own FIEMAP implementation.

**Happened.** Column semantics confirmed from
`cmds/filesystem-du.c`: `SKIP_FLAGS` = UNKNOWN | DELALLOC | DATA_INLINE
is excluded from *both* Total and Shared; "Set shared" is the union of
`SHARED` extents' physical ranges with no check for where other
referencers live. `btrfs_check_shared`'s successor
(`btrfs_is_data_extent_shared`, `fs/btrfs/backref.c:1843`) sets the
flag for reflinks *or* when the leaf is shared through a snapshot.

**Learned.** One correction to the brief's framing: `BTRFS_EXTENT_DATA`
items (key 108, holding `num_bytes` versus `disk_num_bytes`) live in
each subvolume's *file tree*; the *extent tree* holds `EXTENT_ITEM`
(168) with `EXTENT_DATA_REF` (178) and `SHARED_DATA_REF` (184). I also
confirmed the crate is not in the local archive (nothing matching under
`~/archive`, `~/wiki`, `~/src`), and found a kernel source tree at
`/usr/local/src/linux` — Linux 7.3, two releases newer than the running
7.1, so it is near-version evidence, not exact.

## Stays open

- **Exact on-disk sizes and outside holders** for `.test-agent`: both
  need `CAP_SYS_ADMIN`, which this step was not allowed for its own
  code. An operator-run `sudo compsize`, or
  `sudo btrfs inspect-internal logical-resolve`, would close both.
- **169 root-owned directories** under `.test-agent` were never walked.
- **ext4 and XFS** behaviour: not mounted here; cited from source only.
- **Snapshot sharing** as a fixture: not created (it would have left a
  subvolume only root can delete); the only readable snapshot pair on
  the host holds a 24-byte inline file, so nothing could be measured.
- **Other kernel versions**: `fe_length` semantics were read in 7.3 and
  measured in 7.1 only.
- **Peak memory** of the full walk: the shell's figure (125) is not
  believable; unmeasured.

## Left behind

About 250 MiB of real footprint (250.5 MiB by the prototype; `du`
reports 467 MiB — the scratch directory is itself an example of the
finding): 38 regular files in two directories, all under
`.test-agent/disk-usage/`. Safe to remove with
`rm -rf .test-agent/disk-usage` once the design is accepted:

- top level: `README.md`, `spike.rs`, `spike`, `ioctl-nums.c`,
  `ioctl-nums`, `make-fixtures.sh`, `ondisk-delta.sh`,
  `ondisk-delta2.sh`, `ondisk-delta2.out`, `set-test-agent.out`,
  `set-test-agent.time`, `set-fixtures.out`, `fwd.extents`,
  `rwd.extents`, `fixtures-32g.list`
- `fixtures/`: `plain.bin`, `plain.reflink`, `plain.hardlink`,
  `zstd.txt`, `zstd.reflink`, `zstd-big.txt`, `zstd-big.reflink`,
  `delta-random.bin`, `delta-random2.bin`, `delta-text.txt`,
  `delta-text2.txt`, `sparse.img`, `allhole.img`, `midhole.img`,
  `prealloc.img`, `delalloc.bin`, `delalloc2.bin`, `inline.txt`, `tiny-a.txt`,
  `tiny-b.txt`, `empty.bin`, `hl-only.bin`, `hl-only.link`

The `sync -f` calls in the two delta scripts touched only those fixture
files; those scripts wrote 256 MiB logical in total (two 64 MiB random
files and two 64 MiB text files).
