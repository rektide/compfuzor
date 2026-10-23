---
type: Review
title: Modular layer control — scoped native implementation decision
description: Parent architectural review selects the atomic dispatch foundation and phased file-control implementation while retaining larger gesture, repair and transaction designs for separate decisions.
resource: /design/kanata-layer-control/review0.gpt61s.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-10-22}
modified: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-10-23}
sources:
  - resource: opencode://ses_e9af7a661ffeaagXzuUaJeP4IM
    title: Human requests separated Astra High designs and conditional clean sequential Sol XHigh implementation; parent reviews and scopes the engine-first checkpoint
  - resource: opencode://ses_e9a76760effezmMLOXdWCac3eL
    title: Astra High designs native dispatch, file authority, gesture eligibility and a staged landing
  - resource: /design/kanata-layer-control/brief0.gpt61s.md
    title: Human defaults and conditional implementation commission
  - resource: /design/kanata-layer-control/engine-dispatch0.gpt6a.md
    title: Coordinate-free ownership, shared bounded lookup order and frame-level activation-order alternative
  - resource: /design/kanata-layer-control/file-authority0.gpt6a.md
    title: Bounded JSON inputs, explicit deletion/error semantics and asynchronous epoch-aware handoff
  - resource: /design/kanata-layer-control/gesture-controller0.gpt6a.md
    title: Larger runtime eligibility state machine and base-versus-pinned-overlay contract
  - resource: /design/kanata-layer-control/landing0.gpt6a.md
    title: Sequential commits and architectural proof gates
  - resource: /design/kanata-layer-control/handoff-runtime0.gpt61s.md
    title: Outgoing implementer stops with startup validation and honest partial runtime WIP, including the known control-unaware reload hole and unproven lifecycle
  - resource: /design/kanata-layer-control/runtime-verification1.gpt61s.md
    title: Fresh worker contains execution-level reload and proves selected real processing-loop and lifecycle behavior, with explicit remaining gaps
  - resource: /design/kanata-layer-control/runtime-verification2.gpt61s.md
    title: Immediate request-level rejection, wire-level TCP errors and native Result-error/bounded-detach cleanup proofs before that worker stops
  - resource: /design/kanata-layer-control/runtime-verification3.gpt61s.md
    title: Fresh initialization/attachment closure, exact final-tree whole regressions, eight production CLI variants and experimental native usage
---

# Scope decision

The parent agrees that a **contained source implementation path exists**, but
only with explicit architectural checkpoints. Commission Sol XHigh to start at
the native engine boundary in the isolated `~/src/kanata-layer-report` source.
Do not turn the entire design corpus into one unreviewable implementation.

This selects a source-work scope, not human acceptance of every proposed
interface, a production promotion, or authority to change running input. The
live private BlueTurn status deployment remains independent and unchanged.

# Selected contracts

- **External layers have a coordinate-free owned segment.** Do not allocate
  synthetic physical/fake-key events or modify native held-key ownership to
  represent a file selection. Replacement is whole-vector and atomic between
  ticks; rejection and equal-state no-op preserve the old segment.
- **PhysicalFirst is the default.** Its precise first segment is native held
  layer states, including oneshot and virtual-key-driven layers; hardware-only
  provenance is not being invented. All consumers need one shared order and
  accurate separate ownership views.
- **ActivationOrder may follow in its own engine commit** if the native-state
  insertion/copy/clear audit stays contained. Accept the design's frame-level
  contract for this source prototype: a semantic external-vector change is one
  activation; unchanged vectors do not refresh it; native insertion stamps
  reflect actual processing time. This is not per-member activation history.
  Stop and report if it materially expands scope; no substitute policy with an
  inaccurate name and no half-working CLI reservation.
- Keep native release, pending action, oneshot, repeat and override semantics
  explicit. Enlarging the current 12-entry captured lookup stack must account
  for the full native/external/fallback bound and its memory/copy cost. Do not
  evict physical states or silently discard fallbacks.

# Engine gate before filesystem integration

The E1 checkpoint must return the owned API, code/commit references, focused
tests, type-size/capacity findings, no-feature behavior, and any deviations.
E2 may accompany it as a separate verified commit under the condition above.
Parent reviews this boundary **before** F1/F2/I1/R1 depend on it.

For the later source/control phase, the parent selects the designs' bounded
JSON list and per-record `{layer,on,priority}` formats, a single optional input
authority, read-only off-thread observation, and independent optional report
output. Default missing behavior is **retain**; launch-selected `deactivate`
means reveal lower native/base state, not force Pages or release another owner.
Invalid/unreadable input is not deletion. Explicit off/empty selection is valid.

