---
type: ImplementationGuide
title: Runtime2 native architecture experiment
description: Runnable experimental native programs, managed Effect execution and constructive CONFIG transactions; isolated from the deployed runtime.
resource: /runtime2/README.md
status: experimental
generated: { by: "model:openai/gpt-6.1-sol#xhigh", at: 2026-11-06 }
sources:
  - resource: opencode://ses_e505c1b8bffeIbcdLOrOz2Sh5Q
    title: playful-knight — implement and exercise the native runtime2 architecture
  - resource: /design/runtime-direction/runtime2-commission0.gpt6a.md
    title: Implementation commission and experimental boundaries
---

# Runtime2

An independent executable experiment. Existing runtime, playbooks, live services
and shell wiring are untouched. Targets are explicitly supplied disposable roots.

## Checks

From the repository root, using its installed dependencies:

```sh
pnpm exec tsgo -p runtime2/tsconfig.json
node --test runtime2/tests/*.test.ts
pnpm exec vp fmt runtime2 --check
pnpm exec vp lint runtime2
node runtime2/cli/main.ts demo
node runtime2/examples/direct.ts
```

`demo` creates and retains a fresh `/tmp/opencode/runtime2-demo-*` root and prints
its location. It performs a real `/usr/bin/cc` build, installs only its declared
product, creates a retained material package and installs it into an offline tree.
It also validates shell candidates with `/bin/sh -n` and exercises four receivers:
success, native rejection, post-commit uncertainty and later independent success.
No actual HOME dotfiles or running service are changed.

For an explicit disposable root:

```sh
node runtime2/cli/main.ts demo --target /tmp/opencode/my-runtime2
node runtime2/cli/main.ts catalog --target /tmp/opencode/my-runtime2
node runtime2/cli/main.ts plan install --target /tmp/opencode/my-runtime2
node runtime2/cli/main.ts run verify --target /tmp/opencode/my-runtime2
node runtime2/cli/main.ts invoke workshop/shell-host '{"failCache":true}' --target /tmp/opencode/my-runtime2
node runtime2/cli/main.ts history --target /tmp/opencode/my-runtime2
```

The injected cache failure deliberately occurs **after** CONFIG committed. Its
error and trace retain that fact; no generic rollback or automatic replay occurs.

## Library and provider paths

Import `program`/`Invocation` from `core/program.ts`, then use typed
`session.invoke` or `session.admit`/`ticket.execute`. `cli/main.ts` exports
`withSession` as the workshop's configured host. Domain services (`config/resource.ts`,
`config/transaction.ts`, `materials/artifact.ts`) are independently usable Effects;
they do not require synthetic filesystem membership.

```sh
node runtime2/cli/main.ts bootstrap /tmp/opencode/runtime2-provider
/tmp/opencode/runtime2-provider/current/runtime2 catalog --target /tmp/opencode/another-workload
```

This is a **copied-source/shared-dependencies** provider: its source generation is
copied, its Node executable is explicit and its dependency link is checked for
Effect rc.118. The dependency installation is not retained or hermetic. The
bootstrap terminates using the working Node and installed dependencies; it never
calls a missing global runtime. Provider location never selects workload identity.
No Ansible deployment integration is claimed.

## Collections and inspection

`publish` writes exact retained generated memberships under a new generation and
atomically switches `current`. `actions.d/` entries have stable IDs independent
of their rank/filename. Removed generated members do not accumulate on redeploy;
old generations remain deliberate evidence. Explicit `local.d/*.json` contributions
are separate, schema-checked and conflict-checked. They are never auto-pruned.

`plan COLLECTION [route/prefix]` admits every known selected member without running
its body. It labels deferred conditions and native dynamic frontiers rather than
pretending to statically trace arbitrary TS. `run` uses that same frontier with
fail-fast collection policy. Receiver delivery has its own distinct continue/fail-fast
policy and per-target outcomes. Automatic membership is metadata only; this CLI does
not schedule automatic work merely because it was discovered.

## Implemented spine

- `core/`: schema-checked requests, sealed one-use admission tickets, real native
  Workflow execution, per-occurrence Activity input adaptation, nested managed
  calls, explicit provider/execution/workload/target bindings and safe default
  history (no automatic request/result payload recording).
- `core/workspace.ts`: retained original observations, typed revisioned mutable
  cells, compare-and-set and ordered observe/adjust/resolve initialization.
- `config/`: directly authored TS resources, late input observation, native
  processors and validators, complete candidate-map hooks, separately owned
  prepare/commit handles, input/output guards and ordinary-failure rollback.
- `materials/`: typed content-addressed result references with producing occurrence.
- `execution/`: explicitly bound tools and environment, Effect scoped subprocesses.
- `builds/`, `receivers/`, `discovery/`, `provider/`, `examples/`, `cli/`: integrated
  native programs, exact publications, source-provider bootstrap and shared entry paths.

Programs pair an actual annotated native Workflow with typed admission and handler
functions. No custom workflow AST is interpreted. Helpers remain ordinary Effects.
Activity calls receive an occurrence-specific request service from their enclosing
Workflow. Engine registration never captures the first request.

## Guarantees and limits

The implemented profile is finite, memory-engine execution with no automatic
mutation retry and an optional append-only journal. It does **not** promise crash
resume, durable code retention, exactly-once effects or global transactional work.
Admission plans bind known destinations; prospective material is checked when its
domain consumes it. Filesystem guards detect observations, not all concurrent
writers or malicious races. Trusted native callbacks/processors are not sandboxed.

CONFIG validates every selected candidate before publishing any output. A target
lock coordinates cooperating commits; no automatic stale-lock removal is provided.
Sequential output publication offers ordinary-error restoration, not multi-file
crash atomicity or concurrent-reader isolation. Failed commits retain candidate
evidence. Reporting failures are secondary and never trigger effect replay.

One active session leases one memory engine. This prevents handler registration
from capturing another session's context; callers need independent engines for
independent active sessions. Forced cancellation uses rc.118 `interruptUnsafe`
because graceful `interrupt` does not stop active fibers. Structured managed
children and process finalizers are tested; arbitrary detached native workflows,
compensation and durable suspension are outside this finite profile.

Implementation choices and remaining costs are recorded in
[the learning account](/runtime2/design/learning0.gpt61sol.md).
