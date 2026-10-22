---
type: InquiryBrief
title: Modular Kanata layer dispatch and file-authority policy
description: Human-directed Astra High design, with separated engine and file-lifecycle concerns, physical-first precedence, retained selection on source loss, and conditional sequential Sol XHigh implementation.
resource: /design/kanata-layer-control/brief0.gpt61s.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-10-22}
sources:
  - resource: opencode://ses_e9af7a661ffeaagXzuUaJeP4IM
    title: Human selects policies, Astra High designs, sequential Sol XHigh implementation, native ticket modeling and worker rollover between 220k and 320k context
  - resource: /design/kanata-layer-report/file-control0.glm53m.md
    title: Earlier source-mode and coordinate-ownership proposal, subsequently limited by review
  - resource: /design/kanata-layer-report/file-control-review0.glm53m.md
    title: Independent source-backed queue/tick, priority, transparent-resolution and watcher review
  - resource: /design/kanata-layer-report/implementation0.glm53m.md
    title: Built isolated reporter and separate review-fix checkpoint, not installed
  - resource: /doc/input/kanata-status.md
    title: Completed private BlueTurn query deployment, independent of source work
  - resource: /kanata/README.md
    title: Reusable query/simulation tools and inert output-versus-gesture fixtures
---

# Human direction

This effort extends the isolated Kanata source variant, not Compfuzor's native
config assembly and not the Surface Dial daemon. The BlueTurn emits only
Page Up and Page Down. Gesture detection, output definitions, runtime selection
and reporting must remain distinct capabilities.

The operator chose **physical-held layers first by default**, while wanting
launch-selectable alternatives such as **last activation wins**. If an alternate
is too large for the first implementation, preserve its design and backlog
rather than hard-coding an interface that excludes it. A subsequent explicit
human request queued native epic/ticket modeling; see the tracking section below.

For a disappearing control source, the operator preferred **recreating the
file or retaining the current layer**, not the earlier proposal's deactivate
default. The working conservative interpretation is **retain last valid
selection by default**. Automatic recreation is a separate explicit policy
option to assess, not implied permission for unconditional reconciliation.
Selectable fallback to lower-precedence/default behavior should also remain
possible. Malformed or partially written input must not cause partial changes.

Runtime input authorities:

- An ordered layer-list file.
- Or per-layer on/off files, with deterministic priority/order.
- Exactly zero or one file-input authority per process; both can be disabled.
- Status-file reporting is independently optional.
- The pedal's chord controller should be independently present/absent and,
  ideally, runtime-layer-controlled without inventing another hardware input.

# Design and implementation commission

The human explicitly requested **Astra High** to design modular dispatch,
separating documents/concerns as useful. The parent will review whether the
landing is direct and contained. If so, **Sol XHigh** should implement it
sequentially in clean, layered commits. If not, retain the Markdown designs and
surface the branch points; do not silently implement a weaker single-default
substitute or grow an uncommissioned framework.

Expected separation: native engine/precedence, external authority and lifecycle,
and a bounded landing/test sequence. Sources, policy choices and unresolved
alternatives should stay explicit.

# Existing ground and proof obligations

The isolated checkout is `~/src/kanata-layer-report`; the last reporter-fix
checkpoint is `unyuwxol` / `d9fc902bfb66`, on the deployed upstream revision plus
the preserved event-order fix. It has a debug build and pure tests, **no live
installation**. Read its source rather than extrapolating old line numbers.

The independent review established that queued virtual-key batches are not
atomic, re-pressing external entries overrides already-held physical layers,
and filesystem reads on the processing thread still stall remapping. A real
atomic external-layer boundary and an off-thread watcher are the leading
direction. Native held-output release ownership must survive reconciliation;
status, action lookup and the reported active stack must agree.

The already-installed private BlueTurn endpoint reports the old live `base` and
`pedal-meta` layers. It is not permission to swap binaries or install the staged
Pages/Alt/Win fixture. No source implementation may alter that deployment as an
incidental consequence. Preserve every source checkpoint and make corrections
separate; no push, archive reset, fetch, or service/device operation is needed
for this source effort.

# Worker context and rollover

The operator explicitly requires source-worker rollover **between 220k and
320k context tokens**, after observing the original long-running implementer
near 600k. Target approximately **250k**; start preparing a handoff at 220k and
do not carry a worker past 320k merely to finish a phase.

Preserve the nearest safe state, including an honestly labeled partial/WIP
checkpoint when needed. The outgoing worker must stop and provide exact source
commits/owned changes, implemented versus absent capability, architectural
choices, actual checks/failures, known risks, running jobs/scratch evidence and
the smallest next coherent slice. A fresh successor starts only after the
outgoing worker has stopped and the parent has reviewed the handoff. No two
workers edit the source checkout concurrently.

At architectural boundaries use the harness's reported context measurement
where available, not lifetime token totals or nominal model capacity. The
parent must not repeatedly resume the same worker across this bound. This is
an execution constraint, independent of implementation acceptance or live
adoption.

# Native work tracking

The operator subsequently asked for epics/tickets to **elaborate the surface
and articulations**, with each optional behavior/path represented separately.
The full modeling pass may be deferred; this is an explicit queue entry, not
permission to implement every alternative.

The local native tracker is in `~/src/kanata-layer-report/.beads` (prefix
`kanata`, Dolt source of truth; tracked `issues.jsonl` is an export). Initial
work anchors:

- **`kanata-layer-system`** — capability/architecture epic.
- **`kanata-layer-system-ticket-surface`** — queued pass to elaborate capability
  epics, optional-policy tickets, alternatives/dependencies, acceptance criteria
  and current design/source/session evidence. Explicit parent-child edge added.

Both are open; the detailed behavior-ticket inventory is **not yet complete**.
The task names dispatch/precedence, source adapters/authority, observation and
reload, missing/fallback/repair policies, reporting, gesture recognition and
the base-reset-versus-file-pin decision. It must distinguish already verified
source prototypes from runtime integration, deferred designs and live adoption.
Search the native tracker before expanding it. No upstream GitHub issues or
remote pushes are part of this ticketing pass.
