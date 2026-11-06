---
type: ArchitectureReview
title: Runtime2 first construction — independent host and domain pressure next
description: Parent review of the first executable runtime2 checkpoint and commission for a fresh Sol xhigh continuation, focused on reusable hosting, native domain contracts, provider delivery and unlike multi-workload composition.
resource: /design/runtime-direction/runtime2-review0.gpt6a.md
status: commissioned
generated: {by: 'model:openai/gpt-6-astra#xhigh', at: 2026-11-06}
sources:
  - resource: opencode://ses_e5094afe9ffebi5LDbkqt5UVmu
    title: cosmic-rocket — review first runtime2 construction and commission fresh-session continuation at 249583 measured context tokens
  - resource: /design/runtime-direction/runtime2-commission0.gpt6a.md
    title: Broad experimental implementation and context rollover commission
  - resource: /runtime2/HANDOFF.md
    title: First builder's architecture, verification, concrete limitations and suggested continuation
  - resource: /runtime2/design/learning0.gpt61sol.md
    title: First implementation's demonstrated lessons and changes from the proposals
  - resource: /runtime2/core/program.ts
    title: Native Program pairing, fixed Fault channel and constrained service requirements
  - resource: /runtime2/core/session.ts
    title: Managed occurrences, engine lease, handler contexts, result addresses and optional journal
  - resource: /runtime2/core/binding.ts
    title: Explicit binding with local/offline execution kind and a single target-root shape
  - resource: /runtime2/config/resource.ts
    title: Native resource construction and bound recipes
  - resource: /runtime2/config/operations.ts
    title: Resource-specific public Program construction and candidate protocol
  - resource: /runtime2/config/transaction.ts
    title: Native candidates, validation, guarded commit, rollback and retained evidence
  - resource: /runtime2/examples/workshop.ts
    title: Real integrated programs and occurrence-derived resource identities
  - resource: /runtime2/cli/main.ts
    title: Current workshop-specific catalog and initialization hosted in the public CLI
  - resource: /runtime2/discovery/catalog.ts
    title: Extensible catalog and known collection admission
  - resource: /runtime2/provider/source.ts
    title: Actual terminating source bootstrap and mutable shared dependencies
---

# First runtime2 construction: review and continuation

## Checkpoint and standing

Sol xhigh returned at **249,583 measured active context tokens**, within the requested
230k–330k rollover interval. Its handoff records an earlier checkpoint measurement;
the final return provides the later value. The code checkpoints are `3ebb202e`,
`b69c6b1e`, `419142de`, `38729623`, with documentation/handoff at `c91aa568`.

The builder reports 38 passing tests, typecheck, formatting, lint and document
checks, plus actual direct and copied-provider demos. I trust those receipts and
did not rerun them for confirmation. This review reads the architecture and selected
source. Existing runtime/playbooks and live deployments remain outside adoption.

The result is substantial: native CONFIG construction and candidates are real code;
real C compilation consumes produced CONFIG artifacts; receiver failure policies
and partial commit evidence are executable; shared init and future occurrence
results are more than interface sketches. This is a useful first construction,
not a reason to conclude the broader experiment has already been exhausted.

## Consequential learning to preserve

- Typed `Program` pairing is a defensible implementation experiment in place of
  annotation-only generic inference. It still uses actual native Workflows and
  ordinary domain control flow. Assess authoring cost from use rather than enforcing
  the proposal's spelling.
- Future typed result addresses permit early consumer admission before a producer
  has created bytes. They remain memory-run addresses; retained artifacts have a
  different lifetime and evidence contract.
- CONFIG's candidate and commit boundary is implemented natively. Its guarded
  ordinary rollback, post-commit uncertainty and retained evidence are valuable
  concrete behavior, with explicitly limited crash/concurrency guarantees.
- The first real cancellation probe contradicted the assumed semantics of rc.118
  graceful engine interruption. The tested finite profile uses explicit forced
  interruption with scoped children. Preserve this lesson and its fixtures during
  any engine/handler redesign.

## Next architectural pressure: an independent native host

The first CLI imports `workshopCatalog`, `ShellSettings`, `ShellEffective`, build,
shell and status examples directly. `withSession` installs workshop-specific init
on every hosted operation. That is an effective demonstration harness; a broad
runtime should now earn an independent host and extension interface.