Accept **stable observed flat-directory collections** for the first source
prototype, with an honest documented limit: separate file writes are not a
writer transaction even when the final engine replacement is atomic. Use the
single-file list for atomic whole-stack publication. Keep the stronger immutable
generation/CURRENT protocol in the design backlog; no automatic cleanup.

Reload preflights the entire retained selection and compatibility before any
layout/output mutation. Stale indexes cannot cross a config epoch. Input/output
paths must not collide, and `--check` must not observe files or start workers.

# Deliberately not in the first implementation

- **Runtime gesture gating:** retained as a separate source design. Merely
  filtering the current head or adding a transparent layer is insufficient;
  attempt-time eligibility, queue flushing, cache invalidation and active chord
  release lifetimes require their own review and tests.
- **Automatic recreation:** deferred. Any later recreation is explicitly
  opt-in, no-replace/race-aware, bounded and independently permissioned; retention
  must not imply filesystem writes.
- **Transactional directory publication, fallback-layer overrides, gesture
  suspension/apply-on-edit and per-press repeat ownership:** retained designs,
  not placeholders to advertise as implemented.

The first source contract keeps pedal gestures changing **base**, while files
own persistent **external overlays**. An external output layer can mask a
base reset. This distinction must remain visible in help/reporting and be
revisited before any live adoption if the operator wants a pedal reset to clear
file-pinned output too. Current fixture separation remains config-time only.

# Engine checkpoint review and next authorization

Sol XHigh returned [E1/E2 implementation evidence](implementation-engine0.gpt61s.md):
`uxxvkxmp / b13c8ca09fd0` adds atomic coordinate-free ownership and physical-first
dispatch; `mkoptokr / 39c42a7b0e4c` adds actual-insertion native stamps and one
external-frame activation for ActivationOrder. Parent read the evidence and
the actual setter/order/stamp implementation, and **accepts this source API
boundary for the next stage**. This is not live acceptance or adoption.

The checked 82-entry lookup bound preserves all 64 native entries, 16 external
entries and both fallbacks. Feature-off LayerStack stays 32 bytes; feature-on
is 176 bytes. The measured minimal Layout grows 4,720 → 7,736 bytes through
E1/E2. The parent accepts this bounded **3,016-byte prototype cost** rather than
commissioning a representation redesign now. These are type-size observations,
not input-latency measurements; repeat/override limitations remain the tested
native contracts in the implementation report.

Reported verification: 108 keyberon tests and 251 simulated-engine regressions
passed, plus focused report/TCP-independent library checks. The implementation
also exposed a pre-existing report-disabled **binary** build error: an
unguarded import of a cfg-disabled report helper. Library success must not be
advertised as executable feature coverage.

Next authorization is a separate scoped import fix and then **F1 only**: pure
bounded parsers/normalization and the authority reducer, feature-gated list and
directory adapters, explicit application acknowledgements and retain/deactivate
semantics. Return before F2/I1: no filesystem worker, polling, CLI flags,
processing-loop wiring or report expansion yet. The next evidence report must
state actual binary feature-matrix results rather than inherit the earlier
overbroad claim. Runtime gesture recognition, recreation and live deployment
remain outside that authorization.

# Authority checkpoint review and observer authorization

The [F1 evidence](implementation-authority0.gpt61s.md) and actual pure reducer
were reviewed. Parent accepts the separate executable import fix
`53442feaf1cf`, bounded formats/registry stage `e5eee26fcc06`, and
acknowledgement-driven authority stage `7549afc00b16`. The measured extra
255-byte recognized filename limit is accepted as a record-ID bound, not a
restriction on exact native layer names.

Missing/retain freezes **acknowledged** state and cancels unapplied changes;
invalid, unreadable and unstable observations preserve a valid pending
candidate. This is an explicit distinction, not a parser success being silently
promoted to application. Directory accepted inventory includes off records;
deletion is not equivalent to explicit off, and whole-collection retention can
freeze sibling edits until the lost record returns or authority is reset.

The corrected executable feature matrix covers neither/list/directory/both
adapters with reporting off/on. The old binary import blocker is resolved.
F1 remains pure: no source flags are advertised or functioning yet, and no
filesystem observer has been connected to the engine.

