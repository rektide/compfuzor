---
type: ImplementationHandoff
title: Runtime2 — executable architecture checkpoint and Sol rollover
description: Exact implementation state, verification receipts, architectural costs and next substantial work for a fresh Sol xhigh session.
resource: /runtime2/HANDOFF.md
status: checkpoint
generated: { by: "model:openai/gpt-6.1-sol#xhigh", at: 2026-11-06 }
sources:
  - resource: opencode://ses_e505c1b8bffeIbcdLOrOz2Sh5Q
    title: playful-knight — build runtime2 in four coherent code checkpoints and hand off at measured active context 242763
  - resource: /design/runtime-direction/runtime2-commission0.gpt6a.md
    title: Operator commission, ownership and explicit context rollover
  - resource: /runtime2/README.md
    title: Maintained runnable guide
  - resource: /runtime2/design/learning0.gpt61sol.md
    title: Implementation departures, API surprises and demonstrated guarantees
---

# Runtime2 handoff — ROLLOVER REQUESTED

**Start a fresh Sol xhigh session.** Do not continue this child session or redo the
whole source survey. Last measured active context was **242,763 tokens**, 29% of
850k nominal capacity, with no compaction boundary. This is the active request
measurement, not lifetime token spend. Parent: `ses_e5094afe9ffebi5LDbkqt5UVmu`.

## Standing and scope

The broad experiment is now a usable native system, not an interface scaffold.
There are **38 passing tests**, real compilation, native candidate transactions,
offline consumption, fresh-shell execution, distinct receiver failure policies,
exact publications and actual source-provider bootstrap. No live adoption is
claimed. The parent should assess the architecture and commission the next coherent
substantial pursuit, rather than assume every territory below is complete.

Owned tree: `runtime2/` only. Existing runtime, ordinary/numbered playbooks, shell
wiring and services were not changed. The initial unrelated `.beads` changes were
preserved. No push, squash, `jj edit`, extra agent, global install or live deployment.
Generated examples and providers run under explicit `/tmp/opencode/` disposable
targets. Neither ordinary nor numbered Zim/Mise style was selected.

## Owned checkpoints

| Commit     | Coherent result                                                                                                                                                                    |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `3ebb202e` | Native managed invocation, schema boundaries, Activity adaptation, workspace and constructive CONFIG spine                                                                         |
| `b69c6b1e` | Real build/material/receiver programs, exact publications, CLI/direct paths, source-provider bootstrap and tested cancellation correction                                          |
| `419142de` | Managed init, native blocks/external processors, candidate recovery evidence, interrupted registration cleanup, adversarial rollback and open protocols/extensions                 |
| `38729623` | Typed future occurrence results, producer-before-consumer admission, complete-known-frontier guards, absolute binding paths, expired session rejection and final executable checks |

This handoff and its README link are the next documentation-only checkpoint.

## Architecture map

- **`core/program.ts`**: `Program<I,A,O>` pairs an actual annotated Effect Workflow
  with public request/admission/result codecs, native admission/body functions and
  optional typed protocol offers. No custom workflow AST or central domain-kind
  union. Shared `Fault` has open domain/code names, not a union of domain kinds.
- **`core/session.ts`**: one finite memory-engine session, explicit entry binding,
  one-use tickets, guard verification, native handler dispatch, nested occurrences,
  safe default history projections and secondary reporting failures. Calls and
  tickets reject use after their handler scope closes.
- **`core/activity.ts`**: a real Activity wrapped by an occurrence Workflow that
  provides its typed input service. No first-request handler capture, artificial
  Activity renaming or double wrapping of `.execute`.
- **`core/results.ts`**: data-only typed occurrence addresses. `ticket.result` can
  be consumed by an admitted later operation; `calls.readResult(ref, ExpectedCodec)`
  checks run/definition/completion and the consumer codec. It does not execute,
  wait indefinitely for or retry a producer. Addresses are memory-run-scoped.
- **`core/workspace.ts`**: retained original observations, cloned typed reads/writes,
  revision-checked set/update and ordered observe/adjust/resolve contributions.
  Init contributors execute as managed native occurrences. Transitions record
  writer/revision/reason without automatically storing values.
