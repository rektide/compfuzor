---
type: Verification
title: Kanata I1 — reload containment and a bounded runtime proof slice
description: Fresh Sol XHigh takeover preserves the WIP, rejects control-unaware layout reload, compiles actual production call paths and verifies ordered application and selected processing-lifetime invariants without claiming complete I1 or live readiness.
resource: /design/kanata-layer-control/runtime-verification1.gpt61s.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#xhigh', at: 2026-10-23}
sources:
  - resource: opencode://ses_e99f69b54ffevOe76S0OLxPODN
    title: Fresh Sol XHigh takeover implements the temporary reload guard, production build probes and eight bounded runtime tests, then returns before expanding I1
  - resource: opencode://ses_e9af7a661ffeaagXzuUaJeP4IM
    title: Parent commissions safety containment, actual binary compilation and one runtime proof slice rather than completion of I1
  - resource: /design/kanata-layer-control/handoff-runtime0.gpt61s.md
    title: Authoritative stopped-worker account of preserved startup and unverified runtime wiring
  - resource: /design/kanata-layer-control/review0.gpt61s.md
    title: Parent contracts and distinction between source checkpoints and live adoption
  - resource: /design/kanata-layer-control/implementation-observer0.gpt61s.md
    title: Accepted F2 whole-batch, wake-placement, off-thread I/O and explicit-teardown obligations
  - resource: /design/kanata-layer-control/index.md
    title: Parent-owned decision and evidence reading map, left unchanged
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/mod.rs
    title: Reload guard and inspected actual processing boundary, pre-receive, received-batch and active-empty drain sites
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/runtime.rs
    title: Whole-batch current-registry application and common private already-created-Worker attachment path
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/runtime/tests.rs
    title: Eight simulated-output reducer, setter, actual-loop and selected-lifecycle tests
  - resource: file:///home/rektide/src/kanata-layer-report/src/tests/sim_tests/layer_control_sim_tests.rs
    title: Focused direct reload rejection test preserving authority, selection, native state, held output and mapping
---

# Architectural checkpoint — bounded slice complete, not I1 complete

The fresh takeover did **not** resume the stopped predecessor or attempt the
full reload transaction. The known control-unaware layout swap is now explicitly
rejected before parsing/output/layout/authority mutation. Actual Linux production
call sites compile. Eight new tests exercise a meaningful subset of runtime and
lifecycle behavior instead of rebranding the inherited 59 tests as loop proof.

**Keep the temporary reload guard. This is not approved for live adoption.**
The parent still owns integration acceptance and any next authorization. The
[earlier handoff](handoff-runtime0.gpt61s.md) remains independent evidence, not a
document rewritten to imply that its WIP was already verified.

## Source checkpoints and ownership

Isolated native source: `/home/rektide/src/kanata-layer-report`.

| Stage | jj change | Exact commit |
|---|---|---|
| Temporary reload rejection and regression | `lkrpovkv` | `404ccc6c5217c279ad0c8381d40578e8177bde02` |
| Common private attachment seam and eight runtime tests | `uyklryxr` | `7fb4c7899abfa8812e6e226f0aba347e480bc6d1` |

The predecessor `2baaf792031c2e33af950085b3c4d66c46160657`, startup commit
`8d11100bcfb6`, accepted F2 and earlier native/tracker commits remain preserved.
New empty working copy after the runtime commit: `wyxsvyys / 80254171`.

Explicit owned native paths, across the two commits:

```text
src/kanata/mod.rs
src/tests/sim_tests/layer_control_sim_tests.rs
src/kanata/layer_control/runtime.rs
src/kanata/layer_control/runtime/tests.rs
```

Only the new evidence document is authored in Compfuzor. Parent-owned indexes,
reviews, handoffs and unrelated starting changes remain untouched. No tickets,
agents, source fetches, reset/edit/squash/push, live config, service, input device,
installed binary or archive changes occurred. Build outputs stay in the isolated
checkout's `target`; ephemeral fixtures used owned directories in `/tmp/opencode`.

## Reload containment, precisely

`Kanata::do_live_reload` now rejects a configured file authority **before even
calling the native config parser**, not merely before assigning `cfg.layout`.
The error says reload is temporarily unavailable, the current configuration and
selection remain unchanged, and changing configuration requires restart. With
TCP compiled, `last_reload_ok` becomes false; no successful reload/layer event is
emitted. No transaction or observer epoch reservation was added.

The focused simulated-output regression first acknowledges `alt`, presses a key
that emits/holds Y, then replaces the temporary config with a different mapping,
layer name and incompatible transparency setting. Direct `do_live_reload` fails
and preserves Authority, registry identity, external vector, ActivationOrder,
native state, output events, layer names, mapped/pressed globals and config
path/index at entry. Releasing the held key still releases Y. The test reaches
this with list-only, directory-only and both-adapter builds.

