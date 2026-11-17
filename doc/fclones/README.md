---
type: Guide
title: Offline photo backup maps and fclones
description: Full-content destination maps, offline source checks, and explicit whole-tree or scoped refreshes.
resource: /doc/fclones/README.md
status: active
created: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-06}
modified: {by: 'model:openai/gpt-6.2-sol', at: 2026-11-17}
sources:
  - resource: opencode://ses_e50822272ffe0ONdBETFZqUM3F
    title: sunny-garden — combine the fclones source build and fclones-backed destination maps
  - resource: /fclones.src.pb
    title: Pinned fclones checkout, Rust build, and TypeScript BINS
  - resource: https://github.com/pkolaczk/fclones/blob/v0.35.0/fclones/src/group.rs
    title: Upstream duplicate and transform grouping pipelines
  - resource: /files/fclones/backup-map.ts
    title: Versioned map format, hashing and update implementation
  - resource: /files/fclones/backup-index.ts
    title: Command-line interface and reports
  - resource: file:///home/rektide/.local/bin/backup-index
    title: Existing Python SHA-256 index used as the behavioral starting point
---

# Offline photo backup maps and fclones

[fclones.src.pb](/fclones.src.pb) combines the upstream fclones source build
and the TypeScript `backup-index.ts` helper. fclones walks and hashes the
files; the helper saves and refreshes destination maps and compares incoming
collections to them. Destination disks can be offline during comparisons,
and names and directory layouts need not match.

Ordinary `fclones group` remains available for live duplicate searches, but
its report can skip full hashes for unique files. The map helper uses
`fclones group --rf-over 0 --min 0 --hash-fn blake3 --transform /bin/cat`
(plus scan/output flags). The identity transform selects fclones' full-stream
pipeline without writing to input files, including singleton and empty files.
It runs a `cat` subprocess per uncached file identity; a complete map is
more expensive to generate than an ordinary duplicate report.

No map command copies or removes photos. The Python `~/.local/bin/backup-index`
is untouched. Its TSV format and the earlier prototype's SHA-256 JSON are not
fclones maps; use a new map path for the first fclones scan.

## Stage the tools

```sh
ansible-playbook -i 'localhost,' -c local fclones.src.pb -e USERMODE=True
cd ~/src/fclones-git
bin/build.sh
bin/fclones --version
bin/backup-index.ts --help
```

Without `USERMODE=True`, the deployment normally lives at
`/usr/local/src/fclones-git`. The render checks out upstream tag `v0.35.0`
and stages the helper; `bin/build.sh` runs the locked Cargo release build.
Use `bin/fclones` for the upstream CLI as well as the helper's engine. The
helper uses that adjacent binary by default; `FCLONES_BIN` selects another
compatible executable. The helper needs Node 22.18+ or 24+, with no npm
dependencies. Nothing builds or scans during the playbook run.

## Map a destination, compare many incoming collections

Create the map's parent directory first. Keep maps **outside** their destination
tree, typically on the local disk, so they are available offline and never
index themselves.

```sh
mkdir -p ~/maps
node bin/backup-index.ts update /mnt/network/photos ~/maps/network-photos.json

# May now disconnect the network drive. Only the local map is read below.
node bin/backup-index.ts check-tree ~/maps/network-photos.json ~/Pictures/incoming
node bin/backup-index.ts check ~/maps/network-photos.json ~/Downloads/photo.jpg

# Covered by either destination (union), not necessarily both:
node bin/backup-index.ts check-tree ~/maps/network-photos.json ~/Pictures/old-card \
  --index ~/maps/usb-photos.json
```

`check` reports every file; `check-tree` normally reports only `ABSENT` files.
Use `--all` to include present files and their indexed locations, or `--json`
for JSON-lines output. Every reported match identifies its map, root, relative
path and scan time. Paths in text reports are JSON-quoted to keep
tabs and newlines unambiguous. Map ages and final tallies go to stderr.

Checks always hash the full source content and match **size plus BLAKE3**,
regardless of name. Multiple identical copies in a destination remain distinct
path entries; any one is sufficient for a match. Exit codes:

