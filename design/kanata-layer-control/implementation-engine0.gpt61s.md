---
type: Implementation
title: Kanata external layers — engine checkpoint E1 and E2
description: Source-only atomic external ownership, physical-first and frame-level activation-order dispatch, bounded snapshots, measured costs and verification before file-authority integration.
resource: /design/kanata-layer-control/implementation-engine0.gpt61s.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#xhigh', at: 2026-10-22}
sources:
  - resource: opencode://ses_e9a6bc622ffefEak4p3ZzhGMEl
    title: Sol XHigh implements and verifies the parent-scoped E1/E2 engine checkpoint in two sequential isolated-source commits; no activation or filesystem integration
  - resource: /design/kanata-layer-control/review0.gpt61s.md
    title: Parent-authorized engine-first scope and mandatory return before dependent runtime integration
  - resource: /design/kanata-layer-control/brief0.gpt61s.md
    title: Relayed human defaults and separation from live deployment
  - resource: /design/kanata-layer-control/engine-dispatch0.gpt6a.md
    title: Coordinate-free ownership, bounded common order and accepted frame-level activation-order design
  - resource: /design/kanata-layer-control/landing0.gpt6a.md
    title: Sequential engine proof gates and deferred source/control stages
  - resource: /design/kanata-layer-control/file-authority0.gpt6a.md
    title: Later input-authority and reload boundaries, not implemented here
  - resource: /design/kanata-layer-control/gesture-controller0.gpt6a.md
    title: Separate runtime recognition gate, deliberately not implemented here
  - resource: /design/kanata-layer-report/implementation0.glm53m.md
    title: Preserved reporter baseline and reported prior verification
  - resource: /design/kanata-layer-report/file-control-review0.glm53m.md
    title: Prior queued-event atomicity, precedence, transparency and lifetime counterexamples
  - resource: file:///home/rektide/src/kanata-layer-report/keyberon/src/layout.rs
    title: Implemented native and external ownership, policy, validation, stamps, captured stacks and type-size diagnostic
  - resource: file:///home/rektide/src/kanata-layer-report/keyberon/src/layout/external_layers_tests.rs
    title: Engine boundary tests including pending snapshots, oneshots, duplicate owners, capacity and counter wrap
  - resource: file:///home/rektide/src/kanata-layer-report/src/tests/sim_tests/external_layers_sim_tests.rs
    title: Pure simulated-output repeat, release, override and policy-consumer regressions
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/key_repeat.rs
    title: Existing repeat consumer already uses the shared resolution-order method
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/mod.rs
    title: Inspected reload, state clearing and output-transform boundaries; unchanged
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/windows/mod.rs
    title: Inspected native-state copy/equality and removal consumers; unchanged and not cross-platform tested
  - resource: file:///home/rektide/src/kanata-layer-report/src/main.rs
    title: Observed pre-existing unguarded report-helper import blocking report-disabled binary builds
---

# Decision-ready checkpoint

**E1 and the contained E2 are implemented in source, separately committed.**
Stop here for parent review before F1/F2/I1/R1. No CLI flags, file adapters,
watchers, report schema changes, gesture gates, fixtures or installed artifacts
were added or changed.

The isolated checkout is `/home/rektide/src/kanata-layer-report`. Its clean
starting parent was `unyuwxol / d9fc902bfb66`; both earlier reporter stages and
the event-order predecessor remain preserved.

| Stage | jj change | Exact source commit | Delta |
|---|---|---|---|
| E1 | `uxxvkxmp` | `b13c8ca09fd08816f5cf142cac885048ae2852ac` | Separate external segment, atomic checked replacement, shared physical-first order and focused tests. |
| E2 | `mkoptokr` | `39c42a7b0e4c8eb7efe60739e486ee20dc7f14bf` | Native insertion stamps, one external-frame activation, selectable activation-order merge, bounded wrap rebasing and policy regressions. |

