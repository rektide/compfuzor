---
type: Design
title: Kanata external overlays — ownership and dispatch
description: A separate external layer segment, shared resolution order, bounded atomic replacement, and an explicitly staged activation-order alternative.
resource: /design/kanata-layer-control/engine-dispatch0.gpt6a.md
status: draft
generated: { by: 'model:openai/gpt-6-astra#high', at: 2026-10-22 }
sources:
  - resource: opencode://ses_e9a76760effezmMLOXdWCac3eL
    title: Astra HIGH read-only source investigation and modular layer-control design
  - resource: opencode://ses_e9af7a661ffeaagXzuUaJeP4IM
    title: Human rulings relayed in the commission — physical-first default, selectable policies, retain missing sources, independent controls
  - resource: /design/kanata-layer-report/file-control0.glm53m.md
    title: Earlier coordinate-driven proposal, including subsequently refuted atomicity and superseded absence default
  - resource: /design/kanata-layer-report/file-control-review0.glm53m.md
    title: Independent queue, transparency, precedence and lifetime review with simulator evidence
  - resource: /design/kanata-layer-report/implementation0.glm53m.md
    title: Current report implementation and review-fix checkpoint d9fc902bfb66
  - resource: file:///home/rektide/src/kanata-layer-report/keyberon/src/layout.rs
    title: Layout state ownership, bounded stacks, transparent lookup, pending actions and layer activation
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/mod.rs
    title: Input processing, reload, report hooks and fake-key handling
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/key_repeat.rs
    title: Repeat selection uses current resolution order and active output keys
  - resource: file:///home/rektide/src/kanata-layer-report/parser/src/cfg/defcfg.rs
    title: Layer-stack resolution is the current default; to-base-layer remains selectable
---

# Recommendation

Add a **coordinate-free external overlay segment to Layout**, with one bounded,
synchronous replacement operation. Compose it with native transient layers at
lookup time. Keep the existing base/default layer independently mutable.

This is a design against the isolated source at `d9fc902bfb66`, descended from
deployed upstream `2f84d17`; line references below describe that inspected tree.
The [landing plan](landing0.gpt6a.md) separates manageable implementation from
optional extensions requiring another checkpoint.

## Ownership before precedence

| Concern | Owner and operation |
|---|---|
| Definitions registry | Parsed config's `layer_info` and layout definitions. Names resolve to indexes for one config epoch. |
| Base/default | Native `layer-switch`, TCP `ChangeLayer`, and config startup default. External overlay files do not write it. |
| Native transient segment | Existing `State::LayerModifier`, with native coordinate, oneshot and release lifetimes. |
| External segment | One runtime file authority, whole ordered selection replacement; no synthetic coordinates. |
| Dispatch policy | An enum deciding the combined candidate order, not an owner of input states. |
| Reporting | A projection of the resulting engine state plus authority health; never an input authority. |

“PhysicalFirst” is useful operator wording, but the exact first segment is
**all native transient layer states**, including fake-key and oneshot layers.
Native `LayerModifier` currently has no physical-origin field
(`layout.rs:307–310`). Inventing a hardware-only distinction would incorrectly
exclude layers activated through a chord, tap-hold, or virtual key. Document
this scope in CLI help; retain native LIFO within that segment.

There is no need to declare one `defvirtualkeys` action per externally eligible
layer. CLI opt-in grants the selected source authority to select any known
native layer in this process. Config authors still define all executable
actions. A future allowlist is a separate policy, not a claim that today's
virtual-key declarations are a security boundary.

## Minimal engine interface

Illustrative API, not committed Rust:

```rust
enum LayerPrecedence { PhysicalFirst /* ActivationOrder: separate stage */ }

// Names and source paths belong outside keyberon.
fn set_external_layers(&mut self, bottom_to_top: &[u16])
    -> Result<Changed, ExternalLayerError>;
fn external_layers(&self) -> &[u16];
fn effective_layer_order(&self) -> LayerStack; // top-to-bottom, incl. fallbacks
```

Store at most **16 external entries**, separately from `states`. Validate the
whole candidate (bounds, indexes, duplicates, transparency compatibility), build
the replacement locally, and assign once. Failure leaves the old segment intact.
An equal vector is a no-op. Empty is a valid explicit deactivation.

