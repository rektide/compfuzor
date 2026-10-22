---
type: Design
title: Kanata layer control — decision and sequential landing plan
description: Parent review choices, independently testable commits, proof obligations and deferred branches for native file control and optional pedal recognition.
resource: /design/kanata-layer-control/landing0.gpt6a.md
status: draft
generated: { by: 'model:openai/gpt-6-astra#high', at: 2026-10-22 }
sources:
  - resource: opencode://ses_e9a76760effezmMLOXdWCac3eL
    title: Astra HIGH design-only investigation and decision-ready landing plan
  - resource: opencode://ses_e9af7a661ffeaagXzuUaJeP4IM
    title: Parent commission and relayed human scope — conditional Sol XHigh implementation after architectural review
  - resource: /design/kanata-layer-report/implementation0.glm53m.md
    title: Existing isolated-source commits and reported verification, including review fixes
  - resource: /design/kanata-layer-report/file-control-review0.glm53m.md
    title: Refuted assumptions and simulator evidence motivating native dispatch changes
  - resource: /design/kanata-layer-report/index.md
    title: Prior inquiry index, now recording the parent-review fixes and this modular-control commission
  - resource: /design/kanata-layer-control/brief0.gpt61s.md
    title: Parent-authored commission records current human defaults and conditional implementation scope
  - resource: /design/kanata-devices/reentry0.gpt61s.md
    title: Operator outcomes and separation of existing live host work from inert source proposals
  - resource: /kanata/README.md
    title: Existing tests and independent current/known-layer tools
  - resource: /design/kanata-layer-control/engine-dispatch0.gpt6a.md
    title: Proposed state ownership, atomic replacement, bounded dispatch and activation-order extension
  - resource: /design/kanata-layer-control/file-authority0.gpt6a.md
    title: Proposed formats, missing policies, worker handoff and compile/runtime opt-ins
  - resource: /design/kanata-layer-control/gesture-controller0.gpt6a.md
    title: Proposed independent runtime gate, authority interaction and deferred state-machine scope
---

# Decision in brief

**A direct, manageable first implementation exists**, but it includes a real
native dispatch change. Recommend the parent commission Sol XHigh for ordered
external overlays, both file adapters, `PhysicalFirst`, selectable
`retain|deactivate`, asynchronous handoff and truthful optional reporting, in
the sequential commits below.

Full activation-order precedence is a contained follow-on engine stage.
Runtime gesture gating and transactional directory publication are larger
separate slices. If those must all land together, retain these designs and
review that broader scope before commissioning implementation. The first slice
still provides multiple overlays; it is not a single-default-only substitute.

