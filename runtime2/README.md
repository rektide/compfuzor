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
```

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

This is an evolving implementation checkpoint, not adoption or a claim that the
whole commission is complete. Integrated role programs and delivery surfaces are
being built on this spine.
