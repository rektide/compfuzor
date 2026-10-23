---
type: Verification
title: Kanata I1 — immediate reload rejection and bounded lifecycle follow-up
description: Separate request-level containment preserves selectors and returns real TCP errors; two additional controlled tests prove native Result-error guard release and processing-owned bounded detach without extending this session into full I1.
resource: /design/kanata-layer-control/runtime-verification2.gpt61s.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#xhigh', at: 2026-10-23}
sources:
  - resource: opencode://ses_e99f69b54ffevOe76S0OLxPODN
    title: Sol XHigh completes only the parent-reviewed small follow-up, committing request rejection separately from two lifecycle proofs and stopping below the rollover trigger
  - resource: opencode://ses_e9af7a661ffeaagXzuUaJeP4IM
    title: Parent accepts the preceding bounded checkpoint but commissions immediate request rejection and a conditional small error-unwind/detach proof slice, not whole I1 or adoption
  - resource: /design/kanata-layer-control/runtime-verification1.gpt61s.md
    title: Independent preceding evidence and its request-bookkeeping and lifecycle qualifications, preserved unchanged
  - resource: /design/kanata-layer-control/handoff-runtime0.gpt61s.md
    title: Preserved original WIP architecture and unresolved full reload transaction
  - resource: /design/kanata-layer-control/review0.gpt61s.md
    title: Source-only architectural boundaries, exclusive application and cleanup outside engine locks
  - resource: /design/kanata-layer-control/implementation-observer0.gpt61s.md
    title: Observer stop/publication guards and bounded-detach contract now exercised at the processing-session boundary
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/mod.rs
    title: Shared reload validator, keyboard/TCP/request/execution boundaries and contained test-only Result-error seam
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/windows/mod.rs
    title: Inspected and guarded Windows GUI request entry points; not cross-compiled
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/reload_request_tests.rs
    title: Native and keyboard request invariants, rejection priority and unchanged no-control queue behavior
  - resource: file:///home/rektide/src/kanata-layer-report/src/tcp_server.rs
    title: Real existing response writer tested with a private loopback pair for every rejected reload flavor
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/runtime.rs
    title: Test-only one-shot input failure flag; production Worker/Session/Completion architecture unchanged
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/runtime/tests.rs
    title: Actual processing-loop Result-error unwind and zero-grace detach tests, including late-valid rejection and release of all parked readers
---

# Bounded follow-up complete — STOP, not full I1

Parent accepted the [preceding bounded proof checkpoint](runtime-verification1.gpt61s.md),
**not** all I1 or live adoption. This follow-up closes its request-selector
qualification and adds exactly two lifecycle proofs. The execution guard remains;
no full reload transaction, R1 or further integration was attempted.

The prior verification and handoff are unchanged. New proof is recorded here,
not retroactively attributed to the earlier commits.

## Exact checkpoints and owned files

Native checkout: `/home/rektide/src/kanata-layer-report`.

| Stage | jj change | Exact commit |
|---|---|---|
| Immediate request-level rejection | `wyxsvyys` | `d3570d9c54f54b44d909048bb1913c6ec225dbff` |
| Native Result-error cleanup and integrated bounded detach | `qqzslzxp` | `aea911a249ffcb71b2747399471a2e36bb891df2` |

First commit owns:

```text
src/kanata/mod.rs
src/kanata/windows/mod.rs
src/kanata/reload_request_tests.rs
src/tcp_server.rs
```

Second commit owns:

```text
src/kanata/mod.rs
src/kanata/layer_control/runtime.rs
src/kanata/layer_control/runtime/tests.rs
```

The new empty native working copy after the lifecycle commit is
`wsryysxr / d1c0b940`. Accepted `404ccc6c`/`7fb4c789`, earlier WIP/startup stages,
all predecessors and `.beads`/parent tracker history remain preserved. Only this
new evidence file is authored in Compfuzor; earlier evidence, index/review and
unrelated parent changes are untouched.

## Request rejection contract

`ensure_live_reload_allowed` is the single validator for configured file
authority. It returns the existing temporary-unavailability explanation and,
when TCP is compiled, sets `last_reload_ok=false`. It does not change layout,
Authority/epoch, `cfg_paths`, `cur_cfg_idx` or `live_reload_requested`.

