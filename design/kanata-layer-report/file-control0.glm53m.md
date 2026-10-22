---
type: Design
title: External file-controlled layer selection for the layer-report Kanata variant
description: Design-only checkpoint for watched-file layer control (ordered-list file vs per-layer directory), grounded in native keyberon stack semantics; no source changes made.
resource: /design/kanata-layer-report/file-control0.glm53m.md
status: draft
generated: { by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-10-22 }
sources:
  - resource: opencode://ses_e9af75db4ffeI41kpN5xg5t19B
    title: Operator-commissioned design-only follow-up investigating native layer stack semantics, file-watch seams, and control grammars
  - resource: file:///home/rektide/src/kanata-layer-report
    title: jj workspace at 2f84d17 + event-order patch + layer-report feature; read-only for this design, no new commits
  - resource: file:///home/rektide/src/kanata-layer-report/keyberon/src/layout.rs
    title: Native LayerModifier state stack, current_layer LIFO resolution, release-by-coordinate semantics
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/mod.rs
    title: Processing loop blocking seam, change_layer TCP semantics, handle_fakekey_action public coordinate driver
  - resource: file:///home/rektide/src/kanata-layer-report/src/tcp_server.rs
    title: RequestLayerNames/ChangeLayer existing capability surface
  - resource: /design/kanata-layer-report/implementation0.glm53m.md
    title: Prior layer-report slice this design builds beside
---

# External file-controlled layer selection — design checkpoint

Design **only** (operator commission, 2026-10-22). No source modified, no
commits added; the workspace stands at the layer-report implementation
(`uzquyvzk`). This equips the parent's next choice; it does not authorize an
engine rewrite. The independently-shipped `--layer-report` output stays
separately opt-in.

## Native semantics found (source-backed)

These are the facts any real implementation must ride; all line numbers are
the workspace revision (`2f84d17` + event-order patch + layer-report).

- **Held overlays are a real LIFO stack of coordinate-owned states.**
  `Action::Layer(v)` press pushes `State::LayerModifier { value, coord }`
  (`keyberon/src/layout.rs:2376-2378`); the active layer is the **most
  recently pushed** modifier, else the default:
  `current_layer() = states.iter().rev().find_map(get_layer).unwrap_or(default_layer)`
  (`layout.rs:2506-2512`), and the whole held stack is publicly readable via
  `active_held_layers()` (`layout.rs:2514-2519`). `Trans` resolution walks the
  full held stack + default under `trans-resolution-behavior v2`
  (`layout.rs:2522-2539`).
- **Action-name mapping** (`parser/src/cfg/mod.rs:1631-1632`,
  `parser/src/cfg/deflayer.rs:262-279`): `layer-switch` →
  `Action::DefaultLayer(idx)` (changes the base layer via `set_default_layer`,
  `layout.rs:2541-2546`); `layer-toggle` and `layer-while-held` →
  `Action::Layer(idx)` (stack push at the key's coordinate).
- **Release is by coordinate, not by layer** (`layout.rs:365-380`): releasing
  a coordinate drops exactly its `LayerModifier`/`NormalKey` state. A physical
  key pressed on an overlay stays held (its output keycode remains a state)
  and releases correctly after the overlay pops — no phantom release, no
  stuck modifier, by construction.
- **Safe coordinate-driving API already exists**:
  `kanata::handle_fakekey_action(Press|Release, layout, x, y)` →
  `layout.event(Event::Press/Release(x, y))` (`src/kanata/mod.rs:3151-3170`),
  plus `states_has_coord` liveness (`mod.rs:3172-3184`). Virtual keys occupy a
  dedicated row (`NORMAL_KEY_ROW = 0`, `FAKE_KEY_ROW = 1`,
  `parser/src/cfg/fake_key.rs:223-228`; capacity `KEYS_IN_ROW` =
  `OSCODE_MAX`, far beyond needs) and are declared with arbitrary actions via
  `deffakekeys`/`defvirtualkeys` (`fake_key.rs:16-101`).
- **TCP precedent is exactly what not to repeat**: `ChangeLayer` →
  `change_layer(name)` → `set_default_layer(i)` and **silently no-ops on an
  unknown name** (`src/kanata/mod.rs:2277-2285`, `src/tcp_server.rs:194-195`);
  it is single-default selection, not a stack. Known layers are listable:
  `RequestLayerNames` → `layer_info` names (`tcp_server.rs:197-205`) — the
  same `layer_info` table is the validation registry for file input.
- **Watch seam without blocking input**: the event thread blocks in
  `KbdIn::read` on `poll(.., None)` (`src/oskbd/linux.rs:140-148`); the
  processing thread blocks in `rx.recv()` when idle
  (`src/kanata/mod.rs:2598-2612`). The correct seam is the **processing
  thread**: turn its blocking `recv()` into `recv_timeout(POLL_MS)` only when
  a control mode is active (input events still wake immediately; worst-case
  control latency = POLL_MS). `inotify` is already a dependency
  (`Cargo.toml:88`) but a `stat` poll (mtime/size/inode) needs no fd plumbing,
  is rename-atomic-write friendly, and is portable; recommend stat-poll, 25–100
  ms cadence. A watcher thread precedent exists (gamepad thread sends into the
  channel, `main.rs:226`) but the channel is `KeyEvent`-typed — widening it is
  more invasive than the timeout seam.
- **Live reload clears layout state** (`do_live_reload`; `PRESSED_KEYS.clear()`,
  fresh layout object): controller-held coordinates vanish on reload — the
  controller must re-apply its desired selection after a successful reload.

## Normalized desired state

Distinguish, as the parent requires:

- **Known layer definitions**: the parsed config's `layer_info` (names +
  indexes), produced by native assembly. Read-only truth for validation.