E1 owns `Cargo.toml`, `keyberon/Cargo.toml`, `keyberon/src/layout.rs`, the new
`keyberon/src/layout/external_layers_tests.rs`, the simulation module declaration
and new `src/tests/sim_tests/external_layers_sim_tests.rs`. E2 changes only the
layout and those two new test files. No dependencies or lockfile changed.

# API and build boundary

The opt-in Cargo feature is **`external_layers`**, both in keyberon and forwarded
by the root package. It is **not in default features**. Later source features
can enable this engine feature without depending on TCP or report output; no
separate feature per precedence policy was invented.

In `keyberon/src/layout.rs` at the E2 commit:

- `set_external_layers(&[u16]) -> Result<bool, ExternalLayerError>` at line 2726:
  complete bottom-to-top replacement; `true` means changed, `false` means equal.
- `external_layers() -> &[u16]` at line 2714: external ownership only, bottom to top.
- `active_held_layers()` at line 2607: native ownership only, newest first,
  including virtual-key and oneshot layer states.
- `trans_resolution_layer_order() -> LayerStack` at line 2769: the existing
  public method is the effective lookup view; no synonymous second API was needed.
- `current_layer()` at line 2599: head of the same overlay iterator or base.
  It does not construct the larger captured stack and does not recurse into
  the full-order method.
- `supports_layer_stack_resolution()`: read-only compatibility query, present
  with or without the feature. A future source must check it at startup/reload
  even before observing an empty source.
- `LayerPrecedence::{PhysicalFirst, ActivationOrder}` at line 1023 and
  `layer_precedence()` / `set_layer_precedence(...) -> bool` at lines 2656/2663.
  Policy selection changes dispatch only, not activation times or input state.
  These policy APIs are gated with the single engine feature.

The structured error implements Display/Error. Validation rejects over 16
entries, indexes outside the actual registry, repeated indexes **within the
external vector**, and non-layer-stack transparency. All validation precedes
mutation. Even empty/singleton setter calls reject incompatible transparency;
compiling the feature alone does not reject or alter unused native v1 configs.

Names, source permissions, config epochs and paths belong above keyberon. This
API accepts indexes valid for its current layout only, not durable names.

# Dispatch and ownership proved here

PhysicalFirst resolves native transient states in native LIFO order, then
external entries in reverse source order, then base, then optional layer 0
under the existing delegation condition. Exhaustion retains native row-0
defsrc / other-row NoOp behavior. Duplicate indexes across native, external and
base positions remain in the stack: nested transparent actions consume those
positions, so global deduplication would change semantics.

Press lookup, current head and Switch predicates use the shared ordering.
The existing repeat consumer already calls `trans_resolution_layer_order`, so
it needed no production edit. Simulation verifies both policies through actual
action lookup, switch predicates and repeat output, not just an order-vector
assertion. Existing chord top-layer behavior remains head-based; this does not
implement controller membership or runtime gesture eligibility.

The external owner consumes **zero native state slots and zero coordinates**.
Its replacement assigns one whole frame between ticks; no synthetic event,
oneshot consumption, tracker update, native key-state replacement or pending
action retargeting occurs. Native coordinate release, release-layer and native
state clearing do not remove the external frame. Invalid/equal selections leave
it untouched. The engine's exclusive mutable borrow supplies the synchronous
boundary; the future processing-thread/lock/mailbox wiring is not implemented.

Queued presses still resolve when dequeued. Pending tap-hold and queued-action
stacks stay captured snapshots. Tests compare native states, input/output
history, event/action queues, waiting state, last-press tracker, repeat action
and all oneshot fields around replacement. These are semantic field snapshots,
not assertions about uninitialized Rust padding bytes.

Held ordinary Alt+h output survives external deactivation and releases at its
original physical release. **This is not repeat continuity:** native repeat
looks for active outputs among current candidates, and ceases in the tested
case after the originating overlay disappears. Nor does the setter freeze
output transforms: a layer-conditioned override can change output on the next
tick while the underlying native key states remain owned by the original
press. Both limitations are explicit simulator regressions, not broader safety
claims.

# E2 audit and semantics

