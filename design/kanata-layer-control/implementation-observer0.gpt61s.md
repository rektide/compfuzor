---
type: Implementation
title: Kanata layer control — observer and handoff checkpoint F2
description: Bounded read-only source sampling, byte-and-inventory stabilization, epoch-aware off-thread observation, ordered bounded handoff and loss-safe nonblocking wakes, without CLI or Kanata runtime integration.
resource: /design/kanata-layer-control/implementation-observer0.gpt61s.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#xhigh', at: 2026-10-22}
sources:
  - resource: opencode://ses_e9a6bc622ffefEak4p3ZzhGMEl
    title: Parent accepts F1 and commissions F2 only; Sol XHigh implements sequential reader and observer/handoff stages, controlled race tests and this source-only return before I1
  - resource: /design/kanata-layer-control/review0.gpt61s.md
    title: Parent architectural boundaries, retained selection, native ownership and integration proof gates
  - resource: /design/kanata-layer-control/file-authority0.gpt6a.md
    title: Source bounds, stable observed collections, off-thread observation, separate valid/health slots and wake obligations
  - resource: /design/kanata-layer-control/landing0.gpt6a.md
    title: F2 scope and distinct later I1 runtime/reload integration
  - resource: /design/kanata-layer-control/implementation-authority0.gpt61s.md
    title: Accepted F1 contracts, acknowledged inventory, epoch preflight and valid-before-later-health requirement
  - resource: /design/kanata-layer-control/implementation-engine0.gpt61s.md
    title: Preserved coordinate-free engine APIs and source-only activation boundary
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/reader.rs
    title: Bounded leaf reads, complete inventory checks, source enum and two-observation stabilizer
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/reader/tests.rs
    title: Limit-plus-one, inode/write/loss races, namespace, special-file, inventory and hybrid-collection evidence
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/selection.rs
    title: Borrowed-or-owned immutable registry snapshot for crossing the thread boundary
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/mailbox.rs
    title: Fixed latest-valid/latest-health slots, atomic ordered batches and actual KeyEvent try-send adapter
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/mailbox/tests.rs
    title: Whole-batch authority semantics, full-channel final delivery, epoch and pre-block/drain interleavings
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/observer.rs
    title: Worker lifecycle, transition dedupe, revisions, registry replacement, retry-before-read and bounded shutdown
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_control/observer/tests.rs
    title: Controlled worker reads/clocks, parked-read independence, epoch overlap, recovery, disconnect, stop and exhaustion tests
  - resource: file:///home/rektide/src/kanata-layer-report/src/kanata/layer_report.rs
    title: Inspected independent reporting-worker shutdown precedent; left unchanged
  - resource: file:///home/rektide/src/kanata-layer-report/src/tcp_server.rs
    title: Existing KEY_RESERVED/WakeUp vocabulary at lines 436–442; blocking send was not copied
---

# Returned boundary

**F2 is implemented, committed and checked. Stop before I1.** The parent accepted
F1's 255-byte filename bound, acknowledged-state retention and ordered batch
contract in this session before commissioning these observer stages. Neither
that acceptance nor this source checkpoint adopts a running file authority.

This extends the [pure F1 checkpoint](implementation-authority0.gpt61s.md)
with observation and handoff, while retaining its acknowledgement boundary.
The [file-authority design](file-authority0.gpt6a.md) grounds the observed-
collection and missing-source contracts; the [landing plan](landing0.gpt6a.md)
keeps actual engine/CLI/reload wiring in the next, separately reviewed stage.

Source checkout: `/home/rektide/src/kanata-layer-report`.

| Stage | jj change | Exact commit |
|---|---|---|
| F2a bounded read/stability helpers | `uusvzxuo` | `a0690002f8c1d4b6f4956dc09f3acc0e1912a672` |
| F2b worker, epoch-aware handoff and wake protocol | `kvloswyt` | `35ce3c47572e26d03f6b790111722285ef47c6d5` |

F2a owns `layer_control/reader.rs`, `reader/tests.rs`, shared test scratch
support, module declarations and the small registry ownership extension in
`selection.rs`. F2b owns `mailbox.rs`, `mailbox/tests.rs`, `observer.rs`,
`observer/tests.rs` and their declarations. Tests landed with each capability.
No manifest, dependencies, engine dispatch, Authority reducer, CLI, processing
loop, reload hook or reporter implementation changed.