The replacement executes under the engine mutex at a processing-loop boundary,
outside `Layout::tick`. It emits no input, output, historical key, repeat action,
tap-hold interruption, oneshot consumption, or `last_press_tracker` update.
Those are effects of **input activation**, not layer-selection metadata. This
deliberately differs from replaying `Action::Layer` (`layout.rs:2376–2391`).
No external entry can consume one of the 64 native state slots or be released
by `release-layer`, key release, inactivity key clearing, or an unrelated
virtual-key toggle. Such actions keep their native-state meaning. The file
authority clears its own segment through the API.

This refines the review's direct-API recommendation: avoid manipulating the
native state vector at all. The earlier proposal's `event()` batch cannot
implement this contract: `event` queues, and `tick_layout` usually consumes one
entry per tick (`layout.rs:1571–1578,1844–1859`). Locking the enqueue batch does
not make later application atomic.

## One order for consumers

For `PhysicalFirst`, in **lookup order**:

1. Native held layers, newest native activation first.
2. External layers, reverse of the source's bottom-to-top vector.
3. Current base/default.
4. Layer 0 when native `delegate-to-first-layer` rules append it.
5. On exhaustion, native `defsrc` fallback for row 0, `NoOp` for other rows.

`current_layer()` is the **head candidate**, not the layer that supplies every
key's action. All-transparent top layers still count as current. Action lookup
walks this same ordered prefix to find a non-transparent action. An all-
transparent chain must reach the native terminal fallback (`resolve_coord`,
`layout.rs:1878–1898`); it must not recurse, loop or silently skip the base.

Keep `active_held_layers()` native-only: changing its meaning to include
coordinate-free entries would misrepresent ownership. Expose external and
effective views separately. Have `current_layer`, transparency lookup, switch
layer tests and repeat lookup consume the shared ordering logic. Avoid a
recursive `current_layer` ↔ effective-order implementation. Existing callers
include `Switch` (`layout.rs:2461–2479`) and `handle_repeat_actual`
(`src/kanata/key_repeat.rs:33–67`). Chord top-layer tests and layer-conditioned
overrides still intentionally use **current**, not the per-key resolved layer.

Reject duplicate names **within external input**. Preserve identical indexes
across native/external/base positions and native duplicate states: they have
distinct ownership and nested transparent actions can consume the remaining
stack. Global deduplication would be an unsolicited semantic change. Releasing
a native layer must reveal the external occurrence when one exists.

### Capacity is part of correctness

The current `LayerStack` capacity is **12**, while `states` can contain 64
entries (`layout.rs:108,987–992`). Existing code collects held layers into that
bounded vector and ignores fallback push failures (`2525–2528`). Simply adding
external entries risks truncation or panic, including loss of the base fallback.

For external-enabled builds, size the stack from a shared bound:

```text
MAX_NATIVE_STATES (64) + MAX_EXTERNAL_LAYERS (16) + FALLBACK_SLOTS (2) = 82
```

Use checked construction with an invariant assertion in tests, not ignored
overflow. Native state capacity remains unchanged. When external support is
compiled out, retaining the original stack representation is possible; test
both feature configurations. Enlarging this inline stack enlarges captured
tap-hold/action stacks too: inspect type sizes and hot-path copies at the engine
checkpoint. If that cost is unacceptable, redesign the stack representation;
do not silently cap native layers or evict physical state to make room.

### Transparency compatibility

Require `transparent-key-resolution layer-stack` whenever a file-control source
is enabled, even while its selection is empty or singleton. This is already
the parser default. Refuse `to-base-layer` with an actionable startup error and
reject a reload that introduces it. A singleton external overlay still needs
to compose with native held layers; guarding only `external.len() > 1` misses
that case. Expose a read-only Layout compatibility query rather than reaching
into its private flag from Kanata.

## Atomicity and time: bounded promises

The linearization point is the external-vector assignment between ticks. Every
observer using the engine lock sees either endpoint, never a partly removed or
reordered vector. A report can coalesce endpoints, but cannot report an
intermediate external prefix from the replacement.

