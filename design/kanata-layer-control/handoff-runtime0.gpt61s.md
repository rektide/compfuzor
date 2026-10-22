---
type: Handoff
title: Kanata I1 — preserved partial runtime integration, stopped for rollover
description: Exact source checkpoints, implemented startup/runtime scaffolding, critical missing reload transaction, actual verification and a bounded takeover sequence for a fresh Sol XHigh session.
resource: /design/kanata-layer-control/handoff-runtime0.gpt61s.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#xhigh', at: 2026-10-22}
sources:
  - resource: opencode://ses_e9a6bc622ffefEak4p3ZzhGMEl
    title: Sol XHigh preserves the startup stage and partial runtime wiring, then stops implementation at explicit human rollover direction and writes this takeover assessment
  - resource: opencode://ses_e9af7a661ffeaagXzuUaJeP4IM
    title: Parent commissions I1 after accepting F2, then relays urgent human direction replacing completion with a preserved rollover checkpoint
  - resource: /design/kanata-layer-control/review0.gpt61s.md
    title: Parent architectural boundaries and staged source acceptance
  - resource: /design/kanata-layer-control/engine-dispatch0.gpt6a.md
    title: Separate external ownership, PhysicalFirst and frame-level ActivationOrder
  - resource: /design/kanata-layer-control/file-authority0.gpt6a.md
    title: Source formats, missing policies, path separation, observer/processing ownership and reload preflight
  - resource: /design/kanata-layer-control/landing0.gpt6a.md
    title: I1 integration and later R1/gesture/recreation boundaries
  - resource: /design/kanata-layer-control/implementation-engine0.gpt61s.md
    title: Preserved verified E1/E2 engine contracts and costs
  - resource: /design/kanata-layer-control/implementation-authority0.gpt61s.md
    title: Accepted F1 acknowledgement and epoch contracts
  - resource: /design/kanata-layer-control/implementation-observer0.gpt61s.md
    title: Accepted F2 bounded observation and ordered handoff proof, with I1 placement obligations
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/config.rs
    title: New typed CLI settings and source-I/O-free main-config preflight
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/config/paths.rs
    title: New startup-only lexical/alias/hardlink separation validation
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/runtime.rs
    title: Preserved WIP runtime attachment, whole-batch apply/ack and processing lifetime ownership
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/mod.rs
    title: Constructor preflight, current processing drain sites and still-unmodified control-unaware reload
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/observer.rs
    title: Added join-free Endpoint; existing fallible Worker registry update is not yet integrated transactionally
  - resource: file:///home/rektide/src/kanata-layer-report/src/main.rs
    title: CLI check branch, validated options and input-caller processing lifetime guard
  - resource: file:///home/rektide/src/kanata-layer-report/src/main_lib/args.rs
    title: New feature-gated source/policy options and targeted CLI tests
---

# STOPPED — do not mistake this for completed I1

The human explicitly replaced the mandate to finish I1 with a rollover mandate.
**Implementation is stopped.** Source is preserved below, including an honest
WIP commit. No successor should edit until the parent has reviewed this return.

**Critical:** control-aware reload is absent. Do not adopt/run an ordinary
production remapper from this checkpoint. CLI source flags are now visible in
the source build, but I1 is incomplete and unaccepted. Only approved test lanes
and production CLI `--help` / `--check` / early invalid-argument probes are safe
verification routes; never start against host input devices.

**Context rule for successors:** report/begin handoff around **220k**, target
**250k**, and hand off **no later than 320k**, even mid-feature. A large nominal
context capacity is not permission to keep implementing past this boundary.

# Exact preserved state

Native checkout: `/home/rektide/src/kanata-layer-report`, isolated jj-colocated
repository. Git HEAD after preservation:

| Stage since F2 | jj change | Exact commit |
|---|---|---|
| I1-A startup/config validation | `sumyvvvu` | `8d11100bcfb6ebfbd0200bd8e3f932a5d7495ecb` |
| **WIP** partial I1-B runtime/lifecycle | `owtzoypo` | `2baaf792031c2e33af950085b3c4d66c46160657` |

The new jj working copy is `lkrpovkv / 4fefaac6` and was reported empty by the
checkpoint commit. No owned source work was intentionally left uncommitted.
No reset/edit/squash/fetch/push occurred. Parent work was not discarded.

