---
type: Design
title: Seedctl data-driven input and output
description: A model in which every seedctl command takes a closed request document and returns one versioned result envelope, so agents, harnesses and Ansible tasks can run it and act on what it returns.
resource: /design/seedctl/io0.glm54.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.4', at: 2026-11-23}
sources:
  - resource: 'opencode://ses_df5e89bbaffe4HyBYrSx2HWE01'
    title: Parent design; first-hand reads of cli, plans, access and the composites; synthesis of three research lanes on outputs, consumers and precedents
  - resource: /design/seedctl/shape0.glm54.md
    title: The shape assessment this design follows on from
  - resource: /files/seedctl/cli.ts
    title: How flags are parsed and results are printed today
  - resource: /files/seedctl/plan-schema.ts
    title: The closed-schema combinators every saved record already uses
  - resource: /files/seedctl/plan-store.ts
    title: Content addressing and the root-trusted store
  - resource: /files/seedctl/install-plan.ts
    title: A saved plan as a request document, and identity bound apart from handles
  - resource: /files/seedctl/access.ts
    title: The managed request passed to the namespace worker
  - resource: /tests/integration/seedctl-native.sh
    title: The harness whose jq reads and stderr matches are the de facto interface
---

# Seedctl data-driven input and output

**Every seedctl command should take one closed request document and return one versioned result document.** Today a command takes flags, prints either text or JSON in a shape of its own, and reports a refusal as a line on stderr and exit 1. The tool is safe to run by hand and awkward to run by program. This design makes the programmatic interface the primary one and the flags a shorthand for it.

The operator chose the scope: the runners are agents working step by step, shell and Python harnesses, and Ansible tasks; today's printed shapes may change; and the design is to be followed by implementation of the full model, including one entrypoint that takes a request file. This document is the specification for that work. The side document on contributing [tasks](/design/seedctl/tasks0.glm54.md) is where `next` comes from; the note on [folding in target-sync](/design/seedctl/scope0.glm54.md) is a companion.

## What stands today

**Inputs are already half data-driven.** A saved plan is a request document: closed, canonical and content-addressed, and it binds the target's identity apart from the mounts used to reach it (`install-plan.ts:45-67`, `109-121`). The managed lane passes a typed request as JSON to a namespace worker (`access.ts:13-21`). The flags in front of both are parsed by hand, per command, and checked in several places.

**Outputs are not.** Most commands print a result with no closed decoder. Among them are `status` in both forms, `plan`, `provision`, `discover`, `slot install` and every selector outcome; only the eight commands that print a stored intent or an existing record have one. `plan` prints three different top-level shapes depending on flags and lane (`cli.ts:429`, `managed.ts:31-33`, `48`). Managed `provision` returns paths relative to the target where the explicit lane returns absolute host paths (`managed.ts:79-81`), and it still carries the absolute `receiptPath` built from a private mount. A `boot` field carries five different vocabularies. `--json` is parsed and ignored on eight commands.

**The real interface is on disk and in stderr.** Per the consumer lane, the harnesses read fields with `jq`, but they also import seedctl's modules directly for four things no command prints: a boot-bundle manifest, the live disk and boot facts, fault injection inside a write, and stateful observers. They re-derive the GPT UUID with `lsblk` although seedctl prints it. Refusal semantics are carried by about sixty regular expressions matched against stderr.

## The model

### Principles

1. **One document per run.** stdout carries exactly one JSON document, on success and on refusal. Narration goes to stderr, which `depsolve.ts` already states as the house rule.
2. **Requests are data.** Each command has one closed request schema. Flags build the same document. A request resolves every default, so its digest means everything, as a saved plan already does.
3. **Results are closed and versioned.** Each command has one closed result schema, so a result can be decoded, tested and replayed.
4. **Chain by reference.** A result names the identities the next step consumes, and carries the requests it enables.
5. **A refusal is a document.** It carries a code, the message, the evidence written and what to do next.
6. **A path belongs to the thing it is on.** A record on the target is named relative to the target. A path that exists only for one run, such as a private mount, never enters a document. A record's own existing fields keep the meaning its format gives them.
7. **Text is a view.** With the default output, the same document is rendered for a person.

### One envelope

Every command prints this, in every outcome:

```json
{
  "format": 1,
  "kind": "seed-result",
  "command": "update prepare",
  "status": "completed",
  "changed": true,
  "request": { "format": 1, "kind": "seed-update-prepare-request", "...": "as executed" },
  "result": { "version": 2, "kind": "seed-update-ready", "...": "the command's own document" },
  "records": [ { "on": "target", "under": "top", "path": ".seedctl/update/<candidate>/ready.json", "sha256": "..." } ],
  "next": [ { "format": 1, "kind": "seed-update-rehearse-request", "candidate": "<candidate>", "confirm": "<GPT UUID>" } ]
}
```