The repository-wide `LayerModifier` audit found one production insertion arm:
`Action::Layer`, now at line 2457. It allocates a `u64` stamp only when a native
slot is available. Physical enqueue, waiting creation and queued-action creation
allocate none; eventual native layer insertion does. Failed native insertion
neither allocates nor rebases the clock and never evicts another state.

Changed nonempty external selection gets **one** new frame stamp. Reordering
the vector refreshes the frame; equal vectors, rejected candidates, policy
switches and base changes do not. Empty clears the frame without an activation;
restoration after that real deactivation gets a new one. Tracking also runs
under PhysicalFirst, so subsequently selecting ActivationOrder has real history.
There is no per-member historical claim and no ExternalFirst substitute.

The shared iterator splits native states around the frame's timestamp. Native
insertion order is already timestamp order; removal preserves it. It can scan
the bounded native slice twice, but allocates nothing and avoids a captured-stack
copy on every `current_layer`/tick call. Base always remains below overlays.

At counter exhaustion, `next_layer_activation` (line 2670) collects at most
64 native stamps plus one frame stamp into a bounded inline vector, sorts and
densely ranks the active stamps, then allocates the next one. Tests cover native
and external allocation across wrap, including the full 65-active-stamp case.
Only stamp metadata is rebased, never native coordinates/actions or captured
lookup snapshots. This is the intentional exception to literal native-State
equality across external replacement at an injected wrap boundary.

Audit results:

- State Copy/Clone preserve the new stamp; derived equality includes it.
  Release/retain paths preserve the surviving state rather than reconstructing
  LayerModifier. Oneshot retention still intentionally matches coordinate/layer,
  not activation metadata.
- Remaining production pattern matches use `..`; the exact oneshot match was
  adapted. The capacity test's explicit constructor now supplies stamps and a
  consistent clock instead of bypassing the new invariant silently.
- Sequence cancellation copies native states, but does not reconstruct layers.
  Windows shift bookkeeping projects only NormalKey/FakeKey into its equality
  comparison; layer metadata cannot alter that comparison. Windows coordinate
  removal already matches LayerModifier with `..`. No Windows build was run.
- Native cleanup remains native-only. A fresh layout resets frame, clock and
  policy. Current `do_live_reload` at `src/kanata/mod.rs:840` replaces the layout
  wholesale; **retained external selection/policy reapplication and compatibility
  preflight remain I1 work**, not a new reload guarantee here.

# Capacity, storage and copy cost

External-enabled `LayerStack` has a checked capacity of **64 + 16 + 2 = 82**.
Construction explicitly checks every push; base and delegated layer 0 cannot be
silently dropped. Tests fill every native state slot and external slot and still
reach both fallbacks. Native capacity stays 64. Feature-off keeps the original
12-entry stack and its original construction behavior, rather than changing
the default build's representation or quietly broadening this patch.

Measured on this x86-64 nightly toolchain using `layout::test::layout_type_sizes`
with `T = ()`, **tap_hold_tracker disabled**:

| Inline type | Feature off | E1 | E2 |
|---|---:|---:|---:|
| LayerStack | 32 B | 176 B | 176 B |
| WaitingState | 104 B | 248 B | 248 B |
| QueuedAction | 48 B | 192 B | 192 B |
| ActionQueue (8 slots) | 400 B | 1,552 B | 1,552 B |
| ExtraWaiting (8 slots) | 848 B | 2,000 B | 2,000 B |
| State | 16 B | 16 B | 24 B |
| Layout<1,1,()> | 4,720 B | 7,208 B | 7,736 B |

E1 adds 2,488 B to that Layout: 17 captured-stack reservoirs gain 144 B each,
plus the 40-byte external vector. E2 adds another 528 B, including 512 B for
the widened 64-slot native State vector plus clock/frame metadata. With
tap_hold_tracker enabled E2 Layout measures **7,752 B**; other listed E2 types
are unchanged. These are type-size observations, not latency benchmarks.

