---
type: Guide
title: Offline photo backup maps and fclones
description: Full-content destination maps, offline source checks, and explicit whole-tree or scoped refreshes.
resource: /doc/fclones/README.md
status: active
created: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-06}
sources:
  - resource: opencode://ses_e50822272ffe0ONdBETFZqUM3F
    title: sunny-garden — implement TypeScript backup maps and scoped refreshes alongside fclones
  - resource: /fclones.opt.pb
    title: Staged tools and optional mise installation
  - resource: /files/fclones/backup-map.ts
    title: Versioned map format, hashing and update implementation
  - resource: /files/fclones/backup-index.ts
    title: Command-line interface and reports
  - resource: file:///home/rektide/.local/bin/backup-index
    title: Existing Python SHA-256 index used as the behavioral starting point
---

# Offline photo backup maps and fclones

[fclones.opt.pb](/fclones.opt.pb) stages a dependency-free TypeScript backup
index and an optional installer for fclones. They serve different jobs:

- **backup-index.ts** hashes every regular file in a destination and saves a
  portable map. Compare incoming collections by content, even when that drive
  is disconnected. Names and directory layouts need not match.
- **fclones** efficiently finds duplicates in live trees. Its size/prefix/suffix
  filtering can skip full hashes for unique files, so its ordinary duplicate
  report is not used as an exhaustive offline backup map.

Neither tool copies photos. The playbook never runs scans, deletes duplicates,
or replaces the existing `~/.local/bin/backup-index` Python command. The new JSON
format is separate from its TSV format; create new maps rather than overwriting
old indexes.

## Stage the tools

```sh
ansible-playbook -i 'localhost,' -c local fclones.opt.pb -e USERMODE=True
cd ~/.local/opt/fclones-main
node bin/backup-index.ts --help
```

Without `USERMODE=True`, the normal deployment location is `/opt/fclones-main`.
Node needs native TypeScript stripping: 22.18+, 24+, or newer. No npm packages
or fclones installation are needed for the backup map helper.

For the separate live duplicate finder, explicitly run `bin/build.sh` and then
`bin/fclones group --help`. The shared installer uses `/usr/bin/mise` by default
(`RUST_STORAGE_MISE_BIN` override); the pinned `cargo:fclones@0.35.0` can require
compilation. No build or global link occurs during rendering.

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
path and last full hashing time. Paths in text reports are JSON-quoted to keep
tabs and newlines unambiguous. Map ages and final tallies go to stderr.

Checks always hash the full source content and match **size plus SHA-256**,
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
# Whole destination: reuse unchanged size + nanosecond mtime entries.
node bin/backup-index.ts update /mnt/network/photos ~/maps/network-photos.json

# Only read 2025/holidays. Leave all other map entries untouched.
node bin/backup-index.ts update /mnt/network/photos ~/maps/network-photos.json \
  --subdir 2025/holidays

# Force full content reads in that scope (ignore the metadata cache).
node bin/backup-index.ts update /mnt/network/photos ~/maps/network-photos.json \
  --subdir 2025/holidays --rehash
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
- Incremental updates trust equal size and nanosecond mtime. Edits preserving
  those can retain stale hashes and produce false PRESENT results. Use `--rehash`
  for a full reread. Each entry preserves `hashedAt`; `updatedAt` is the last
  map update, and `fullScanAt` is the last whole-tree traversal, **not** a promise
  that every file was fully rehashed then. Scoped refreshes retain older evidence
  elsewhere.
- Hashing uses bounded 1 MiB buffers and sequential reads, appropriate for a
  network disk. Maps and hash lookup tables are held in memory; this is not a
  disk-backed database for arbitrarily large collections.
- A failed scan aborts publication rather than silently dropping unreadable
  files. File size/mtime/ctime/identity are checked around hashing to detect
  ordinary concurrent edits. This is not a filesystem snapshot: use quiet trees
  or real snapshots, not adversarially changing input paths.
- Updates use an exclusive adjacent `.lock` file and a unique temporary file,
  sync that file, then atomically rename it over the map. Readers see old or new
  data. After a killed process, inspect before manually removing a stale lock
  or temporary file. Locks coordinate these tools only. Store maps locally;
  filesystem/network locking and rename guarantees still apply. Directory
  metadata is not fsynced, so this is not a power-loss durability guarantee.
- JSON format version 1 declares `sha256`, root, scan timestamps and path
  entries with decimal-string sizes/mtime_ns and full digests. Invalid, truncated,
  duplicate-path or foreign-format maps fail closed; they are never treated as
  empty. Map files are created with private permissions. Paths must be representable
  as Node strings; arbitrary non-UTF-8 Unix filename bytes are not supported.

## Related material and verification

- [Shared backup proposal](/design/backup/draft0.gpt61sol.md): complementary
  capture/verify/deliver architecture; these maps only answer historical content
  membership and do not implement that proposed subsystem.
- [Rust storage tools](/doc/rust-storage/README.md): precedent for inert staging
  and explicit mise-backed tool installation, not photo-data cleanup policy.
- [Tests](/tests/fclones/backup-index.test.ts): whole/scoped updates, full hashing,
  offline multi-map comparison, metadata reuse, validation and failure boundaries.

```sh
node --test tests/fclones/backup-index.test.ts
python3 tests/integration/fclones.test.py
ansible-playbook fclones.opt.pb --syntax-check
```