The validator now runs:

- First in current/next/previous/number/file request helpers, **before index
  validation, path construction/existence checks or selector/queue bookkeeping**.
  Existing void helper APIs retain native log-and-return behavior. Number/file
  methods retain their existing Result APIs and return the actual error.
- Before dispatching a keyboard custom reload action. This matters separately
  from helper guards: the keyboard code otherwise treated a void helper return
  as success and returned another true reload-request flag to `tick_states`.
  A rejected action now returns false rather than silently requeueing.
- Before reload-command dispatch in `handle_client_command`, so current/next/
  previous commands no longer turn a rejected void call into `Ok(())`.
- First in Windows GUI `live_reload` and `live_reload_n`, before setting the
  flag or selecting an index. These two sites were inspected and changed but
  **not compiled on Windows**.
- At actual `do_live_reload` execution, preserving the original defense against
  control-unaware parsing/output/layout/authority mutation.

The guard has priority even for an invalid index or nonexistent requested file.
No configured-control request is queued or accepted merely because a later
execution guard would reject it. Existing native behavior when no source is
configured remains selected: helper requests queue normally, cyclic selectors
wrap, valid file requests append, and invalid index/path requests retain native
validation errors. No public helper signature was broken.

### New request tests

`kanata/reload_request_tests.rs` adds four tests:

1. Every helper flavor rejects without state changes, both with the existing
   request flag false and already true. Applied Alt/ActivationOrder and Authority
   remain intact. Valid/invalid index and existing/nonexistent file cases all
   receive the unavailability error, not lower-priority validation errors.
2. Real keyboard custom actions `lrld`, next, previous, valid/invalid num and
   existing/nonexistent file leave selectors, request flag, Authority/epoch and
   external selection unchanged. The external test layer is transparent so the
   native reload action is actually reached.
3. Without configured control, native current/next/previous/number/file queue
   behavior and invalid-input validation remain unchanged. This also compiles
   and runs with control features entirely disabled.
4. With TCP compiled, every client command returns Err before state mutation
   under configured control, while no-control commands still queue/validate
   according to their native semantics.

An additional private test beside `handle_reload_with_wait` uses a loopback
socket pair, **not `TcpServer::start` or device startup**, to exercise the real
response writer. Every reload flavor, including invalid number/nonexistent file,
produces serialized `ServerResponse::Error` for both wait=false and wait=true.
It cannot respond Ok and then emit a later failure. No request is queued; no
ConfigFileReload success event or reload execution occurs. These tests do not
claim a cross-platform server/deployment audit or syscall-level path tracing;
the no-existence-I/O property also follows from the validator's first placement.

## Two lifecycle proofs, with their limits

### Native Result error while the engine guard is live

The only failure seam is a private one-shot `fail_next_input` flag in test+
simulated-output Runtime, checked at the start of `handle_input_event`. It is
absent from production. The test sends an ordinary event through the **actual
processing loop**, which owns its native engine guard while calling that method.
The method returns Err, the native event loop takes its normal error break, and
its existing terminal panic unwinds Session.

With the observer read still parked, the test waits until Session shutdown has
requested stop, then proves the engine mutex is available and processing
completion is **not yet signaled**. After explicit reader release, the reader's
destructor again acquires the engine mutex, Worker completes, and the processing
completion signal arrives. Other input sender clones remain alive throughout.

This is stronger than the previous outside-lock hook-panic proof: it exercises
the native **Result-error branch while a real engine guard is in scope**. It is
**not an actual evdev/uinput/OS-driver error**, nor a simulation of every possible
partially completed output operation. No output-backend framework was added.

### Processing-owned bounded detach and late valid rejection

The controlled reader first returns one complete sample (Unstable), then parks
on the second equal sample, which would produce a valid Alt observation. It
cannot return without the test's explicit reply. Session owns the real Worker;
the engine owns only its Endpoint.

This test selects **zero join grace** to deterministically exercise the existing
bounded-detach path without timing a 200 ms production-default grace. Explicit
cancel completes processing cleanup while the second source read is still
parked; the reader-drop channel is demonstrably still Empty. Engine access
remains available and other SyncSender clones are kept alive.