**Commission the next fresh Sol xhigh session to make runtime2 usable by independent
native modules and workloads, and prove it through a substantial unlike program.**
This is the next coherent architectural pursuit, not a small bug-fix pass.

### 1. Hosting and authoring that do not depend on the workshop

Move host/session/entry assembly into reusable infrastructure. Examples contribute
their own definitions, resources, init, collections and bindings through the same
public interface another module uses. An empty/general host should not know shell
greeting settings or synthesize unrelated domain init.

Exercise imported native calls, explicit extension loading, deployment/entry
selection and runnable broad/narrow published operations through that host. The
first publication is JSON membership under `actions.d/`; the first direct entry is
a demo launcher. Build and assess the useful action/member executable affordance
from the facet proposal, with explicit bindings rather than implementation-root
inference. Existing adopted command spellings are not a constraint on this experiment.

### 2. Open typed service/error contracts and honest lifetimes

Current `Program<I,A,O>` fixes errors to `Fault` and fixes body service requirements
to Invocation/WorkflowEngine/Scope. Domain services can be manually provided inside
bodies, but the public type does not express their requirements. Make a serious
attempt at richer domain errors and typed service/Layer acquisition, demonstrated
by an independent domain. Keep discovery erasure at the heterogeneous boundary.

Review stable definition versus resource instance identity. Workshop resource IDs
currently incorporate occurrence IDs to avoid reconstructed Program conflicts.
Determine whether that is an appropriate public idiom or a cost of conflating a
resource-bound instance with its reusable operation definition. Exercise repeated
construction/calls and distinct resources with identical local recipe names.

Choose and verify an honest engine/handler lifetime model. Separate scoped engines
for independent sessions may be the right finite profile; a shared engine dispatcher
may provide useful reuse. Multiple sessions and different domain service instances
must not capture each other's requests or use closed resources. Preserve the
cancellation evidence rather than merely removing the current engine lease.

### 3. Provider delivery with a meaningful retained closure

The existing bootstrap works, but its dependency link is mutable, its domain-copy
list is hardcoded, and its only ABI check is an Effect version string. Build a
meaningful portable/retained provider profile and explicit compatibility/extension
resource contract. Prove execution after isolation from the original source and
dependency location using disposable copied fixtures, not by renaming the working
checkout's actual dependencies.

Keep editable source use available. Investigate a practical implementation of the
changed/canonical/deployed policy and retained baseline already present in the
design lineage. Choose sensible package/bundle/dependency techniques based on actual
normal module resolution; code/resource/dependency guarantees must be inspectable.
Do not call a copy plus mutable dependency link hermetic or retry another provider
after a selected operation has effects.

### 4. Separate execution environment from domain/material target

Current `execution.kind` is `local | offline`, and offline denies subprocesses.
That conflates material destination with execution location: a local compiler or
validator can legitimately produce or check an offline tree. A live system manager
is different again. Rework this boundary through real domain use, including
explicit account/audience or manager selection where the new domain needs it.

Keep the useful explicit root/location discipline while allowing domain-owned target
forms. Avoid both a universal targetRoot rewrite and a kernel union that must list
every possible service, image, receiver and shell type.

### 5. A substantial new multi-workload program

Use the stronger host with an independently authored program that performs dynamic
selection and constructs several child workloads, passes typed material/results,
and consumes them under a different target meaning. A configuration-fed local
package/component builder with offline service-unit material is a promising direction;
another genuinely unlike domain is acceptable if it pressures the same boundaries.

Use real isolated material and native validation/build work. Prefer actual public
service interfaces and inspectable intermediate results over adding more hardcoded
branches to `workshop.ts`. Systemd/sidepkg/btrfs are source evidence; live manager,
boot, mount and host-package changes are not needed for this learning attempt.

## Completion and next handoff

Commit coherent predecessor/revision stages; keep independent earlier learning intact
and write a new model-suffixed learning account. Update the mutable README and
HANDOFF with implemented interfaces, examples, checks and remaining limits. Run
checks appropriate to changed code, trust prior receipts and add meaningful tests
for the new architectural claims.

Again return for rollover near 230k–300k measured context, before 330k if practical.
Do not pad context if this coherent pursuit completes earlier. The parent will
assess the next checkpoint against the broad commission and the learning it produced.
