---
type: Review
title: Modular layer control — scoped native implementation decision
description: Parent architectural review selects the atomic dispatch foundation and phased file-control implementation while retaining larger gesture, repair and transaction designs for separate decisions.
resource: /design/kanata-layer-control/review0.gpt61s.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-10-22}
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