Base chain is preserved: accepted F2b `35ce3c47572e` follows F2a `a0690002f8c1`;
the parent's native ticket note `149a9e41425594db2b9bcbd140d3e5a1558585bf`
is between F2b and I1-A. Earlier F1 and reporter/import-fix stages remain intact.
`.beads/`, `.gitignore` and their unrelated commits were not touched here.

I1-A owned paths (inspect its diff, not an inherited claim of completion):

```text
Cargo.toml
src/lib.rs
src/main.rs
src/main_lib/args.rs
src/main_lib/win_gui.rs
src/kanata/mod.rs
src/kanata/layer_control/mod.rs
src/kanata/layer_control/config.rs
src/kanata/layer_control/config/paths.rs
src/kanata/layer_control/config/paths/tests.rs
src/tests.rs
src/tests/passthru_macos_tests.rs
src/tests/sim_tests/mod.rs
src/tests/sim_tests/layer_control_sim_tests.rs
simulated_input/src/sim.rs
simulated_passthru/src/lib_passthru.rs
```

WIP owned paths, all six committed explicitly:

```text
src/kanata/layer_control/mod.rs
src/kanata/layer_control/observer.rs
src/kanata/layer_control/runtime.rs
src/kanata/mod.rs
src/main.rs
src/main_lib/win_gui.rs
```

# What exists and what does not

| Concern | Actual state at WIP HEAD |
|---|---|
| CLI/validated args | Implemented source flags, finite policy enums, zero/one source grouping, policy-requires-source, stdin rejection, independent report options. Targeted both-adapter CLI tests passed. Full new matrix not run. |
| Startup compatibility | `Settings::prepare` checks native registry and layer-stack transparency even with empty external state, before KbdOut construction in file constructor. Two simulated production-file constructor tests pass. |
| Path separation | Lexical validation plus real-startup canonical-prefix/symlink/hardlink checks implemented. Three path tests passed. `--check` uses only lexical/config preparation by code placement; actual I1 CLI no-I/O probes not yet run. |
| Worker attachment | Production main/GUI now call the source-aware starter after creating the real input channel. Runtime attachment code compiles; no I1 end-to-end worker/engine test has run. |
| Worker ownership/stop | Join-free Endpoint in Kanata; actual Worker in processing-thread Session. Input caller holds cancelling ProcessingHandle. Intended normal/error/panic teardown is implemented but not integration-proven. |
| Processing boundaries | Drain calls inserted at loop boundary, pre-block, before received batches/ticks, active empty-tick path and initialization drain. Test-only phase hooks exist. Placement/race regressions are still absent. |
| Whole-batch apply/ack | Implemented `drain_layer_control`: feed whole Batch, resolve current registry, preflight successful authority ack on a clone, set engine vector, commit ack once and invoke current-layer hook. Behavior not yet integration-tested. |
| Idle head/TCP/old report | Calls existing `check_handle_layer_change` immediately after apply. Intended to work without physical input, but no new idle reporting/TCP test exists. No R1 diagnostics added. |
| Policies | Startup sets selected PhysicalFirst/ActivationOrder; missing policy reaches Authority. Actual runtime ordering/retain/deactivate/recovery/no-refresh tests still TODO. |
| **Reload** | **NOT implemented.** Native `do_live_reload` still swaps layouts without control preflight, authority rebind or observer epoch update. No temporary control-reload rejection guard was added either. |
| Usage/evidence | No native `docs/config.adoc` update and no final `implementation-runtime0` evidence. This handoff is the honest current account. |

# Architecture to retain, then verify

## Startup/config

`src/main_lib/args.rs` (`Args::layer_control_settings`, around line 209) builds
`layer_control::config::Settings { source, precedence, missing }`.
The policy fields are optional clap values so implicit defaults do not trigger
requires-source errors. `Source` itself has independently gated variants.
The implicit `layer_control_source` arg group rejects dual sources in the
both-feature test. Unsupported adapter flags are cfg-disabled, not ignored.

`ValidatedArgs` now derives Default and has a gated `layer_control` option.
Other known struct literals use `..Default::default()` to avoid new optional
fields breaking simulator/passthrough consumers. Windows GUI also passes report
and source settings instead of silently dropping them. Windows code was not
cross-compiled. Cargo adds only the existing winapi `fileapi` feature for the
Windows identity helper, not a new package/version.

