---
type: Implementation
title: Kanata layer control — pure authority checkpoint F1
description: A separate report-disabled executable fix followed by bounded source formats, epoch-bound name resolution and an acknowledgement-driven pure authority reducer, without filesystem observation or runtime wiring.
resource: /design/kanata-layer-control/implementation-authority0.gpt61s.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#xhigh', at: 2026-10-22}
sources:
  - resource: opencode://ses_e9a6bc622ffefEak4p3ZzhGMEl
    title: Parent accepts E1/E2 engine contract and cost, commissions the separate report-off fix and F1 only; Sol XHigh implements and verifies these sequential source stages and returns before F2/I1
  - resource: /design/kanata-layer-control/review0.gpt61s.md
    title: Parent scope, retain default, stable observed directory contract and integration gates
  - resource: /design/kanata-layer-control/engine-dispatch0.gpt6a.md
    title: Names and config epochs above keyberon, equal-vector no-op and independent engine ownership
  - resource: /design/kanata-layer-control/file-authority0.gpt6a.md
    title: Selected source grammars, fixed input limits, deletion policy and worker/authority separation
  - resource: /design/kanata-layer-control/landing0.gpt6a.md
    title: Pure F1 stage and the deliberately later worker, CLI and reload integration stages
  - resource: /design/kanata-layer-control/implementation-engine0.gpt61s.md
    title: Preserved E1/E2 source checkpoint and observed report-disabled binary import failure
  - resource: /design/kanata-layer-report/implementation0.glm53m.md
    title: Older reporter evidence whose report-disabled all-target claim is corrected by this checkpoint
  - resource: file:///home/rektide/src/kanata-layer-report/src/main.rs
    title: Scoped cfg correction to the optional compatibility-helper import
  - resource: file:///home/rektide/src/kanata-layer-report/src/main_lib/args.rs
    title: Existing report CLI tests and new compiled-out-flag regression
  - resource: file:///home/rektide/src/kanata-layer-report/Cargo.toml
    title: Independent optional source adapter features and shared nondefault core
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/selection.rs
    title: Bounded names and reasons, immutable candidates, native registry and checked epoch-bound resolution
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/list.rs
    title: Bounded strict JSON list parser and grammar counterexamples
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/directory.rs
    title: Recognized namespace, typed leaf entries, strict record decoding, bounds and deterministic normalization
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/authority.rs
    title: Engine-side pure reducer, application acknowledgements and version-checked epoch preflight
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/authority/tests.rs
    title: Pending-versus-applied, missing/error/recovery, accepted inventory, failed ack and epoch regressions
---

# Checkpoint and preserved stages

**The report-off defect is fixed; F1 is implemented and verified. Stop before
F2/I1.** These are source capabilities, not functioning file-control flags or
live adoption. The parent accepted E1/E2's engine API, frame semantics and
bounded storage cost in this session before commissioning this continuation.

The isolated source remains `/home/rektide/src/kanata-layer-report`.

| Stage | jj change | Exact source commit |
|---|---|---|
| Report-disabled executable fix | `tlopmnuv` | `53442feaf1cfae674c7fec17337ad089dbcc9a3c` |
| F1 formats and registry | `ktlqxork` | `e5eee26fcc0622ee98ea038b54bbd5f9a54210d2` |
| F1 authority and acknowledgements | `rkxmovnk` | `7549afc00b16ec55e6352a14cabb41bfe098609b` |

The F1 pair separates two coherent review boundaries: validated immutable
source data first, application/lifecycle state second. All engine and reporter
predecessors are preserved; nothing was rewritten or squashed.

# Report-disabled build correction

`src/main.rs` now imports `Args` under the ordinary non-GUI guard, and imports
`validate_layer_report_compat` only under **non-GUI AND layer_report**. Its call
was already guarded correctly. The new report-disabled CLI regression asserts
that `--layer-report` is an unknown argument when compiled out; the ordinary
default-arguments test now also uses `Args` independently of the feature.

**Correction to older evidence:** the blanket report-off all-target claim in
[the reporter implementation](../kanata-layer-report/implementation0.glm53m.md)
did not hold at `d9fc902bfb66`: the unguarded import caused E0432 in the actual
binary. The [engine checkpoint](implementation-engine0.gpt61s.md) recorded that
failure honestly. This new scoped commit resolves it; it is not a silent waiver
or a rewrite of the earlier author's report.

