---
type: Design
title: Seedctl tasks — what other scripts can assume, and the runtime crossover
description: How seedctl would contribute a task as data that scripts, agents and Ansible roles can assume by name, and what that does and does not share with the experimental compfuzor runtime domain.
resource: /design/seedctl/tasks0.glm54.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.4', at: 2026-11-24}
sources:
  - resource: 'opencode://ses_df5e89bbaffe4HyBYrSx2HWE01'
    title: Parent commentary; synthesis of the runtime-domain research lane with the I/O design; first-hand read of the flow executor's exit handling
  - resource: /design/seedctl/io0.glm54.md
    title: The request and result model a task is built from
  - resource: /design/seedctl/scope0.glm54.md
    title: The host sync sequence that would become the third task
  - resource: /design/compfuzor-runtime/assess0.glm53fm.md
    title: What the runtime effort set out to do
  - resource: /design/compfuzor-runtime/reset-draft0.gpt6a.md
    title: 'The reset draft: discovery, binding and composition, with domains owning their commits'
  - resource: /design/config-anneal/execution-model0.gpt6.md
    title: The runtime's working vocabulary of contributor, action, invocation and flow
  - resource: /design/runtime-direction/runtime2-commission0.gpt6a.md
    title: The commission of runtime2 as a learning attempt
  - resource: /files/flow/runtime.ts
    title: The opt-in flow executor and its handling of exit 2
---

# Seedctl tasks: what other scripts can assume, and the runtime crossover

**A task should be a document, and seedctl should execute one request at a time.** The operator asked how seedctl would contribute tasks that other scripts could then assume and use, and for a side document on the crossover with the runtime domain. The answer in one paragraph: a task is a named, ordered set of request kinds with declared gates, contributed as data and published by the tool. A script, an agent or an Ansible role assumes a task by name, reads its definition, and follows `next` from each result. seedctl keeps running single requests and stays the only writer of the target. The runtime domain already has words for these pieces and its reset draft already pictures scripts receiving versioned JSON, so the crossover is a mapping and two cautions, not a dependency.

Runtime facts below come from a research lane and were not re-read by the parent, except the flow executor's exit handling.

## What "task" means in each vocabulary

"Task" is not a term of art in the runtime domain. Per the lane, it appears there only as an Ansible task or in rejected ideas: "not a general task graph", "no premature global task graphs".

| Vocabulary | Unit of work | One run of it | Ordered aggregate |
| --- | --- | --- | --- |
| The operator's ask | a task | | |
| This design | a **task**: a named, ordered set of request kinds with gates | a **request**: one request kind with its fields | the task |
| Ansible | a task: controller-side compile and apply | a module call | a role or a play |
| Runtime reset draft | an **action**: "a stable callable interface owned by a contributor" | an **invocation**: "one action plus fixed arguments, resource bindings, scope, and outcome protocol" | a **flow**: "an ordered operator-level aggregate" |
| runtime2 | a definition | an occurrence | |

The mapping is direct. A seedctl request kind is an action. A request document is an invocation. A seedctl task is a flow candidate. Inside seedctl the word "task" is fine; crossing into the runtime, the word is "flow", and a task graph or queue is not being proposed.

## The contribution mechanism

**A task definition is a document with a closed schema.** Whether it is stored as JSON or as a typed constant is an implementation choice; it passes the same decoder either way. Its shape:

```json
{
  "format": 1, "kind": "seed-task", "name": "same-machine-update",
  "inputs": [ "target", "confirm", "source", "parent", "boot", "entry", "slot" ],
  "steps": [
    { "id": "receive",  "request": { "kind": "seed-update-receive-request", "access": { "$": "target" }, "confirm": { "$": "confirm" }, "source": { "$": "source" }, "parent": { "$": "parent" } } },
    { "id": "prepare",  "request": { "kind": "seed-update-prepare-request", "access": { "$": "target" }, "confirm": { "$": "confirm" }, "boot": { "$": "boot" }, "entry": { "$": "entry" }, "slot": { "$": "slot" } } },
    { "id": "rehearse", "request": { "kind": "seed-update-rehearse-request", "candidate": { "from": "prepare", "path": "result.binding.candidate" }, "confirm": { "$": "confirm" } } },
    { "id": "select",   "request": { "kind": "seed-update-select-request", "access": { "$": "target" }, "confirm": { "$": "confirm" }, "candidate": { "from": "prepare", "path": "result.binding.candidate" }, "proof": { "from": "rehearse", "path": "result.receipt" }, "policy": "ovmf-rehearsed-v2" }, "review": true }
  ]
}
```

- `{ "$": "name" }` binds a task input. `{ "from": "step", "path": "…" }` binds a field of an earlier step's result.
- `review: true` marks a step that must not be requested until a person or an agent has looked at the previous result. It is a declaration, not an enforcement; the runner decides how to honour it.
- A field a template leaves out is one only the caller can supply.

**This is where `next` comes from.** A result's `next` is the set of successor steps, across the tasks that contain that command, bound as far as the result allows. The adjacency of a pipeline lives in one place, the task definitions, instead of being written into each command. A script that read the definition and a result that carries `next` cannot disagree.