The [parent's commission](brief0.gpt61s.md) owns the human direction; the
specific interfaces and formats here remain proposals for that review.

## Parent decisions needed before implementation

| Choice | Recommendation | Consequence |
|---|---|---|
| External ownership | Separate coordinate-free segment | No synthetic-key lifetimes or native state surgery. |
| Default precedence | `PhysicalFirst` = all native transients first | Preserves native holds, including oneshots and virtual-key-driven holds. |
| Alternate precedence | Conditionally add frame-level `ActivationOrder` as E2 | A semantic file edit refreshes the whole external frame; not member-by-member history. |
| Input representation | JSON list; per-layer JSON `{layer,on,priority}` | Handles exact names and explicit off without filename restrictions on native names. |
| Missing policy | Default retain; launch-selectable deactivate | Deletion retains the entire last-good directory collection by default; explicit off is preferred. |
| Flat-directory consistency | Accept stable observed collection for first slice | Coordinated multi-file transactions require the separate generation protocol. |
| Reload compatibility | Reject incompatible reload before swapping layout | Retains old config and selection; clear desired overlays before deleting their definitions. |
| Gesture versus pinned outputs | Gesture writes base; files persist overlays | Reset can be masked by an external output overlay. Human must accept this before live use. |
| Runtime gesture presence | Separate membership-gated chord slice | Existing optional include remains config-time-only until then. |
| Recreate missing files | Defer; eventual explicit opt-in | Input control remains read-only initially. |

The first and fourth recommendations refine the older designs rather than
claim to have been ruled by the human. Physical-first and retain-on-missing
**are** the latest relayed human defaults. The earlier absence-deactivate
recommendation is superseded; its evidence remains in place.

## Source and ownership boundary

The inspected native source is `~/src/kanata-layer-report`, at
`unyuwxol/d9fc902bfb66`, following event-order fix `swlqwyxk/2e62d999031a` and
initial report `uzquyvzk/f97abfbf1189`. This design session read it only. Trust
the implementation report's 248 passing simulations and focused checks as the
baseline; do not rerun them merely to rediscover that baseline.

The existing main and BlueTurn live services, `/usr/local/bin/kanata`, managed
source and archive are outside this landing. A future isolated build is not
an installation decision. Parent retains architecture/integration ownership;
the implementer returns at engine and authority checkpoints with code,
verification results, changed contracts and any unresolved decisions.

All proposed native stages are explicit-path commits in the isolated source
repository. Preserve every predecessor, do not squash or rewrite them. Durable
implementation reports belong with this inquiry and cite the implementing
session. Parent-owned fixture/index links can be integrated by the parent;
this design session commits only its new directory.

## Sequential commits

### E1 — Add atomic external-overlay ownership and physical-first dispatch

Owned surface: `keyberon/src/layout.rs`, feature wiring as needed, focused
keyberon tests. Introduce external storage and validated whole-vector setter,
shared candidate ordering, capacity accounting, transparency compatibility
query and native/external introspection. No filesystem module yet.

Proof gate: no input events synthesized; native states and oneshot/tap-hold
history remain byte/behavior-equivalent across replacement; action lookup and
current-layer head agree; full 64-native + 16-external + fallback bound fits.
Inspect enlarged captured-stack type sizes. Parent reviews this API before
file source wiring depends on it.

### E2 — Add activation-order policy if accepted

Separate commit for native activation stamps, external-frame stamp, ordered
merge and overflow rebasing. Launch selection is wired later. Verify actual
activation timing, equal-vector no-op, priority reorder and masked base switch.
If state changes spread beyond the expected LayerModifier consumers or the
frame contract is disputed, stop this branch at a report; E1 remains useful.
Do not implement a differently named easier policy in its place.

### F1 — Add pure source formats and authority reducer

New domain-grouped source module, e.g. `src/kanata/layer_control/` with
`selection.rs`, `list.rs`, `directory.rs`, `authority.rs` as justified by size.
No trait framework: enum source dispatch plus pure parsing/normalization and a
state reducer accepting typed observations. Include compile-feature wiring.

Test format bounds, duplicate keys/names, explicit off, filename/name mapping,
priority ties, whole-reject behavior, retain/deactivate and source return.
Keep invalid versus missing distinct and accepted versus applied revisions
explicit. Test restart as a fresh reducer, not recovery from report output.

### F2 — Add off-thread observation and bounded mailbox

Worker polls one selected source, stabilizes observations, maintains registry
epoch snapshot, and publishes latest candidate/health. Injectable read/clock
and wake functions permit deterministic tests. Implement stoppable waits,
bounded shutdown and no-loss-final-update wake protocol using the existing
reserved WakeUp event. No input-channel enum widening.

Filesystem tests use scratch paths; a parked fake read proves the input-side
mailbox remains fast. Race tests cover queue-full, overwrite-before-drain,
publish-during-drain, invalid-after-valid, registry change and a final update
with no later physical input. Tests must prove the handoff, not assume that
`try_send` success alone guarantees application.

### I1 — Wire CLI, processing boundaries and reload preflight

Owned surface includes `Cargo.toml`, `src/main_lib/args.rs`, validated args in
`src/lib.rs`/`src/main.rs`, and `src/kanata/mod.rs`. Enable zero/one source;
reject incompatible options before constructing runtime resources. Start no
worker under `--check`. Attach the same bounded apply helper to idle and active
processing paths, including the pre-block mailbox check. WakeUp remains an
input no-op; mailbox draining does not depend solely on that sentinel.

Reload preflights config compatibility/names before output/layout mutations,
prepares the candidate segment and swaps coherent state. Revalidate mailbox
data at the current epoch. Publish registry changes for the worker without
holding the engine lock over worker I/O. Test the API directly in the simulator
lane; production startup paths may differ from test constructors, so cover
both deliberately rather than silently accepting unusable CLI combinations.

### R1 — Expose control diagnostics through optional report

Add optional additive `control` diagnostics, preserving active/base meanings
and existing independent report enablement. Trigger publication on stack order,
source health, epoch or applied revision changes, even if active/base stay
equal. Reuse the existing asynchronous writer; no second report thread and no
new required status file. TCP current/name listing remains compatible.

### V1 — Integrate regressions and publish usage/implementation evidence

Focused tests land beside the behavior they verify in earlier commits. This
last commit connects end-to-end source changes to simulator assertions and
documents actual supported flags, formats, bounds and limitations. Do not
advertise E2 or runtime gating if deferred. Record checks and source revisions
in a new implementation report, not by rewriting this design into acceptance.

## Verification obligations

| Seam | Meaningful counterexample to test |
|---|---|
| Atomic application | Replace/reorder overlays during queued input and pending chord/tap-hold work; no intermediate external prefixes, no injected events. |
| Transparency | Top and lower transparent layers, duplicate index across owners, all-transparent chain, default and delegated layer 0 fallback. |
| Capacity | Full native state vector plus maximum external list; one-too-many rejects with no mutation. |
| Native ownership | Hold Alt+h from an overlay, remove/reorder it, release pedal: original H/Alt releases; oneshot not consumed by file edit; layer-conditioned overrides retain native behavior. |
| Native timing | Pending tap-hold's captured action/stack remains native; repeat behavior after overlay removal documented and asserted. |
| Precedence | Older/newer native holds around external edit; base change under overlay; activation stamps only when E2 present. |
| Missing and malformed | Delete list, directory, accepted on/off record; unreadable path; partial JSON; recover unchanged last-good content after fallback. |
| Observation | Atomic editor rename, in-place partial write, changing inventory, valid hybrid across separate stable per-file edits. |
| Handoff | Full wake channel and no later physical event; update races with pre-block/drain; newest valid survives later invalid observation. |
| Reload | Reordered indexes with same names, unknown retained name, v1 downgrade, unchanged bytes in new epoch, rejected reload keeps prior state. |
| Reporting | Lower-only reorder, source health change, masked base change, no output flag, asynchronous failures isolated from selection. |
| CLI/build | Neither/list/dir/both features, zero/one/two flags, policy without source, check side effects, stdin rejection, report/input collision. |

Use keyberon unit tests and Kanata's pure simulated-output lane for engine
assertions; no real evdev device needed. Use `cargo nextest` for focused tests
and `cargo clippy` for modified target/feature combinations. Check no-default,
each source separately, both sources, and report independently on/off. After
integration, run the relevant full simulation suite because dispatch affects
existing behavior. Broaden only for new failures or identified concerns.

## Later, separately selectable commits

1. **G1/G2 runtime gate:** parser declaration/membership projection, then
   attempt-time eligibility, disable flushing and active-chord release tests.
   Update the inert BlueTurn fixture only after that contract passes. This is
   the larger state-machine slice in
   [gesture-controller](gesture-controller0.gpt6a.md#gate-transition-lifetimes).
2. **Transactional directory publication:** immutable generation directories,
   CURRENT protocol and writer examples; no automatic generation cleanup.
3. **Recreate opt-in:** no-replace list publication first, after explicit human
   selection; directory repair follows its stronger publication protocol.
4. **Other authority policies:** configured fallback layer, apply-on-edit or
   suspend-until-edit, per-member activation history, per-press repeat ownership.
   Preserve the modular boundaries rather than reserve half-working flags.

No tickets are created by this design; this list is the design backlog until
the operator selects tracking. Hardware validation and service adoption remain
separate decisions after source verification.
