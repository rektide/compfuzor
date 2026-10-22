---
type: Design
title: Independent review of file-controlled layer selection against native source
description: Read-only architectural review proving/refuting file-control0's queue-atomicity, transparency, ordering, release-safety, gesture-independence, and watcher claims against ~/src/kanata-layer-report with pure-simulator reproductions.
resource: /design/kanata-layer-report/file-control-review0.glm53m.md
status: draft
generated: { by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-10-22 }
sources:
  - resource: opencode://ses_e9af75db6ffeGTiupmiWC7KRPK
    title: Independent review session — source verification, simulator reproductions, and this document
  - resource: file:///home/rektide/src/kanata-layer-report
    title: Native fork workspace at f97abfb (upstream lineage + event-order patch + layer-report); read-only, nothing touched
  - resource: file:///home/rektide/src/kanata-layer-report/keyberon/src/layout.rs
    title: event() enqueue, tick_layout one-drain-per-tick, Layer-arm side effects, current_layer/active_held_layers/trans_resolution_layer_order, coordinate release
  - resource: file:///home/rektide/src/kanata-layer-report/keyberon/src/chord.rs
    title: chords-v2 buffering, window aging, TRIGGER_TAPHOLD pokes
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/mod.rs
    title: processing loop blocking seam, handle_fakekey_action, tick_ms/tick_states, change_layer, do_live_reload, WakeUp no-op, layer-change reporting inside tick
  - resource: file:///home/rektide/src/kanata-layer-report/parser/src/cfg/defcfg.rs
    title: transparent-key-resolution default layer-stack (v2), to-base-layer downgrade, delegate-to-first-layer default
  - resource: /design/kanata-layer-report/file-control0.glm53m.md
    title: Reviewed design checkpoint (not modified)
  - resource: file:///home/rektide/src/compfuzor/.test-agent/kanata-review
    title: Pure simulator reproductions R0/R1b/R2 with the existing kanata-git debug build (engine files diff-verified identical to this workspace)
---

# Independent review — external file-controlled layer selection

