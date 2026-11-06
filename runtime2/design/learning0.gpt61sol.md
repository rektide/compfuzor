---
type: ImplementationLearning
title: Runtime2 — lessons from an executable native attempt
description: Concrete architectural departures, API costs, verified breadth and remaining weaknesses of the runtime2 experiment.
resource: /runtime2/design/learning0.gpt61sol.md
status: experimental
generated: { by: "model:openai/gpt-6.1-sol#xhigh", at: 2026-11-06 }
sources:
  - resource: opencode://ses_e505c1b8bffeIbcdLOrOz2Sh5Q
    title: playful-knight — native implementation, real compile/receiver experiments and cancellation correction
  - resource: /design/runtime-direction/runtime2-commission0.gpt6a.md
    title: Broad experimental implementation commission
  - resource: /design/runtime-direction/operation-survey0.gpt61sol.md
    title: Proposed operation model tested and revised through implementation
  - resource: /design/runtime-direction/config-construction0.gpt6a.md
    title: Constructive CONFIG, explicit binding and domain-owned candidate boundaries used as implementation input
  - resource: /node_modules/effect/src/workflow/WorkflowEngine.ts
    title: Installed rc.118 engine registration, interruption and memory execution behavior
  - resource: /node_modules/effect/src/workflow/Activity.ts
    title: Installed requestless Activity API and interruption retry conversion
---

# Learning from runtime2

## What actually runs

[The guide](/runtime2/README.md) has commands. The demo builds a real C binary
from natively constructed CONFIG source/header resources, explicitly installs the
product, creates a retained package and consumes it into an offline tree. A shell
program validates paired configuration before commit, constructs a cache and
publishes isolated startup material. A separate producer delivers JSON through
four receiver-owned transactions: native rejection, retained successes and known
post-commit failure are actual code paths.

Tests exercise bytes, compilation, child cancellation, publication redeploy,
admission barriers, provider bootstrap and domain partial outcomes. This is not
live deployment, actual Zim/Mise adoption, systemd management or btrfs work.

## Departures from the proposals

1. **Pairing instead of annotation type gymnastics.** `Program<I,A,O>` pairs a real
   annotated Workflow with request/admission codecs and a native handler. No custom
   instruction interpreter fabricates execution. Annotations alone erase generic
   relationships at discovery; the typed pairing makes adaptation straightforward.
   Raw `.execute` remains lower-level and cannot invent managed context.
2. **One limited executor profile.** Finite memory execution has schema boundaries,
   real Workflow/Activity calls and append-only history, not durable replay. One
   active session leases its engine, preventing another session from stealing its
   registered handler context.
3. **A real native CONFIG implementation.** Native processors, validators, complete
   candidate-map hooks, input/output guards and commit are domain services, not an
   adapter over a controller-generated spec pathname. Same-named recipes remain
   independent. Receiver policy composes at the inner candidate boundary.
4. **Copied source is useful bootstrap, not hermetic packaging.** Delivered source,
   explicit Node and a checked shared dependency link are runnable without a global
   runtime command. Source retention and dependency retention are different facts.
   Changed/canonical/deployed policy integration is not implemented.
5. **Late frontiers remain ordinary native calls.** Build consumes CONFIG results;
   offline install consumes a package manifest. No scheduler infers these edges from
   equal paths. A plan describes its known frontier, not arbitrary future TS calls.

## API costs discovered by execution

### Graceful interruption is not active cancellation

The initial interruption test failed: the managed caller was interrupted, but its
real Node child still wrote a delayed file. Installed memory-engine `interrupt()`
marks state and asks `resume()` to proceed; an already running workflow is awaited
rather than interrupted.

The finite profile now calls `interruptUnsafe()` on the exact execution ID.
Structured managed children each install cancellation handling; the scoped Effect
process spawner releases the child. The corrected test observes one Activity
attempt, retained interruption event and no delayed write. This is not a general
safety endorsement: upstream warns about orphan children/compensation. Detached
workflows, arbitrary native compensation and durable suspension are unsupported.

### Activity input isolation is genuine work

Activity has no payload schema. `core/activity.ts` creates a typed request service
per definition, provided by the enclosing occurrence Workflow. The original
Activity is yielded, not `.execute`-wrapped again. Repeated equal requests remain
fresh. An empty interrupt retry schedule prevents another mutation attempt, but
upstream can still convert an interrupted Activity body to a defect; external
managed cancellation is retained separately.

### Schemas do not serialize behavior

CONFIG processors and validators remain trusted code, not JSON-disguised closures.
Public admission snapshots contain data; candidate handles own live behavior and
storage and cannot be resumed from a saved plan. Catalog lookup erases generic
types only at its discovery boundary. Native calls retain request/result types.

### Transaction extent stays domain-owned

