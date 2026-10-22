---
type: Implementation
title: Isolated Kanata layer-report variant
description: Separate-source opt-in --layer-report atomic layer-snapshot feature built in ~/src/kanata-layer-report from the deployed revision; never replaces the installed binary or services.
resource: /design/kanata-layer-report/implementation0.glm53m.md
status: draft
generated: { by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-10-22 }
sources:
  - resource: opencode://ses_e9af75db4ffeI41kpN5xg5t19B
    title: Operator-commissioned side task building the layer-report variant, workspace setup, implementation, and verification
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
  else, ever.
- Error handling split: **startup is strict** — an unusable path (missing or
  unwritable directory) fails startup with an actionable message recommending
  a writable directory such as a RuntimeDirectory; note the check runs after
  engine construction, so a failing start has already opened (and, on exit,
  released) the output device. **Runtime is best-effort** — write failures
  log a warning and input remapping continues; a briefly failing status
  filesystem must never crash the daemon.
- Inert by default: without the flag nothing is written, read, or removed.
  `--check` never writes and never touches devices (verified by running the
  built binary). `--cfg-stdin` cannot configure a reporter (the
  string-constructor path has no args) — documented limitation.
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
- `cargo test --lib layer_report`: 6 unit tests pass — JSON shape incl.
  escaping and null base, atomic replace with no temp survivors, temp cleanup
  + previous-snapshot preservation on forced rename failure, missing-parent
  error isolation.
- `cargo test --bin kanata layer_report`: 3 CLI parse tests pass
  (absent default, path parse, coexistence with `--check`).
- `cargo test --features simulated_output --lib layer_report`: 3 engine tests
  pass — startup snapshot equality, overlay press/release transition tracking
  through real `handle_input_event`/`tick_ms` wiring, opt-in absence, and the
  strict/best-effort error split. **No evdev grabs anywhere** (simulated
  KbdOut lane).
- Full sim suite regression: 246→247 passed, 0 failed (4 pre-existing
  ignored) — my test accounts for the +1.
- Built binary (debug profile; **release not built** — debug accepted per
  commission): `target/debug/kanata`, sha256
  `ddc81d86e36b1345e2796a39e234d16a0858ae9eb4a49aec11d9e4945fb2c8a9`,
  reports `kanata 1.12.1-prerelease-1`. Runtime probes: `--help` documents
  the flag; `--cfg cfg_samples/minimal.kbd --check --layer-report …` exits 0
  and writes **no** report file. The daemon was never started against real
  input devices.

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
- Whether `--cfg-stdin` should gain reporter support (currently impossible by
  construction).
- Shutdown semantics: the final snapshot intentionally persists after exit
  (stale-PID caveat above); deleting on clean shutdown was considered and
  left out to keep the slice minimal.