F1 at `7549afc00b16`, its format predecessor `e5eee26fcc06`, scoped import fix
`53442feaf1cf`, E1/E2 and reporter stages remain preserved. During this work two
unrelated commits appeared between F1 and F2a: `46c29184360c` initializes beads
and `c87898913c08` queues ticket modeling, touching only `.beads/` and
`.gitignore`. This implementer did not run ticket commands or author those
changes; they were inspected and preserved, not reverted or folded into F2.

# API and ownership

All new runtime helpers are gated by either existing adapter feature,
`layer_control_list` or `layer_control_dir`; neither enters defaults.
`reader::Source::{List, Directory}` has independently gated variants and carries
one trusted read-only path. There is one source per explicitly constructed
worker, not two racing controllers.

Main interfaces at F2b:

- `SnapshotReader` / `FsReader`: synchronous bounded sampling helpers, intended
  only for the observer thread. A narrow reader seam supports controlled tests.
- `Snapshot`: sealed construction, complete bounded bytes/inventory, with
  `parse(registry)` through the existing strict F1 adapters.
- `Stabilizer::observe`: turns successive complete samples into stable data or
  typed Missing/Invalid/Unreadable/Unstable outcomes.
- `LayerRegistry::into_owned`: preserves the native name/index map in an owning
  immutable snapshot, shared as `Arc<LayerRegistry<'static>>`. The internal map
  now accepts borrowed or owned Cow keys; existing F1 APIs and name rules remain.
- `Worker::spawn(source, registry, existing_input_sender, options)`: returns an
  explicit handle; source filesystem work starts on its dedicated thread,
  never synchronously in this constructor.
- `Worker::mailbox`, `update_registry`, `request_poll`, `request_stop`,
  `exit_status` and `shutdown`: bounded shared-state/lifecycle interfaces.
- `Mailbox::drain() -> Batch` and `Batch::observe_into(&mut Authority)`: the
  consumer handoff. The batch offers whole ingestion, not an iterator inviting
  an engine apply between its two observations.

**The worker has no Kanata, engine or Authority reference.** It owns sampling,
parsing, stabilization, semantic dedupe and poll waiting. It does not know the
missing policy, track acknowledged inventory, apply layers or acknowledge
success. A parse-valid surviving directory collection can still become
MissingRecords when the sole consumer Authority compares its acknowledged IDs.

# Bounded reads and complete observations

For a list or recognized record, the reader checks a regular non-symlink leaf,
opens it, checks the opened file's identity/metadata, reads **at most limit+1
bytes**, then compares opened-file and current-path metadata again. The read
loop uses a fixed-size chunk and a constant bounded buffer, never `fs::read`,
unbounded `read_to_end` or a metadata-sized allocation. Oversized metadata can
reject before opening; a growing file is still bounded while read.

Unix stamps include device/inode and ctime alongside length and optional
modified/created times. On Linux/Android, existing nix libc constants supply
`O_NOFOLLOW | O_NONBLOCK`; macOS uses its existing libc dependency. This refuses
accidental leaf symlink/FIFO substitution rather than opening a FIFO and
blocking forever. Other platforms retain regular-leaf checks with the weaker
trusted-cooperating-path race limit. Only Linux was compiled/tested here.

A directory sample:

1. Checks that the selected root is a directory, not a symlink/special leaf.
2. Streams its recognized namespace into a bounded sorted ID/metadata inventory.
   Other names are ignored without decoding contents or opening their targets.
3. Rejects nonregular recognized entries, filename/count/record-byte overflow
   before reading a prefix of the collection.
4. Reads every recorded regular file against its expected stamp, enforcing
   per-file and aggregate byte caps.
5. Rescans the complete recognized inventory and metadata and checks root
   identity before returning the whole snapshot.

No recursive walk, mkdir, source write, repair, recreation or pruning occurs.
Root directory mtime alone is not an invalidation condition—unrecognized editor
temporary churn must not define the selection. Recognized inventory and file
stamps are checked separately.

Stable initial absence is Missing; an entry/path disappearing or changing after
sampling began is Unstable, not a surviving prefix. Read/permission errors are
Unreadable. Nonregular/oversized source shape and stable malformed/unknown
content are Invalid. All failures remain advisory observations, never native
key releases or implicit deletion commands.

The same F1 caps remain: 16 enabled names, 256 recognized records, 4 KiB per
record, 64 KiB list, 1 MiB aggregate record bytes, 1 KiB decoded names,
255-byte recognized leaf IDs and 256-byte stored reasons. The raw snapshots,
metadata maps, parser results and mailbox slots are bounded independently.

