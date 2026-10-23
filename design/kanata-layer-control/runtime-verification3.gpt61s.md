---
type: Verification
title: Kanata I1 — bounded initialization closure and final source validation
description: Eight new tests exercise delayed initialization, cancellation, simulated output-error unwind, attachment rejection and sender/disconnection ownership; whole regression and eight production check-only variants pass without removing reload containment or claiming live adoption.
resource: /design/kanata-layer-control/runtime-verification3.gpt61s.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#xhigh', at: 2026-10-23}
sources:
  - resource: opencode://ses_e99d90043ffeS4ph0BiJZlilYV
    title: Fresh Sol XHigh closes the bounded initialization/lifecycle proof slice, records final-tree regressions and production CLI matrix, and documents actual experimental limits
  - resource: opencode://ses_e9af7a661ffeaagXzuUaJeP4IM
    title: Parent commissions source-only small I1 closure without agents, full reload transaction, R1 or deployment
  - resource: /design/kanata-layer-control/runtime-verification2.gpt61s.md
    title: Preserved immediate reload-request rejection and preceding error/detach proofs, with remaining initialization/disconnection qualifications
  - resource: /design/kanata-layer-control/runtime-verification1.gpt61s.md
    title: Actual processing ownership, ordered apply/ack, common attachment seam and preceding bounded proofs
  - resource: /design/kanata-layer-control/handoff-runtime0.gpt61s.md
    title: Original ownership architecture and historical WIP risks; not misread as the current guarded reload implementation
  - resource: /design/kanata-layer-control/review0.gpt61s.md
    title: Parent source contracts, separate external ownership and shutdown outside engine locks
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/runtime/tests.rs
    title: Seven new private controlled-worker tests plus preceding reducer/processing proofs
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/processing_tests.rs
    title: New native no-source idle/active/delayed receiver-disconnection proof, including feature-disabled builds
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/mod.rs
    title: Inspected actual initialization and processing exit scopes; only a test-only initialization checkpoint is added
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/runtime.rs
    title: Inspected factory, endpoint attachment, Session/Completion and input-owner cancellation; new initialization Phase is test-only
  - resource: file:///home/rektide/src/kanata-layer-report/src/oskbd/simulated.rs
    title: Test-only one-shot key-write error exercises real initialization release Result/expect unwind without an OS backend
  - resource: file:///home/rektide/src/kanata-layer-report/tests/cli_check.rs
    title: Committed production-executable help/check-only probes reuse the existing owned TempDir helper
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/observer.rs
    title: Inspected bounded Worker stop/drop and off-thread reader publication guards, unchanged here
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/reader.rs
    title: Inspected regular-leaf bounds, two-sample stability and nontransactional collection sampling for native documentation
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/directory.rs
    title: Strict directory records, filename recognition and whole-collection bounds
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/list.rs
    title: Strict bottom-to-top list format and whole-observation bounds
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/config.rs
    title: Source-I/O-free check preparation and separate real-startup path validation
  - resource: file:///home/rektide/src/kanata-layer-report/src/main.rs
    title: Inspected check exit before output/observer/device startup
  - resource: file:///home/rektide/src/kanata-layer-report/src/main_lib/args.rs
    title: Actual feature-gated flags and source/policy/stdin validation
  - resource: file:///home/rektide/src/kanata-layer-report/docs/layer-control.adoc
    title: New native experimental usage and limits account, linked from config.adoc
---

# Architectural checkpoint — small closure complete, not all I1

The fresh worker started with an empty native working copy at the expected
`aea911a249ffcb71b2747399471a2e36bb891df2` predecessor. Both request-level and
execution-level reload guards remain untouched. No production defect was found
in this bounded slice; there is **no new reload transaction or live acceptance**.
The [preceding follow-up](runtime-verification2.gpt61s.md) owns request rejection
and error/detach evidence; [runtime verification 1](runtime-verification1.gpt61s.md)
owns the earlier apply/ack and actual-loop proofs. This document adds the remaining
bounded initialization evidence and exact final-tree validation, not a rewrite
of their historical claims.

Source: `/home/rektide/src/kanata-layer-report`, isolated jj-colocated checkout.
The native final parent is:

| Stage | jj change | Exact commit |
|---|---|---|
| Initialization/lifecycle proofs | `wsryysxr` | `26661b219a59abf585a5090316e4c44f2e60d417` |
| Reusable production CLI probes | `qwlytvsy` | `1d8b30582d0a563f138e19de13e49753edb16d14` |
| Experimental native usage/limits | `xzknysvp` | `e53c814f962cebfd59a983060625f42cca6cd3e8` |

The new native working copy is `lwvxxolq / 9c4b315a`, empty after the last commit.
All earlier source and `.beads` history is preserved. Explicit owned paths:

```text
src/kanata/mod.rs
src/kanata/layer_control/runtime.rs
src/kanata/layer_control/runtime/tests.rs
src/kanata/processing_tests.rs
src/oskbd/simulated.rs
tests/cli_check.rs
docs/config.adoc
docs/layer-control.adoc
```

