---
type: ImplementationLearning
title: Runtime2 — a host earns its independence through unlike consumers
description: Lessons from opening native service/error contracts, scoped module hosting, exact executable entries, late component workloads and actually isolated retained providers.
resource: /runtime2/design/learning1.gpt61sol.md
status: experimental
generated: { by: "model:openai/gpt-6.1-sol#xhigh", at: 2026-11-06 }
sources:
  - resource: opencode://ses_e5023b12dffeoQjvNuIngxnHw7
    title: sunny-moon — second runtime2 construction, typed lifetime/identity experiments, component images and source-isolated provider execution
  - resource: /design/runtime-direction/runtime2-review0.gpt6a.md
    title: Parent's five-part independent-host commission
  - resource: /runtime2/design/learning0.gpt61sol.md
    title: Earlier implementation argument and verified limits, preserved rather than rewritten
  - resource: /design/runtime-direction/operation-survey0.gpt61sol.md
    title: Open error/service contracts, distinct identities and live admission references used as comparison
  - resource: /design/runtime-direction/config-construction0.gpt6a.md
    title: Explicit native entry binding and domain-owned target/service argument
  - resource: /design/runtime-sourcing/direction0-syn.gpt61sol.md
    title: Changed/canonical/deployed selection, SHA-512 baselines and no fallback after effects
  - resource: /node_modules/effect/src/workflow/WorkflowEngine.ts
    title: Installed rc.118 registration context capture, memory execution scopes and forced interruption
  - resource: /node_modules/effect/src/Effect.ts
    title: Actual context provision semantics used for per-occurrence domain service dispatch
  - resource: /node_modules/@effect/platform-node/src/NodeServices.ts
    title: Narrow platform-service import avoids unrelated Redis peer resolution during bundling
  - resource: /node_modules/.pnpm/@effect+platform-node-shared@4.0.0-rc.118_effect@4.0.0-rc.118/node_modules/@effect/platform-node-shared/src/NodeRuntime.ts
    title: Main-process teardown behavior checked before testing selected provider exit-code preservation
---

# Independent-host construction: what changed

This continues, rather than supersedes, [learning0](/runtime2/design/learning0.gpt61sol.md).
The parent [review](/design/runtime-direction/runtime2-review0.gpt6a.md) chose a
substantial next pressure: make the workshop an ordinary consumer, open native domain
contracts, deliver a meaningful provider closure, and build something genuinely unlike it.

## 1. Moving the example out was necessary but not sufficient

The public CLI no longer imports workshop programs or shell settings. An empty host
has no definitions, memberships or init events. `host/assembly.ts` accepts explicit
modules, and `host/session.ts` supplies the independent finite execution profile.
The old init and demonstration now live in `examples/workshop-host.ts`.

The useful consequence was not tidier imports: independently authored module code
could acquire its own repository service, add definitions with typed service contexts,
declare file resources/capabilities, and contribute memberships without changing a
kernel domain switch. The component module imports neither example nor CLI code.
Native callers still need no module envelope or fabricated filesystem membership.

There is nevertheless a deliberate host envelope at the _discovery_ boundary. It
owns scoped acquisition, compatibility, init and membership assembly, not the native
body's control flow. This narrows the survey's “no required module envelope” statement:
none is required for a typed call, but an executable heterogeneous host needs a real
assembly contract. Discovery errors/results are erased there, not in imported calls.

## 2. Registration lifetime and occurrence lifetime are different

Installed rc.118 `WorkflowEngine.register` captures its calling context. Replacing
`Fault` with a generic error and permitting `R` in a body would therefore be insufficient:
the first registration could still supply another occurrence's repository instance.

The session now registers a dispatcher. Each execution installs its own handler and
captures the executing call's domain services; native Invocation, WorkflowInstance,
engine and Scope keys are deliberately not copied from the parent call. The current
occurrence provides those internally. A different service Layer on the next call is
actually used, rather than hidden beneath registration context.

Tests establish distinct things:

- Two concurrent sessions with different services use independent engines and never
  see each other's prefixes/targets.
- A ticket admitted under a short-lived Layer can execute its body under a different
  live Layer; acquisition/release counts match and no expired instance is used.
- A real Activity propagates a tagged domain failure without another attempt.
- An imported Workflow failure retains its schema tag across native encoding, so the
  caller can specifically recover `UnknownProfile`/`MissingComponent`.
- Closed hosts/sessions/tickets reject later use. A host's catalog edge also checks
  its lifetime, rather than handing out already-closed acquired services.

