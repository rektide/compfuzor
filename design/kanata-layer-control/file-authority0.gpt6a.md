---
type: Design
title: Kanata file authority — grammars, retention and handoff
description: Two optional runtime input modes with deterministic whole-candidate validation, retain-last-good defaults, bounded off-thread observation and explicit consistency limits.
resource: /design/kanata-layer-control/file-authority0.gpt6a.md
status: draft
generated: { by: 'model:openai/gpt-6-astra#high', at: 2026-10-22 }
sources:
  - resource: opencode://ses_e9a76760effezmMLOXdWCac3eL
    title: Astra HIGH designs file formats, missing-source policy and race-aware worker handoff after source review
  - resource: opencode://ses_e9af7a661ffeaagXzuUaJeP4IM
    title: Relayed operator rulings — list or per-layer on/off inputs, both optional, retain deletion by default, selectable fallbacks
  - resource: /design/kanata-layer-report/file-control0.glm53m.md
    title: Initial format and polling proposal; absence-off and remapping-thread I/O recommendations are superseded here
  - resource: /design/kanata-layer-report/file-control-review0.glm53m.md
    title: Whole-update validation, watcher-thread requirement and existing WakeUp precedent
  - resource: /design/kanata-layer-report/implementation0.glm53m.md
    title: Independent report writer and optional output contract
  - resource: /doc/input/kanata-status.md
    title: Current private status deployment and distinction between known definitions and active overlays
  - resource: file:///home/rektide/src/kanata-layer-report/src/main.rs
    title: CLI validation, startup paths, sync_channel(100), processing-loop and TCP startup ownership
  - resource: file:///home/rektide/src/kanata-layer-report/src/main_lib/args.rs
    title: Clap options and explicit unsupported stdin/report validation
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/mod.rs
    title: Idle receive, active receive, WakeUp handling, reload and report notification boundaries
  - resource: file:///home/rektide/src/kanata-layer-report/src/tcp_server.rs
    title: KEY_RESERVED/WakeUp sender precedent at lines 436–442
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_report.rs
    title: Bounded single-slot runtime writer and independent report schema
  - resource: file:///home/rektide/src/kanata-layer-report/Cargo.toml
    title: Existing clap, serde_json and threading dependencies and feature declarations
---

# Recommendation

Use **persistent desired external overlays**, not repeated synthetic key events
or a default-layer setter. Supply either one ordered JSON list or a directory
of per-layer JSON on/off records. Both sources are optional and mutually
exclusive; report output is independent. Start with read-only polling on a
dedicated worker and `retain` / `deactivate` missing-source policies.

These are proposed formats, not existing CLI capabilities. Config assembly
defines available actions/layers; these files select already-known layers in
one running Kanata instance. They never trigger config assembly or reload.

## Input contracts

### Ordered list: `--layer-control-list PATH`

```json
["alt-hl", "gesture-controller"]
```

UTF-8 JSON array of exact native layer names, **bottom to top**. Empty `[]`
explicitly clears external selection. No duplicates, unknown names, numbers or
objects; reject the entire candidate on any error. JSON strings avoid inventing
comment, quoting and escaping rules for unusual valid layer names. No comments
in this format; whitespace-only or zero-byte files are invalid, not empty
selections. Whitespace/name normalization is not performed inside strings.

The source list is an ordered selection, not a command stream. Editing its
formatting or rewriting an equal vector has no activation effect. Writers
should write a complete sibling temporary and atomically rename it over PATH.
Read the opened file, so a rename during a read yields one inode's bytes; verify
that a concurrent in-place write has not changed its observed metadata, and
resample before publishing. This catches common races, not arbitrary
uncooperative writes that happen to produce valid intermediate JSON.

### Per-layer records: `--layer-control-dir DIR`

Example `DIR/alt.layer.json`:

```json
{"layer":"alt-hl","on":true,"priority":10}
```

Example `DIR/gesture.layer.json`:

```json
{"layer":"gesture-controller","on":false,"priority":20}
```

- Recognized entries are regular files with names matching
  `[A-Za-z0-9][A-Za-z0-9_-]*.layer.json`. Other names, including editor
  temporaries, are outside the source namespace. A recognized name that is a
  directory or symlink is an invalid candidate; do not recursively walk it.
- The filename is a stable **record identifier**, not the layer name. The
  `layer` string is the exact registry name; this handles names that cannot be
  portable filenames without lossy sanitization or path traversal.
- Require `layer` and boolean `on`; optional `priority` defaults to signed
  32-bit zero. Reject extra fields, wrong types, duplicate object keys,
  duplicate layer names across records, unknown layers (even when off), and
  out-of-range priorities. A serde_json `Value` parser alone loses duplicate
  object keys; use a small visitor or equivalent checked object decoder.
- Sort enabled records by `(priority ascending, layer UTF-8 bytes ascending)`
  to form bottom-to-top order. The lexically later name wins a priority tie.
  File enumeration order and filesystem locale never set precedence.
- Explicit `on:false` is the normal off operation. An initially absent record
  contributes nothing. Deleting a previously accepted record is **source
  loss**, governed by the missing policy, not silently synonymous with off.