Only this new evidence document is owned in Compfuzor. Parent indexes, review,
earlier evidence and unrelated parent source/tracker changes are left unchanged.

## New lifecycle evidence

Seven tests extend the existing private controlled-worker harness; one new
native test is also compiled with all control features disabled. Ordering comes
from phase rendezvous/manual observer polls, not sleeps. Watchdog timeouts bound
failed tests; the real built-in initialization delay remains **500 × 1 ms**.

| Test suffix | What is actually proved |
|---|---|
| `delayed_initialization_drains_and_only_forwards_releases` | With `nodelay=false`, two scripted complete samples become an acknowledged Alt during actual initialization. Reserved wakes cause no output. Press/repeat are discarded, Release forwards raw A rather than remapped Y. All 500 iterations complete, then the actual idle processing boundary is reached. |
| `cancel_during_initialization_excludes_late_valid_with_senders_alive` | Cancel at initialization iteration 1 stops/finishes the processing Session despite other sender clones. Zero grace deliberately detaches a parked second, would-be-valid read. Only after completion is that read released; no late observation or external/output mutation occurs. The detached reader is released and terminal status awaited. |
| `initialization_output_error_unwinds_before_worker_shutdown` | A private one-shot simulated `KbdOut::write_key` Err flows through real initialization `release_key` and native `expect` while the real engine guard is live. During ensuing Worker shutdown, the mutex is available and completion is still false. Reader destructor can acquire it; completion follows reader/Worker cleanup. |
| `attachment_errors_drop_parked_worker_outside_engine_lock` | Both missing configuration and duplicate endpoint return their actual attachment errors. While the caller is blocked in Worker cleanup, the engine mutex remains available. The parked reader's destructor acquires it; error return follows cleanup. Missing configuration is deliberately induced privately, not claimed as a normal reload race. |
| `worker_creation_failure_leaves_endpoint_unattached` | Invalid zero polling interval returns Err through the real options-based factory before spawn/attach/processing. Authority, endpoint/mailbox and output remain unchanged. This is option-validation failure, **not OS thread-creation exhaustion**. |
| `worker_sender_keeps_receiver_alive_until_explicit_session_cancel` | A real processing Session runs with the observer owning the **only** sender, no input-caller handle retaining another. Its source-health wake is delivered and processed; consumed-mailbox state remains live. Explicit Session cancellation stops/cleans it. Sender disconnection cannot replace owner teardown. |
| `no_source_starts_without_worker_and_cancels_with_other_senders` | With adapters compiled but no source configured, even invalid-for-observer options succeed: no Worker/Endpoint is constructed. Explicit cancellation finishes despite other sender clones, without output or external/native state. |
| Native `processing_native_disconnect_returns_from_idle_active_and_delayed_initialization` | With no observer or caller handle retaining senders, actual idle `recv` and active `try_recv` disconnection return normally. The delayed path forwards only prequeued Release, completes initialization and then returns on disconnect. Threads are joined. Also passes with every control feature disabled. |

Production control/lifetime behavior is unchanged: the new Phase/checkpoint and
simulated output fault exist only under tests. No generic daemon/output-backend
framework or public platform API was added. The existing Session owns Worker;
engine Runtime contains only a join-free Endpoint. Input-owner cancellation and
Worker shutdown remain outside the engine lock.

One first-run assertion incorrectly compared `Starting` against a previously
queued `Unstable` health observation after an explicit later drain. The test was
corrected to let real initialization consume that observation before taking its
baseline (iteration 1). This was a test expectation error, not a production fix;
the final test runs below pass without waived assertions.

### Focused results

```sh
TMPDIR=/tmp/opencode cargo nextest run --offline -p kanata \
  --no-default-features --features <FEATURES> --lib \
  -E 'test(layer_control_runtime) | test(processing_native_disconnect)' \
  --status-level fail --final-status-level fail
```

- Both adapters + TCP + simulated output: **18 passed**, 345 skipped.
- Directory + report + simulated output: **18 passed**, 349 skipped.
- Simulated output only, filtered to native disconnect: **1 passed**, 275 skipped.

These comprise eight new tests plus ten preceding runtime tests, not 18 newly
invented tests. All controlled readers were released, including detached ones.

## Whole regression actually rerun at the final commit

The following unfiltered runs were repeated at final **`e53c814f`**, after the CLI
test and documentation commits, so the results name the exact final tree rather
than an equivalent earlier library/binary tree. No source change followed them.

Root-package command, without a test-name filter:

```sh
TMPDIR=/tmp/opencode cargo nextest run --offline -p kanata \
  <FEATURE_ARGS> --lib --bin kanata \
  --status-level fail --final-status-level fail
```

| Feature arguments | Passed | Skipped |
|---|---:|---:|
| `--no-default-features --features layer_control_list,layer_control_dir,layer_report,tcp_server,simulated_output` | 390 | 4 |
| `--no-default-features --features layer_control_dir,layer_report,simulated_output` | 377 | 4 |
| `--features simulated_output` — native defaults, control disabled | 325 | 4 |
| `--no-default-features --features simulated_output` — minimal native, control disabled | 281 | 4 |