**Qualification:** this guard protects actual reload execution. Existing native
`request_live_reload_next/prev/num/file` helpers can change the requested config
index/path list *before* calling `do_live_reload`; this slice does not redesign or
roll back those queued-request bookkeeping semantics. The old active layout and
file authority are preserved, but the request selector is not a newly proven
"last successfully loaded path" API. Parent may select immediate request-level
rejection as a small follow-up. Windows reload entry points were not compiled.

## Runtime production delta

The runtime commit extracts a private
`Kanata::start_processing_loop_with_worker(..., Option<Worker>)` from the existing
options-based starter. Production still spawns the real Worker outside the
engine mutex and then uses this common attachment/session path. Private tests
can supply an already-created scripted Worker without duplicating the ownership
logic or introducing a daemon/platform framework.

No processing drain placement, engine dispatch, reducer, observer protocol or
CLI contract was changed in this runtime commit. Runtime still owns only a
join-free Endpoint; Session owns Worker on the processing thread; the input
caller owns ProcessingHandle. These are the architecture preserved from the
WIP, now tested in the cases below.

## What the eight new tests establish

Source: `layer_control/runtime/tests.rs`; all are gated on simulated output and
not simulated input. The first four use both strict adapters' real parsers,
the real Mailbox, Authority and engine setter. The loop tests use the actual
native processing loop, manual observer polls, scripted bounded reads and
phase rendezvous. Timeouts are watchdogs, not sleeps used to establish order.

| Test suffix (`layer_control_runtime_…`) | Established property |
|---|---|
| `whole_batch_freezes_last_ack_and_applies_once` | Acknowledged Alt → unpublished Other → later Missing/retain in one mailbox drain leaves Alt acknowledged/applied. Later Valid→Invalid retains and applies the valid request once; repeated empty drain does not acknowledge again. |
| `precedence_equal_vector_metadata_ack_and_explicit_clear` | List/directory selections produce ordinary simulated outputs with PhysicalFirst and ActivationOrder. A later native activation beats an unchanged external frame. Directory priority-only metadata gets an equal-vector success ACK without frame refresh. Changed vectors reactivate; list `[]`/directory explicit off clears only external state and reveals native/base output. |
| `missing_deactivate_same_candidate_recovery_and_errors_retain` | Both adapters and missing policies retain through unreadable input. Missing/retain freezes actual applied state; deactivate exposes base without erasing accepted history. The same valid candidate really reapplies after deactivation. |
| `failed_setter_preserves_engine_and_ack_until_new_token` | Deliberate test-only same-epoch registry corruption reaches the real setter's out-of-range rejection. Accepted/applied state and native/external engine state remain unchanged. The remembered failed token is not busy-retried; a new token permits recovery after registry repair. |
| `actual_preblock_race_full_channel_final_update_and_cancel` | After the actual final pre-receive drain, an ordinary event fills a one-slot channel and the last valid observation gets Full. Retry happens before another read. The collected-input path drains before dispatch, producing Y rather than old-base X without a later physical event. A subsequently parked read does not block engine access. Explicit cancel finishes despite other sender clones. |
| `guard_drop_and_processing_panic_cleanup_outside_engine_lock` | Dropping the input guard causes processing return even with other senders alive. A separately controlled phase-hook panic also stops observation. The parked reader's destructor can acquire the engine mutex, and processing completion follows orderly Worker cleanup rather than preceding it. |
| `idle_wake_updates_current_base_and_old_notification_hook` | No physical key input is sent. Reserved wakes alone make the idle loop acknowledge Alt and update the current-layer hook while base remains base and native/output state stays empty. With TCP compiled a LayerChange reaches an in-memory notification channel; with reporting compiled the old remembered tuple is updated. |
| `active_empty_tick_drains_without_any_wake_event` | Native timing work keeps the real loop active. A controlled mailbox publication with no wake at all is applied in the active `try_recv/Empty` tick lane. This is a placement test, not another observer-wake proof. |

The failure test does **not** claim startup can normally admit an out-of-range
registry: startup validation plus the new reload guard prevents that route. It
injects a private inconsistency to exercise failure behavior without adding a
production fault-injection API. Current runtime deliberately waits for a **new
desired token** after failure; restoring conditions alone, or an equivalent
pending candidate, is not an explicit same-token retry mechanism.

Actual-loop adapter coverage is list in a both-enabled build and directory in
the directory-only build. The four synchronous application tests iterate every
enabled adapter and policy directly. Reader-drop mutex probes cover the tested
return/panic shutdown placements, not arbitrary host scheduling or hard exits.

## Verification actually run

### Actual production executables, never a daemon

At reload-guard commit `404ccc6c`, all **eight** no-default production variants
were built using `cargo build --offline -p kanata --bin kanata
--no-default-features` plus these optional features:

| Adapters | Report off | Report on |
|---|---|---|
| Neither | pass | pass |
| List | pass | pass |
| Directory | pass | pass |
| Both | pass | pass |