- **`config/resource.ts`**: direct native TS resources, independently identified
  recipes, static/file/material/dynamic inputs and native processors/validators.
  No Ansible-generated spec is required.
- **`config/transaction.ts`**: prepare/inspect/commit handles, complete candidate-map
  validation, input/output/candidate guards, target lease, ordinary-error rollback,
  explicit handle disposal and live commit knowledge. Receipts and backups remain
  after failed/uncertain attempts. Mutation/rollback finish as a bounded critical
  region before pending interruption is delivered.
- **`config/recovery.ts`**: freshly compare receipt outputs with expected produced
  and original bytes/modes/topology. Advisory inspection only; no automatic repair,
  prune, stale-lock deletion or resume.
- **`config/operations.ts`**: complete public CONFIG operation and a real optional
  `ConfigCandidates` protocol exposing bind/prepare/commit/inspect capabilities.
- **`config/processors.ts`**: external processors use explicit bound tools and stdin
  data. They never implicitly source ENV or interpolate content as shell code.
- **`files/`**: byte/topology observations, guarded atomic entry delivery and a native
  managed-block operation preserving surrounding user content. Newly introduced
  parent symlinks invalidate prior observations; dangling links remain existing links.
- **`execution/process.ts`**: explicit tool/cwd/env binding, scoped Effect spawner,
  concurrent stdout/stderr/exit consumption and explicit stdin. Offline execution
  is rejected rather than silently running host commands for a foreign tree.
- **`builds/c.ts`**: real C compiler, produced artifacts, explicit copy/link install,
  and `compileConfigured` consuming a future CONFIG occurrence result. The workshop
  admits producer and consumer before either executes, then orders them natively.
- **`materials/`**: content-addressed result artifacts with full run/occurrence
  provenance, retained material packages and verified explicit offline installation.
  Production, exposure and activation are separate; no manager/boot activation.
- **`receivers/delivery.ts`**: all-known binding/guard frontier, per-slot registration
  leases, native CONFIG commits, registration restoration on precommit failure or
  interruption, retained post-commit uncertainty and explicit continue/fail-fast policy.
  Independent selected receivers cannot overlap writable slots/outputs.
- **`discovery/`**: heterogeneous typed catalog boundary, ranked stable memberships,
  broad/narrow selection, admit-all frontier, exact retained generated `actions.d/`
  publication, separate conflict-checked `local.d/` lane and explicit trusted module
  extension imports. Entry bytes are observed; transitive module closure is not pinned.
- **`provider/source.ts`**: terminating local bootstrap of copied source with explicit
  Node, checked Effect rc.118 and shared dependency link. The copied provider is
  actually tested running the complete demo, not only listing a descriptor.
- **`examples/workshop.ts`**: unlike native end-to-end programs plus mutable shell
  initialization. `examples/extra.ts` adds a separate domain/protocol without kernel
  edits. `examples/direct.ts` and `cli/main.ts` share the same entry implementation.

## Commands and actual receipts

From `/home/rektide/src/compfuzor`:

```sh
pnpm --dir runtime2 check:type
pnpm --dir runtime2 check:style
pnpm --dir runtime2 test
node runtime2/cli/main.ts demo
node runtime2/examples/direct.ts
```

Final results: typecheck passed; formatter and type-aware linter passed with no
warnings; **38/38 tests passed**. Owned package scripts were themselves exercised.
Initially the nested package could not locate parent binaries; scripts now explicitly
delegate tooling to the repository root. Tests are independent of invocation cwd.

`node runtime2/cli/main.ts demo` retained
`/tmp/opencode/runtime2-demo-6grmyv`. Its real binary printed
`Hello from native runtime2`; product and offline copy had digest
`7fbc85abeb9af70949981f597926423d9f5d17d3da45838b06a6c93b6340ff11`.
Its fresh shell printed `Hello from collaboratively selected runtime2`; receiver
states were `updated`, `failed`, `committed-uncertain`, `updated`. Trace: 92 events.

The direct executable independently retained
`/tmp/opencode/runtime2-demo-JYUMhh` with the same demonstrated behavior. No actual
HOME startup file was changed. These retained roots are evidence, not current live
host health or permanent test fixtures.

Also exercised successfully:

