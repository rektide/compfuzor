---
type: Reference
title: Mount options for explicit files
description: Plan, edit, and check selected fstab entries and bounded systemd mount-unit drop-ins without activating mounts.
resource: /doc/mount-options/README.md
status: active
modified: {at: '2026-11-28', by: 'model:openai/gpt-6.2-sol#high'}
sources:
  - resource: opencode://ses_ddef448f4ffeBTh1mlmN2tUH8a
    title: Extract and qualify the generic mount-options tool and migrate its seed and host consumers
  - resource: /files/mount-options/main.ts
    title: CLI, file IO and declared unit lookup scope
  - resource: /files/mount-options/options.ts
    title: Shared option semantics
  - resource: /tests/integration/mount-options.test.ts
    title: Scratch-file and static systemd verification
---

# Mount options for explicit files

`mount-options` has three actions: `plan` previews before/after, `edit` writes
the change, and `status` checks whether it would change the selected files.
Neither `plan` nor `status` writes. This is **configuration only**: it does
not consult the active manager, infer kernel/filesystem defaults, or run a
reload, mount or remount. Exit codes: `0` success or in sync, `1` status drift,
`2` invalid input, unsupported scope, or I/O error. `--json` includes full
option strings (which can contain credentials); control its destination.

Both seed delivery paths provide `/usr/local/bin/mount-options`, using the
toolkit's private TypeScript-capable Node. There are no npm dependencies. From
source, run `node files/mount-options/mount-options.ts --help`.

## fstab

```sh
mount-options plan --fstab /path/to/fstab --mount / --assert compress=zstd:7
mount-options edit --fstab /path/to/fstab --mount /data --assert noatime --remove relatime
mount-options status --fstab /path/to/fstab --spec /path/to/policy.json
```

An optional multi-mount spec replaces `--mount` and the direct change flags:

```json
{
  "/": {"assert": ["compress=zstd:7", "noatime"]},
  "/data": {"remove": ["relatime"]}
}
```

Select each entry by the literal second field (`/with\040space`, not
`/with space`). Missing, incomplete and duplicate selected entries are
errors. Edits validate all selected rows and replace the file once, preserving
unrelated rows, fields, whitespace and line endings. If removing the last
option, the result is `defaults`; a request also removing `defaults` must
leave another token. No entries or filesystem types are created or changed.

## Native systemd `.mount` unit

In a detached fixture whose entire lookup scope is `/path/to/units`:

```sh
mount-options plan --unit /path/to/units/home.mount \
  --unit-path /path/to/units --assert compress=zstd:7
```

Pass every directory in the intended lookup scope using repeated
`--unit-path`, including the fragment's parent and any relevant generator,
runtime, control, or vendor directories. There is no implicit host lookup:
the command cannot certify that the supplied path set is complete for a
manager. It refuses other fragments or masks with that name and **any** other
`.conf` drop-in for the exact unit, its dash prefixes, or `mount.d` across
the declared directories. This intentionally refuses some safe configurations
instead of guessing precedence. Symlinked drop-in directories and non-native
or generated-unit workflows are out of scope; pass a regular base fragment.

`edit` puts `<unit>.d/50-mount-options.conf` next to that fragment without
rewriting the unit. `Options=` is one scalar, so the drop-in carries the full
resulting list, including all untouched options in order. A blank `Options=`
clears the scalar. The drop-in records a digest of the base options; if those
change, the utility refuses to work from the stale override. Review and move
the managed drop-in out of the lookup path before re-planning from the new
base, or to return to inheritance. No automatic rebase, cleanup or whole-unit
fallback is performed. Use a writable administrator-owned fragment directory;
the utility does not choose a different drop-in root for vendor units.

## Supported subset and write boundary

- An assertion sets one exact option key to a literal token (bare flag or
  `key=value`); removal deletes all occurrences of that exact key. An asserted
  key replaces its first occurrence and drops repeats; new assertions append.
  The tool does not infer synonyms, opposite flags, or per-filesystem meaning.
- Selected options must be plain comma-separated tokens, without whitespace,
  quotes, backslashes, comments or escaped commas. Native units additionally
  refuse continuations, multiple `[Mount]` sections, repeated `Options=`
  assignments and `%` specifiers in options.
- Use trusted paths with no concurrent configuration writer. Changed files
  are atomically published from same-directory temporary files. Existing
  mode and owner/group are retained, but additional inode metadata (e.g.
  ACLs, xattrs, or custom labels) is not copied. Symlink and hardlink leaves
  cannot be edited. Preview or use another editor for files outside this scope.

The [host compression playbook](/doc/compress/README.md) is one consumer and
owns its own boot and live-apply policies. [Seedctl](/doc/mkosi/toolkit.md)
still owns the initial mount choices and has no runtime dependency on this
CLI.