Only **after completion** does the test release the would-be valid sample. The
stopped worker finishes without publication, mailbox stays empty, Authority is
unchanged and no external segment/output is applied. The detached reader is
released and terminal observer status is awaited before the test ends. This
proves placement and late-publication exclusion through the processing Session;
it does not measure real filesystem stalls, scheduler latency or default-grace
wall-clock bounds. `wait_for_exit` remains a Session-cleanup signal, not a join of
every final processing-thread instruction.

## Commands and actual results

All commands were offline/foreground. No full baseline suite was rerun.

### Request tests at `d3570d9c`

```sh
TMPDIR=/tmp/opencode cargo nextest run --offline -p kanata \
  --no-default-features --features <FEATURES> --lib \
  -E 'test(reload_request) | test(layer_control_reload_rejected)' \
  --status-level fail --final-status-level fail
```

| Features | Result |
|---|---|
| `layer_control_list,layer_control_dir,tcp_server,simulated_output` | 6 passed, 347 skipped |
| `layer_control_dir,simulated_output` | 4 passed, 337 skipped |
| `layer_control_list,layer_report,tcp_server,simulated_output` | 6 passed, 347 skipped |
| `tcp_server,simulated_output` — control features disabled | 2 passed, 277 skipped |

These include the preceding execution-guard regression where available. There
are five distinct new request tests, conditionally compiled as described above.

### Lifecycle tests at the second checkpoint

The two new tests first passed with both adapters+TCP+simulated_output:
**2 passed, 353 skipped**. A focused rerun including the existing guard-drop/
outside-lock-panic test covers the changed controlled-reader grace parameter:

```sh
TMPDIR=/tmp/opencode cargo nextest run --offline -p kanata \
  --no-default-features --features <FEATURES> --lib \
  -E 'test(layer_control_runtime_native_result_error) | test(layer_control_runtime_bounded_detach) | test(layer_control_runtime_guard_drop)' \
  --status-level fail --final-status-level fail
```

- Directory-only+simulated_output: **3 passed, 340 skipped**.
- List+report+TCP+simulated_output: **3 passed, 352 skipped**.

All-target clippy passes with no defaults for **both adapters+TCP+simulated_output**
and **TCP+simulated_output with control features disabled**. Native production
`--lib --bins` clippy also passes without simulated output or reporting:

```sh
cargo clippy --offline -p kanata --lib --bins --no-default-features \
  --features layer_control_list,layer_control_dir,tcp_server
```

Owned-file rustfmt checks pass with `--edition 2024 --config skip_children=true`.
Existing manifest/dependency, unused-mut, old mouse-test borrow and nextest
build-output warnings remain; directory-only retains the previously recorded
`config/paths.rs` irrefutable-pattern warning. No new-code diagnostic, failed
assertion or compiler error was waived. There was no new seven/eight-way full
matrix, whole regression run, production daemon or CLI invocation this follow-up.

## Remaining boundaries and stop state

Still **NOT PROVED** here: initialization/cancel with `nodelay=false`, every
attachment/startup failure, receiver-disconnect corner cases, actual OS-driver
partial failures, Windows/GUI compilation and hard process-exit cleanup. The
prior engine/application tests and old report/TCP hook evidence remain attached
to their earlier checkpoints, not newly rerun wholesale.

Still **NOT IMPLEMENTED/AUTHORIZED**: a control-aware reload transaction,
observer epoch reservation/rebind, R1 diagnostics, gesture gating, source
recreation, transactional directory publication or live adoption. Keep both
request and execution guards until a separately reviewed transaction replaces
them; no source configuration, service, physical device, installed binary,
archive, ticket or parent tracking state was changed.

Next smallest fresh-context slice, if parent wants more lifecycle closure:
initialization cancellation and startup attachment/error teardown. A full reload
transaction remains a separate architectural decision, not an instruction to
keep working now. No agents, fetch/reset/edit/squash/push or uncommitted owned
native source were left. All controlled readers were released, including the
detached reader; **no owned jobs are running**.

The passive reading before the final production compile/evidence write reported
**182,372 input+cache tokens** (1,252 input + 181,120 cache-read), below the 220k
handoff trigger. This is the provider's lagging context measurement, not lifetime
usage or nominal capacity. The bounded follow-up is complete. **STOP this source
work here; any larger next source slice should use fresh context.**