An initially empty existing directory is a valid empty selection. Keep the
accepted record-ID inventory (including off records) alongside last-good
selection so subsequent losses can be identified. A record rename is a
delete/add: under `retain`, preserve the old record or turn it off until an
explicit source reset/restart. This is a cost of the chosen retain-on-deletion
contract, not hidden garbage collection. Do not automatically prune records.

### Bounds and trust

Suggested initial fixed limits: 16 enabled layers, 256 recognized directory
records, 4 KiB per record, 64 KiB list file, 1 MiB aggregate record bytes, 1 KiB
per layer-name string. Enforce bounds while reading, before unbounded allocation
or parse. More than 16 enabled entries rejects the whole candidate, even if
some are transparent. Publish these limits in help/docs and unit tests.

The operator selects a trusted local control path. Require regular leaf files;
reject recognized symlinks and special files before reading, so an accidental
FIFO cannot hang the observer. A std-only metadata check has a race if hostile
writers replace file types between check and open. Robust untrusted-directory
support would require no-follow/nonblocking opens and directory-handle-relative
operations; do not claim it from `symlink_metadata` alone. First slice assumes
cooperating writers in the selected trusted directory. Input paths require
read/search access only; creation/repair is not implicit.

## What a directory snapshot can promise

Collect the entire recognized inventory and bounded contents, rescan inventory
and metadata, then require **two consecutive equal complete observations**
before publication. If a file changes/disappears mid-scan, retry later; never
publish the prefix read so far. Compare complete bounded bytes, not just
mtime/size. A 50 ms worker poll is a suggested initial cadence, with tests
injecting a clock; it is not a hard latency guarantee under slow I/O.

This gives a stable **observed collection**, not a writer transaction. If a
writer edits A, pauses long enough, then edits B, the coherent observed hybrid
A-new/B-old can be valid and applied. No number of metadata scans proves those
edits were intended as one transaction. Whole-candidate validation and atomic
engine replacement do not fix that information gap.

**Parent choice:** accept these simple per-record semantics for the first
slice, or require transactional directories before implementation. The concrete
stronger design is immutable generation directories plus a small atomically
replaced `CURRENT` file naming one generation. Each generation holds the same
per-layer records; readers read `CURRENT`, open that generation, read all
records, then confirm `CURRENT` unchanged. Writers never mutate published
generations and retain them long enough for readers. Cleanup stays explicit.
This adds publication protocol and directory lifecycle; defer it unless needed.
The list source already supports a single-file atomic whole-stack publication.

## Retention and fallback state machine

Track these separately:

- **Observed source health:** starting, valid, missing, invalid, unreadable or
  unstable; include a bounded reason and observation revision.
- **Last accepted desired state:** names/order plus directory record inventory,
  accepted under a named config epoch. It survives bad observations in RAM.
- **Applied segment:** what the engine currently uses, possibly empty after
  a missing-source fallback. Its revision can differ from desired revision.

Recommended launch option:

```text
--layer-control-missing retain|deactivate    # default retain
```

| Observation | `retain` (default) | `deactivate` |
|---|---|---|
| Valid changed candidate | Validate all names; replace whole segment | Same |
| Explicit `[]` / all `on:false` | Clear segment; record this as last good | Same |
| Missing list or directory | Keep applied segment and last good; health missing | Clear external segment; keep last-good diagnostic history |
| Stable loss of an accepted per-layer record | Keep **entire** last-good collection; health missing | Accept the surviving valid collection; lost entries contribute nothing |
| Malformed, unknown, permission denied, oversized, partial/unstable | Keep applied segment; report failure | Same; errors are not deletion |
| Source returns valid | Apply the complete valid selection | Reapply even if equal to cached pre-loss desired state |

Whole-collection retention means a missing record can prevent sibling edits
from taking effect. This is intentional and visible; retaining only the lost
layer while accepting siblings would invent a hybrid authority contract.

`deactivate` is the minimal **fallback-to-lower** policy: removing external
contributions exposes whatever native holds and current base remain. It does
not set the base to startup Pages or defeat a held native layer. A separate
`fallback-layer NAME` policy could substitute a configured singleton external
layer after source loss; strict “force default regardless of physical holds”
would additionally override another owner's authority and needs a separate
human decision. These future actions fit one `MissingPolicy` enum without a
general recovery framework.

At startup there is no prior in-memory good selection. Missing/invalid input
is advisory: start with no external overlays, publish/log the condition, and
continue observing. Parse the main keymap and validate control compatibility
strictly as usual. The initial read runs on the worker after startup; until its
first accepted candidate, native base behavior applies. If first-key-before-
control is unacceptable, add a separately selected startup gate; do not block
the remapping loop waiting for a filesystem.

Restart forgets RAM retention. A missing file after restart cannot recover the
old process's selection from the status report. Reload is different: preserve
names, preflight them against the new registry, reject incompatible reload
before mutation, and reapply on the new layout. Failed reload keeps the old
epoch and engine. A successful reload must revalidate even unchanged source
bytes and publish final restored state, not a transient empty segment.

## Recreation is a separate write capability