- **Runtime desired selection**: an ordered list of layer *names* the external
  authority wants held, bottom→top. Proposed type:

```rust
struct ExternalSelection { overlays: Vec<String> } // bottom..top, unique, validated
```

- **Engine truth**: `active_held_layers()` + `default_layer`. The controller
  owns only **its own virtual coordinates** — a well-defined segment of the
  stack — never the whole stack. Physical `layer-while-held` keys coexist:
  both are `LayerModifier`s; precedence is native LIFO by engagement order
  (whoever engaged an overlay most recently is `current_layer`). This is the
  honest answer to "relationship to physical held layers": one stack, two
  sources of entries, defined composition, no reserved global slots.

A **single default-layer selection** (`set_default_layer`) remains available
as a deliberately weaker mode option (it is what TCP does today) — kept as an
explicit choice, never secretly substituted for stack semantics.

## Input grammars

### List-file mode (`--layer-control-list PATH`, feature `layer_control_list`)

- One layer name per line, **first line = bottom overlay, last line = topmost**
  (topmost becomes `current_layer` when nothing physical sits above it).
- `#`-comments and blank lines ignored. Names must match `layer_info` exactly.
- **Duplicates reject the whole file.** **Any unknown name rejects the whole
  file** — last-good selection is kept and an error is logged (the anti-TCP
  rule). Empty list = explicit "no overlays" (valid, deactivates).
- Writers should replace the file atomically (temp+rename); the poller keys on
  metadata change and re-parses fully.

### Per-layer directory mode (`--layer-control-dir DIR`, feature `layer_control_dir`)

- One file per layer: **filename = exact layer name; presence = desired ON;
  absence = OFF. File content = decimal priority number.**
- Stack order comes from content, **never from directory enumeration**:
  ascending priority = bottom→top; ties broken by ascending name (defined,
  deterministic). File must be non-empty and parse as `u32`; any present file
  failing this (or naming an unknown layer) invalidates the **whole input** →
  last-good kept, error logged.
- Deleting a file turns that layer OFF (subject to the whole-input validation
  above); deleting the directory is "authority absent" (below).

### Mutual exclusion and opt-outs

- Exactly **zero or one** input authority: both flags together is a CLI error;
  both features compiled in is fine, only one usable per run. Report
  (`--layer-report`) stays independently on/off. Modes are cargo features so
  minimal builds can exclude them entirely.

## Reconciliation and lifetimes (recommended architecture)

1. Config opts layers into external control by declaring an owned virtual key
   per layer: `(defvirtualkeys ext-<layer-name> (layer-while-held
   <layer-name>))`. This declaration **is** the security bound: only declared
   layers are drivable; the controller resolves name → coordinate through it
   and can never touch physical keys or undeclared layers.