This is **not** a generic lifetime proof. A trusted admission verifier can capture a
resource itself. Keep such resources alive across the ticket, or construct guards from
retained observations rather than expired behavior. The example repository owns a real
scoped file handle and checks service liveness. Whole-call or host-scoped Layers are
the straightforward authoring paths.

### A type-inference trap found by use

The first generic attempt used `Exclude<R, Managed>` directly in admission's function
type. TypeScript could infer a body service, but failed to infer an admission-only
repository requirement. Another version leaked Invocation into callers' requirements.
The final constructor infers admission and body environments independently, then exposes
their union with managed body services removed. `Program<I,A,O,E,R>` is the public
pairing; request/result and native error codecs remain checked.

`Admission` verification errors also needed a real `E` parameter, rather than hiding
another `Fault` union inside a covariant generic. This was an actual authoring failure,
not an anticipated elegance claim. Compilation now exercises admission-only services,
body services, Layers, typed recovery and Activities.

## 3. Stable resource identity did not require occurrence-derived definitions

The earlier workshop encoded `current.occurrence` in CONFIG Program IDs to avoid
reconstructed-object conflicts. That was a cost of binding a resource into a handler
that could be registered only once.

CONFIG operation factories now share an explicit implementation token and stable
request/admission/result schemas. The handler for each occurrence uses _that factory
instance's_ resources. Reconstructed resources with the same ID can therefore carry
different inputs on repeated calls; separate resources can both have a `default`
recipe without collision. The workshop IDs are stable again. The component builder
reuses one definition across child workload bindings and repeated composition.

This is not global name-based deduplication. Independently created Programs get
different tokens and still conflict at equal IDs. Sharing a token is a trusted
factory assertion of a compatible implementation/schema contract, not equality of
arbitrary closures. Catalog duplicates remain errors. A separately bundled SDK is
not silently treated as the same runtime just because its version string matches.

## 4. The unlike program changed the target model

`components/` loads project configuration, discovers component declarations, closes
their dependency graph, chooses a typed profile, and creates several child workloads.
Each child constructs source/header/settings/unit CONFIG, admits a compiler before
the CONFIG result exists, explicitly produces that result, and compiles real C.
Dependent settings retain the actual prior product's digest. The program packages
selected binary/config/unit artifacts and installs them under an independent image
target, then validates units with a local `systemd-analyze --root` process.

The fixture has `database`, dependent `web`, and unselected `unused`. Tests show the
discovered set differs from the selected dependency closure; repeated composition
uses stable definitions; concurrent projects recover only their own profile errors;
cycles reject before builds; stale admitted source observations reject. A validator
failure after actual image publication preserves material and reports partial effects.

The old `execution.kind = offline` was wrong: it prevented a host validator/compiler
from legitimately operating on offline material. Execution now describes the local
tool environment. The kernel retains a **default filesystem address space**, but
`images/ImageTarget` is a separately typed domain service carrying image root,
architecture, audience and intended account. It is not a live manager capability.
The image account becomes `User=` material; local processes still run as the caller.

Only system-audience/native-architecture image composition is implemented and tested.
The builder rejects an unsupported user-audience profile at admission rather than
publishing first and discovering a validation mismatch afterward. No boot, manager,
mount, host package install, enablement or chown was introduced.

Two boundaries remain important:

1. Package/image installation is selected-entry publication, not a whole-tree
   transaction. Earlier or unselected existing files remain; no automatic prune.
2. Final image validation happens after material publication. Failure is partial,
   not a generic rollback claim. CONFIG's stronger bounded commit/ordinary-error
   restoration has a different extent and remains intact.

## 5. Executable publication is more than JSON membership

The original `actions.d` JSON remains useful catalog data, but now a publication also
contains runnable `members.d/<id>` and `bin/<collection>` entries. They launch the
same general host/admission machinery using explicit host data. Broad entries accept
route prefixes; direct members retain their exact input and membership identity.

The host descriptor, scripts, bytes and modes join the publication inventory. Bound
entries verify the physical generation, rather than resolve a new `current` halfway
through execution. A retained old member still works after an exact redeploy removes
it from the current generation. Ordinary CLI collections reject different full
bindings instead of reusing membership data under a new target. Private host data
and owner-executable scripts avoid inadvertently making execution ENV world-readable.

An actual mode check failed during development because `writeFile(mode)` is still
subject to umask. Publication now establishes its declared modes explicitly, as the
retained provider does. A typecheck also missed a TypeScript parameter-property that
Node's strip-only execution rejected; `erasableSyntaxOnly` is now enabled.

Generated entries pin their selected generation/provider. The mutable external
`local.d` lane is a separate CLI-selection surface, not silently injected into a
pinned old generated entry. Hashing is accidental-change evidence, not authentication
against a malicious writer replacing both descriptors and payloads.