Hot-path review: dequeue constructs an order on each processed press; hold-tap,
tap-dance and chord waiting paths capture remaining orders; waiting resolution
clones them; queued custom/switch actions collect remaining orders into queued
snapshots. Switch also has an inline local eight-action queue. The maximum
initialized index payload to copy/collect is now 164 B instead of 24 B, and
inline by-value containers are larger; exact machine-level copy elision was
not measured. Existing native `states.clone()` paths also carry 24-byte states
when this feature is compiled. No heap indirection or native-state eviction was
introduced to conceal these costs. Parent should accept this bounded prototype
cost or commission a separate snapshot-representation redesign before integration.

# Verification

Prior baseline pass counts were trusted. Broader suites below ran because E1
changes lookup and E2 changes all native layer insertions, not merely to repeat
the old reporter baseline. All runtime evidence uses pure keyberon or
`simulated_output`; no evdev/uinput interaction occurred.

| Check | Result |
|---|---|
| E1: `cargo nextest run -p kanata-keyberon --features external_layers` | 99 passed. |
| E1: root default features + `external_layers,simulated_output`, `--lib -E 'test(sim_tests)'` | 250 passed; 66 skipped by filter/ignore. |
| E2: `cargo nextest run -p kanata-keyberon --features external_layers,tap_hold_tracker` | 108 passed. |
| E2: keyberon `external_layers` without tracker, external tests + type sizes | 15 passed. |
| E2: root default features + `external_layers,simulated_output`, `--lib -E 'test(sim_tests)'` | 251 passed; 66 skipped by filter/ignore. |
| E2: root `--no-default-features --features simulated_output,external_layers --lib -E 'test(external_layers_sim)'` | 3 passed, proving report/TCP-independent engine use. |
| Feature-off keyberon transparency/layers/type-size selection | 13 passed, including v1/v2 permutations; unchanged 32-byte stack / 4,720-byte Layout. |
| Keyberon clippy `--all-targets`, external+tracker and feature-off | Pass, existing switch-test warnings only. |
| Root clippy `--all-targets --features external_layers,simulated_output` | Pass, existing warnings only. |
| Root clippy default `--all-targets` (external off) | Pass. |
| Root clippy `--lib --no-default-features --features external_layers,simulated_output` | Pass, existing warnings only. |

**One real pre-existing build failure was not hidden or fixed:** root clippy
`--all-targets --no-default-features --features external_layers,simulated_output`
fails because `src/main.rs:14` imports `validate_layer_report_compat` without a
`layer_report` guard, whereas its definition in `src/main_lib/args.rs:151` is
guarded. Both files are unchanged by E1/E2. This contradicts the older report's
broad report-disabled all-target claim; the report-off **library** succeeds,
not that binary combination. Correct the import in a separate scoped fix before
claiming report-independent executable feature coverage during I1.

Initial new-test compiler errors (generic inference/lifetime snapshots) were
corrected before E1. No failing engine assertion was waived. Clippy was not run
with warning denial; no new warnings were introduced in the owned code. Nextest
also printed existing missing-build-script-output warnings without test failure.

# Parent decision and next coherent slice

Review the engine API, frame-level policy and measured storage/copy cost first.
If accepted, the next coherent implementation is **F1 only**: bounded pure
list/directory parsing and an authority reducer with whole-candidate validation,
explicit off, retain/deactivate and missing-versus-invalid semantics. Then return
at its boundary before worker/wake/epoch integration if needed. Neither parser
nor reducer should synthesize key events or take ownership of native states.

F2/I1 must add the actual processing-boundary application, compatibility/name
preflight before reload/output mutation, epoch-safe retained names and policy
reapplication. The old reload path must not be mistaken for that feature merely
because this direct API exists. R1 remains optional and independent. Recreation,
transactional directory publication, gesture gating and per-press repeat
ownership remain the separate branches retained by the
[parent scope decision](review0.gpt61s.md) and
[sequential landing](landing0.gpt6a.md).

**No activation:** no service operation, real device, installed binary,
managed source, archive checkout, live keymap, parent index or other author's
document was changed. Only the isolated source and this new evidence document
were authored. No fetch, reset, squash, push, ticket creation or delegation.