Next authorization is **F2 only**: complete bounded off-thread observation,
stabilization, epoch-aware latest-valid/latest-health handoff and a loss-safe
wake primitive. Its drain must deliver a retained valid candidate before later
health. At I1, the processing owner must feed the **whole drained batch** to
one Authority and only then apply/ack the surviving pending request; otherwise
a later missing/retain observation could accidentally acknowledge an earlier
unapplied edit. This scenario must be tested across the mailbox/reducer boundary.

No filesystem I/O may run under a mailbox/engine lock or on the remapping
thread. The next checkpoint must distinguish proven wake/mailbox liveness from
the still-unimplemented processing-loop placement requirements. Stop before
I1 CLI/runtime wiring; reporting expansion, runtime gesture gating, recreation
and live deployment remain outside this F2 scope.

# Observer checkpoint review and runtime authorization

The [F2 evidence](implementation-observer0.gpt61s.md), mailbox batch and worker
lifecycle APIs were reviewed. Parent accepts bounded reader/stability stage
`a0690002f8c1` and worker/handoff stage `35ce3c47572e`. Two equal complete byte-
and-inventory samples establish observed stability, not a multi-file writer
transaction. A full wake channel retries before further potentially blocking
reads. Whole-batch ingestion preserves the acknowledged-state retention rule.

The worker owns no engine/Authority and performs no source writes. A blocked
filesystem can outlive bounded shutdown; source freshness is not guaranteed.
An idle consumed mailbox sends no connectivity keepalives, so channel
disconnection cannot substitute for explicit owner teardown.

Next authorization is **I1 only**, in separate coherent CLI, runtime and reload
stages as needed. It must wire zero/one source, independent policies/reporting,
strict config compatibility, no source I/O/workers under `--check`, runtime path
alias/collision checks, current-epoch application and acknowledgement, and
transactional reload preflight. Drain every processing boundary, immediately
before blocking, and before handling/ticking newly collected input—not merely
on WakeUp. Ingest the whole drained batch before one final apply/ack.

Lifecycle ownership must explicitly stop the worker on terminal input or
processing-loop exit; its sender clone must not keep shutdown alive forever.
Bounded join/Drop occurs outside engine/input locks. Reload must not mutate
native output/layout and only then discover a failed observer epoch update.
Return at the integration gate before R1 control-report diagnostics, runtime
gesture gating, recreation, transactional-directory publication or live adoption.

# I1 rollover assessment and narrower successor scope

The original implementer stopped after the human required context rollover.
The [handoff](handoff-runtime0.gpt61s.md) records startup/config stage
`8d11100bcfb6` and honest runtime WIP `2baaf792031c`; parent verified the native
checkout had no uncommitted work. No jobs remained running, and that worker
must not resume implementation. Its final reported context was approximately
628k, beyond the newly explicit 220k–320k operating bound.

**I1 is not accepted or complete.** Startup has focused proof, but the last
59-test library run predominantly covers earlier F2 and startup tests. It is
not evidence that the new processing-loop sites, caller lifetime guard,
actual production binary call sites, or whole-batch engine application work.
Reload is a **known bug**, not merely an untested path: it can replace the
layout while leaving control authority/observer on stale indexes and epoch.
Source-build flags being visible does not make the feature adoption-ready.

A **fresh Sol XHigh** is commissioned with a deliberately smaller scope:

1. First contain the reload hole with an explicit, side-effect-free refusal
   when file control is configured. Keep the old configuration/selection intact
   until a real transaction is separately implemented and reviewed.
2. Compile actual report-on/off production binary paths and fix contained WIP
   integration errors; no ordinary remapper startup against host devices.
3. Complete one coherent runtime/lifecycle verification slice with controlled
   readers, the real processing boundary and simulated output, preserving
   whole-batch retention and shutdown outside the engine lock.

The successor stops before a full reload transaction, R1, or live adoption.
It must prepare rollover at 220k, target 250k and stop by 320k even if work is
partial. Checkpointing honest partial work is preferable to extending another
session to finish the feature. No concurrent source writers are authorized.

# Fresh runtime proof checkpoint, 2026-10-23

Parent reviewed [runtime verification 1](runtime-verification1.gpt61s.md) and
the reload-request helper/TCP paths. The fresh worker stopped at approximately
152k input plus cache-read context, with a clean source checkout and no owned
jobs running. Accepted source checkpoints for further verification:

- `404ccc6c5217`: reject configured-control reload execution before parsing,
  output/layout or authority mutation; keep the temporary guard.
- `7fb4c7899abf`: common private Worker attachment seam and eight runtime tests,
  plus the separate reload-preservation regression.

