---
type: ArchitectureAssessment
title: Runtime2 — completed first experiment and what the construction taught us
description: Parent assessment of two Sol xhigh implementation sessions, the demonstrated native configuration and hosting model, and the costs and unresolved choices revealed by working code.
resource: /design/runtime-direction/runtime2-assessment0.gpt6a.md
status: experimental
generated: {by: 'model:openai/gpt-6-astra#xhigh', at: 2026-11-06}
sources:
  - resource: opencode://ses_e5094afe9ffebi5LDbkqt5UVmu
    title: cosmic-rocket — commission, review, fresh-session rollover and final assessment of the broad runtime2 experiment
  - resource: /design/runtime-direction/runtime2-commission0.gpt6a.md
    title: Original operator-authorized learning-oriented implementation scope
  - resource: /design/runtime-direction/runtime2-review0.gpt6a.md
    title: First parent review and independent-host continuation commission
  - resource: /runtime2/HANDOFF.md
    title: Second builder's exact architecture, checks, retained demonstrations and limitations
  - resource: /runtime2/README.md
    title: Current public interfaces and runnable examples
  - resource: /runtime2/design/learning0.gpt61sol.md
    title: First construction's native CONFIG, occurrence, cancellation and result-reference learning
  - resource: /runtime2/design/learning1.gpt61sol.md
    title: Second construction's service inference, host, resource identity and retained-provider learning
  - resource: /runtime2/core/program.ts
    title: Generic typed Program pairing with an actual native Workflow
  - resource: /runtime2/core/session.ts
    title: Occurrence-local handlers, service contexts, guards, result addresses and finite execution
  - resource: /runtime2/host/assembly.ts
    title: General scoped host assembling independently selected modules
  - resource: /runtime2/host/contract.ts
    title: Discovery-boundary capabilities and actual runtime identity checks
  - resource: /runtime2/config/transaction.ts
    title: Constructive CONFIG candidate and commit implementation inspected at the first review
  - resource: /runtime2/components/module.ts
    title: Independent domain module acquiring typed repository and image services
  - resource: /runtime2/components/programs.ts
    title: Native graph selection, typed recovery, child builds and offline image consumption
  - resource: /runtime2/provider/retained.ts
    title: Bundled code/assets and observed dependency closure
  - resource: /runtime2/provider/selection.ts
    title: Editable provider preference separated structurally from one selected execution
  - resource: /runtime2/discovery/publication.ts
    title: Exact retained membership data and bound executable entries
verification:
  scope: Parent source/architecture review and trusted implementation-session check receipts
  result: Second builder reports 50 passing tests, frozen install, typecheck, formatting, lint and document checks; parent did not rerun these solely for confirmation
---

# Runtime2: a completed first experiment

## Result and standing

**The commissioned bold runtime2 attempt has reached a coherent completed result.**
It is usable experimental code with multiple real native consumers and a delivery
story. This concludes this construction attempt; it neither selects the architecture
for production nor implies that every possible runtime role has been implemented.

Two fresh Sol xhigh sessions did the implementation:

| Session | Final measured active context | Result |
|---|---:|---|
| `ses_e505c1b8bffeIbcdLOrOz2Sh5Q` | 249,583 | Native operation/CONFIG spine, real build and receiver examples, initial provider; 38 passing tests reported |
| `ses_e5023b12dffeoQjvNuIngxnHw7` | 245,325 | Independent host, generic domain services/errors, retained provider and multi-workload image program; 50 passing tests reported |

The first rollover occurred inside the requested 230k–330k interval. The second
session also returned inside that interval and at a coherent completion boundary.
Its final documented checkpoint is `034c776f`; the preceding code checkpoints are
listed in [HANDOFF](/runtime2/HANDOFF.md).

The original runtime, ordinary/numbered playbooks and live deployments were not
adopted into runtime2. The restored numbered Mise/Zim references remain available;
neither style was selected by this attempt. Implementation changes belong to
`runtime2/`; parent commission/review/navigation records live in this design home.

## What the implementation actually establishes

### Native construction is useful across unlike programs

The original workshop creates CONFIG resources directly in TypeScript, validates
and commits candidates, feeds typed future results to a real compiler, installs
selected products and packages material for another target. It also constructs
isolated shell startup material and exercises independently failing receivers.

The second program discovers a project-defined component graph, selects a dependency
closure, creates separate child workload bindings, builds real products, and consumes
binary/settings/unit material into an offline image. A local validator checks that
image's units. The component module acquires repository and image services through
the public host interface; it imports neither the CLI nor workshop examples.

This is persuasive evidence for CONFIG as a constructive domain service. Authors
can use its processors, validators and candidate boundary directly, and a downstream
consumer can receive meaningful results instead of guessing output paths or invoking
a second publisher. It does not require that every small file operation become a
CONFIG graph: independent block operations also participate.

### A genuinely empty host now exists

The first version's CLI supplied the workshop catalog and shell initialization.
That coupling is gone. General hosting assembles selected modules, checks their
runtime/capability/resource requirements, acquires their services in a scope, and
collects their definitions, memberships and initialization contributions.

The module envelope is a real discovery/assembly contract. Ordinary typed calls
remain available without that envelope or a synthetic filesystem membership.
This usefully revises the proposal's blanket reluctance toward module envelopes:
heterogeneous executable hosting needs one, while native control flow remains code.