## Stability is not a transaction

**Both list and directory require two consecutive equal complete observations**
of exact bytes and recognized inventory. It is not an mtime/length fingerprint.
Absence also requires two equal Missing samples: the first gap is Unstable.
Unreadable/invalid-shape/mid-read failures break the chain. Stable malformed JSON
then becomes Invalid through F1 parsing.

An atomic editor rename during a read discards the opened old endpoint as
Unstable if the path stamp changed; later complete samples converge on the new
inode. In-place partial writes and midscan losses retry rather than publish a
partial prefix. Equality has no minimum elapsed-time claim: production polls
normally separate observations, while an internal explicit poll can request
another immediately.

This remains a **stable observed collection**, not a coordinated writer
transaction. Tests deliberately accept a stable A-new/B-old hybrid after
separate record edits. Hostile writers/path hierarchies are not supported by
std metadata plus path-based traversal; no dirfd-relative/openat transaction or
malicious-directory safety is claimed. Remote filesystem stalls/caching and
valid intermediate content also prevent a hard freshness/latency guarantee.

# Ordered mailbox and wake proof

The mailbox has exactly two payload slots: **latest unconsumed valid Candidate**
and **latest health observation**. A later invalid/unreadable/unstable/missing
outcome replaces health but does not erase the valid slot. A newer valid
candidate coalesces the previous one. Slot mutation is a short mutex operation;
retired payload destruction and every wake callback occur outside that lock.
No filesystem or registry mutex is acquired by `drain`.

A drain atomically takes both slots. It returns valid first and later health
second, suppressing the duplicate when both identify the same valid observation.
Whole-batch `observe_into` checks epoch and feeds a bounded Authority clone
before committing it, so an error cannot leave a partially ingested batch.
This is memory/CPU work, not I/O; no latency benchmark was performed.

The important counterexample is tested with real pure Authority state:
acknowledged Alt → unpublished Other → Missing/retain in one drain. Whole-batch
ingestion cancels Other and retains acknowledged Alt. Applying/acknowledging
after only the first item would incorrectly change the retention baseline.
**I1 must ingest the whole batch, then resolve/apply/ack its final pending target
once under the appropriate exclusive engine boundary.**

`key_event_waker` uses the real existing
`KeyEvent(KEY_RESERVED, WakeUp)` vocabulary and `SyncSender::try_send`.
It does not widen the input enum or copy TCP's blocking send-under-lock pattern.

There is no shared wake-pending flag for the consumer to clear incorrectly.
Each new publication attempts a wake after unlocking. A worker-local Full retry
obligation means the worker waits/retries **before any further potentially
blocking filesystem read** until a wake is sent, the consumer drains the slots,
or the channel reports disconnection. Retrying does not revise or drop payloads.
This avoids stranding the final update behind a subsequently parked read and
does not depend on another physical input event. Duplicate wakes remain safe.

The liveness argument is conditional on these **unimplemented I1 placements**:

- Drain at every processing-loop boundary, including ordinary input/active
  paths, not only when a WakeUp event is received.
- Drain immediately before a blocking receive and before handling/ticking a
  newly received collected batch.
- A publication racing the atomic take is either in that batch or has its own
  sent/retried wake for the next drain; event-sort position is not a barrier.
- Do not apply the valid slot before its later health observation has reached
  Authority. Do not hold an input/engine mutex over filesystem work or shutdown.

Tests cover a full actual event channel, final delivery after an already-queued
ordinary event with no later physical input, publication after the pre-block
check, publication while the previous drained batch is being processed,
callback lock independence and Full retry before a new scripted read.

# Epochs, dedupe and lifecycle

Registry replacement needs a newer unique epoch. The control owner advances
mailbox epoch and installs the immutable registry atomically relative to the
worker's next snapshot acquisition, with no filesystem operation. This remains
available while an old read is parked. An old result is discarded after return;
mailbox publication checks the epoch again to close the later race. Already
taken old batches also refuse ingestion into a new-epoch Authority.

The observer resets stabilization and semantic dedupe on epoch change and
reparses the full source—including off names—even when bytes match the previous
epoch. Revision IDs restart above zero only in that new epoch. Within an epoch
they advance for published semantic/health transitions, not every poll.

