---
type: Design
title: BlueTurn gesture controller — independent presence and authority
description: Preserve the two-pedal-only interaction, distinguish base cycling from external overlays, and design a membership-gated chord contribution for runtime optionality.
resource: /design/kanata-layer-control/gesture-controller0.gpt6a.md
status: draft
generated: { by: 'model:openai/gpt-6-astra#high', at: 2026-10-22 }
sources:
  - resource: opencode://ses_e9a76760effezmMLOXdWCac3eL
    title: Astra HIGH source-grounded design for independent runtime gesture gating and explicit authority interaction
  - resource: opencode://ses_e9af7a661ffeaagXzuUaJeP4IM
    title: Relayed human direction — only pgup/pgdn hardware, both-pedal cycle/reset, independently optional controller
  - resource: /design/kanata-devices/reentry0.gpt61s.md
    title: Three desired output modes, live versus inert boundaries, simulated gesture and hardware uncertainty
  - resource: /kanata/README.md
    title: Existing simulator/status interface and config-level controller separation
  - resource: /kanata/fixtures/blueturn-outputs.kbd
    title: Existing Pages, Alt+h/l and Win+h/l definitions using only pgup and pgdn inputs
  - resource: /kanata/fixtures/blueturn-gesture.kbd
    title: Existing base-layer cycle and tap-hold reset action attached to defchordsv2
  - resource: /design/kanata-layer-report/file-control-review0.glm53m.md
    title: Simulator evidence of chord latency and tap-hold interaction
  - resource: /design/surface-dial-layers/tcp-scheme0.gpt61s.md
    title: Prior control-ownership and top-layer masking analysis for the separate dial effort
  - resource: file:///home/rektide/src/kanata-layer-report/parser/src/cfg/chord.rs
    title: Five-item chord parser, disabled-layer names and duplicate participant-set validation
  - resource: file:///home/rektide/src/kanata-layer-report/keyberon/src/chord.rs
    title: Chord candidate filtering, top-layer cache, active chord release lifetimes and buffering
  - resource: file:///home/rektide/src/kanata-layer-report/keyberon/src/layout.rs
    title: tick_layout passes only current_layer to chord processing and preserves pending actions
---

# Two independent decisions

The desired output modes are `pages` (PgUp/PgDown), `alt-hl` (Alt+h/l) and
`win-hl` (Win+h/l). Hardware supplies **only pgup and pgdn**. Keep output
definitions useful when no gesture controller is present.

Existing fixtures already separate output definitions and the optional chord
include. That is config-time optionality. Runtime optionality requires a
specific gate in chord eligibility; an all-transparent layer alone does not
create one.

## Authority: what a pedal cycle changes

Recommend this first contract:

- The both-pedal gesture cycles or resets **base/default**, exactly as the
  current fixture's `switch (base-layer ...)` / `layer-switch` actions do.
- File input owns the persistent **external overlay segment**. A pedal gesture
  never writes its files, clears its segment, or makes a periodic watcher
  secretly reassert a different base.
- Native held layers have the default higher precedence. A gesture-generated
  `layer-switch` is still a base change, not a held-layer activation.

Examples, external vectors written bottom-to-top:

| External selection | Gesture behavior |
|---|---|
| `[]` | With runtime-gated controller absent, ordinary selected-base output; no new controller gestures. |
| `["gesture-controller"]` | Transparent controller present; cycle/reset changes the actual three-mode output through the base. |
| `["alt-hl", "gesture-controller"]` | Controller remains available, but Alt overlay pins pedal output. Cycle/reset changes base underneath it. |
| `["win-hl"]` | Output pinned to Win, controller disabled. External edit can restore controller. |

The third row is an important human choice: **reset-to-Pages means reset the
base**, not “override every external selection.” Report base and overlays
separately so it is visible. If the operator expects the pedal always to win
over a pinned file selection, this contract needs an explicit extension before
adoption. Do not claim that `PhysicalFirst` supplies that behavior: base
switching is not a physical held layer.

### Persistent desired state versus apply-on-edit requests

Persistent reconciliation is recommended because a source consistently
describes its owned overlays, reappears after reload, and has meaningful
last-good/missing semantics. The engine stores the segment, so there is no
need to reapply equal bytes every poll.

An alternate request interface could interpret a changed file as a command
that gestures later supersede. That requires explicit command acknowledgement,
revision/dedupe rules and an action by which the gesture clears/replaces the
external segment. Merely “only read on mtime change” does not define this
interaction: `layer-switch` would still leave external overlays active.

A contained later extension is **suspend external output until next semantic
file edit**, with explicit suspension state and a native action. But if the
controller itself lives in the suspended segment, suspension also removes the
ability to gesture again. It needs a separate gate/control presence owner or
selective suspension rules. This is not a small invisible implementation detail;
retain it as an authority design branch, not an initial boolean.

## Why existing disabled-layer lists are insufficient

`tick_layout` passes `current_layer()` to `tick_chv2`
(`layout.rs:1508–1511`). Candidate filters compare only that head against each
chord's `disabled_layers` (`chord.rs:441,490,529,544`). The optimization cache
also stores only `prev_active_layer` (`chord.rs:269–285`).