Before F1, actual `cargo check -p kanata --all-targets --no-default-features`
and the previously failing all-target clippy combination with
`external_layers,simulated_output` passed. Binary-target report tests passed
with reporting compiled out (2 tests) and with reporting alone enabled (5).

# Source surface and compile features

New domain: `src/kanata/layer_control/`:

- `selection.rs`: exact bounded names, reasons, selections, immutable candidate
  contents, borrowed native name registry and epoch-checked index views.
- `list.rs`: JSON list adapter, gated by `layer_control_list`.
- `directory.rs`: typed-entry collection adapter, gated by `layer_control_dir`.
- `authority.rs` and `authority/tests.rs`: one pure engine-side lifecycle model.
- `mod.rs`: limits and module boundary; the only Kanata glue change is its
  conditional public module declaration.

`layer_control_list` and `layer_control_dir` independently enable the shared
`layer_control` core, which enables `external_layers`, `serde` and `serde_json`.
**None is in default features.** The only dependency addition is direct optional
serde with std/derive, reusing the existing locked version; the lockfile gains
its root-package dependency edge, not dependency-version upgrades. No watcher
or filesystem library was added. Core and adapters do not require reporting or
TCP; the default engine's representation remains unaffected when these features
are absent.

There are **no new CLI fields, file reads, threads, mailbox, wake events,
timers, path collision checks, report fields or engine mutations**. In
particular, compiling both adapters does not start two controllers: nothing
starts yet, and a future runtime must select zero or one source. PhysicalFirst
still defaults in E1/E2; F1 does not duplicate dispatch policy ownership.

# Grammar and bounds

`list::parse(bytes, registry) -> Result<Candidate, ControlError>` accepts a UTF-8
JSON array of exact names, bottom to top. `[]` is valid explicit off; empty or
whitespace-only bytes are invalid. No trimming, case normalization or comments.
Duplicate/unknown names, wrong types, trailing data and malformed Unicode reject
the whole candidate. A bounded sequence visitor avoids building a generic JSON
value tree or first deserializing an unbounded string vector.

`directory::parse(entries, registry)` consumes a complete immutable typed
inventory. `Entry` has a borrowed byte filename and
`EntryKind::{Regular(bytes), Symlink, Directory, Other}`. Recognition is precisely
the ASCII namespace `[A-Za-z0-9][A-Za-z0-9_-]*.layer.json`; other names are ignored
without allocating/decoding their contents. Unicode/non-UTF-8 filenames outside
that namespace are ignored, while Unicode names **inside records** are exact
registry strings and never inferred from a filename.

Recognized nonregular leaves reject the collection. Required `layer` and boolean
`on`, optional signed-i32 `priority` defaulting to zero, serde derive duplicate
field checks and `deny_unknown_fields` enforce the record grammar. Duplicate
keys include escaped-equivalent keys; null/default misuse, float priorities,
extras, duplicate IDs in a typed inventory, duplicate layer names across records
and unknown **off** layers all reject. Enabled records sort by signed priority,
then exact UTF-8 layer bytes, independently of enumeration or locale. Record
metadata sorts by ID for semantic equality and logarithmic loss lookup.

| Limit | Enforced value |
|---|---:|
| Enabled names | 16, shared with E1 |
| Recognized directory records | 256 |
| Bytes per record | 4 KiB |
| List bytes | 64 KiB |
| Aggregate recognized record bytes | 1 MiB |
| Decoded layer-name bytes | 1 KiB |
| Stored diagnostic reason bytes | 256, truncated at a UTF-8 boundary |
| Recognized leaf filename bytes | **255 including suffix**, additional portability/memory bound |

The 255-byte leaf-name bound is an explicit addition to the design's bounds:
typed test/observer inventories otherwise could supply an arbitrarily long
recognized ID before copying it. It is not a layer-name restriction. Native
registry names are borrowed and are not rejected merely for being longer than
the external source string limit.

Byte/count preflights bound collection work before decoding; decoded names are
length-checked before their owned copies. All returned collections and owned
strings have fixed maxima. Serde's escape scratch and
temporary error text are also bounded by the already-capped input buffer;
stored reasons are capped separately. Partial parsing never publishes a prefix.
The future observer must enforce read bounds **while reading**, not allocate an
unbounded file and assume this parser undoes that allocation.

These functions trust their typed regular-leaf classification. They do not
prove safe opens, detect races or establish observation stability. F2 must do
that off-thread. A stable flat-directory collection still is **not a writer
transaction**: a valid A-new/B-old hybrid remains possible across separate edits.