Read-only review of `file-control0.glm53m.md` against the native fork at
`~/src/kanata-layer-report` (`f97abfb`; engine files `keyberon/src/layout.rs`
and `chord.rs` verified **byte-identical** to the already-built
`/usr/local/src/kanata-git/repo` checkout, so the existing simulator binary
validly reproduces this fork's engine semantics). No source or workspace
files were modified; reproductions live under compfuzor
`.test-agent/kanata-review/` (gitignored, README'd).

## Verdict summary

| # | Question | Verdict |
|---|---|---|
| 1 | Batch "no ticks = atomic stack" | **Refuted in the strong reading.** `event()` only enqueues; application happens one queue entry per tick later, and each intermediate stack is observable (reports, TCP, concurrent resolution). A narrow atomic-reconcile API is feasible. |
| 2 | Transparent stack needs v2? | Fork **default is already `layer-stack` (v2)**; a `to-base-layer` downgrade silently breaks stacked overlays — must be guarded. |
| 3 | Reordering vs held physical overlays | Queue-based re-press always lands **above** earlier physical overlays (LIFO). Fixed physical-above-external ordering is not expressible via the queue; needs the reconcile API or acceptance of activation-order. |
| 4 | Held physical outputs under reorder/reload | **Safe.** Release is by coordinate against the state acquired at press time; reorder synthesizes nothing. Reload force-releases outputs via the tick diff and forgets inputs; controller must re-apply (design is right). |
| 5 | Gesture detection via existing chords | **Possible but not free:** mapping-independent yes, timing-independent no — every chord-participating press is held the full window (measured). Zero-latency detection would be a native feature. |
| 6 | Absent vs invalid; watcher wake | Native precedent (live reload) = invalid keeps last-good; absent-deactivate is a defensible choice. `recv_timeout`+stat on the processing thread is the parent's concern confirmed; the precedented fix is a watcher thread waking via `KEY_RESERVED`/`WakeUp`. |

## 1. Queue mechanics and the atomicity claim

Source facts:

- `Layout::event()` **enqueues**: `self.queue.push_back(event.into())` (or the
  chords-v2 buffer) — `keyberon/src/layout.rs:1844-1862`.
  `kanata::handle_fakekey_action` is a thin wrapper over `layout.event`
  (`src/kanata/mod.rs:3151-3170`), so every external Press/Release/Tap is
  **queued, not applied**.
- `tick_layout()` drains **at most one** queue entry per tick — the idle branch
  `match self.queue.pop_front() { Some(s) => self.dequeue(s) … }`
  (`layout.rs:1570-1583`), which is additionally gated by
  `oneshot.pause_input_processing_ticks` (`layout.rs:1568-1575`).
  `tick_ms(ms_elapsed)` runs `tick_states` once per elapsed millisecond and is
  a no-op at zero (`mod.rs:1091-1105`); each `tick_states` calls
  `handle_keystate_changes` → `layout.tick()` (`mod.rs:1136-1155, 1158-1162`).
- `dequeue` resolves a **Press** against the stack current **at dequeue time**
  (`trans_resolution_layer_order()`, `layout.rs:1800`, `1880-1898`) — not the
  stack at enqueue time.

Consequences:

- "Batch under one lock with no intervening tick" means **nothing is applied
  during the batch** — atomicity by deferral, not by application. When ticks
  resume, the batch applies **one event per tick** (≈1 ms per event), so a
  release→press pair exposes the transitional stack for ≈1 ms per step.
  Those intermediates are not merely theoretical: the processing thread
  checks `cur_layer != prev_layer` **inside tick** and emits both a TCP
  `LayerChange` and a `--layer-report` snapshot write per transition
  (`mod.rs:2395-2400`) — a K-event batch can produce up to K report writes
  and K TCP notifications for one logical change.
- The parent's "later tick may expose intermediate stacks and affect
  concurrent physical tap-holds" is **proven** by reproduction R1b below: a
  physical press that interleaves inside a (net-zero!) release+re-press pair
  resolves from the wrong layer.

One softening the design should incorporate: if the whole batch is enqueued
inside a **single lock acquisition**, physical events cannot interleave
*within* the batch — the channel is FIFO (`mod.rs:2604-2610`,
`collect_and_sort_events`), so concurrent presses drain either fully before
or fully after the batch and resolve against a stable endpoint. The residual
exposures are (a) the per-tick transitional windows above, (b) events already
queued *before* the batch resolve under the *old* stack, and (c) under
**chords-v2**, physical presses sit in the chv2 buffer and enter the main
queue on `tick_chv2` timing (`chord.rs:225-260`), so near-simultaneous
pedal presses can land between batch entries regardless of the lock.

**Safe atomic reconcile API (recommended option A).** Add one narrow public
method to `Layout`, executed by the processing thread between tick
boundaries:

```rust
/// Atomically reconcile external layer overlays: drop LayerModifiers at
/// `owned` coords, then push `desired` bottom->top. Synchronous state
/// change — no queue, no tick, nothing observable in between.
pub fn set_external_layers(&mut self, owned: &[KCoord], desired: &[(KCoord, u16)])
```

It must mirror the `&Layer(value)` arm's side effects (`layout.rs:2375-2392`):
`last_press_tracker.update_coord(coord)` per push, and a **decision** on
oneshot — the queue path calls `oneshot.handle_press(Other(coord))`, which
*activates pending oneshot sequences*; an external authority should almost
certainly **not** fire that (it is an input-coupled side effect), and the
release side must then skip `oneshot.handle_release` for owned coords
(analyzable: the dequeue Release arm consults oneshot state that external
coords never populated — `layout.rs` `dequeue`, Release branch). This is the
honest version of the design's rejected "direct stack API": scoped to owned
coordinates, reusing the Layer-arm semantics, ~20 lines in keyberon plus a
kanata-side entry point. Alternative **option B** (zero engine change):
single-lock FIFO batch (softened hazard above) + reconcile only while
physically idle — `PRESSED_KEYS.is_empty()` is exactly the gate live reload
already uses (`mod.rs:2680-2689`, `2825`) — accepting 1 ms/event transitional
report noise.

## 2. Transparent resolution on a real stack

- Fork default: `trans_resolution_behavior_v2: true`
  (`parser/src/cfg/defcfg.rs:205`), configurable via
  `transparent-key-resolution layer-stack | to-base-layer`
  (`defcfg.rs:906-917`); `delegate-to-first-layer` defaults false
  (`defcfg.rs:197`).
- v2 (`layer-stack`): `Trans` walks `active_held_layers()` top→bottom, then
  the default layer, then layer 0 if delegated
  (`layout.rs:2522-2539`, `resolve_coord` `layout.rs:1880-1898`; row-0
  exhaustion falls to `defsrc`, row-1 fake keys to `NoOp`).
- v1 (`to-base-layer`): `Trans` resolves against the **current layer only**
  (+ optional layer 0) — stacked overlays do **not** compose.

Reproductions R2 prove both branches on this engine (below). Answer to the
parent's question: **no defcfg addition is needed in this fork — v2 is the
default** — but a config that downgrades to `to-base-layer` silently reduces
the external stack to "top overlay only" semantics. The controller (or config
validation) must refuse or warn on `to-base-layer` when more than one
external overlay is desired.

## 3. Reordering relative to held physical overlays

Native semantics: `current_layer()` is the **most recently pushed**
`LayerModifier`, else default (`layout.rs:2506-2512`); the whole held stack is
`active_held_layers()` (`layout.rs:2514-2519`). There is no notion of a
reserved external segment: a queue-based external re-press engages **above**
every physical overlay engaged earlier, so any reorder mid-session jumps the
external entries to the top of the stack. "Fixed physical-above-external"
precedence is **not expressible through the event queue** (push_back is
always top); it would require the reconcile API to insert external
`LayerModifier`s at a controlled position in the `states` deque — additional
engine surface the parent would have to consciously buy.

Ownership/lifetimes: one coordinate per `ext-<layer>` virtual key bounds the
controller to its declared segment (design's security bound holds —
`deffakekeys`/`defvirtualkeys` allocate row-1 coordinates,
`parser/src/cfg/fake_key.rs:16-101`). Two subtleties the design misses:

- **Double-press**: two Press events on one ext coord push **two**
  `LayerModifier`s; a single Release drops **all** states at that coordinate
  (the dequeue Release `retain` drops every state whose coord matches,
  `layout.rs` `dequeue` Release branch). Self-correcting, but the controller
  must dedupe its desired list anyway.
- **Liveness checks are queue-blind**: `states_has_coord`
  (`mod.rs:3172-3184`) reads `states`, so immediately after an enqueue (before
  ticks drain) it reports the *old* truth. Any controller that verifies its
  own application must account for the drain delay (or use option A, which is
  synchronous).

## 4. Held physical outputs under reorder and reload

- **Reorder/release**: a physical key pressed on an overlay keeps its
  `NormalKey` state at its own coordinate; the overlay popping does not touch
  it; its later release drops that state and emits the release of **the
  keycode acquired at press time** — never re-resolved against whatever layer
  is current at release. R1b and its control case demonstrate both halves
  (wrong-layer acquisition ↓W released cleanly ↑W; correct ↓E/↑E). No phantom
  releases, no stuck outputs from reordering. The design's claims here are
  **verified**.
- **Reload**: `do_live_reload` replaces `self.layout` wholesale and clears
  `PRESSED_KEYS` (`mod.rs:804+`, `:961`). `PRESSED_KEYS` is the *input*
  thread's set of held physical keys (`src/kanata/linux.rs:86-89`), so held
  inputs are forgotten (their later physical releases are no-ops in the fresh
  layout). Outputs cannot stick: the next `handle_keystate_changes` diff
  (`cur_keys` from the now-empty states vs `prev_keys`) writes releases for
  everything previously emitted (`mod.rs:1158-1200`). Controller coordinates
  vanish with the old layout — re-apply after reload is mandatory (design is
  right), and the reload gate already waits for physical idle or a 1 s
  fallback (`mod.rs:2680-2689`).
- **Crash**: on Linux/uinput, destroying the uinput device releases its held
  outputs kernel-side; the design's crash-bounding claim holds for this
  platform.

## 5. Gesture detection as an optional layer

Existing chords-v2 **can** host detection with unchanged output *mapping*
(the parent's own BlueTurn fixture already proves chord→layer-switch with
identity outputs), but detection is not timing-free:

- Chord-participating presses are buffered until the chord window expires or
  the chord completes (`chord.rs` `process_presses` ages `since` against the
  configured window; `tick_chv2` returns events "no longer usable in chords"
  into the main queue, `chord.rs:225-260`).
- Measured on this engine: `d:pgup` with a 100 ms window produced
  `t:100ms` **before** `out:↓PgUp` — every single pedal press pays the full
  window before its individual output flushes (reproduction R3 below).
- Interaction with tap-hold is real and acknowledged in-source: chord
  activation/release forward no-op `TRIGGER_TAPHOLD_COORD` press/releases
  specifically to poke hold-tap resolution, with an in-code `FLAW:` comment
  that the association is imperfect (`chord.rs:246-259`). Rapid typing
  temporarily disables chord detection (`ticks_to_ignore_chord`).

So: **independence of output mapping — yes; independence of output timing —
no.** If the gesture layer must be latency-invisible (pedal outputs emit
immediately while still detecting the chord), that is a **native engine
feature** (emit-then-cancel semantics do not exist in v1/v2 chords; neither a
status file nor extra hardware signals substitute). If ≈100 ms pedal latency
is acceptable, chords suffice and compose cleanly with the external overlay
controller (different coordinates entirely).

## 6. Absent vs invalid inputs; watcher wake path

- **Native precedent is split**: startup config invalid → hard exit; live
  reload invalid → parse-first, bail before assignment, keep running the old
  config (`do_live_reload`, `mod.rs:804-810`). The design's invalid →
  last-good + whole-input validation matches the reload precedent and is
  right. Absent → deactivate vs keep-last-good remains a genuine parent
  decision; deactivate is defensible (indistinguishable-from-hung-controller
  argument), and it is cleanly distinguishable from malformation.
- **Watcher seam — the parent's concern is confirmed.** The processing thread
  *is* the remapping thread: it blocks in `rx.recv()` when idle
  (`mod.rs:2598-2612`; the input thread blocks in `poll(.., None)`,
  `src/oskbd/linux.rs:140-148`). A `recv_timeout` + `stat` loop puts disk
  metadata reads (and the parse) **on the remapping thread**; usually
  microseconds, but cold-cache or network filesystems make it milliseconds,
  and it is avoidable.
- **Recommended wake path (no channel-type change, precedented):** a
  dedicated watcher thread does stat-poll or inotify (already a dependency —
  `Cargo.toml:88`, used in `src/oskbd/linux.rs:7,87`), **parses and validates
  off-thread**, publishes the selection through
  `Arc<Mutex<Option<Selection>>>`, and wakes the processing thread by sending
  the existing synthetic `KeyEvent(KEY_RESERVED, WakeUp)` into the channel —
  exactly what the TCP server does after every command
  (`src/tcp_server.rs:436-441`), and the processing loop explicitly no-ops it
  (`mod.rs:1028`). Zero disk I/O in the input/processing path; wake-on-change
  only; the gamepad thread already injects synthetic events the same way.
  `recv_timeout` remains a fallback if a watcher thread is unwanted, with the
  documented latency caveat.

## Reproductions (pure simulator, existing binary)

Engine identity: `diff` of `keyberon/src/layout.rs` and `keyberon/src/chord.rs`
between `~/src/kanata-layer-report` and the built
`/usr/local/src/kanata-git/repo` — identical. Fixtures under
`.test-agent/kanata-review/` (`review.kbd`, `review-v1.kbd`, cases JSON);
run with `node kanata/tools/simulate.ts --config … --cases …` — **all pass**,
meaning the observed behavior matches the expectations derived from source:

| Repro | Input shape (on `defsrc a b`; base `x y`; overlay `q _`; l1 `w y`; l2 `e y`; ext virtual keys `layer-while-held`) | Observed | Proves |
|---|---|---|---|
| R0 | `fakekey:ext-overlay:press d:a t:5 u:a t:5` (no tick between batch and press) | `↓Q ↑Q` | No-tick batch applies later, in enqueue order; `a` resolved under the overlay — application is tick-deferred, not call-time |
| R1b | `…press l1, press l2, t:10` then `release l2, d:a, press l2` (net-zero reorder), `t:10 u:a t:10` | `↓W ↑W` (want `↓E ↑E`) | A press interleaving inside a batch resolves from the **transitional** stack — non-atomicity is observable by concurrent input |
| R1b-ctl | same without the interleaved release/press | `↓E ↑E` | Control: stable stack resolves correctly |
| R2v2 | `fakekey:ext-overlay:press t:5 d:b …` (default config) | `↓Y ↑Y` | v2 default: `Trans` falls through the overlay to base |
| R2v1 | same with `(defcfg transparent-key-resolution to-base-layer)` | `↓B ↑B` | v1 downgrade: `Trans` bypasses base to defsrc identity — stacked overlays do not compose |
| R3 | on the parent's fixture: `d:pgup t:99 u:pgup t:300` | `t:100ms` marker precedes `out:↓PgUp` | Chord detection holds every participating press the full window — detection costs output latency |

## Recommended architecture (options, not authorization)

- **A (recommended): atomic reconcile API + watcher handoff.** Engine: the
  narrow `set_external_layers` from §1 (owned coords only, Layer-arm side
  effects replicated, oneshot decision made explicitly). Kanata: watcher
  thread + `KEY_RESERVED` wake + `Arc<Mutex<Option<Selection>>>`; processing
  thread reconciles synchronously between ticks. Gives true atomicity, no
  report spam, no remapping-thread I/O, physical/external ordering resolved
  deliberately (activation-order or fixed-position — parent's call).
- **B (zero engine change): single-lock FIFO batch + idle-gated reconcile.**
  Enqueue releases-then-presses in one lock acquisition; gate application on
  `PRESSED_KEYS.is_empty()` (live-reload precedent). Accepts ≤1 ms/event
  transitional report/TCP noise and the pre-queued-events-resolve-under-old-
  stack semantics. Cheapest correct-enough option.
- **Either way**: validate `transparent-key-resolution` (refuse
  `to-base-layer` for multi-overlay control), dedupe desired entries, verify
  application via a post-reconcile `states` read (option A) or after a drain
  delay (option B), re-apply after reload, and keep gesture detection on
  chords only if window latency is acceptable — otherwise scope a native
  zero-latency detector as its own future slice.

The original design's native-semantics inventory is otherwise accurate
(stacks, coordinate release, security bound via declared virtual keys,
reload consequences, TCP's silent no-op `change_layer` at
`mod.rs:2277-2285`); this review's corrections are the atomicity claim, the
v2 guard, the watcher-thread wake path, and the double-press/liveness
subtleties. File-content or status-output detail cannot substitute for any
of the semantics above.