| Field | Meaning |
| --- | --- |
| `format` | The version of this contract. Consumers check it first. |
| `command` | The command path as invoked. |
| `status` | `completed`, `stopped` (a deliberate boundary such as `--until received`), `refused` (nothing was written), or `failed` (evidence was written). |
| `changed` | Whether the target or the host store was written. False for read-only commands and for refusals. |
| `request` | The request document as executed, complete and canonical. |
| `result` | The command's own document. Where the command writes a record, this is that record. |
| `records` | What was written or relied on, with a digest. |
| `next` | Requests this result enables. Templates omit what only the caller can supply. |
| `error` | Present for `refused` and `failed`: `code`, `message`, and optionally `hint`. |

The operator's own `jw` already prints an envelope of this family, with `schema_version`, `command`, `status` and a structured `error` (per the precedent lane, `refill_report.rs`, `cli.rs:648-657`). It is the closest house precedent.

### Requests

A request names its kind after its command path, so the two cannot drift: `seed-update-prepare-request`, `seed-slot-install-request`, `seed-status-request`.

Three kinds of field recur and get shared schemas:

- **`access`** says how to reach the target: `{ "mode": "managed" }`, or `{ "mode": "handles", "disk": "...", "top": "...", "esp": "..." }`, or nothing for commands that need no target.
- **`confirm`** re-asserts the reviewed identity: the GPT disk UUID, or for `layout apply` the whole device.
- **Handles** are the only host paths in a request. Identity is never a handle; the tool binds the two at run time, as `executeInstall` does today.

Two commands take a request as their whole input already: `provision --plan ID` and `layout apply --plan ID` run a stored intent. In the model their request is `{ "plan": "<id>", "confirm": "...", "access": { ... } }`, and the stored intent is referenced, not copied.

### Three new commands

- **`seedctl run FILE`** executes one request document; `-` reads it from stdin. It is the entrypoint for agents, harnesses and any wrapper.
- **`seedctl schema [--kind K]`** prints the request and result schemas, and the list of commands, as JSON Schema. An agent reads it instead of help text.
- **`seedctl request --kind K`** prints a skeleton of one request. It is the round trip that `aws --generate-cli-skeleton` and `jj config-schema` established.

### Refusals and exit codes

A refusal prints the same envelope with `status` set and an `error` object:

```json
{
  "format": 1, "kind": "seed-result", "command": "update select",
  "status": "refused", "changed": false,
  "request": { "...": "..." },
  "error": {
    "code": "state",
    "message": "third/unrecognized loader pin bytes; no writes permitted",
    "records": [ { "on": "target", "under": "top", "path": ".seedctl/pair/pending.json", "sha256": "..." } ],
    "hint": "Use status, then recover finish or recover restore."
  }
}
```

The message is unchanged from today, so a person and an existing stderr match both still work. The code is the new, stable part.

| Code | Means | Exit |
| --- | --- | --- |
| `usage` | The request does not satisfy its schema, or the command is unknown | 2 |
| `privilege` | Root or the root-trusted store is required | 1 |
| `untrusted` | A record, directory or ancestor is not trusted | 1 |
| `identity` | A disk, mount, source or attachment changed or is ambiguous | 1 |
| `state` | What is on the target is not what the step requires | 1 |
| `closure` | A boot closure or manifest differs | 1 |
| `capacity` | ESP or Btrfs space | 1 |
| `busy` | A lock or mount is in use | 1 |
| `missing` | A required fact, record or tool is absent | 1 |
| `evidence` | A proof or ready record does not bind this candidate | 1 |
| `unsupported` | A version, policy or architecture is not supported | 1 |
| `io` | A native command or filesystem operation failed | 1 |
| `unclassified` | Anything not yet mapped; the message still carries it | 1 |

The codes start coarse and grow where a harness needs one. An interrupt keeps exit 130, as the managed lane already reports it.

Exit codes become part of the contract: **0** for `completed` and `stopped`, **1** for `refused` and `failed`, **2** for `usage`. Today all three are 1, so a script cannot tell a typo from a disk it must inspect.

### Records and paths

Every record reference carries where the record lives and what it is relative to:

- `{ "on": "target", "under": "top", "path": ".seedctl/pair/current.json" }` is resolved by a consumer as `TOP/path` with the handles from its own request. It stays true after a managed namespace exits.
- `{ "on": "host", "path": "plans/<id>.json" }` is relative to the store named in the request.

