---
type: ImplementationGuide
title: Runtime2 — independent native hosts and retained providers
description: Runnable experimental native programs, module/service hosting, constructive CONFIG, late component workloads, offline service images and retained provider delivery.
resource: /runtime2/README.md
status: experimental
generated: { by: "model:openai/gpt-6.1-sol#xhigh", at: 2026-11-06 }
sources:
  - resource: opencode://ses_e505c1b8bffeIbcdLOrOz2Sh5Q
    title: playful-knight — first native runtime2 implementation and executable transaction/cancellation evidence
  - resource: opencode://ses_e5023b12dffeoQjvNuIngxnHw7
    title: sunny-moon — independent hosts, open typed services/errors, executable publications, component images and retained provider closure
  - resource: /design/runtime-direction/runtime2-review0.gpt6a.md
    title: Commission for independent hosting and unlike multi-workload pressure
  - resource: /design/runtime-direction/runtime2-commission0.gpt6a.md
    title: Broad experiment and non-adoption boundary
---

# Runtime2

An executable experiment, **not an adopted replacement**. Existing runtime,
playbooks, HOME startup files and live services remain untouched. Examples use
explicit disposable roots under `/tmp/opencode/` and retain their evidence.

## Run and check

Use the repository's installed Effect `4.0.0-rc.118` and tooling. The only new
dependency is **build-time esbuild**, scoped to this experimental package:

```sh
pnpm --dir runtime2 install --frozen-lockfile
pnpm --dir runtime2 check:type
pnpm --dir runtime2 check:style
pnpm --dir runtime2 test
node runtime2/examples/direct.ts
node runtime2/examples/components.ts
node runtime2/examples/retained.ts
```

The current suite has **50 tests**. Retained-provider execution requires Node 24+
and explicit external tools; exercised here with Node 26.6.0, `/usr/bin/cc`,
`/bin/sh` and `/usr/bin/systemd-analyze`. No package or service is installed on the
live host. `systemd-analyze verify --root=…` validates material, not a running manager.

- **`direct.ts`**: the original CONFIG → real C build → material package/offline
  consumer, isolated shell startup/fresh shell, and four receiver outcomes.
- **`components.ts`**: project configuration selects a discovered dependency graph;
  two independent child workloads compile products and supply typed binary/config/
  unit material to a separate offline image. The fixture also contains an unselected
  component. `result.json` and a journal are retained.
- **`retained.ts`**: bundles the general host, component/workshop/asset modules and a
  declared file resource. The delivered provider independently runs the component
  program and original workshop against different workload roots.

## General host: no mandatory workshop

`cli/main.ts` is an importable function; **`cli/entry.ts` is the source executable**.
The default catalog and init are empty. Examples are ordinary explicit modules:

```sh
node runtime2/cli/entry.ts catalog --target /tmp/opencode/native-host
node runtime2/cli/entry.ts catalog --target /tmp/opencode/native-host --module runtime2/examples/workshop-host.ts
node runtime2/cli/entry.ts invoke workshop/demo null --target /tmp/opencode/native-host --module runtime2/examples/workshop-host.ts
node runtime2/cli/entry.ts publish --target /tmp/opencode/native-host --module runtime2/examples/workshop-host.ts
/tmp/opencode/native-host/.runtime2/publication/current/bin/install workshop/build
/tmp/opencode/native-host/.runtime2/publication/current/members.d/workshop.status.before
```

`--module FILE` uses normal trusted native imports. `--workload ROOT` and optional
`--workload-id ID` bind source/project identity separately from the default file
target. `--tool NAME=/absolute/path` binds extra execution resources. For an existing
component fixture, supply its project and staging roots explicitly:

```sh
node runtime2/cli/entry.ts invoke components/compose-image '[]' --module runtime2/components/module.ts --workload /tmp/opencode/my-project --target /tmp/opencode/my-staging --tool unit-validator=/usr/bin/systemd-analyze
```