```sh
node runtime2/cli/main.ts plan install --target /tmp/opencode/runtime2-demo-6grmyv
node runtime2/cli/main.ts invoke extra/inventory/lines '{"file":"sources/hello.c"}' --module runtime2/examples/extra.ts --target /tmp/opencode/runtime2-demo-6grmyv
```

The latter reported two lines from the explicitly selected target. Provider tests
bootstrap copied source and run its catalog and complete demo under a different
explicit workload root. Publication tests prove exact redeploy/removal, retained
old generations, stable membership IDs, local lane survival and rogue-entry rejection.

Adversarial tests include failure after first real output publication, failed
rollback retaining a real backup, hook candidate tampering, stale later destinations,
package payload corruption, new parent symlinks, literal shell quoting, receiver
interruption/registration restoration, CONFIG interruption during actual publication,
foreign/not-ready/failed typed producer results, journal append failure and expired
session/ticket lifetimes.

The README and learning account passed explicit-file `rkt check --okf`; check this
handoff similarly. No known failing code check remains at this checkpoint.

## Consequential lessons and limits

1. **rc.118 graceful `WorkflowEngine.interrupt()` does not stop active fibers.** The
   first real process cancellation test failed. The finite profile now explicitly
   uses `interruptUnsafe()` with structured managed child calls and scoped process
   finalizers. The corrected tests pass. Do not infer compensation, detached-child,
   durable suspension or general process-descendant guarantees from this choice.
2. **One active session leases one engine.** This is an honest finite-profile
   restriction avoiding handler-context overwrite. A proper engine-lifetime dispatch
   registry would permit concurrent sessions; it is not implemented. Do not remove
   the lease without replacing that lifetime responsibility.
3. **Pairing is a deliberate proposal departure.** Typed public admission and the
   native Workflow are paired, not expressed solely by erased annotations. Native
   control flow is still primary. Reassess whether this is the right authoring cost.
4. **Provider delivery is not hermetic.** Source copies are retained by generation
   path; dependency links are mutable and only Effect version is checked. There is
   no complete capability/module-identity handshake, tamperproof code inventory or
   changed/canonical/deployed policy. Source root does not determine workload.
5. **Transactions have different extents.** CONFIG restores ordinary output failures;
   product/package installs publish individual entries; receivers preserve native
   commits through outer cleanup failure. Receipts are not fsynced or crash-atomic.
   `effects: none` describes restored/no committed domain payload changes, not an
   assertion that scratch, leases, created parents or trusted validators had no effects.
6. **Guarded paths are not a sandbox.** Trusted native JS/processors can exceed their
   claims. Source/transitive modules and external writers can race observations.
   History omits requests/results/env values by default, but explicit evidence and
   error text are author-controlled and may still contain sensitive data.
7. **Definition identity is strict.** Within a run, a native definition ID maps to
   one Program object. Reuse that definition for repeated/bound calls. Reconstructing
   different Program objects with the same ID is rejected, not silently deduplicated.

## Suggested next substantial pursuit

Parent review should choose the next architecture pressure, not repeat this build:

- Strengthen provider closure/delivery and native extension ABI identity, preserving
  explicit editable source use rather than pretending the shared dependency link
  is immutable. Compare packaging costs with the current actually runnable bootstrap.
- Or add a genuinely unlike owner-native role, such as package-resolution-driven
  late child construction or offline service-unit material plus explicitly separate
  manager authority. Existing sidepkg/systemd/btrfs source is evidence, not a mandate
  to wrap its command language. Keep all exercises disposable; no live activation.
- Review richer typed domain error parameters and executor/handler lifetimes. Shared
  `Fault` is convenient but less expressive than the generic error protocol proposed
  in the survey. A shared engine dispatcher is an architectural change, not a switch.
- Further harden non-CONFIG single-entry helper cancellation and staged-file cleanup.
  CONFIG's publication critical region is specifically tested; do not universalize
  that guarantee to every filesystem helper. Receipt/source paths and cross-filesystem
  backup assumptions deserve a focused domain review before stronger claims.

Do not silently migrate/adopt ordinary playbooks, implement automatic prune/resume,
or expand this into live shell/service/disks work. The commission is experimental
construction and learning. Continue with explicit owned commits and a fresh Sol
xhigh session as requested by the operator.