This replaces today's split between `receiptPath` and `receiptRelativePath`, and removes private mount points from results. Paths that live on the host by nature still appear as host paths: the store, a caller's handles, and a rehearsal's private work directory, whose receipt the next step needs.

### `next`

`next` turns the runbooks into data. Examples:

- `inspect` with a saved plan returns the `provision` request, complete.
- `provision` returns the request for seeding another disk from this one, replacing the text hint at `cli.ts:441-442`.
- `update prepare` returns the `rehearse` request, missing only the private work directory.
- `update rehearse` returns the `select` request with the candidate, the proof path and the policy.

A template is never executed implicitly. Each template is tested against its request schema, with a declared list of the fields it may leave out.

`next` is not written into the commands. It is derived from **task definitions**: documents that name an ordered set of request kinds and bind each step's fields to the task's inputs or to earlier results. The [tasks side document](/design/seedctl/tasks0.glm54.md) defines them. That keeps the order of each pipeline in one place, and makes a result and the definition a script read agree by construction.

### Results

- **Every result gets a closed decoder**, built from the same combinators the saved records use (`plan-schema.ts`).
- **A result is the record when the command writes one.** `replicate`'s receipt, a ready record, a transport tip and a bridge verdict already print as their records.
- **One shape per command.** `plan` no longer changes shape with `--save`; `recover` returns a document whose `kind` says which pair family it resolved.
- **One vocabulary for boot evidence:** `not-run`, `rehearsed`, `live-match` or `unknown`.
- **Fields consumers now import modules to get:** the boot manifest in `plan`, `provision`, `boot stage` and `update prepare`; the live disk and boot identity tuple in `status --live` (disk GPT UUID, root subvolume ID and UUID, slot path, ESP partition UUID); the stop acknowledgment path, which a harness today derives from `.attempt` by convention.

### Text

The default output renders the same envelope through one renderer per command. Today's text stays recognisable, and the information that exists only in text moves into the document first.

### Compatibility policy

Within `format: 1`, adding a field, a request kind, a result kind or an enum value is compatible, and a consumer must ignore what it does not know. Removing or renaming a field, or changing what it means, is `format: 2`. Messages, hints and `next` templates are conveniences and carry no stability promise. This is the policy `cargo metadata --format-version` writes down.

## What each runner gets

- **An agent working step by step** reads `schema` to learn what it may ask, starts from a skeleton or a previous result's `next`, and on a refusal gets a code and a hint instead of a sentence to interpret. It never imports a module.
- **A shell or Python harness** pipes one document through `jq`, switches on `status` and `error.code`, and locates records through `records` using its own mounts. It stops matching stderr.
- **An Ansible task** maps directly onto the envelope: `failed` from a nonzero exit, `changed` from `changed`, `msg` from `error.message`, and facts from `result`. Check mode runs the preview twin where one exists (`plan`, `identity plan`, `firstboot plan`, `layout plan`) and reports unsupported otherwise. compfuzor has no custom modules today, only filter and lookup plugins, so this design makes seedctl ready for one and does not build it.

## What changes, per command

| Command | Request kind | Result | Main change |
| --- | --- | --- | --- |
| `status` | `seed-status-request` | `seed-status-report` | one kind for both forms; `--live` gains the identity tuple |
| `discover` | `seed-discover-request` | `seed-inventory-report` | closed decoder |
| `plan` | `seed-plan-request` | `seed-install-preview` | one shape with or without `--save`; boot manifest included |
| `plan show` | `seed-plan-show-request` | the stored `first-install` intent | wrapped in the envelope |
| `provision` | `seed-provision-request` | `seed-install-outcome` | one shape for both lanes; target-relative records |
| `inspect` | `seed-inspect-request` | `seed-install-preview` | same result kind as `plan`; no transient paths |
| `layout plan` | `seed-layout-plan-request` | `seed-layout-preview` | the destructive notice becomes `destructive: true` |
| `layout show` | `seed-layout-show-request` | the stored `layout` intent | wrapped |
| `layout apply` | `seed-layout-apply-request` | `seed-layout-outcome` | closed decoder; target-relative receipt |
| `replicate` | `seed-replicate-request` | the receipt | `--dry-run` becomes its own `seed-replicate-plan-request` |
| `slot install` | `seed-slot-install-request` | `seed-slot-installed` | closed decoder |
| `slot configure` | `seed-slot-configure-request` | `seed-slot-configured` | declared type matches what is printed |
| `boot stage` | `seed-boot-stage-request` | `seed-candidate-ready` | `next` carries the `activate` request |
| `activate` | `seed-activate-request` | `seed-pair-outcome` | closed decoder |
| `recover` | `seed-recover-request` | `seed-pair-outcome` | one document, `kind` says which family |
| `update receive` | `seed-update-receive-request` | `seed-transport-tip` | `next` carries the `prepare` request |
| `update prepare` | `seed-update-prepare-request` | `seed-update-ready` | `next` carries the `rehearse` request |
| `update rehearse` | `seed-update-rehearse-request` | `seed-rehearsal-receipt` | `next` carries the `select` request |
| `update bridge-probe` | `seed-bridge-probe-request` | `seed-bridge-verdict` | unchanged document |
| `update select` | `seed-update-select-request` | `seed-switch-outcome` | closed decoder |
| `update rollback` | `seed-update-rollback-request` | `seed-switch-outcome` | closed decoder |
| `identity` | `seed-identity-request` | `seed-identity-report` | `report.error` becomes `error` in the envelope |
| `firstboot` | `seed-firstboot-request` | `seed-firstboot-report` | the same |