CONFIG sequential publication offers ordinary-failure restoration, not crash
atomicity. Build installation publishes individual entries; package installation
can retain earlier files. Receiver delivery restores registration after precommit
rejection, but retains it and outputs after known post-commit failure. A generic
`rollback()` would conceal these important differences.

## Weaknesses worth pursuing next

- Candidate receipts, second-publication rollback, rollback failure with retained
  backups and interruption during receiver validation now have executable tests.
  The registration owns a separate slot lease and a finalizer restores its slot
  before releasing the lease on precommit interruption. A committed candidate's
  live status prevents an outer cleanup error from triggering registration rollback.
  Observation guards still do not eliminate arbitrary multi-process races.
- Shared dependency links are mutable. Effect version checking is not a full
  module-identity/capability handshake.
- CONFIG supports text resources and selected output batches. Block retirement,
  context seeding, external processor protocols and original CONFIG compatibility
  are not implemented or promised.
- Shared `Fault` has open domain/code names; richer generic domain errors would
  improve typed imported handling without a central domain-kind union.
- No global activation authority, automatic pruning or generic resume is provided.
  Those are absent deliberately, not hidden inside successful material production.

## Further implementation discoveries

- A candidate-map hook could accidentally replace bytes after initial validation.
  Commit now checks the candidate both before and after hooks. Read-only TypeScript
  types are not isolation, but this catches real accidental filesystem mutation.
- A dangling output symlink is an existing entry, not an absent output. Observations
  retain its link text even when referent bytes are absent. Newly created parent
  directories may be expected; a newly introduced parent symlink is rejected.
- JSON string escaping is not shell quoting. The shell example now quotes literal
  settings correctly, and a fresh child test retains `$HOME` and command substitution
  text literally. A CONFIG-produced cache consumes typed material bytes; an independent
  block operation preserves unmanaged startup lines, and the fresh shell demonstrates
  actual consumption without touching the caller's shell.
- Init contributors now run through the same native invocation service. Revisions
  carry actual writer occurrence identities and the journal records transitions
  without cell payloads. Ordinary reducers and processors remain ordinary code.
- Optional protocols now expose a usable CONFIG bind/prepare/commit/inspect path.
  The extra module supplies another native domain/protocol without extending a
  central union. Its trusted import and mutable transitive code are explicit costs.

## Early admission with future typed results

The final construction test admits both a CONFIG producer and its compiler consumer
before either body executes. A ticket exposes a data-only address containing run,
occurrence and definition, with a native phantom result type. The compiler consumer
resolves that exact result through its expected CONFIG codec only after the producer
explicitly completes. It then consumes content-addressed source/header artifacts.

This is a useful alternative to pretending a not-yet-created pathname already has
validated bytes. It is not a new scheduler or workflow AST: ordering remains normal
native control flow. Out-of-order execution fails as not-ready, foreign-run addresses
are rejected and failed producers are never retried by result resolution. A decoded
address cannot trick the consumer into accepting an incompatible result shape.

The address is intentionally memory-run-scoped. Material references outlive the
run because they carry observed content identity; result addresses do not become
durable promises merely because they are serializable. Expired sessions and tickets
now reject calls rather than using closed engine/handler resources.

## Known frontier guards must precede the first mutation

Per-file guards alone were insufficient: if a later destination had become stale
after admission, checking it only when reached would let the first product publish.
Product installation, offline package consumption and independent receiver batches
now verify their entire known frontier before running the first body. They still
recheck at individual native commit boundaries. Tests change a later destination,
package payload and receiver output, proving no earlier publication/registration.

CONFIG publication is interruptible before its critical mutation. Once replacement
starts, its bounded filesystem commit/ordinary-error restoration finishes before
interruption is delivered. A test interrupts while the first rename is deliberately
delayed: both files finish, the candidate status and receipt retain committed state,
and the lock is released. This improves cancellation honesty; it is not a crash or
malicious-writer isolation guarantee. Relative target, cwd and tool bindings are
also rejected at the schema boundary instead of following a later process cwd.

## Connections

- [The operation survey](/design/runtime-direction/operation-survey0.gpt61sol.md)
  supplied the definition/membership/occurrence distinctions; the future-result and
  cancellation tests now replace several of its illustrative claims with executable
  evidence, while revising its annotation-only lean into a typed native pairing.
- [CONFIG construction](/design/runtime-direction/config-construction0.gpt6a.md)
  argued that CONFIG should shape the shared runtime. Direct resources, candidate
  protocols and receiver-owned commit boundaries demonstrate that direction without
  adopting the disputed promoted Zim/Mise declaration style.
- [The handoff](/runtime2/HANDOFF.md) preserves exact checkpoint IDs, command results,
  profile limitations and unresolved substantial work for the commissioned rollover.