## 6. Source retention and dependency retention finally have different implementations

Editable/copied source still exists. It no longer hardcodes a list of domain dirs,
but its shared dependency symlink remains explicitly mutable. It is intentionally
not relabeled as a portable closure.

The second profile bundles the general host and explicitly selected native modules
through normal esbuild package resolution. It inventories bytes actually supplied to
the bundler, checks the source location's Effect/platform version, rejects non-builtin
external imports, retains declared assets, and emits a standard-Node pre-import
verifier. Closure identity covers retained file inventory/modes, modules, ABI and the
declared Node path. There is no delivered dependency directory or magical loader.

The real test first creates a disposable normal package layout with copied packages.
An external import from that duplicate runtime is rejected on actual SDK/Effect
identity. The same sources then bundle successfully into a single coherent host.
The test alters only the fixture's Effect version to demonstrate compatibility rejection,
then makes fixture source, dependencies and original asset unavailable. The delivered
provider still constructs and validates the component image, consumes its retained
asset through a native operation, and runs a published member. A corrupt `main.mjs`
is rejected before it can execute. The working checkout's dependencies are never moved.

A bundling failure was instructive: importing the whole platform barrel made an unused
Redis peer necessary to _resolve_, despite tree-shaking. Narrow `NodeRuntime` and
`NodeServices` imports removed that irrelevant closure obligation. esbuild is a local
build dependency only, with an explicit scoped build approval; the provider does not
need it at execution.

The honest guarantee is **bundled JS/declared assets, external Node and tools**.
Compiler, validator, runtime libraries, OS and interpreter are not retained. Generation
paths are bound; relocation requires deliberate rebinding/rebuild. Neither the hashes
nor a version field authenticate the provider. Dynamic external extension imports are
not allowed in the retained profile; rebuild a coherent closure instead.

## 7. Selection can fall through; execution must not

The [sourcing proposal](/design/runtime-sourcing/direction0-syn.gpt61sol.md#3-resolution-and-delivery-are-independent-data)
distinguishes editable preference from code delivery. The new selector compares
SHA-512 deployment baselines, then probes changed/canonical/deployed candidates for
native ABI, capabilities and modules. Empty/malformed baselines reject. Baselines
are retained source/dependency origin observations, not jj dirty state or a last-run
timestamp, and are not refreshed after invocation.

The separation is structural: `selectProvider` returns one candidate and probe
receipts; `runSelected` has no candidate chain to retry. A selected fixture writes
an actual effect then exits 29. Both the API and executable `choose.ts` return that
status without running the fallback provider. Real retained-provider selection also
falls through an absent canonical candidate before work.

This is a practical subset, not full realization of the sourcing design. The baseline
uses absolute observed origins and selected package manifests, not a rebased relative
source-set/discovery manifest with every resolver/lock decision. New code enters through
declared imports/modules; immutable retained bytes are stronger than the source probe.
Source imports are trusted JS and may have import-time effects; handshake probing does
not sandbox them. Pinned generated entries and opt-in editable selection are separate
profiles, not a hidden global auto-switch.

## What remains a parent decision

The broad requested pursuit now has executable evidence, but this does not establish
adoption or exhaust the runtime design. Useful next pressures include:

- A second external author or non-filesystem authority domain, rather than enlarging
  this component example with manager/disk privileges.
- A package-level SDK distribution and independently packaged module resolution story;
  source imports and same-bundle modules work, arbitrary independently bundled SDKs do not.
- Stronger source-policy manifests, relocation and release/ownership/authentication
  decisions, if real consumers need them.
- More varied acquisition errors/init services, cancellation during module acquisition,
  or same-session concurrency, each with a stated evidence contract.

One engine per active session remains the chosen finite profile. The actual rc.118
graceful-interruption failure and forced finite cancellation tests are preserved.
No durable replay, detached-workflow, compensation, universal concurrency, filesystem
sandbox or all-process-descendant guarantee has been inferred from these types.

The [runnable guide](/runtime2/README.md) and [handoff](/runtime2/HANDOFF.md) maintain
entrypoints, exact receipts and next-scope boundaries. The earlier
[CONFIG construction argument](/design/runtime-direction/config-construction0.gpt6a.md#4-lean-on-implementation-question-2-bind-one-invocation-context)
is supported by actual imported/CLI/member calls and an ImageTarget service, while
the [operation survey](/design/runtime-direction/operation-survey0.gpt61sol.md#four-values-not-one-ever-growing-descriptor)
is revised by the scoped host envelope and explicit implementation-token distinction.