`config.rs` lines 51/67/77 separate lexical validation, pure parsed-config
preparation and real-startup alias validation. `config::Prepared` carries one
Authority plus owning immutable registry and settings. `Kanata::new` prepares
this **before output construction/report startup** and converts it into Runtime.
`new_from_str` stays source-unconfigured; an explicit pure configure method was
added for embedders/tests. CLI source+stdin is rejected before stdin/device work.

`config/paths.rs` resolves existing prefixes, including dangling symlink targets,
without creating anything. Linux hardlinks use dev/inode; recognized directory
records are scanned with a 256-record cap to certify report separation. No
report means no source alias scan. With reporting, inability to certify path
separation fails closed; this is distinct from advisory source-content errors.
Trust assumes cooperating writers do not retarget paths after startup.

## Runtime/lifetime

`runtime.rs` is the new central file:

- `Runtime` line 25: settings, registry, Authority, optional Endpoint/mailbox,
  failed-token/logging state and test-only loop hook. **No joining Worker.**
- `Session` line 88: actual Worker owner on the processing thread, cancellation,
  completion state. `Completion` is arranged to signal after Session drops.
- `ProcessingHandle` line 136: owned by the input-loop caller. Drop sets an
  atomic cancel flag, requests observer stop and try-sends reserved WakeUp.
- `configure_layer_control` line 183: pure attachment for test/embed paths.
- `drain_layer_control` line 212: whole-batch ingestion and one final apply/ack.
- `start_processing_loop_controlled` / `_with_options` lines 254/270: snapshot
  startup data under the engine lock, spawn outside it, attach lightweight
  Endpoint, move Worker into Session, return input lifetime guard.

`observer.rs` line 194 adds a cloneable **Endpoint** holding only control/mailbox
Arcs, with stop/status/poll access. Existing Worker APIs remain. `spawn_with`
was widened to crate visibility for intended controlled integration tests.

Native `start_processing_loop` delegates to private `spawn_processing_loop`
(`kanata/mod.rs` line 2616). The old entry point asserts no configured source;
source-enabled callers must use the controlled starter, not silently omit the
sender/lifetime attachment. Default-feature-off keeps the legacy entry path.
With source features but no selected source, no observer is spawned.

The native closure declares completion, then makes Session a local, then enters
the existing inner lock scopes. Intended unwind order: inner engine guards →
Session/Worker bounded shutdown → completion signal. This must be demonstrated,
not assumed from compilation. The input-main lifetime guard is retained around
event_loop so early return/error can cancel even when observer/TCP/gamepad sender
clones keep rx alive. Process-killing signals/_exit still bypass Rust cleanup,
as upstream already does; do not claim graceful teardown for hard process exit.

Current drain sites in `kanata/mod.rs`: approximately 2663, 2704, 2729, 2761,
2865 and 2930. They cover initialization, main boundary, immediately pre-recv,
received idle/active batch and active no-input tick. Cancel checks were added
before receive and after collected receive. Test-only `Phase::{Boundary,
BeforeReceive,ReceivedBatch}` hooks run outside engine lock for deterministic
placement tests; **none of those tests has been written yet**.

Apply preflights an acknowledged Authority clone before calling the E1 setter,
preventing counter/token errors after engine mutation. On setter/resolve failure
it records failure ack/log and remembers the token rather than retrying every
tick. Test same-token recovery semantics deliberately; it currently waits for a
new desired token/epoch after failure. Existing current/base report/TCP hooks run
immediately after success; lower-only stack and health changes remain invisible
to the old report schema, as intended before R1.

## Alternatives considered, not additional authorization

- Worker inside Kanata was rejected: a destructor could join while its mutex is
  held. Endpoint + externally owned Session is the chosen separation.
- Receiver-disconnection-only teardown was rejected: Worker owns a sender clone
  and an idle mailbox deliberately sends no keepalive. Explicit input guard is
  required. Tests must keep other senders alive to prove it.
- Per-item apply was rejected: valid then Missing/retain in one batch must not
  acknowledge the unpublished valid selection before processing Missing.
- Poll/stat under input mutex was rejected; F2 owns all observer I/O. Startup
  alias metadata checks are separate and occur before workers/devices.