# Names, epochs and application authority

`LayerRegistry::new(ConfigEpoch, ordered_native_names, layer_stack_resolution)`
borrows names, builds a bounded name/index map and rejects duplicate/invalid
native registry sizes or incompatible transparency—even for empty selections.
Its indexes come from the supplied native registry order, never hardwired
output-mode indexes. The caller owns unique monotonically increasing config
epochs and the correct immutable registry snapshot for each epoch.

Candidates keep **names and complete bounded metadata**, with cheap Arc-shared
immutable contents. `Candidate::resolve(registry)` rejects an epoch mismatch;
`revalidate(registry)` is the explicit names-first transition and checks off
record names too. `ResolvedSelection::indexes_for(current_epoch)` checks the
epoch again before exposing indexes. These are temporary apply views, not
persistent authority state. The engine itself still takes E1's index vector;
I1 must enforce the matching epoch immediately before that call.

The processing thread will own **one `Authority`**, initialized for one source
kind with an empty engine segment. The worker will only parse/stabilize raw
observations and supply `ObservationId {epoch, revision}` plus `Observed`.
It must not run a competing reducer, mutate native states or claim successful
engine application. Observation revisions start above zero and increase within
an epoch; stale/wrong-source/wrong-epoch observations reject without mutation.

The reducer exposes distinct views:

| View | Meaning |
|---|---|
| `health()` | Latest admitted source observation: Starting, Valid, Missing, Invalid, Unreadable or Unstable, with bounded reason/revision. |
| `pending()` | A proposed `ApplyRequest`, names, cause and opaque epoch/revision token; not yet applied. |
| `last_accepted()` | Last successfully acknowledged valid source, including off-record inventory and original observation identity. |
| `applied()` | Actual acknowledged segment and applied revision, possibly empty after missing-source fallback while accepted history remains nonempty. |
| `last_application_error()` | Bounded failed-application diagnostic, separate from source health. |

`observe(...)` proposes whole targets; only
`acknowledge(token, Result<(), Reason>)` changes applied state and accepted
inventory. A failed acknowledgement leaves pending, accepted and applied intact
for deliberate retry. An equal-vector E1 no-op is still a successful
acknowledgement when directory metadata changed. Source/desired/applied
revisions are distinct; equality and health recovery alone do not refresh a
semantic target. Counters refuse exhaustion rather than reuse a token.

For integration, apply synchronously and acknowledge immediately under the same
exclusive processing boundary. The pure model cannot independently verify that
a caller actually called the engine before saying success; that is an I1 proof
obligation, not a fake engine implementation here.

# Missing, errors and recovery

- `MissingPolicy::default()` is **Retain**. Explicit empty/all-off valid content
  proposes a clear and, once acknowledged, becomes last-good source state.
- Missing whole-source/retain freezes acknowledged state and cancels an
  unapplied target. Missing/deactivate proposes an empty segment but preserves
  accepted history; the clear is not assumed to have succeeded before ack.
- Directory loss compares against **acknowledged** record IDs, including off
  records—not every inventory the parser has happened to see. Under retain,
  losing any accepted ID freezes the entire last-good collection, including
  sibling edits, and cancels an unpublished sibling target. Rename is delete/add.
  No merging or pruning repairs it. Restore the record or explicitly reset/restart
  the authority; turning a record off does not erase its inventory identity.
- Under deactivate, a complete valid surviving collection can be proposed; its
  inventory replaces the baseline only after successful ack. Metadata-only loss
  can therefore require acknowledgement even when selected layers stay equal.
- Invalid/unreadable/unstable observations make **no new application request**
  and do not erase an already pending valid request. They do not mean deletion.
  An earlier authorized pending action can still complete; bad health does not
  retroactively undo that action.
- Recovery compares with actual applied state, not cached desired bytes: after
  a successful missing clear, the same previous valid vector must reapply. If
  recovery arrives before that clear is acknowledged, it cancels the stale clear
  without unnecessary reactivation. Fresh restart has no RAM history.

**F2 handoff constraint:** the reducer is ordered, not a mailbox. A coherent
coalesced drain must deliver any retained unconsumed valid candidate **before**
later invalid/unreadable/unstable health. Delivering newer health first would
correctly make that older observation stale and lose the intended pending
candidate. The future mailbox needs separate latest-valid/latest-health slots
and ordering tests. Valid recovery and registry changes must be reconsidered
even for unchanged source bytes.

# Pure registry-change seam, not integrated reload