Recommendation: **defer recreation**; retention needs no write permissions and
works through deliberate deletion, read-only mounts and service sandboxes.
Never silently recreate a missing control file just because the missing policy
is `retain`.

If requested later, use an explicit `--layer-control-recreate` opt-in independent
of `MissingPolicy`. Start with list mode only, restoring a serialized last-good
selection in the already-existing trusted parent directory. Publish a complete
exclusive temporary with a **no-replace** operation (for example a same-filesystem
hard-link publication where supported), rather than ordinary rename that could
overwrite a concurrent operator replacement. If destination exists, abandon
repair and reread it. Direct `create_new` on the final name avoids replacement
but exposes partial content; it is not atomic publication. No mkdir trees, no
directory record pruning, no overwriting invalid present files. Permission,
unsupported-publication and storage failures retain state and report repair
failure. Use bounded retry/backoff; never require repair to succeed for input.

Even race-safe publication cannot infer operator intent: deletion while repair
is enabled explicitly requests the configured repair behavior. Deactivate with
valid content or disable repair to make deliberate absence persist. Directory
recreation needs the entire accepted inventory and stronger transaction semantics;
it belongs after that protocol, not in a “helpful” first implementation.

## Worker, mailbox, wake: no filesystem work on the input path

Use one source enum and one worker, not two independently racing controllers.
The worker owns all reads/stats/directory scans, parsing, stabilization, content
dedupe and poll waits. It receives an immutable `(config_epoch, name registry)`
snapshot; it never holds the Kanata engine lock while doing I/O. The processing
thread revalidates bounded names/indexes for its current epoch before applying.

The mailbox holds the **latest valid candidate and latest health separately**.
An invalid observation must not erase an unpublished valid candidate. Attach
monotonic observation/desired revisions and the validation epoch. On reload,
old-epoch candidates are revalidated or discarded with a forced resample,
never applied as old indexes. Retain last *applied* good state in the engine;
worker parse success alone is not an application acknowledgement.

Publish/replace the bounded slot under a brief mailbox mutex, release it, then
send `KeyEvent(KEY_RESERVED, WakeUp)` through the existing event channel. The
TCP server demonstrates the event vocabulary (`tcp_server.rs:436–442`); do not
copy its blocking `send` while holding shared state. Use `try_send` and a wake-
pending protocol, or retry a failed wake on later worker passes. On channel-full,
existing events will wake processing; the processing loop must inspect the
mailbox at **every** loop boundary and immediately before blocking, not only
when the received key is WakeUp. On successful idle wake, consume the mailbox
before handling/ticking the collected event batch. On disconnect, stop worker.

Test publication races around clearing wake-pending and the pre-block check:
a publisher must either observe no pending wake and enqueue one, or its newer
slot must be consumed by the already-obligated drain. A full queue must never
discard the final desired vector. Coalescing may skip intermediate edits; this
is desired state, not an event log. Do not rely on event-sort placement of the
sentinel as an application ordering barrier.

Semantic equality avoids reactivation and report churn; health transitions
still publish. Unchanged bytes must be reconsidered on registry-epoch change
and source recovery. Repeated identical errors are transition/rate-limited
logs, not one log per poll. If a filesystem call stalls, input continues but
freshness does not: promise bounded memory and no input-path I/O, **not** bounded
filesystem latency. Shutdown requests stop, wakes the poll wait and has bounded
join grace; a stuck OS I/O call may require detaching the worker.

## Build, CLI and status ownership

- Features `layer_control_list` and `layer_control_dir` independently opt in to
  their adapters and share a `layer_control` core / keyberon external support.
  New input features stay out of default features initially. Enabling either
  can reuse existing optional `serde_json`; checked map decoding may add a
  direct dependency on its existing transitive `serde` crate, not a new format
  stack. No watcher crate is required for polling.
- Clap enforces zero or one runtime source. Policy options require a source;
  report requires neither. Feature-disabled flags fail clearly. Both source
  features compiled in does not authorize two active providers.
- `--check` validates config and requested compatibility, starts no worker,
  performs no control-source I/O and writes no report. Reject control plus
  `--cfg-stdin` initially before setup, like current report handling, unless
  constructor attachment is deliberately unified in its own tested change.
- Reject report/input path collisions (including recognized record paths and
  existing filesystem aliases) before starting workers. Paths are distinct
  directional interfaces, not a feedback loop. Trusted writers must not later
  retarget them into one another.
- With reporting disabled, source failures remain visible in logs. With it
  enabled, publish bounded `control` diagnostics and effective order as
  [engine dispatch](engine-dispatch0.gpt6a.md#reload-and-reporting) describes.
  Reporting failure cannot disable or mutate input authority. Known names stay
  available through existing TCP and `status.ts --list`; no new list protocol.

## Cross-references

- [Private status guide](/doc/input/kanata-status.md#querying-from-the-host):
  current/known queries already exist; they do not enumerate this future
  authority's selected overlay segment.
- [Gesture interaction](gesture-controller0.gpt6a.md): base changes and
  persistent external overlays intentionally affect different owned state.
- [Landing and tests](landing0.gpt6a.md): failure injection, wake races and
  reload checks that make these contracts executable.