That command needs a real `project.json` and `components/*.component.json`; use
`examples/components.ts` to create and demonstrate the complete format. Composition
currently validates **system-audience units only**. User-audience composition rejects
at admission. The intended service account becomes `User=` in unit material; it
does not change the local process account or perform chown/manager activation.

## Native imports, typed services and module assembly

`program()` pairs request/admission/result/error codecs with an actual annotated
Effect Workflow. `activityProgram()` adapts a real Activity. There is no custom
workflow AST. A public `Program<I,A,O,E,R>` exposes domain errors and required
services; managed Invocation/engine/instance/scope services are supplied internally.
Boundary failures remain `Fault`, so imported calls return `E | Fault`.

Native callers can use an empty finite session and ordinary Layers:

```ts
import { Effect } from "effect";
import { withSession } from "./host/session.ts";
import { planComponents } from "./components/programs.ts";
import { repositoryLayer } from "./components/repository.ts";

const planned = withSession(binding, (session) => session.invoke(planComponents, [])).pipe(
  Effect.provide(repositoryLayer(binding.workload!.root)),
);
```

`host/assembly.ts` assembles explicitly chosen modules inside a Scope. A module
exports `extension` with `id`, `runtimeIdentity`, required capabilities, optional
named file resources, and a scoped `register` function. Registration can build a
domain Layer, call `catalog.add(definition, services)`, and contribute memberships
and init. See [the component module](/runtime2/components/module.ts), not a kernel
switch. Discovery erases error/result types only at its heterogeneous catalog edge;
imported calls retain their types. Saved hosts, sessions and tickets reject use
after their owning scope closes.

Service acquisition and release are ordinary Effect lifetimes: put a Layer around
the whole `invoke`, or retain it in the host scope across admission/execution. A
ticket's body reads the **executing occurrence's** services, not the first registered
or admitted context. A native verifier can still capture live resources; types do
not make a closure outlive its Scope.

CONFIG factory instances share an explicit implementation token and stable schemas.
Reconstructing `operations(resource)` with the same resource ID therefore does not
capture its first recipes/bytes. Same-named local recipes remain independent across
resources and bindings. Other independently constructed Programs with equal IDs but
different default implementation tokens still conflict. Tokens are trusted code/
schema assertions, not structural closure equality.

## Entries and exact publications

`publish` creates a retained generation, then atomically switches `current`:

- `actions.d/*.json`: ranked generated membership data, stable IDs independent of rank.
- `members.d/<encoded-id>`: genuine executable invocation of one exact bound member.
- `bin/<encoded-collection>`: broad/narrow executable collection, accepting a route prefix.
- `host.json`: explicit binding, selected module references and membership snapshot.
- `manifest.json`: expected membership and executable/host bytes and modes.
- `local.d/*.json`, **outside** the generation: explicit conflict-checked local lane.

Bound executables verify and use their physical generation, not a later `current`.
Their host data is private (0600), scripts owner-executable (0700). Old generations
remain runnable evidence. No automatic prune is performed. Pinned generated entries
do not silently import a changing local lane; ordinary CLI collection selection can
include that lane. CLI collection calls reject a different publication binding;
`--host FILE` refuses ad hoc binding/module overrides.

`plan COLLECTION [route/prefix] --host …/host.json` admits the known frontier without
member bodies. `run` admits that frontier before the first member executes. Native
programs may discover later frontiers; a plan does not statically trace arbitrary TS.
Automatic membership remains metadata, not scheduling authority.

## Provider profiles and selection

**Editable/copied source** remains available:

```sh
node runtime2/cli/entry.ts bootstrap /tmp/opencode/source-provider
/tmp/opencode/source-provider/current/runtime2 catalog --target /tmp/opencode/other-root
```

This profile copies the source tree without a hardcoded list of domain directories,
but intentionally uses a checked **mutable shared dependency link**. It is not a
retained dependency closure. `--provider` cannot merely relabel unrelated loaded code.