### Domain contracts survived actual service and error pressure

`Program<I,A,O,E,R>` pairs a real Workflow with request/admission/result/error
schemas and native functions. Imported callers retain tagged domain errors and
service requirements; heterogeneous catalog boundaries erase those types locally.

The session registers a dispatcher and supplies occurrence-local handlers and
services. That distinction matters because the installed Effect engine captures
registration context. Merely adding generic type parameters would have preserved
the first-instance capture bug. Reconstructed CONFIG factories now share an explicit
implementation token and stable schemas, so repeated use no longer requires
occurrence-derived resource names.

This is a better construction than either a closed domain union or an untyped
callback list. Its token assertion and generic inference costs are also real API
burdens; the implementation is evidence for assessing their ergonomics, not a proof
that these exact public types should be the final SDK.

### Execution and target meaning separated under useful pressure

The first implementation prohibited processes for an `offline` execution kind.
That was too restrictive: host compilers and validators legitimately operate on
offline material. The component program now uses local execution and a separate
domain-owned image service carrying root, architecture, audience and intended account.

The account becomes unit-file material; it does not become process credentials.
Unsupported user-audience composition rejects at admission. This is an implemented
example of explicit domain authority, with no inferred live manager operation.

### Provider retention is exercised, not just described

There are now two honest delivery profiles:

- Editable/copied source with a mutable shared dependency link.
- A retained bundled host, selected modules and declared assets, verified before
  host import, with external Node/tools/OS requirements.

The builder reports isolated tests making fixture sources, dependencies and original
assets unavailable before running the retained component program, asset consumer
and published member. Actual duplicate SDK identity and incompatible fixture
dependency versions are rejected. The checkout's real dependencies were not moved.

Provider preference and execution are separate functions. The selected launch has
no fallback chain to retry. A tested operation that writes an effect and exits 29
retains that exit instead of executing a second provider.

## Where implementation changed the proposed direction

1. **Typed pairing proved more practical than annotations alone.** The native
   Workflow remains real, but CFR carries the request/admission relation explicitly.
   It is worth comparing this authoring cost with a future simpler Effect-function
   profile; this attempt does not establish that every public operation benefits
   equally from mandatory Workflow machinery.
2. **Native CONFIG earns a proper implementation investment.** It is no longer
   only an adapter over controller-generated spec paths. Candidate lifetime and
   owner-native commit behavior are useful public domain capabilities.
3. **Known binding and future readiness need different representations.** Typed
   result addresses let a consumer admit before the producer executes. They do not
   schedule the producer or become durable futures merely because they are data.
4. **Initialization and module acquisition are different lifetimes.** Scoped service
   acquisition belongs to hosting/execution; ordered mutable observation/adjustment/
   resolution belongs to run initialization. Both are needed.
5. **The executable surface grew beyond the original symlink sketch.** Current
   publication consists of membership JSON, an explicit private host descriptor,
   an inventory and bound member/collection launchers. It achieves inspectability
   and exact binding, at a greater representation cost than plain facet symlinks.
   That cost should be weighed when selecting a future public layout.
6. **Upstream execution semantics must be demonstrated.** Graceful rc.118 engine
   interruption did not cancel the active child in the first probe. The finite
   profile uses tested forced interruption with structured managed children and
   scoped process cleanup. Native Workflow naming alone supplied no such guarantee.

## Important limits to carry forward

- Each active session uses a scoped memory engine. General durable replay,
  compensation and detached-workflow semantics are not implemented.
- Native source package/SDK distribution between independently packaged authors
  remains open. Source imports and modules bundled into one runtime identity work;
  arbitrary duplicate SDK bundles are deliberately not treated as equivalent.
- Retained provider paths are bound. External interpreter/tool/OS dependencies
  remain external. Source baselines are absolute observed inputs, not a complete
  relocatable resolver-lock/source-discovery manifest.
- CONFIG has its own bounded commit/ordinary rollback. Package/image installation
  publishes selected entries; final validation failure can leave partial material.
  The common runtime does not invent a universal transaction or safe automatic retry.
- The examples exercise real filesystem, compiler, shell and validator behavior,
  but they do not establish live Zim/Mise adoption, service management, boot readiness,
  every audience or arbitrary concurrency.

These are now concrete boundaries to judge, rather than reasons to keep expanding
the same experiment indefinitely. The initial commission has produced enough
working construction to support a serious assessment of the design.

## Reading and running

Start with [the runtime2 guide](/runtime2/README.md), then the two preserved learning
accounts: [first construction](/runtime2/design/learning0.gpt61sol.md) and
[independent hosting](/runtime2/design/learning1.gpt61sol.md).

From the checkout:

```sh
node runtime2/examples/direct.ts
node runtime2/examples/components.ts
node runtime2/examples/retained.ts
```

The guide documents dependency preparation, required external tools and the scoped
type/style/test commands. These examples create disposable roots and retain their
receipts. The builder's latest receipts are recorded in [HANDOFF](/runtime2/HANDOFF.md).

This assessment is source review plus attributed verification. Parent document
checks validate this record and its references; they do not duplicate the builder's
runtime test results or establish architectural acceptance.
