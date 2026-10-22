---
type: Implementation
title: Isolated Kanata layer-report variant
description: Separate-source opt-in --layer-report atomic layer-snapshot feature built in ~/src/kanata-layer-report from the deployed revision; never replaces the installed binary or services.
resource: /design/kanata-layer-report/implementation0.glm53m.md
status: draft
generated: { by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-10-22 }
modified: { by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-10-22 }
stale_after: 2026-11-07
sources:
  - resource: opencode://ses_e9af75db4ffeI41kpN5xg5t19B
    title: Operator-commissioned side task — initial layer-report implementation, then parent-review fixes (async writer, tuple tracking, stdin rejection, temp hardening) as a separate commit
  - resource: file:///home/rektide/src/kanata-layer-report
    title: jj workspace (colocated clone of ~/archive/jtroo/kanata at 2f84d17) carrying the two implementation commits
  - resource: /kanata.src.pb
    title: Deployed source lane, event-order patch provenance, and installed-binary boundary this variant must not touch
  - resource: /files/kanata/event-order-total-order.patch
    title: Patch carried as the workspace base stage (sha256 590cef818e1917213e7b7a37cfb5f4e758a85b3a7fd92178409b42ed6353ac5d, byte-identical to the deployed worktree diff)
  - resource: /doc/input/kanata.md
    title: Receiver architecture and activation boundaries the feature stays independent of
---

# Isolated Kanata layer-report variant

Operator-commissioned side task (2026-10-22): an optional Kanata CLI that
writes one **atomic JSON snapshot of the currently active layer** at startup
and on each layer transition, independent of TCP clients. Built as a separate
source variant; **the installed binary and all services are untouched**.

Related but non-overlapping: the parent owns `design/kanata-devices` and
`kanata/` tools; another G owns `kanata/tools` (TS status/simulation). This
document is the durable evidence for the source variant only.

## Source workspace