Each binary executed only help/check/early-argument probes. Help exposed exactly
its compiled source/report flags. `--check --cfg <owned-config>` succeeded with
zero sources and each supported single source, including a FIFO with no writer.
Selected precedence/missing options passed. Both sources together and policies
without a source failed early. Source+stdin and v1 transparency failed with the
expected explanation. Report-enabled check succeeded independently and rejected
lexical input/output overlap. No report file or parent directory was created.

The FIFO probes establish no blocking source open/read in those checks; there
was no syscall tracing. Source-I/O-free `Settings::prepare` and absence of worker
startup in the check branch were also inspected by code placement.

After runtime commit `7fb4c789`, production **both adapters, report off/on** were
built again and passed help/check, including a missing source under check. A
normal **native-default build with control features disabled** also passed
build/help/check and advertised neither source flag. No compilation repair was
needed. The full eight-production-variant matrix was not rerun after the small
common-factory extraction; do not attribute that eight-way run to a later tree.

### New focused tests

```sh
TMPDIR=/tmp/opencode cargo nextest run --offline -p kanata \
  --no-default-features --features <FEATURES> --lib \
  -E 'test(layer_control_runtime) | test(layer_control_reload_rejected)' \
  --status-level fail --final-status-level fail
```

| Features in addition to `simulated_output` | Result |
|---|---|
| `layer_control_list` | 9 passed, 320 skipped |
| `layer_control_list,layer_report` | 9 passed, 336 skipped |
| `layer_control_dir` | 9 passed, 329 skipped |
| `layer_control_dir,layer_report` | 9 passed, 345 skipped |
| `layer_control_list,layer_control_dir` | 9 passed, 336 skipped |
| `layer_control_list,layer_control_dir,layer_report` | 9 passed, 352 skipped |
| `layer_control_list,layer_control_dir,layer_report,tcp_server` | 9 passed, 355 skipped |

These are **nine distinct new tests**, not 63 distinct scenarios or a full
library-suite run. Earlier incremental invocations passed the reload regression,
then the four/six/eight-test runtime stages. No failed assertion or compiler error
was waived. The inherited 59-test baseline was not rerun just for confirmation.

All-target clippy passes for no-default **both+report+TCP+simulated_output** and
**directory-only+simulated_output**. Existing manifest/dependency warnings,
`unused_mut`, nextest build-output warnings and the old mouse-test redundant
borrow remain. Directory-only also exposes the inherited irrefutable `if let`
at `config/paths.rs:136`; it was not silently fixed in this proof slice. No
diagnostic in the newly authored code remains. Explicit rustfmt checks pass on
all four owned Rust files, with `skip_children=true` to avoid formatting unrelated
module files.

## Not proved / deliberately not implemented

- No full control-aware reload preparation/reservation/commit, registry epoch
  rebind, retained-off/pending-name reload matrix or output rollback. Reload
  remains rejected. Request bookkeeping qualification is above.
- No native processing error injected while an engine guard is live; the panic
  test uses an existing **outside-lock** phase hook. Actual key-output/tick error
  unwinding still needs a contained proof. Initialization with `nodelay=false`,
  receiver-disconnect-only return and all startup attachment-error paths were not
  integration-tested here.
- No integration timeout/detach test with a permanently parked filesystem read.
  These tests deliberately release parked readers and prove orderly teardown
  placement; accepted F2's separate bounded-detach evidence is not a new I1 proof.
  `wait_for_exit` observes Session cleanup completion, not a join of every
  processing-thread tail instruction. Signals/`_exit` can bypass Rust cleanup.
- No real TCP socket/server or new report-file publication assertion. The idle
  test covers the existing notification/tuple hook, not asynchronous report I/O
  or lower-only/health/order diagnostics. R1 is not started.
- No new whole simulated-engine regression, complete default-feature test suite,
  cross-platform/Windows GUI build, benchmark or device test. The pure embed
  configure helper's outside-lock alias-validation obligation remains unchanged.
- No native usage promotion, live adoption, runtime gesture gating, recreation
  or transactional directory protocol.

## Next smallest decision and stop state

Return this source boundary to the parent. A small follow-up can close the
request-selector rejection qualification and/or prove the native error-return
cleanup and bounded-detach placements. A full reload transaction requires a new
reviewed authorization; **do not remove the guard merely to enable reload**.
The [parent review](review0.gpt61s.md) and [F2 caller obligations](implementation-observer0.gpt61s.md#ordered-mailbox-and-wake-proof)
remain the contracts, while this file supplies selected integration evidence.

The passive context reading before evidence writing reported **141,204 input +
cache-read tokens** (1,428 input + 139,776 cache-read), well below the requested
220k handoff trigger. This is a provider-reported lagging measurement, not
lifetime token usage or nominal capacity. The bounded slice is finished; there
is no reason to expand it to fill the budget. **No owned background/build/test
jobs are running.** All checks ran to completion in foreground and all controlled
readers were released by their tests.