**Retained provider**: `provider/pack.ts SPEC.json` accepts absolute `source`,
`destination`, `node`, a `modules` map (`native:alias` → source entry), and optional
`assets` map (resource key → file). For example, after choosing real absolute paths:

```json
{
  "source": "/home/rektide/src/compfuzor/runtime2",
  "destination": "/tmp/opencode/retained-provider",
  "node": "/absolute/path/to/node",
  "modules": {
    "native:components": "/home/rektide/src/compfuzor/runtime2/components/module.ts"
  }
}
```

The bundler uses normal package resolution, observes supplied source/dependency
bytes, rejects unresolved/non-builtin external imports, and retains JS plus declared
assets. A standard-Node verifier checks inventory, file bytes/modes and closure
identity **before importing the host**. No delivered `node_modules` exists. Modules
share one actual SDK/Effect identity; mismatched copies and unavailable capabilities/
resources reject before registration. Adding an external module to a retained host
requires rebuilding its closure, not an unpinned dynamic import.

This is **bundled JS/declared assets with external Node and tools**, not a hermetic,
authenticated or relocatable-machine image. Interpreter, compiler, validator, OS
libraries and workload are external. Generation paths are deliberately bound;
moving a generation without rebinding/rebuilding is rejected. Descriptor/installation
ownership is the trust anchor; hashes do not prevent malicious coordinated edits.

`provider/selection.ts` supplies optional **changed → canonical → deployed** selection.
`provider/choose.ts SPEC.json [host arguments…]` accepts `{selection, execution}`:
`execution` is an explicit Binding for launching; `selection` names candidates
`{id,node,entry,args}`, required capabilities/modules, and optionally
`changed: {candidate, baseline}` using a retained descriptor's SHA-512 `baseline`.
An empty/missing baseline in that stage rejects. Unchanged source falls through;
changed source must still pass the native handshake. Compatibility fall-through
occurs **before selection only**. `runSelected` launches once and preserves a
nonzero result; there is no provider retry after authored effects.

The baseline names observed absolute source/dependency origins, not jj dirty state
or timestamps. It is useful for that source location, not a universal resolver-lock
or source-set discovery proof. Plain bound publication pins a provider; opting into
editable preference uses the separate explicit selection spec.

## Retained first-build capabilities and limits

- Native CONFIG processors/validators, complete candidate maps, prepare/commit/inspect,
  guarded ordinary-error rollback, receipts/backups and advisory recovery inspection.
- Shared revisioned workspace with managed ordered observe/adjust/resolve init.
- Typed future occurrence results: admit producer/consumer early, explicitly execute
  producer, then `calls.readResult(ref, ExpectedSchema)`. No implicit producer execution,
  waiting/retry, foreign-run acceptance or durable-future claim.
- Real C products, separate install/package exposure, independent shell blocks,
  explicit stdin/environment processors, and distinct receiver failure policies.
- Finite memory execution, safe default history projections and secondary reporting
  failures. No general durable replay, exactly-once effects or generic rollback.

Each active session leases one scoped engine. Hosts create independent engines per
session; they do not share a handler singleton. Forced finite cancellation retains
the tested rc.118 `interruptUnsafe` correction: graceful `interrupt` did **not** stop
the active child process. Detached native workflows, compensation and generalized
process-descendant guarantees remain outside this profile.

Offline image delivery creates/updates selected entries; it does not prune old
files, chown, enable, start, mount or boot anything. Validator failure after image
publication reports partial effects and leaves inspectable material. Only native
host-architecture builds are implemented. Filesystem observations coordinate
cooperating operations, not malicious or all concurrent writers.

## Learning and continuation

- [First learning](/runtime2/design/learning0.gpt61sol.md): original pairing,
  CONFIG transactions, future results and cancellation findings; preserved unchanged.
- [Independent-host learning](/runtime2/design/learning1.gpt61sol.md): service/identity
  corrections, real module pressure, retained closure and remaining architectural costs.
- [HANDOFF](/runtime2/HANDOFF.md): exact owned commits, commands, retained receipts and
  the next review boundary.