- `~/src/kanata-layer-report` — jj colocated repo cloned **locally** from
  `~/archive/jtroo/kanata` (no network, no fetch, no reset of any existing
  checkout) and pinned to `2f84d17` ("doc: add example disabled chords and
  tap-hold (#2202)"), the exact revision of the deployed
  `/usr/local/bin/kanata` build.
- Base stage: `swlqwyxk` / `2e62d999031a` — applies
  `files/kanata/event-order-total-order.patch` (byte-identical to the
  uncommitted working-tree diff at `/usr/local/src/kanata-git/repo`, verified
  by sha256 `590cef81…`), so the variant carries the deployed panic fix.
- Feature stage: `uzquyvzk` / `f97abfbf1189` — "kanata: add opt-in
  --layer-report atomic layer snapshot".
- Review-fix stage: `unyuwxol` / `d9fc902bfb66` — "kanata: layer-report
  review fixes — async writer, tuple tracking, stdin rejection" (see
  [Review fixes](#review-fixes-2026-10-22)); both predecessor commits
  preserved unchanged.
- Owned files committed: `Cargo.toml`, `src/kanata/layer_report.rs` (new),
  `src/kanata/mod.rs`, `src/lib.rs`, `src/main.rs`, `src/main_lib/args.rs`,
  `src/tests/sim_tests/layer_report_sim_tests.rs` (new),
  `src/tests/sim_tests/mod.rs`.

## Feature semantics

CLI: `--layer-report PATH` (cargo feature `layer_report`, included in default
features; ordinary cross-platform std/serde_json/time code — no platform gate,
no new dependencies, no networking, no arbitrary code execution).

JSON snapshot (compact, one object; `schema: "kanata-layer-report/1"`):

```json
{
  "schema": "kanata-layer-report/1",
  "pid": 1234,
  "timestamp_unix_secs": 1760000000,
  "timestamp_unix_nanos": 123456789,
  "timestamp_rfc3339": "2026-10-22T19:42:58.755Z",
  "layer": "other",
  "base_layer": "base"
}
```

- `layer` is the **currently active** layer name; `base_layer` is the
  base/default layer resolved separately from the same `layer_info` table
  (`layout.b().default_layer`). At startup the two are equal; the current
  layer is never mislabeled as base. Overlay-driven changes (e.g.
  `layer-while-held`) are reported — verified by test.
- Written at: engine startup (file-config constructor), every transition seen
  by `check_handle_layer_change`, and after every successful live reload
  (reloads can rename layers or change the default layer even when the active
  index is unchanged).
- Atomicity: same-directory temp `.<name>.layer-report.tmp-<pid>`, fsync,
  rename over the destination. The process's own temporary is removed on
  every failure path (create/write **or rename** — the latter was a real bug
  the tests caught and fixed). No directory scanning or pruning of anything
  else, ever. Since the review-fix stage, temporaries are additionally
  opened **exclusively** (`create_new`) with per-attempt unique names, so a
  foreign file or symlink at a temporary path is never followed or
  overwritten; the destination itself must live in a trusted directory
  (RuntimeDirectory recommended) and the final rename replaces whatever
  occupies the destination path.
- Threading (review-fix stage): startup performs exactly one **synchronous
  strict** write — an unusable path (missing or unwritable directory) fails
  startup with an actionable message. All runtime reporting is
  **asynchronous**: the processing thread only enqueues into a single-slot
  mailbox (bounded memory, newest-wins coalescing, newest snapshot never
  dropped) and a dedicated writer thread performs the atomic writes. A slow
  or failing status filesystem cannot stall input remapping. Drop requests
  stop after a bounded 2 s grace, draining the final pending snapshot first;
  on timeout the writer is left detached with a warning. `layer` reporting
  observes the complete tuple — active layer and base/default layer — so a
  default-layer switch (native `layer-switch` action or TCP `change_layer`)
  under an unchanged overlay publishes a fresh `base_layer`.
- Inert by default: without the flag nothing is written, read, or removed.
  `--check` never writes and never touches devices (verified by running the
  built binary). `--cfg-stdin` + `--layer-report` is **rejected up front**
  with an actionable CLI error (`validate_layer_report_compat`, before
  anything is constructed); previously the combination was silently accepted
  and every snapshot dropped.
- One file is the coherent slice. The `schema` tag plus the single typed
  `LayerReportSnapshot`/`LayerReporter` boundary preserve a future
  per-field-file variant without inventing it now.

## Usage

```sh
~/src/kanata-layer-report/target/debug/kanata \
  --cfg CONFIG.kbd --layer-report /run/kanata-layer-report/layer.json
```

Recommended destination: a writable RuntimeDirectory path (no `/home` —
kanata's sandbox hides home paths). Consumers should treat the file as a
**claim, not a liveness proof**: a snapshot can outlive a crashed or killed
process, so verify `pid` liveness or the file mtime before trusting it; two
processes sharing one path race last-writer-wins (temporaries are per-PID and
never collide).

## Verification

- `cargo check --all-targets` and `--all-targets --no-default-features`
  (feature cleanly compiles out): pass (pre-existing upstream warnings only).
- **Nextest** (`cargo nextest run`, per rekon Rust convention):
  - `--lib layer_report`: 12 unit tests pass — JSON shape incl. escaping and
    null base; sync atomic replace with no temp survivors; temp cleanup +
    previous-snapshot preservation on forced rename failure; missing-parent
    error isolation; **exclusive-temp refusal of a foreign file**; **mailbox
    newest-wins semantics**; **enqueue returns while the writer is parked on
    an injected slow-disk hook and the newest snapshot is the one eventually
    published**; **drop drains the final pending snapshot**; **drop stays
    bounded (ms) when the writer is stuck**; dormant enqueue no-op.
  - `--bin kanata layer_report`: 5 CLI tests pass — absent default, path
    parse, `--check` coexistence, **stdin-compat rejection with actionable
    message**, each flag alone allowed.
  - `--features simulated_output --lib layer_report`: 16 pass, including the
    engine tests — startup snapshot equality; overlay press/release
    transition tracking; **default-layer switch under an unchanged held
    overlay publishes a fresh `base_layer` (active layer constant)**;
    opt-in absence; strict/best-effort error split (async writer logs and
    continues on an unusable path). **No evdev grabs anywhere.**
  - Full sim suite regression: **248 passed / 0 failed** (4 pre-existing
    ignored) with the review-fix changes in place.
- Built binary (debug profile; **release not built** — debug accepted per
  commission): `target/debug/kanata`, current sha256 after the review-fix
  stage
  `2e9085c55e787b496e28c5ef86acf290a8cd62d882f101271821ffd16875076b`,
  reports `kanata 1.12.1-prerelease-1`. Runtime probes: `--help` documents
  the flag; `--cfg cfg_samples/minimal.kbd --check --layer-report …` exits 0
  and writes **no** report file; `--cfg-stdin --layer-report …` exits with
  the rejection message before constructing anything. The daemon was never
  started against real input devices.

## Review fixes (2026-10-22)

Parent source review of the feature commit raised three concerns; all fixed
in commit `unyuwxol` / `d9fc902bfb66` (owned paths:
`src/kanata/layer_report.rs`, `src/kanata/mod.rs`, `src/main.rs`,
`src/main_lib/args.rs`, `src/tests/sim_tests/layer_report_sim_tests.rs`):

1. **Synchronous runtime writes on the processing thread** (fsync/rename
   inside `check_handle_layer_change`) → dedicated writer thread with a
   single-slot mailbox: enqueue only locks the mailbox (never the disk),
   newest snapshot replaces unwritten older ones (bounded memory, newest
   never dropped, final state always eventually published), bounded-drop
   shutdown that still drains the final pending snapshot. Startup strict
   validation unchanged; runtime failure logging unchanged.
2. **Stale `base_layer`** — the hook compared only the active layer, so a
   default-layer change under an unchanged overlay never republished → the
   hook now compares the full (active, default) tuple; TCP `change_layer`
   republishes through the same async path; live reload republishes and
   records the tuple.
3. **`--cfg-stdin` + `--layer-report` silently accepted, reporter dropped**
   → rejected before anything is constructed with an actionable CLI error,
   plus pure CLI tests.

Also hardened: exclusive (`create_new`) unique temporaries so a foreign file
or symlink at a temp path is never followed or overwritten (trusted
RuntimeDirectory boundary documented in the module header).

## Activation boundary

**None taken.** No service install, no unit, no input capture, no changes to
`/usr/local/bin/kanata`, `/usr/local/src/kanata-git`, `~/archive/jtroo/kanata`,
or any compfuzor playbook. The binary exists only inside the workspace's
`target/`. Adoption (deck/workhorse deployment, RuntimeDirectory wiring,
status-file consumption) is a separate deliberate decision.

## Unresolved choices

- Release-profile build and binary promotion path (if ever adopted).
- Whether a future per-field-file variant (one file per field, live updates)
  is wanted; the current single-file schema deliberately leaves room.
- Whether the flag should ever be proposed upstream (docs/config.adoc entry,
  feature-name bikeshed) — nothing upstream was contacted.
- ~~`--cfg-stdin` support~~ — resolved by the review-fix stage: the
  combination is rejected up front rather than supported or silently
  ignored.
- ~~Shutdown semantics~~ — resolved by the review-fix stage: bounded-grace
  drop that drains the final pending snapshot; the file intentionally
  persists after exit (stale-PID caveat documented for consumers).