The new evidence actually exercises idle/active processing boundaries, ordered
whole-batch acknowledgement, precedence/equality, source-loss behavior,
pre-block/full-channel delivery and selected guard-drop/outside-lock panic
cleanup. It is not simply the earlier 59-test baseline. Production build/check
claims remain tied to the precise trees and feature combinations in that report.

**I1 is still incomplete.** Queued request helpers can change the requested
config selector/path bookkeeping before execution-level rejection. Error-return
unwinding with a live engine guard, integrated permanently parked-read detach,
initialization/disconnection corners, full regressions and cross-platform builds
remain unproved or unrun. There is no reload transaction or R1 expansion.

One small same-worker follow-up is authorized while below the 220k trigger:
reject all configured-control reload requests before selector mutation/path I/O
and return truthful TCP errors; then, if budget permits, prove engine-guard
error-return and integrated bounded-detach cleanup. Return around the handoff
trigger rather than expanding to complete I1. No full reload implementation,
guard removal, or live adoption is part of this follow-up.

# Bounded follow-up accepted; next fresh lifecycle slice

Parent reviewed [runtime verification 2](runtime-verification2.gpt61s.md).
`d3570d9c54f5` closes request-bookkeeping mutation and false TCP acceptance:
configured-control reload requests now fail before selector/path checks, keyboard
actions do not requeue them, and TCP writes an actual error. Keep this request
guard and `404ccc6c`'s execution guard until a separately reviewed transaction
replaces both. Native no-control reload semantics remain covered separately.

`aea911a249ff` adds the native Result-error unwind and integrated bounded-detach
proofs. The former uses a test-only input failure while the real processing
guard is live, not an actual OS-driver failure. The latter uses zero join grace
to exercise detach deterministically; the parked reader is released afterward
and cannot publish its late selection. Neither proves every partially completed
driver operation or real-filesystem timing.

The worker stopped cleanly at approximately 190k input plus cache context, with
all owned work committed and no jobs remaining. Leave that bounded task/session
closed rather than stretch it merely to reach a token count. A **fresh Sol
XHigh** is commissioned for initialization/cancel and startup-attachment/error
teardown, followed only if contained by current-tree feature-matrix and relevant
whole-regression verification. It must distinguish meaningful disconnect cases
from sender self-keepalive, preserve shutdown outside engine locks, and stop at
the context bound if the proof expands. No full reload transaction, R1, gesture
gating, recreation or adoption enters this authorization.

# Guarded prototype milestone and implementation pause

Parent reviewed [runtime verification 3](runtime-verification3.gpt61s.md) and
the [native usage account](file:///home/rektide/src/kanata-layer-report/docs/layer-control.adoc).
The fresh worker completed the bounded initialization/attachment closure and
stopped near 141k input plus cache context, with a clean checkout and no owned
jobs. New source checkpoints:

- `26661b21`: eight initialization/lifecycle proofs, including delayed startup,
  release-only forwarding, cancellation, simulated output-error unwind,
  attachment errors, worker-creation validation failure and sender/disconnect
  ownership. The only new seams are test-only; no production defect was found.
- `1d8b3058`: reusable production help/check/rejection probes.
- `e53c814f`: native experimental usage and precise limits, linked from config
  documentation. AsciiDoc rendering was not available and is not claimed.

Final-tree whole-regression results are tied to `e53c814f`: 390 passes for
both adapters/report/TCP, 377 for directory/report, 325 for native defaults with
control disabled, and 281 for minimal native; each leaves the same four existing
ignored tests. Keyberon `external_layers` passes 104 tests with none skipped.
All eight production CLI adapter/report combinations pass committed probes.
These are separate feature configurations, **not additive unique test counts**.
No ordinary remapper, host device or live service was used for this verification.

Accept this as a **verified experimental, guarded runtime prototype**, not full
I1 or production/live acceptance. Both reload guards remain required: native
configuration changes need restart; no control-aware reload/epoch transaction
has been implemented. Input files can select external overlays at runtime, but
the report still exposes only current/base—not full-stack/control diagnostics.
Runtime gesture gating, source recreation, transactional directories, arbitrary
OS-driver/thread-spawn failure coverage and cross-platform/GUI proof remain
outside this milestone.

**Pause implementation here.** Do not consume spare context or commission
another code slice automatically. The native ticket-surface pass remains queued
to elaborate capability epics, optional behaviors and dependencies; selecting
another source capability or live trial is a separate next decision. Current
live Kanata and keymaps have not adopted this source prototype.