One could disable the chord on every output layer and let a transparent
`gesture-controller` top layer enable it. That works only while the controller
is the head. A held native overlay or another external layer can unexpectedly
disable it; adding a new layer also requires updating the exclusion list.
It is a fragile fixture trick, not independent runtime presence.

## Recommended runtime extension: membership-gated chord group

Add an optional **required active layer** to chord eligibility. Membership
means present in native transient layers, the external segment, or as the
actual base; a delegated fallback layer 0 is not automatically active.
It is independent of which layer happens to be the head. Reuse one bounded
membership projection from engine dispatch, without constructing a new registry.

One plausible parser surface is a new gated group declaration:

```lisp
;; Proposed syntax, NOT supported by the inspected binary.
(deflayer gesture-controller _ _)
(defchordsv2-gated gesture-controller
  (pgup pgdn) @mode 100 all-released ()
)
```

The first argument names the gate for the following ordinary five-item chord
records. Leave existing `defchordsv2` grammar and top-layer disabled-list
semantics intact. An internal `required_active_layer: Option<u16>` on `ChordV2`
is sufficient; no general predicate language, global enable bit or BlueTurn-
specific engine action is needed. Keep existing duplicate participant-set
checks across gated and ungated groups; mutually exclusive duplicate groups
would be another parser/eligibility policy.

This syntax is a proposal for parent review. Registration of a new declaration
in the main config parser, merging groups, name resolution and diagnostics
need inspection during its own implementation stage; reading only `chord.rs`
does not establish that dispatch wiring is already present.

### Gate-transition lifetimes

Gate changes are configuration-of-recognition events, not key presses:

1. **New recognition:** start a chord attempt only if its gate is enabled at
   the attempt's first participating press. Enabling while a pedal is already
   down must not convert that earlier navigation press into a chord.
2. **Unrecognized buffered attempt:** disabling cancels eligibility and flushes
   buffered ordinary input in original order, preserving its queued age. It
   must not emit the chord later or lose the eventual release. Another still-
   eligible chord may continue its own attempt; test overlapping candidates.
3. **Already recognized chord:** finish its existing action and release
   lifecycle normally. Disabling must not drop `ActiveChord`, fabricate releases
   or strand its tap-hold state. A pending recognized hold may still reset base
   after disable; eligibility changed, existing action ownership did not.
4. **Disabled steady state:** non-chord input bypasses the recognition window
   when it has no eligible chord. Ordinary engine scheduling still applies;
   promise removal of chord-window delay, not zero end-to-end latency.

Implementing rule 1 needs attempt-time gate information or explicit eligibility
epochs, because today's chord queue stores events without that gate snapshot.
Updating only candidate filters is insufficient. The chord cache must also
invalidate on membership/eligibility generation changes **even when head layer
and queue length stay constant**. Candidate filtering must use the same helper
in normal, backtrack and full-candidate-buffer fallback branches.

These requirements make runtime gating a separate, reviewable state-machine
slice. A simpler alternative is defer all gate changes until chord machinery
and relevant physical keys are idle. That avoids retroactive recognition but
can leave a requested disable pending indefinitely under held input; it needs
reported requested/applied gate state. Do not silently substitute that behavior
for immediate cancellation semantics.

## Hardware and latency remain separate evidence

Retain the current 100 ms recognition-window / 700 ms hold-reset candidate as
the simulator starting point. The independent review measured an ordinary
single participating press delayed to the chord window; this design does not
remove that ambiguity while recognition is enabled. Chords also poke tap-hold
resolution via synthetic trigger coordinates, with an existing association
limitation noted in native source.

Hardware tests still must establish both-key reporting, either press order,
comfortable timing, repeats, missed-chord output, releases and reconnects.
No third physical key, alternate BlueTurn signal, or firmware mode change is
assumed. Once controller detection is truly absent, those same two ordinary
outputs cannot also provide a hidden gesture to re-enable it; use external
selection or a deliberate config/reload path.

## Landing recommendation

Keep existing output/gesture fixture contributions as the current proven
config-time separation. Implement file overlays first if the parent accepts
that scope. Runtime-gated recognition merits its own decision and commits
after the dispatch API is proven; it is not necessary for both external source
modes to work. Preserve the full runtime design here if that larger scope is
deferred. See [landing](landing0.gpt6a.md) for the decision points and tests.

## Cross-references

- [Engine ownership](engine-dispatch0.gpt6a.md#ownership-before-precedence):
  base, external and native transient ownership explain masked base changes.
- [File authority](file-authority0.gpt6a.md): persistence and missing-source
  choices remain independent of controller definition/presence.
- [Re-entry assessment](/design/kanata-devices/reentry0.gpt61s.md#blueturn-interaction-proposal):
  existing interaction proposal and physical-test boundary.
- [Tooling](/kanata/README.md#output-definitions-versus-optional-gesture-controller):
  current executable evidence is config-level separation, not runtime gating.
- [Earlier TCP/precision assessment](/design/surface-dial-layers/tcp-scheme0.gpt61s.md#outgoing-state-kanata-tells-surface-dial-what-to-do):
  the same top-layer-masking limitation appears in following a precision layer;
  membership and current-head observation answer different questions. Its
  Surface Dial consumer is a separate owner, not part of this BlueTurn feature.