| Code | Meaning |
| --- | --- |
| 0 | Check: all scanned files present; update: successfully published. |
| 1 | Some source files absent. |
| 2 | Usage, input, traversal, hashing, locking or map error; not a clean check. |

Hidden files are included. Symlink files/directories and special files are
skipped in tree walks; explicitly passing a symlink file or a symlink tree root
to a check fails. Hard links are represented at each path. Empty directories
have no map entries, and an empty source tree can succeed with a zero-file tally.

## Refresh the whole destination or just one directory

```sh
# Whole destination: fresh content scan.
node bin/backup-index.ts update /mnt/network/photos ~/maps/network-photos.json

# Only read 2025/holidays. Leave all other map entries untouched.
node bin/backup-index.ts update /mnt/network/photos ~/maps/network-photos.json \
  --subdir 2025/holidays

# Optional: let fclones reuse its own cached hashes.
node bin/backup-index.ts update /mnt/network/photos ~/maps/network-photos.json \
  --subdir 2025/holidays --cache
```

An explicit update replaces entries **only in the selected scope**, removing
entries for files no longer there. No background pruning or reconciliation runs.
The scope must be an existing real directory, relative to the indexed root,
without symlink, `.` or `..` components. Initial creation requires a whole-tree
scan. A missing scope fails without changing the map; after deleting an entire
subtree, use a whole-tree update or refresh an existing ancestor instead.

The map is bound to its canonical root path to prevent accidental mixing of
drives. For a different root/mount location create a separate map. Confirm that
the intended drive is mounted before updating: path identity alone cannot prove
the right disk is present. Replacing a populated scope with zero files requires
`--allow-empty`; this catches some unmounted/empty-drive mistakes, not every
wrong-mount case.

## Trust, persistence and limits

- **PRESENT is historical content evidence, not permission to delete originals.**
  A stale map can report present after a backup was deleted or corrupted. It
  does not prove current accessibility, independent physical copies, metadata
  preservation, recoverability, or that every destination holds a copy.
- `--cache` is opt-in on updates; omit it for a fresh read. Cached hashes
  depend on filesystem metadata and can be stale. An entry's `scannedAt` is
  when it was reported, not necessarily when its bytes were read. `fullScanAt`
  records the last whole-tree scan; scoped refreshes leave other entries alone.
- fclones handles content IO and parallelism. Node holds the report and map
  in memory. A scan with file/traversal warnings or mismatched file counts
  aborts without publishing. Use quiet trees or filesystem snapshots; the
  tool is not a snapshot mechanism.
- fclones 0.35.0 probes mounted filesystems at startup. An unresponsive
  mount can stall even an unrelated fixture scan; normally disconnected or
  unmounted destinations do not have to be connected for a comparison.
- Updates use an exclusive adjacent `.lock` file and a unique temporary file,
  sync that file, then atomically rename it over the map. Readers see old or new
  data. After a killed process, inspect before manually removing a stale lock
  or temporary file. Locks coordinate these tools only. Store maps locally;
  filesystem/network locking and rename guarantees still apply. Directory
  metadata is not fsynced, so this is not a power-loss durability guarantee.
- JSON format version 1 declares `fclones-blake3`, root, scan timestamps and path
  entries with sizes and full digests. Invalid, truncated,
  duplicate-path or foreign-format maps fail closed; they are never treated as
  empty. Map files are created with private permissions. Paths must be representable
  as Node strings; arbitrary non-UTF-8 Unix filename bytes are not supported.

## Related material and verification

- [Shared backup proposal](/design/backup/draft0.gpt61sol.md): complementary
  capture/verify/deliver architecture; these maps only answer historical content
  membership and do not implement that proposed subsystem.
- [Tests](/tests/fclones/backup-index.test.ts): whole/scoped updates, full hashing,
  offline multi-map comparison, metadata reuse, validation and failure boundaries.

```sh
pnpm test:fclones  # needs fclones 0.35.0 on PATH (or FCLONES_BIN)
ansible-playbook fclones.src.pb --syntax-check
```