- Plain `Worker::update_registry` **after** layout swap is not an acceptable
  reload implementation: it can fail if stopped. A reserved/infallible commit
  seam is needed; it has not been implemented.

# Known critical risks / strongest uncertainties

1. **Control-unaware reload is a known correctness hole, not just untested.**
   `do_live_reload` at `kanata/mod.rs:852` still calls update_kbd_out then swaps
   cfg.layout. That erases external selection and resets precedence while
   Runtime Authority/registry and Worker remain old-epoch. Same source bytes can
   stay deduped, and changed input could resolve old indexes against reordered
   new definitions. Retained on/off/pending-name checks and v1 downgrade refusal
   are startup-only today. Do not run/adopt this WIP with reload.
2. Worker is now owned outside the engine but only Worker has the existing
   fallible update_registry method. Endpoint needs a contained prepare/commit
   reservation or equivalent protocol. Reserve against worker stop/exit and
   epoch changes **before output mutation**; do not check-then-release-then-swap.
   Existing lock order is control → mailbox; preserve it, with no source I/O or
   join while reserved. Old parked read outcomes already have F2 epoch guards.
3. Native reload already has fallible follow-ups after swapping: gamepad edge
   delivery and Linux set_repeat_rate/xset. `update_kbd_out` itself is currently
   effectively memory-only/infallible on Linux but returns Result. A narrow
   control preflight/commit can be contained; full rollback of native external
   side effects is not implemented. Surface a committed-with-follow-up-warning
   result honestly, or stop for parent decision if stronger atomicity is needed.
4. Lifecycle/drain implementation compiles but **has no new integration proof**.
   Audit Session drop ordering, early initialization returns, error/panic paths,
   caller guard drop, pre-block race, active path, source read parking and the
   live-sender self-keepalive case. Verify no Worker drop/join under engine lock.
5. `configure_layer_control` is a pure embed/test helper and does not perform
   real alias preflight itself. Production file constructor does. Embedders with
   reporting need outside-lock path validation; clarify/enforce this contract.
6. Path helpers have focused Linux tests, not comprehensive/platform proof.
   Windows GetFileInformationByHandle branch and GUI changes are uncompiled here;
   case-insensitive missing-path aliases/Windows path semantics need scrutiny.
   Lexical .. collapse is conservative and can reject a safe symlink-dependent
   pair. Runtime unreadable-prefix/oversized-directory fail-closed behavior with
   reporting should be explicitly documented. Do not claim hostile-path safety.
7. Public source flags are visible now but the whole feature is not yet complete.
   New actual CLI --check/FIFO/no-output probes and full report-off/on executable
   matrix remain required; do not inherit F2's old successful matrix as I1 proof.

# Verification actually performed — not a green integration claim

All jobs below finished in foreground. **No owned cargo/test/background job is
running or needs termination.** No ordinary production remapper was started.

- Startup CLI tests:
  `cargo nextest run --offline -p kanata --no-default-features --features
  layer_control_list,layer_control_dir --bin kanata -E 'test(layer_control)'
  --status-level fail --final-status-level fail` → **4 passed**, 8 skipped.
- Startup/path/constructor tests, then the same command after WIP runtime edits:
  `TMPDIR=/tmp/opencode cargo nextest run --offline -p kanata
  --no-default-features --features layer_control_list,layer_control_dir,simulated_output
  --lib -E 'test(layer_control)' --status-level fail --final-status-level fail`
  → **59 passed**, 277 skipped, both runs. This is 54 pre-existing F2 domain tests
  plus 3 path tests and 2 simulated file-constructor tests. It typechecks WIP
  runtime/phase-hook code but **does not exercise its new loop/apply behavior**.
- Before WIP runtime additions:
  `cargo clippy --offline -p kanata --all-targets --no-default-features --features
  layer_control_list,layer_control_dir,layer_report,simulated_output` → pass,
  existing upstream warnings. Not rerun on WIP runtime code.
- Formatting was run on changed files; **no final WIP formatting/check sweep**
  or new clippy was started after rollover direction.

No compiler error or failing test assertion was observed in these I1 commands.
An interim unused layer_control-field warning was eliminated by the read-only
authority accessor; no failure was waived. Existing unused-mut/manifest and
nextest build-output warnings remain. `src/tests.rs`'s old State size expectation
was adjusted to E2's optional third machine word rather than masking a failure;
the full library suite containing it has not been run.