The four skipped tests are existing ignored simulation tests (three timing-delay
tests and one virtual-key test); no new test is ignored. Root runs cover whole
simulated-engine and layer-control domain suites plus selected binary CLI tests.
They are not the whole multi-package workspace.

```sh
TMPDIR=/tmp/opencode cargo nextest run --offline -p kanata-keyberon \
  --features external_layers --status-level fail --final-status-level fail
```

Engine: **104 passed**, none skipped. This explicit feature set does not include
`tap_hold_tracker`; do not substitute a previous different-feature test count.

## Eight production executable variants — actually rerun at final commit

At **`e53c814f`**, with no simulated input/output or default features:

```sh
TMPDIR=/tmp/opencode cargo nextest run --offline -p kanata \
  --no-default-features --features '<FEATURES>' --test cli_check \
  --status-level fail --final-status-level fail
```

`FEATURES` is empty or the row's adapters plus optional `layer_report`.
Cargo builds the actual `CARGO_BIN_EXE_kanata` production executable, then the
committed helper runs **only `--help`, `--check` and check-time rejection**.
Its process watchdog kills a blocked probe. It reuses the existing TempDir
helper; no ad hoc Python, daemon, device-listing or ordinary remapper invocation.

| Adapters | Report off | Report on |
|---|---|---|
| Neither | 1 passed | 1 passed |
| List | 2 passed | 2 passed |
| Directory | 2 passed | 2 passed |
| Both | 2 passed | 2 passed |

All runs: zero skips. The distinct assertions cover:

- Exact compiled source/policy/report help surface and unsupported-flag refusal.
- No-source check and ordinary stdin check; report-only check is independent.
- Each supported source with a missing parent, malformed content, directory and
  **FIFO with no writer**: check succeeds without source-content observation or
  blocking source open/read. Both precedence and missing choices are accepted.
- Dual-source exclusivity, policies without a source and invalid policy values.
- Source+stdin and source+v1 refusal; report+stdin refusal independently.
- Lexical same-path overlap and recognized directory-record report overlap.
- No source/report parent creation, no report output and unchanged malformed
  recognized record. Inspection of the main check branch additionally places
  its exit before output/observer/device construction.

This is not syscall tracing: FIFO/content probes alone do not prove every absent
metadata syscall. The source-stat-free claim also follows from inspected pure
`Settings::prepare` and check-branch placement. Runtime alias validation is not
invoked by these checks. No actual input/output devices were opened.

## Static checks, documentation and limitations

All-target offline clippy passes for these no-default feature sets:

1. Both adapters + report + TCP + simulated output (including new CLI test).
2. Directory + report + simulated output.
3. Simulated output only, all control/report/TCP features disabled.
4. **Production** both adapters + TCP, with neither report nor simulated output.

No new-code diagnostic remains. Existing warnings: redundant manifest homepage,
unused dependencies (`radix_trie`/`indoc` where applicable), old `unused_mut` in
`kanata/mod.rs`, old mouse-test redundant reference, directory-only irrefutable
`if let` in `config/paths.rs`, and nextest missing build-script-output notices.
No failed assertion or compiler error was waived.

Explicit owned Rust rustfmt checks pass (`--edition 2024 --config
skip_children=true`); native `git diff --check` passes. New
[native usage](file:///home/rektide/src/kanata-layer-report/docs/layer-control.adoc)
documents flags, strict formats/all bounds, bottom-to-top and frame ordering,
acknowledgement/missing semantics, directory nontransactions, source/report path
separation and the **restart-required reload refusal**. `docs/config.adoc` links
to it. Native AsciiDoc conventions are retained; the new file carries session,
model and date comments. **AsciiDoc rendering was NOT RUN**: `asciidoctor` is not
installed. Parent indexes/review were not edited.
This evidence passes Rekon's `check --okf` structure, links, sources and session
provenance validation.

Still **NOT PROVED**: arbitrary output-construction/partial OS-driver failures,
actual OS thread-spawn failure, all parse/startup failure permutations,
Windows/macOS/GUI compilation or hardware input, hard-exit/abort cleanup,
real-filesystem stall latency and default 200 ms grace timing. The simulated
write fault proves a specific native Result/expect unwind, not all backend
errors. Completion remains Session-cleanup observation, not a join of every
final processing-thread instruction. No new report-file publication/R1 audit.

Still **NOT IMPLEMENTED/AUTHORIZED**: full I1 reload transaction, observer epoch
reservation/rebind, R1 control diagnostics, runtime gesture gating, automatic
recreation, transactional directory generations or live adoption. Keep both
reload guards. No version bump, installed/archive/managed-source/live-config,
service, input-device, ticket, remote issue, fetch/reset/edit/squash/push or agent
work occurred. Physical pedal ownership remains separate from external overlays.

All owned commands completed in foreground; **no owned jobs remain running**.
The passive reading at the final source checkpoint reported **138,350 input plus
cache-read tokens** (238 input + 138,112 cache-read), well below the 220k handoff
trigger. This is a lagging provider context measurement, not lifetime usage or
nominal capacity. Bounded work is complete; there is no reason to fill the budget.