`prepare_reload(new_registry)` validates accepted history, pending names and
actual applied names against a newer epoch, including off records. It returns a
`PreparedReload` containing the correctly resolved **actual** segment and a
rebound authority state; the current authority remains unchanged. Thus missing
deactivation is not accidentally undone by reinstalling historical desired
overlays during reload.

`reload_is_current(plan)` detects any intervening admitted observation or ack.
I1 must check it before output/layout mutation, install the prepared actual
segment into the new layout and call `acknowledge_reload(plan)` under the same
exclusive boundary. Only then do epoch/application revision and retained names
advance. Pending tokens are rebound to the new epoch, old acks/observations are
rejected, and source health starts a new observation stream. Original source
observation identities remain provenance, not claims of new source reads.

Missing accepted/pending names or incompatible transparency rejects the pure
preflight. The real `Kanata::do_live_reload` is **not wired to these APIs yet**;
no runtime reload or retained-selection guarantee is advertised by F1.

# Verification

All new data/lifecycle tests are pure memory operations. No temporary source
files, device access, service operations or real engine updates were needed.
The earlier engine/simulation baseline was trusted; F1 changes no dispatch code,
so no full simulation suite was rerun merely for reassurance.

Focused `cargo nextest run --offline -p kanata --lib -E 'test(layer_control)'`:

| Features | Result |
|---|---|
| No defaults, core `layer_control` only | 13 passed |
| No defaults, list only | 15 passed |
| No defaults, directory only | 23 passed |
| No defaults, both adapters | 25 passed |
| No defaults, both + layer_report | 25 passed |
| Default features + both (includes TCP/tracker) | 25 passed |

The 25 tests comprise 9 format/registry tests (with multiple counterexamples
and exact-boundary loops) and 16 authority tests. Coverage includes strict types,
duplicate escaped JSON keys, malformed UTF-8, Unicode names versus filenames,
signed priority extremes and ties, semantic normalization, all fixed input
bounds including exact 1 MiB collection, off-unknown rejection, acknowledged-ID
loss, off/deletion/rename distinctions, whole-collection retain, deactivate and
reread recovery, pending preservation after invalid health, failed and stale
acks, fresh restart, counter exhaustion and explicit epoch rebinding/stale-plan
rejection.

**Executable feature matrix:** for each of neither/list/directory/both, with
reporting off and on (8 variants, all `--no-default-features`):

- `cargo clippy --offline -p kanata --all-targets ...`: pass, including actual
  non-test binary compilation, not only `--lib`.
- `cargo nextest run --offline -p kanata --bin kanata ... -E 'test(layer_report)'`:
  pass, 2 tests per report-off variant / 5 per report-on variant.

Additional all-target clippy checks passed for core-only and default-features
plus both adapters. Existing manifest/unused-mut warnings remain; no new-code
diagnostic remains. One new collapsible-if suggestion was corrected before the
authority commit. New module files pass explicit rustfmt checks.

Production CLI binaries were also built and executed **only with `--help`** via
`cargo run --offline --quiet -p kanata --bin kanata --no-default-features
--features layer_control_list,layer_control_dir[,layer_report] -- --help`.
Both exited zero. `--layer-report` appeared exactly when compiled in;
`--layer-control-list` and `--layer-control-dir` appeared in neither build.
Clap exits before config/device construction. These probes do not validate a
running file authority; they prove the executable boundary and avoid false
advertising. Offline builds touched only local build artifacts.

# Next coherent slice and activation boundary

Parent should review the parser/authority APIs and the explicit additional
filename bound, missing-retain pending cancellation and ordered-handoff
assumptions. If accepted, commission **F2 only**: bounded off-thread reads,
typed leaf classification, stabilization of complete observed collections,
latest-valid plus health handoff, and the no-loss wake protocol. Test parked
reads, malformed-after-valid publication, same-byte recovery, epoch updates and
all queue-full/drain/pre-block races before I1 attaches the real engine.

Keep one engine authority; the worker has no applied/inventory-acceptance vote.
I1 later owns zero/one CLI sources, `--check` side effects, path collisions,
processing-boundary application and reload/output preflight. Optional R1,
gesture gating, recreation and transactional publication remain separate work
from the [selected landing](landing0.gpt6a.md).

**No activation:** no installed binary, managed source, archive checkout, live
keymap, service, device, parent index/review or other author's document changed.
Only isolated source, local build artifacts and this new evidence were written.
No agents, tickets, fetch, reset, squash, push or service/device operations.