This does **not** impose total temporal order between filesystem writes and
physical events. An already queued physical press resolves using the stack
when it is dequeued; a pending tap-hold/action may already have captured its
action and remaining `LayerStack` (`WaitingState`, `waiting_into_*`,
`action_queue`). Preserve those snapshots. Do not retarget pending actions to
new overlays, drain time synthetically, or wait for physical idle just to apply
an external edit. Document which processing boundary consumes the mailbox and
test both sides of that boundary.

Held outputs remain native coordinate-owned states. Removing the selecting
overlay must neither release nor change them; subsequent physical release
releases their original output in the ordinary mapping case. The replacement
API preserves state; it does not bypass existing output transformations.
Layer-conditioned overrides still run against `current_layer` on the next tick
(`mod.rs:1548–1563`), and configured override-release behavior can modify native
states. Include an override regression rather than promising that every
configuration's emitted output is invariant under layer changes.
**Release safety does not prove repeat
continuity**: current repeat code searches candidate outputs in the current
stack against active keycodes, so repeats can cease after the originating
overlay disappears. Preserve that native behavior initially and add an explicit
regression describing it; per-press repeat ownership is a separate extension.

## Selectable precedence: extension with a concrete contract

An enum is enough. Traits, plugin registries and independent compile features
per policy add no value for these finite launch-time choices. One future
`ExternalFirst` arm would reverse segment precedence; that is easy but **is not
last-activation-wins**. Do not offer it under that name as a substitute.

`ActivationOrder` is feasible as a separate engine commit, with these semantics:

- Each successful native `LayerModifier` activation gets a monotonic stamp at
  actual state insertion, not physical enqueue time. Failed pushes allocate no
  active state. Removal leaves other states' stamps intact.
- A changed, nonempty external vector is **one new external-frame activation**.
  All its entries share that stamp and retain their explicit internal order.
  Thus a semantic edit moves the external frame above older native holds;
  a subsequent native activation moves that native layer above it.
- Equal desired vectors, comment/format edits, health recovery with unchanged
  applied state, and polling do not refresh stamps. Restoring after actual
  deactivation does. A base switch never outranks overlays in either policy.
- Merge the native states and external frame by stamp. This is intentionally
  frame-level activation, not a claim to preserve every external member's
  historical activation through priority reorders.
- Keep stamps on their owned state/frame, not a queue-blind coordinate map.
  `LayerModifier` has a central production insertion arm today, but audit all
  constructors, copy/equality uses and state-clearing paths. At counter wrap,
  densely renumber existing active stamps in order before allocating another;
  test wrap using an injected near-limit counter. Reload starts a new epoch.

This policy is **optional stage E2**, not part of the initial API proof. It is
contained enough to attempt after E1 passes, but requires explicit parent
acceptance of frame-level semantics. If deferred, reject the CLI value as
unsupported; keep this design backlog rather than publishing a nonfunctional
flag. Future policies change dispatch, not file grammars or ownership.

## Reload and reporting

Resolve names for the new registry epoch and prepare the full external segment
on the candidate layout **before** swapping it into the running engine. Under
the recommended retain contract, an incompatible last-good selection rejects
reload before `update_kbd_out` or `self.layout = cfg.layout`; old config and
selection remain. Clear the source explicitly before intentionally deleting
its referenced definitions. [File authority](file-authority0.gpt6a.md) specifies
invalid-source and startup behavior.

The existing report's `(current, base)` tuple is correct but insufficient for
control health or lower-overlay changes. Add optional diagnostic projection
when control is present: external desired/applied vectors, lookup order,
precedence, config epoch, desired/applied revisions and source health. Preserve
`layer` and `base_layer` meanings and the independent `--layer-report` opt-in.
An additive optional object can keep schema `/1`; document its fields and
update the report equality trigger to include them. Emit on lower-order or
health changes even when the top stays fixed. TCP current/name-list semantics
need no change; layer-change notifications still mean a head change.

## Cross-references

- [Authority and handoff](file-authority0.gpt6a.md): filesystem observation is
  distinct from atomic engine application.
- [Gesture controller](gesture-controller0.gpt6a.md): transparent controller
  membership needs a gate independent of the head layer.
- [Independent review](/design/kanata-layer-report/file-control-review0.glm53m.md):
  evidence against queued replacement and for native held-output release safety.