`--json` works on all of them and means the same thing everywhere.

## Slices

Each slice is one landed stage with its own tests. None carries a time estimate.

1. **Schema as data.** Express the combinators in `plan-schema.ts` as a small data language, so one description yields the decoder, a canonical form, a skeleton and JSON Schema. Existing record schemas are re-expressed on it without changing a byte on disk.
2. **Envelope and exit codes.** One emitter in front of every command, the `Refusal` type with codes, `--json` honoured everywhere, text rendered from the envelope, and exit 2 for `usage`.
3. **Result schemas.** A closed decoder per result, the shape fixes, the new fields, and round-trip tests against the receipts already recorded under `.test-agent/`.
4. **Requests.** One request schema per command. Flags build the document, so there is one validation path and one message style. `next` is derived from the first task definitions, `first-install` and `same-machine-update`, and tested.
5. **`run`, `schema`, `request`.** The managed worker takes the same request document that `run` does.
6. **Command table.** Help, usage and flag parsing derive from the request schemas. This is the declarative dispatcher from the [shape assessment](/design/seedctl/shape0.glm54.md#dispatcher), arrived at from the data side.

The harnesses move with the slices that touch them: `jq` paths gain `.result`, and stderr regular expressions become `error.code` checks one at a time. The messages they match today stay byte for byte, so a harness that has not moved yet still passes on stderr.

## Verification

- **Without root:** decoder round trips for every request and result; envelope emission for each `status`; template checks for `next`; and replaying each harness's `jq` expression against the recorded results under `.test-agent/`, wrapped in the new envelope.
- **Needs the operator's runs:** every end-to-end harness, as after any change to seedctl. Nothing in this design can be confirmed end to end in an unprivileged session.

## Decisions taken here, and what is left open

Taken, and reversible while the format is 1:

- the envelope's fields and the name `format`;
- refusal documents on stdout, where today a refusal leaves stdout empty;
- exit 2 for `usage`;
- target-relative record references instead of absolute host paths;
- `changed` in every envelope;
- `next` templates;
- preview as its own request kind rather than a `dryRun` field;
- no terminal-dependent default; `--json` is explicit.

Left open:

- Whether `status` in its two forms should become one command once they share a request kind. That is a surface question from the shape assessment, not a data question.
- Whether the four things harnesses import modules for should all become commands. The boot manifest and the live identity tuple do in slice 3. Fault injection inside a write and stateful observers are test seams, and probably stay imports.

## Related reading

- [The shape assessment](/design/seedctl/shape0.glm54.md) found the missing contract and named "commands as typed requests" as an alternative; this design takes it.
- [primitives0](/design/seedctl/primitives0.gpt62ast.md) set the rule this design keeps: a record is evidence, never an executable plan. A request is the operator's intent; a result is evidence about what happened to it.
- [prepared0](/design/seedctl/prepared0.gpt62ast.md#which-operation-owns-which-fact) assigns each fact to one operation. `records` and `result` follow that assignment: a result restates only what its own command established.
- [The update runbook](/doc/mkosi/seedctl-update.md) is the sequence `next` expresses as data.
- Precedents were read from each project's own documentation: [jw's envelope](https://github.com/rektide/jj-waltz), [cargo metadata's compatibility policy](https://doc.rust-lang.org/cargo/commands/cargo-metadata.html), [terraform's machine-readable stream](https://developer.hashicorp.com/terraform/internals/json-format), the [AWS CLI skeleton round trip](https://docs.aws.amazon.com/cli/latest/userguide/cli-usage-skeleton.html) and the [Ansible module contract](https://docs.ansible.com/ansible/latest/dev_guide/developing_modules_general.html).