**Three commands read tasks.** `task list` and `task show NAME` print definitions. `task status NAME` would bind a definition to the evidence on a target and say which step is enabled: whether a transport tip exists, whether a candidate is ready, whether a rehearsal receipt binds it, whether a switch is pending. seedctl already computes those facts for `status --disk`; this is a projection of them. It is the most useful piece for an agent and the most work, so it is not in the first slices.

**Contributing a task is adding a definition and its tests.** The tests are mechanical: the definition decodes, every step names a request kind that exists, and every binding resolves to a field of that kind's schema. No command changes.

## What other scripts can then assume

- A task's name and its steps' request kinds are stable within `format: 1`.
- Every step is one request kind with a closed schema, so a script can check its inputs before running anything.
- `next` is derived from the same definition the script read.
- seedctl is the only writer. A script never writes a selector or a record.
- A task never runs itself. Progression belongs to the runner.

An Ansible role would mirror a task with one module call per step, feeding each call from the previous result's `next`, and pausing where `review` is set. An agent would do the same by hand. A harness would follow `next` in a loop and stop on any `status` other than `completed` or `stopped`.

## The runtime crossover

**Status, per the lane.** The runtime effort extends compfuzor's compile-and-apply contract into run time. The multicall bundle, alias dispatch and catalog are live in four deployments. Flow execution is opt-in, and its evidence stayed with contained dry runs. The reset draft is proposed only. `runtime2` is, in its own README, "an executable experiment, not an adopted replacement", commissioned as a learning attempt.

**Where the runtime's own words already point this way.** The reset draft has scripts getting "versioned JSON through query/list/plan" so that "they do not source runtime internals". It frames the runtime as "the common place to discover, bind and compose work", with "domains remain[ing] the owners of what that work means and when it commits". seedctl's `schema`, `request`, `run` and `task show` are that versioned JSON, and seedctl remaining the committer is that principle applied. The only written external convention, "`<executable> compfuzor describe --json`" and "`compfuzor invoke <action>`", is marked proposed and unfinalized; it maps onto `schema` and `run` without a change to the model.

**What the existing flow executor would need, and one trap.** Per the lane, it admits an in-deployment executable with fixed arguments and a declared outcome protocol. seedctl ships as `/usr/local/bin/seedctl`, and a request file inside the deployment is a fixed argument. The trap is the protocol. In the executor's `status` flow, a handler on `legacy-status-v1` has exit 2 read as "not applicable" unless the handler declares `exit2: "error"` (`files/flow/runtime.ts:160-165`). seedctl's exit 2 means a malformed request. A seedctl handler must therefore declare that, or name the result envelope as its protocol.

**Where seedctl has already met problems the runtime names as open.** All three are per the lane.

- *Resumption.* The runtime promises no general durable replay and no resume. seedctl resumes from plan IDs, candidates and acknowledged stops.
- *Cancellation.* A graceful interrupt in `runtime2` did not stop the child. seedctl forwards signals to its worker, a mutating child holds the lock, and an interruption is evidence with an explicit recovery.
- *Kinds of state.* seedctl already keeps target records, the host store and run-scoped locks apart.

These are a reference for the runtime side. They are not an offer to import.

**A shared shape, noted only.** `runtime2`'s program contract carries request, result and error codecs, an admission step, and a no-retry profile. A seedctl request kind with its result kind and refusal codes is the same shape. seedctl should not take the in-process contract while `runtime2` is unadopted and seedctl is dependency-free.

**What the crossover should not do.**

- Make seedctl a runtime domain now.
- Propose a task graph or queue; the runtime's authors rejected both.
- Let a runtime write a selector.
- Import runtime internals.

**Questions to carry to the runtime side, not answer here.**

- Whether a task definition can also be one of the runtime's attributed records, so that one source feeds both `task show` and a catalog.
- What an outcome protocol for tools that print an envelope should be called.
- Whether a runner will want progress. seedctl prints one document at the end, and a rehearsal runs for minutes. The extension would be a JSON-Lines event stream on stderr with a self-describing first message, as terraform's machine-readable stream does. It is not needed until a runner asks.

## Lean

Contribute three task definitions: `first-install`, `same-machine-update`, and `host-sync` once [target-sync is folded in](/design/seedctl/scope0.glm54.md#the-shape-of-the-fold-in). Derive `next` from them rather than from the commands. Add `task show` with the first definition and `task status` when an agent or a harness asks for it. Do nothing that depends on the runtime.

What would change this lean: if the runtime settles its external convention first. Then `schema` and `run` should answer to its names from the start, which is an alias and not a redesign.

## Related reading

- [The I/O design](/design/seedctl/io0.glm54.md#next) defines the envelope whose `next` a task supplies.
- [The runtime assessment](/design/compfuzor-runtime/assess0.glm53fm.md) and the [runtime2 handoff](/runtime2/HANDOFF.md) record what was built and what was learned.
- [The flow execution review](/design/config-anneal/flow-execution-review0.gpt6.md) records the containment findings and the limits of the flow evidence.
- [Runtime and domain use cases](/design/config-anneal/use-cases1.glm53.md) explain why some domains moved their effects into a runtime at all.