Normalized candidate equality prevents format-only selection reactivation.
Health transitions still publish, identical errors do not publish/log every
poll, and same-byte recovery is reconsidered after actual deactivation. Worker
code leaves ordinary source-error logging to the later consumer; it supplies
transition-deduplicated observations. Counter exhaustion stops with an explicit
`WorkerExit::RevisionExhausted` rather than wrapping/reusing IDs. A fatal old-epoch
outcome cannot terminate a registry replacement that already won the control
lock; this race has its own guard/test.

Default poll interval is **50 ms**, internally configurable. `None` supplies a
manual test clock; explicit poll requests are latched across publication/wait
races. Zero interval is rejected. Stop and registry updates interrupt either
timed or indefinite poll waits. Controlled test readers and bounded channels
replace sleep-based scheduling; real-time timeouts are watchdogs, not ordering
primitives.

Default stop grace is **200 ms**, internally configurable. Shutdown latches stop,
closes publication and wakes waits, then waits only for that grace. A parked OS
read can outlive it: the handle detaches with a bounded warning and a late result
cannot publish. Even after a completion signal, join is attempted only if the
thread is finished, avoiding an unbounded tail join. `Stopped`, `Detached` and
`Panicked` shutdown outcomes and terminal worker status remain inspectable.
I1 must move shutdown outside the engine/input lock; no hard OS scheduling or
logger-latency guarantee is implied by the join grace.

**Disconnect qualification:** a nonblocking delivery attempt returning
Disconnected terminates the worker, including a Full retry. An idle observer
with a consumed mailbox does not manufacture keepalive key events solely to
probe a standard channel's connectivity. The receiver owner must explicitly
stop/drop the observer when the processing loop exits; a parked read still
requires bounded detach. This teardown placement remains an I1 obligation.

# Verification and remaining scope

All commands used local offline dependencies. Filesystem tests ran with
`TMPDIR=/tmp/opencode`, using uniquely owned scratch roots and cleanup. Synthetic
FIFO/symlink tests never open physical input devices. Source filesystem code
performs only reads/stat/scans; test fixtures perform their own writes.

Focused `cargo nextest run --offline -p kanata --lib -E 'test(layer_control)'`:

| Features | Report off | Report on |
|---|---:|---:|
| List only, no defaults | 39 passed | 39 passed |
| Directory only, no defaults | 49 passed | 49 passed |
| Both adapters, no defaults | 54 passed | 54 passed |

Core-only F1 tests still pass (13); default features plus both adapters pass
all 54 domain tests. The 54 include 25 earlier format/authority tests and 29
new reader/mailbox/observer tests. Coverage includes limit-plus-one consumption,
exact maximum collection, refusal before prefix reads, namespace/nonregular
leaves, opened-inode rename/growth/loss, complete inventory and hybrid behavior,
same-byte recovery, formatting equality, latest-valid retention, full channel,
ordered Missing/retain, parked-read availability with a real pending valid
batch, registry overlap/revalidation, old outcome/epoch guards, revision
exhaustion, timed/manual wait stop and bounded parked-read shutdown.

For **neither/list/directory/both × report off/on** (8 no-default variants):
all-target clippy and binary-target `layer_report` CLI tests pass. Each report-off
binary variant runs 2 CLI tests; each report-on variant runs 5. Default features
plus both also pass all-target clippy. Explicit rustfmt checks pass. Existing
upstream manifest/unused-mut warnings and nextest build-output warnings remain;
no new-code diagnostic remains. An initial test-hook type-complexity warning
was corrected before F2a. No new failing assertion was waived.

Actual production binaries with both adapters were built and executed **only
with `--help`**, with reporting off/on. Both exit zero; `--layer-report` appears
exactly when enabled, while neither control source flag appears. There are no
production `Worker::spawn` call sites yet, so `--check` cannot create this
observer. No baseline full simulation suite was rerun: no production engine
dispatch changed.

**Next decision:** review F2's sampling guarantees, handoff proof, backpressure
freshness tradeoff and teardown obligations before commissioning I1. I1 owns
CLI zero/one source selection, compatibility/path/check validation, input-loop
boundary placement, current-epoch resolution, one final apply/ack, observer
teardown and transactional reload preflight/insertion. R1 report expansion,
runtime gesture gating, recreation and transactional directory publication
remain separate from this checkpoint.

**No activation:** no service, installed binary, managed/archive source,
hardware device, live keymap, parent index/review or other author's document was
changed by this implementation. Only isolated source, local build/test artifacts
and this new evidence were authored. No agents, ticket commands, fetch, reset,
squash, push, deployment or service/device operations were performed.
