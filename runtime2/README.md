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

Equivalent owned-package scripts: `pnpm --dir runtime2 test`,
`pnpm --dir runtime2 check:type`, and `pnpm --dir runtime2 check:style`.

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
node runtime2/cli/main.ts candidates --target /tmp/opencode/my-runtime2
node runtime2/cli/main.ts invoke extra/inventory/lines '{"file":"sources/hello.c"}' --module runtime2/examples/extra.ts --target /tmp/opencode/my-runtime2
```

The injected cache failure deliberately occurs **after** CONFIG committed. Its
error and trace retain that fact; no generic rollback or automatic replay occurs.

## Library and provider paths

Import `program`/`Invocation` from `core/program.ts`, then use typed
`session.invoke` or `session.admit`/`ticket.execute`. `cli/main.ts` exports
`withSession` as the workshop's configured host. Domain services (`config/resource.ts`,
`config/transaction.ts`, `materials/artifact.ts`) are independently usable Effects;
they do not require synthetic filesystem membership.

Admission tickets expose typed, data-only `ticket.result` addresses. A consumer
can admit against that address **before** its producer executes. The producer must
then be executed explicitly; `calls.readResult(address, ExpectedSchema)` checks
the run, occurrence, successful completion and consumer codec. It never schedules
or retries a producer. The build workshop exercises this exact flow:

```ts
const producer = yield * calls.admit(configProgram, { recipes: [] });
const consumer =
  yield *
  calls.admit(compileConfigured, {
    config: producer.result,
    source: "source",
    header: "header",
    name: "hello",
    flags: ["-Werror"],
  });
yield * producer.execute;
const built = yield * consumer.execute;
```

These addresses belong to an active memory run, not durable futures. Material
artifacts remain independently reusable content-addressed references. A closed
session rejects further calls rather than using expired handler resources.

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

`--module FILE` loads an explicit trusted native extension exporting the versioned
`extension` protocol. Its entry bytes are observed/guarded; transitive imports are
not retained. Imports execute trusted JS, not sandboxed metadata. The extra example
adds a domain and typed protocol without any kernel changes. Supply the same module
when consuming its published memberships; module code is not embedded in publication.

## Implemented spine

- `core/`: schema-checked requests, sealed one-use admission tickets, real native
  Workflow execution, per-occurrence Activity input adaptation, nested managed
  calls, explicit provider/execution/workload/target bindings and safe default
  history (no automatic request/result payload recording).
- `core/workspace.ts`: retained original observations, typed revisioned mutable
  cells, compare-and-set and ordered observe/adjust/resolve initialization. Init
  contributors themselves execute as managed native occurrences; transitions record
  their writer and revision in the trace without recording cell values.
- `config/`: directly authored TS resources, late input observation, native
  processors and validators, complete candidate-map hooks, separately owned
  prepare/commit handles, input/output guards and ordinary-failure rollback.
- `config/processors.ts`, `files/block.ts`: explicit stdin-based external processor
  adapters and independent native block operations. Blocks preserve unmanaged text
  and validate the whole candidate; authors do not need to construct a CONFIG graph.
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

Candidates retain a structured `receipt.json` describing their target, expected
outputs, original observations and known publication phase. `candidates DIRECTORY`
freshly compares outputs with the receipt. It **never** resumes, restores or prunes
anything automatically. Tests inject a real second-publication failure and a later
rollback failure: restored outputs and retained partial backups are inspected.
Commit guards also reject candidate edits made by a validation hook. Receipt writes
are not fsynced; these are recovery clues, not a crash-durable transaction log.

One active session leases one memory engine. This prevents handler registration
from capturing another session's context; callers need independent engines for
independent active sessions. Forced cancellation uses rc.118 `interruptUnsafe`
because graceful `interrupt` does not stop active fibers. Structured managed
children and process finalizers are tested; arbitrary detached native workflows,
compensation and durable suspension are outside this finite profile.

Implementation choices and remaining costs are recorded in
[the learning account](/runtime2/design/learning0.gpt61sol.md).
The current checkpoint and continuation map are in [HANDOFF](/runtime2/HANDOFF.md).