2. Desired selection → drive coordinates through
   `handle_fakekey_action(Press)` bottom→top (LIFO makes the last press the
   active layer). Reconcile by diff: release removed coordinates top→bottom,
   press added ones bottom→top; reorder = release+re-press inside **one
   batch**. Batches run in the processing thread under one lock with no
   intervening tick, so no intermediate `current_layer` is ever observable.
   File read + parse happen **outside** the lock; only the op batch takes it.
3. Release semantics are exactly `layer-while-held`'s: `Event::Release(coord)`
   pops only that `LayerModifier` (`layout.rs:365-380`); physical keys already
   pressed keep their states and release later by coordinate. **No synthesized
   releases, no State vector surgery.** Crash-safety: if the controller dies
   holding coordinates, the watchdog rule below (absence = deactivate) plus
   process exit (uinput device removal releases outputs kernel-side) bound the
   damage.

## Failure, absence, and disable semantics

- **Malformed / partial / unknown-name input**: reject whole input, keep
  last-good selection, log at error. Never partially apply.
- **Authority source absent** (list file or dir deleted / never appeared):
  defined **deactivate** — release all owned coordinates, empty desired, log
  warning. Rationale: a vanished control source must not freeze an invisible
  stack; this is distinct from malformation, which holds last-good. (Decision
  point for the parent: alternatively "absent = keep last-good"; deactivate is
  recommended because silent retention is indistinguishable from a hung
  controller.)
- **Controller disable / gesture independence**: disabling the external
  authority (flag absent at start, or a future suspend action) releases only
  owned coordinates. The user's chord-gesture overlays are ordinary config
  actions on other coordinates and are untouched — independence falls out of
  coordinate ownership. A future `suspend/resume` custom action is a separable
  slice; only the hook (controller-local `suspended` flag) is reserved here.
- **Startup**: control input is **advisory** — a missing or invalid source at
  startup logs and leaves the authority inactive with polling continuing
  (contrast the report's strict startup: that guards a writable output;
  control input must not be able to brick the remapper). Decision point.
- **Live reload**: re-validate last-good names against the new `layer_info`;
  any vanished name → deactivate cleanly + error log; otherwise re-apply the
  selection to freshly declared coordinates after the reload resets state.
- **Restart / file replaced by rename**: fresh read on next poll (stat keys on
  inode/mtime/size); nothing persists across restarts.

## Which engine changes deliver what

| Goal | Changes needed | Verdict |
|---|---|---|
| Single default selection | none (`set_default_layer` exists; TCP uses it) | Real but deliberately weaker; keep as explicit option, never a substitute |
| Arbitrary ordered overlays | **zero keyberon changes**; kanata: two CLI flags + features, controller module (parse/validate/diff), `recv_timeout` seam in the processing loop, config-side `defvirtualkeys` opt-ins | Recommended — native lifetimes, native composition, bounded blast radius |
| Direct stack API without coordinates | new public keyberon methods (push/release layer by index) | More invasive, unbounded to undeclared layers, edges toward State surgery — rejected for now |

Dependencies: none new (stat-poll over `std::fs`; `serde_json`/`time` already
present). Filesystem access stays read-only on the control source; the only
writable path in this feature family remains `--layer-report`'s.

## Test implications (when implemented)

Sim-lane tests (no evdev, `simulated_output`), mirroring the layer-report
suite: grammar parsing (both modes, malformed/duplicate/unknown rejection);
dir-mode priority ordering incl. tie-break, explicitly not readdir order;
reconciliation diffs incl. reorder atomicity (no observable intermediate
stack); absence-deactivate; reload re-validation; report integration (the
`layer` field reflects the reconciled stack top). CLI mutual-exclusion tests.
Keep the event-order patch and layer-report behavior untouched.

## Open choices for the parent

1. Absence semantics: deactivate (recommended) vs keep-last-good.
2. Startup strictness for control input: advisory (recommended) vs strict.
3. Poll cadence (25/50/100 ms) and whether inotify is ever worth the fd
   plumbing.
4. Whether the weaker single-default mode deserves its own flag or is left to
   TCP/native actions only.
5. Future suspend/resume gesture custom action — separate slice.