**NOT RUN:** current eight-variant CLI/build matrix; actual I1 help/check/no-I/O
probes; new runtime/policy/idle/TCP/report/lifecycle integration tests; reload
tests; required full simulated-engine regression; cross-platform builds.
The new controlled-starter call sites in main/GUI have not been compiled as
production binaries since the WIP edits; the successful --lib build is not
evidence for those binary call sites.
Previous engine/F1/F2 pass counts belong to their cited checkpoints only.

Scratch was only uniquely owned test directories under `/tmp/opencode` via
TMPDIR, cleaned by guards. No persistent scratch script/proof artifact is needed;
test cases are in source. Earlier F2 test proofs remain in their committed files.

# Smallest safe takeover sequence

1. Read this handoff and actual WIP diff, then coordinate with parent. First
   preserve safety around the known reload hole (a temporary explicit rejection
   for configured source is a plausible minimal containment), or implement the
   contained transaction first if parent chooses. Do not silently run existing
   control-unaware reload.
2. Finish one coherent runtime/lifecycle verification slice. Current runtime
   factory always spawns Worker itself; the last intended **unimplemented**
   refactor was to extract a common attachment/session factory accepting an
   already-created Worker for private controlled-reader tests. Keep ownership
   outside lock. Do not add a broad platform/daemon framework.
3. Add actual engine tests: list/dir apply and output, both precedence policies,
   equal-vector no refresh, explicit clear, retain/deactivate/error/recovery,
   valid→Missing whole-batch freeze, failed apply retention, idle current-layer
   notification/report hook. Use simulated_output only.
4. Use the phase hooks/manual observer clock/fake bounded channel to test real
   processing-loop full/pre-block and active/idle placement. Park a test reader;
   prove input mutex access and teardown remain available. Cancel/drop input
   lifetime with other sender clones alive; test processing panic/error cleanup.
5. Implement reload as its own clean stage: new registry + Authority plan +
   candidate-layout policy/applied segment BEFORE native output mutation; check
   plan version, reserve live observer epoch transition, then an infallible
   coherent authority/layout/observer commit. Restore ACTUAL applied (which may
   be empty after deactivate), not accepted historical desired. No join on reload.
   Test reordered indexes; retained off/on/pending unknown names; v1; stopped
   worker; pending rebind; cleared applied; old parked read; output-update failure
   if a contained seam is added. Stop for parent review if this needs a broader
   native side-effect rollback redesign.
6. Only after proofs: current eight-variant executable/CLI matrix, no-I/O
   --check/FIFO/collision/stdin probes, relevant full simulation regression and
   clippy. Update native usage/docs for functioning flags and write final
   `implementation-runtime0.gpt61s.md` with real results; return before R1.

Each successor must checkpoint owned work before review-driven changes and obey
the 220k/250k/320k rollover rule above, even if this list is unfinished.

# Fixed user direction / boundaries

Native held layers (including oneshots/virtual holds) are PhysicalFirst by
default; selectable ActivationOrder is one external-frame activation, not
per-member history. Missing defaults Retain, with Deactivate exposing lower
native/base state. Exactly zero or one list/directory source; adapters are
nondefault and reporting is independently optional. No automatic recreation.
External overlays pin outputs and can mask gesture-driven base resets.

No R1 schema/diagnostic expansion, runtime gesture gating, recreation,
transactional directory publication, live adoption, service/device operation,
installed binary or managed/archive source change is authorized here. Existing
private BlueTurn status already works; live keymaps are unchanged. Native
`kanata-layer-system` and queued `kanata-layer-system-ticket-surface` are the
only two ticket anchors; parent owns their modeling pass. No new tickets.

Prior evidence to load selectively: [engine](implementation-engine0.gpt61s.md),
[authority](implementation-authority0.gpt61s.md),
[observer](implementation-observer0.gpt61s.md). The
[parent review](review0.gpt61s.md), [dispatch design](engine-dispatch0.gpt6a.md),
[file authority](file-authority0.gpt6a.md) and [landing](landing0.gpt6a.md) own the
contracts; this handoff records partial implementation, not acceptance.
