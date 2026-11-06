---
type: ArchitectureInquiry
title: CONFIG as a formative runtime consumer — binding, material and lifecycle
description: Source-grounded assessment of the Mise/Zim convergence and current runtime packaging, with recommendations for CONFIG integration, explicit execution binding and operation-scoped observations in a broadly capable CFR.
resource: /design/runtime-direction/config-construction0.gpt6a.md
status: proposed
generated: {by: 'model:openai/gpt-6-astra#xhigh', at: 2026-11-06}
modified: {by: 'model:openai/gpt-6-astra#xhigh', at: 2026-11-06}
sources:
  - resource: opencode://ses_e5094afe9ffebi5LDbkqt5UVmu
    title: cosmic-rocket — recover broad runtime ambition, trace CONFIG construction, propose binding/observation semantics, and record that disputed Zim changes are not design requirements
  - resource: /design/runtime-direction/direction0.gpt6a.md
    title: Proposed facets, publications, shared runtime and domain-owned operations
  - resource: /design/runtime-direction/operation-survey0.gpt61sol.md
    title: Independent broad Sol survey, read only after its commit and joined in section 7
  - resource: /design/compfuzor-runtime/composition-problem0.gpt6a.md
    title: Original broad composition, material placement and early shared-runtime intent
  - resource: /design/compfuzor-runtime/reset-draft0.gpt6a.md
    title: Native definitions, occurrence identity, extensible initialization and mutable run data
  - resource: /design/runtime-sourcing/direction0-syn.gpt61sol.md
    title: Editable changed/canonical/deployed provider policy and coherent resource closure
  - resource: /vite.config.ts
    title: Actual source entry and generated omnibus destination
  - resource: /library/filter_plugins/runtime_bundles.py
    title: Deployment of the checked-in built runtime and command aliases
  - resource: /files/runtime/compfuzor-runtime.ts
    title: Multicall dispatch, physical-module deployment inference and prepared-action bridge
  - resource: /files/actions/operations.ts
    title: Central prepared-domain union and existing admission/execution seam
  - resource: /files/actions/runtime.ts
    title: Current action graph, setup and child-execution transport
  - resource: /mise.opt.pb
    title: Promoted Mise settings, shell contributions, independent Bash blocks and catalog execution
  - resource: /zim.opt.pb
    title: Named CONFIG ownership combined with projected startup and explicit cache construction
  - resource: /mise2.opt.pb
    title: Restored last pre-deletion isolated Mise declaration, retained as comparison ground
  - resource: /zim2.opt.pb
    title: Restored last pre-deletion top-level CONFIG and catalog-driven Zim declaration
  - resource: /doc/config/gen2-cutover.md
    title: Dated live rollout and ordinary-name promotion evidence
  - resource: /doc/config/definitions.md
    title: Independent definitions, exact bindings and application ENV projections
  - resource: /library/filter_plugins/config_definitions.py
    title: Independent spec compilation, alias generation, ownership and output collision checks
  - resource: /files/config/runtime.ts
    title: Config admission freezes context paths and strategies but does not snapshot all input bytes
  - resource: /files/config/context.ts
    title: Context, path-selector and complete-definition types
  - resource: /files/config/assembly.ts
    title: Explicit bound spec passed to a complete worker operation, with worker-path-derived cwd
  - resource: /files/config-run.sh
    title: Input enumeration, private candidates, validation, publication and ordinary rollback
  - resource: /files/config/install.ts
    title: Distinct assemble and copy/link installation strategies
  - resource: /files/config/capture.ts
    title: Existing byte/topology observations and their non-isolation limitations
  - resource: /files/config/registration.ts
    title: Source registration batches and callback-owned commit outcomes
  - resource: /files/config/inputs.ts
    title: Verified ordinary input edits retain mutations after rebuild failure
  - resource: /files/config-remote/runtime.ts
    title: Verified remote input put restores its selected registration on rebuild failure
  - resource: /runtime/configs/mcp/invocation.ts
    title: Verified current per-receiver outcomes, continued fanout and post-commit uncertainty
  - resource: /runtime/keybindings/invocation.ts
    title: Verified distinct current fail-fast receiver-batch policy
  - resource: /files/zim/runtime.ts
    title: Complete install and import composition across CONFIG, caches, loaders and registry
  - resource: /files/zim/activation.ts
    title: Paired loader preflight, upstream rendering, cache construction and final dotfile wiring
  - resource: /doc/config/simplification.md
    title: Behavioral contracts and completed renderer/compiler removals
  - resource: /doc/config/file-contracts.md
    title: Passive file offers and exact receiving inputs, separate from operative delivery
  - resource: /design/runtime-config-lane/assessment0.gpt61sol.md
    title: Earlier distinction between authored config actions and CONFIG subsystem operations
  - resource: /design/compfuzor-runtime/environment1.gpt61sol.md
    title: Selected defaults, effective views and caller-owned live-shell application receipts
  - resource: /doc/misebin.md
    title: Target-local real executable selection and capability checks across sudo
  - resource: /doc/mkosi/toolkit.md
    title: Guest-local runtime closure and explicit offline material targets
verification:
  scope: Current source and selected revision inspection; no live deployment or runtime tests
  result: Proposed interfaces are design sketches; Markdown and provenance checks are recorded separately
---

# CONFIG as a formative runtime consumer

## Position and scope

**CONFIG must help determine the runtime architecture.** It supplies real examples
of independently named instances, typed receiver binding, mutable membership,
candidate production, native validation, publication, delivery representations,
and application-specific activation. A callable shell adapter alone would leave
most of that knowledge unavailable to native composition.

The operator's current commission is an extensive enhancement of Compfuzor serving
many roles. The design should be evaluated across those roles. A convenient build
example can illustrate an interface; it cannot set the ambition or become the
gate through which all other requirements must wait.

**Operator clarification during this inquiry:** the recent Zim changes were
upsetting, are not must-do behavior, and do not select a design direction. The
operator requested restoring `zim2.opt.pb` and `mise2.opt.pb`, the work that had
been evolving, as key references with a different style. There is explicit liberty
to build what is good and no expressed preference selecting one of these styles.
The source observations below explain mechanisms and consequences; they do not
convert the disputed promotion into architectural requirements.

This inquiry concentrates on CONFIG/Mise/Zim and on the provider/binding and input
capture questions raised in conversation. The independently commissioned Sol
survey addresses the broader operation/composition contract. Sections 1–6 were
written without reading that survey; section 7 joins its completed, committed
findings.

Inspected ground includes the ancestry of
`443e75b33c2d55fca428d2177fc79306bbb5870a`, the working-copy sources on November 6,
and the specific promotion revisions below. Unrelated fclones/package/beads work
was present and is outside this inquiry. Operational reports are attributed
evidence, not newly repeated live checks.

## 1. What the current directories actually contain

The build direction is explicit in [Vite configuration](/vite.config.ts):

```text
files/runtime/compfuzor-runtime.ts      authored source entry
  + files/config, files/zim, ...       imported domain source
  + runtime/registry, runtime/configs  newer imported domain source
                 |
                 | Vite+ bundle
                 v
runtime/compfuzor-runtime.mjs          checked-in built artifact
                 |
                 | runtime_bundles.py → Ansible BINS
                 v
<deployment>/bin/compfuzor-runtime.mjs
```

`runtime/` also holds handwritten discovery/registry/domain modules and vendored
`zimfw.zsh`. Its current mixture is why the bundler uses `clean: false`. Directory
names therefore do not distinguish old/new architectures or source/generated
roles reliably. `files/runtime/` is not generated from `runtime/` in this build.

**Recommendation:** choose the destination source organization from coherent
domains, with explicit package/delivery output boundaries. There is no architectural
reason to retain either current directory split. An actual source move needs its
imports, compiler asset references, packaging and documentation repaired together.

For [files/actions](/files/actions/runtime.ts), preserve the knowledge encoded in
its behavioral tests and contracts: exact audience selection, all-known-binding
admission, grouping, argument interpretation, process outcomes, and deliberate
automatic execution. The central domain union, physical-entry root inference,
private JSON session transport and shell-body bridges describe the current mixed
execution architecture. They are candidates for replacement, not the mandatory
foundation of native CFR. Extract reusable implementations where useful; transport
needed for genuinely independent processes may still have a role.

## 2. The Mise/Zim convergence combined different lines of work

Two particularly informative changes are:

| Revision | Inspected change |
|---|---|
| `bdfe508b6bb0b47d8e2be2aa3d6ed8f4255ceeea` | Promoted numbered Zim behavior into ordinary `zim.opt.pb` while retaining its already-newer independent `CONFIG_DEFINITIONS.zim`. Added catalog execution, projected startup paths, cache paths, explicit dotfile selectors, user-bin contribution and prepared-startup behavior. Deleted the numbered playbook. |
| `8b833fa1fa5cd35b92ba8abfec5a27a6bbcffff0` | Promoted Mise config-root selection, Zim contribution and fresh-shell status into ordinary `mise.opt.pb`, retaining ordinary Bash startup paths and dropping the isolation-only branch. Added catalog execution and deleted the numbered playbook. |

The independent-definition implementation had landed earlier at
`49950356cecc6bfe4d3f54db88532b4508e5d9bf`. The numbered experiments originated at
`ab2b00c67daf9ecd3f0bade1f5b118e5661a8c6c`. Thus the final files are a convergence
of several evolving lines, rather than evidence that one uniformly newer runtime
replaced an older one.

The [rollout account](/doc/config/gen2-cutover.md) records a commission to promote
verified behavior while retaining the newer definitions. That recorded source
promotion does not settle the operator's present architectural concern about the
combined design, nor establish that every current source change is deployed. The
operator's current clarification above governs this inquiry; a previous agent's
description of the promotion is historical evidence, not continuing acceptance.

The last pre-deletion numbered Zim declaration uses top-level `CONFIGS`,
`CONFIG_CONTEXTS` and `CONFIG_INSTALL_OWNER`, while ordinary Zim carries the named
`CONFIG_DEFINITIONS.zim` packaging. The numbered Mise declaration also expresses
an isolated config/startup environment and `MISE2_*` selection paths. Both sets
use substantial shared CONFIG/Zim implementation, but their declaration and
selection styles deserve comparison on their own terms. Restoring the files
preserves that comparison; neither style is selected by restoration.

Terra medium restored both playbooks in `ca7c3921`, with byte equality against
their last pre-deletion versions and passing Ansible syntax checks. Companion
`files/zim2` (symlink to `zim`) and `files/mise2/mise2-config.zsh` were restored
with exact type/target/content/mode checks in `dbce3f96`. The shared Zim discovery
and Mise cache/status helpers still contain post-promotion changes. This is
restoration evidence, not a new live deployment or reconstruction of the whole
historical runtime.

### The combined result has several distinct owners

1. **Mise's native settings:** the selected `MISE_CONFIG_DIR` and
   `mise settings set`; existing tool selections and explicit overrides matter.
2. **Mise's shell contribution:** a phase-10 fragment selecting its config root
   before phase-20 Zim Mise activation. It is producer material imported into a
   selected Zim host.
3. **Mise's Bash installation:** independent managed blocks in Bash startup files.
   Sharing block-in-file does not make these an authored CONFIG definition.
4. **Zim's CONFIG definition:** `zimrc` and `zimenv` recipes, inputs, validation,
   contexts and consumer publication under exact definition `zim`.
5. **Zim's activation lifecycle:** loader projection, two caches, dotfile source
   lines and host-registry publication. `install_owner: zim` prevents ordinary
   aggregate installation from also executing the generic CONFIG installer.
6. **Action execution:** the catalog-driven flow flag changes which commands
   `compfuzor-flow.sh` selects. It does not deliver the proposed Effect-native
   initialization, operation model or shared provider.

There is also the generic `config` action lane: `config-mise-cache.ts` generates
cache inventory. [CONFIG's fixed commands and that lane](/doc/config/README.md#the-config-compositor-lane)
have different argument and behavior contracts. Public operation identity should
make these differences explicit without requiring filename exceptions everywhere.

## 3. What CONFIG requires from the shared construction

### Exact identity and inspectable composition ownership

The useful binding is at least:

```text
deployment → CONFIG definition → context → recipe/input selection
```

Defaults are user-facing selection conveniences. They must not redirect a Zim
operation already bound to `zim`, or an advertised receiver already naming an
exact definition, recipe, input and context. Several independent definitions may
use the same recipe names and must retain separate identity and transaction scope.

Installation ownership also has to survive composition. A generic CONFIG operation
remains callable and reusable inside Zim, while the ordinary aggregate selects the
complete Zim install once. The plan should explain that coverage explicitly. Do
not infer duplicate work merely from equal output paths, or deduplicate two
intentional calls to the same operation. Ownership of an aggregate contribution
is distinct from permission to call a reusable domain function.

### Domain programs with meaningful internal results

The destination Zim installer should be an ordinary native domain program using
CONFIG's service, a loader/cache service, delivery primitives and the selected
host binding. Its public result should distinguish configuration publication,
cache construction, startup wiring and registry state.

The current [Zim install](/files/zim/runtime.ts) already expresses an order:
optional canonical assembly; consumer CONFIG install; activation installation;
registry preflight and publication. [Activation](/files/zim/activation.ts) validates
both projected loaders, installs them, builds both caches, then wires dotfiles.
These are useful facts to expose, but that sequence is not one rollback-capable
transaction. Existing loader locations may already be sourced by running shell
startup, so writing a loader before final wiring can still be externally visible.
The sequence itself is open to redesign, including what is prepared, installed,
activated or left to shell startup; the operator has not required the promoted
Zim sequence as the destination.

A successful CONFIG commit followed by a failed Zim cache build must be expressible
as partial completion with an owner-specific recovery direction. A process exit
code, a single `changed` boolean or generic automatic retry cannot carry that meaning.

This is why the public contract should support structured outcomes, owner-defined
commit boundaries, related status/recovery operations, and typed material/results
passed between operations. The runtime journal can retain those results; it does
not confer atomicity on the containing workflow.

### A native CONFIG service is an architectural objective

I lean toward a typed CONFIG service that exposes its actual capabilities:

- resolve an exact definition/context and selected recipes;
- observe and interpret ordered inputs, including local edits and enabled state;
- produce candidates and validate their native closure;
- commit a domain-owned candidate batch;
- install through assembly or through whole-output copy/link publication;
- register/update selected inputs coherently with receiver work;
- inspect material, provenance, drift and activation-related evidence.

These can be complementary protocols exported by the CONFIG module. An ordinary
`assemble` operation remains complete. A candidate API, where offered, is explicitly
pre-publication and scoped: it owns candidate storage/lifetime, validation state,
input/output guards and the right commit implementation. Callers cannot treat the
current complete `runAssemblyResult()` as such an API.

The current worker's all-candidate validation and ordinary rollback are valuable
behavior. Its shell implementation and implicit resource paths are open to
replacement. A future native implementation can preserve processor interoperability
without preserving the shell orchestration. That requires carrying forward the
actual contract, including copy/link topology, existing output modes, candidate
stdout, block retirement and validation of the complete selected batch.

The inspected [worker](/files/config-run.sh) stages candidates, then commits output
entries with rename and ordinary rollback on selected failures. It does not supply
a crash-atomic multi-file transaction or general concurrent-reader isolation.
Represent those limits honestly in the service's result and recovery semantics.

### Rich configuration without one universal configuration schema

CONFIG owns recipes, reducers and context semantics. Zim owns shell channels,
cache construction and startup. Mise owns tool selection/settings. Systemd owns
unit semantics. The runtime needs reusable execution, observations, resource
references and composition services across them; it does not need a universal
`context` whose meaning alternates between all those domains.

This boundary enables more ambitious work: native generators can return selected
ENV views, candidate content, build outputs or receiver offers to downstream
operations. [Passive CONFIG file descriptions](/doc/config/file-contracts.md)
already point toward explicit material contracts, while deliberately not providing
automatic delivery or native acceptance. Capability descriptions must retain that
distinction.

## 4. Lean on implementation question 2: bind one invocation context

**Use an explicit entry/binding protocol and one in-process invocation service.**
Executable path spelling is an input to selection. Physical implementation
location is an input to provider resolution. Neither is a substitute for target
identity.

An illustrative binding record contains:

```ts
type InvocationBinding = {
  provider: ProviderSelection;
  execution: ExecutionEnvironment;
  workload?: DeploymentSelection;
  publication?: ActionPublication;
  audience: Audience;
  target: DomainTarget;
};
```

These names are proposed concepts, not current APIs. `DomainTarget` is an
extensible domain contract, not a central union listing CONFIG, Zim, systemd and
every future operation. A storage-preparation or provider-bootstrap operation can
have an explicit intended target before a deployment exists.

### How entries reach it

1. A tiny bootstrap preserves the invocation spelling and follows bounded aliases
   to a known entry locator. Explicit CLI/library requests can supply that locator
   or their target directly.
2. The locator names the workload and action store, the editable provider policy,
   and protocol requirements. Resolve a publication once; retain its physical path.
3. Select a compatible provider closure using the declared policy. Keep the
   operator's changed/canonical/deployed selection capability; a packaged provider
   slot is one supply mechanism, not a reason to remove editable source use.
4. Resolve the exact member/definition and explicit receiver/target context. Typed
   services carry the result to every native child. Domain resources such as the
   CONFIG worker and processor assets come from named provider resources.
5. A process boundary receives an explicit, versioned request plus constructed
   environment/argv/cwd. It does not discover the parent run from incidental global
   variables. Legacy opaque executables get their own declared adapter semantics.

The launcher has to work with an established interpreter/provider bootstrap; its
own installation cannot call an absent global `cfr`. The proposed shared bootstrap
is a first-class construction problem with its own terminating local installer.

Native imported calls should use the same invocation service for setup, admission,
history and occurrence identity. They need no filesystem membership to exist as
typed calls. Directory membership is one useful public composition surface.

### CONFIG makes the provider boundary unavoidable

[assembly.ts](/files/config/assembly.ts) currently derives cwd and initial `DIR`
from the worker pathname. The worker subsequently reads `deploymentRoot` from
the spec, but still has fallback leaf/runtime paths under `DIR`. Sharing only the
JavaScript entry would leave hidden deployment-local implementation dependencies.

Bind the worker, processors, validators, resource roots, cwd and environment
explicitly. A packaged closure should advertise protocol capabilities and
resource names. Source delivery should resolve ordinary package dependencies;
provider compatibility includes the SDK/Effect identity used by native modules.
This is also where tool capability checks belong: the latest Zim implementation
requires block-in-file render-input support, beyond merely finding an executable.

[Misebin](/doc/misebin.md) and the [image toolkit](/doc/mkosi/toolkit.md) supply
two concrete target-local precedents: a real executable selected as the intended
account, and a private interpreter actually probed inside the guest. The runtime
provider needed to start CFR is a bootstrap prerequisite. A tool installed by an
earlier operation can instead be a produced capability consumed later; its
selection must be linked to that operation rather than silently rediscovered from
an altered ambient PATH.

## 5. Lean on implementation question 3: capture at the right boundary

**Freeze identity and decisions early; observe mutable content at the operation
that owns consuming it; carry produced results explicitly.** One global snapshot
rule would break useful composition.

| Information | Recommended boundary |
|---|---|
| Generated membership, defaults, binding declarations, generated domain specs | Publish together as a retained declaration generation; retain source/provider requirements. |
| Execution identity, provider, selected publication, asserted audience | Bind before authored work; retain in the invocation context. |
| CONFIG definition/context/recipes, receiver subset, output locations, installation strategy | Resolve through shared initialization and admission before the known aggregate mutates state. |
| External file/profile/registry evidence that justified a selection | Capture contents/topology or an explicit revision, retain provenance, and check the relevant guards. |
| Live CONFIG input set or output state to be transformed | Capture at the domain's execution/transaction boundary, with its own validation and concurrency rules. |
| Outputs created by preceding operations in this run | Pass a typed produced-artifact/result reference from that occurrence; resolve its revision when produced. |
| Mutable application settings and collaborator intentions | Keep original observations separate; update typed run data deliberately before its consumer is bound. |
| Credentials and sensitive configuration | Supply through appropriately scoped runtime resources; history keeps safe references/summaries rather than indiscriminate payload copies. |

The publication should contain generated specs or exact references into a separately
retained spec publication. It should not capture the user's entire mutable CONFIG
input tree at every Ansible render. Conversely, a generation containing only links
to independently overwritten control specs does not establish coherent declaration
selection.

### Why input timing matters

Consider this proposed native program:

```text
generate selected environment projection
  → import that projection into a chosen Zim host
  → assemble host CONFIG
  → rebuild the affected cache
  → observe fresh activation health
```

The host, definition, context and writable destinations can be fixed up front.
The first operation's output bytes do not exist yet. Freezing every input at run
start would either reject the program or reuse stale material. Reopening every
selector later would let unrelated environment/registry changes redirect it.

A produced-artifact reference solves a different problem from a path string:
it names the producing occurrence and output, then carries the completed revision
and domain evidence forward. Existing bytes can also be explicitly observed and
used; they do not require a prior CFR receipt.

The planned import changes the receiving input set intentionally. The later
assembly needs the post-import selection, while its receiver identity stays
fixed. Its plan should name that dependency/admission boundary. Expected writes
must be linked to their producing operations; arbitrary concurrent changes are
not accepted merely because a re-read sees new bytes.

The same rule makes status-before and status-after genuinely fresh observations,
and makes build/install and confext production composable without pretending the
whole host was snapshotted.

### Configuration of the run and configuration produced by the run

Shared initialization also needs to keep these distinct. A selected ENV view can
retain authored defaults and provenance while collaborators adjust effective
settings. Those settings can become a child-process environment, a CONFIG input,
or a proposed live-shell update through different projections. None implies the
others were applied.

The [selected-environment probe](/design/compfuzor-runtime/environment1.gpt61sol.md)
is useful evidence for this boundary: a shell owns its unexported variables and
last-applied receipt; a child process cannot observe or acknowledge them on its
behalf. Its previous bounded implementation recommendation does not limit the
present broader commission. The reusable lesson is explicit owner observation,
pure resolution, and application/acknowledgment by the actual destination owner.

Likewise, setting Mise's native config root, selecting the CFR implementation
provider, and supplying an application's environment are three independently
meaningful selections. A larger runtime should expose their relationships without
collapsing them into one global configuration object.

### Current evidence and limits

Current CONFIG action admission copies the spec and concretizes selected context
paths and strategies. The worker enumerates ordinary input globs later. Thus
admitted destination identity and captured material bytes are already different
facts, although the current interface does not express that difference richly.

[capture.ts](/files/config/capture.ts) records referent bytes and link/parent
topology, with explicit warnings that checks are not filesystem isolation.
[registration.ts](/files/config/registration.ts) restores registration slots on
ordinary callback failure, but a completed CONFIG commit cannot be undone merely
because later cleanup throws. These are concrete reasons to carry commit-aware
outcomes and domain recovery information through the new runner.

A retained declaration generation similarly guarantees selected declarations,
not immutable external source checkouts or successful rollback of host effects.
Native source mode should report observations honestly; a packaged code closure
can make the stronger code-retention claim.

## 6. Consequence for the proposed direction

I would revise the center of gravity of
[direction0](/design/runtime-direction/direction0.gpt6a.md) to:

> A native composition and domain-service runtime, with shared initialization,
> explicit execution/target binding, operation-scoped observations, typed material
> handoffs and inspectable lifecycle outcomes. Published action directories are
> its executable-facing composition interface.

CONFIG and Zim are formative examples of that construction, alongside builds,
service operations, material packaging and pre-write preparation. Keeping domains
as owners should allow their implementation and APIs to improve substantially.
It should not become a rule that existing shell transactions and wrapper stacks
must remain permanently opaque.

## 7. Join with the independent broad operation survey

Sol high's [operation survey](/design/runtime-direction/operation-survey0.gpt61sol.md)
was committed as `099d3c36` before this join. I read its complete account and checked
its consequential distinctions directly in ordinary CONFIG inputs, config-remote,
MCP and keybinding execution sources. Its reported Markdown checks are trusted;
they were not rerun merely to confirm its work.

### Native CONFIG construction is a first-class objective

The strongest extension is to make native programs able to **construct** complete
configuration resources, rather than only locate controller-generated specs.
Independent resources and domain transactions should be available through typed
CONFIG APIs, alongside native block/file providers that do not require a complete
CONFIG graph for every small job.

For example, a native shell module could define its input collections, block
reducers and native validators as a typed resource, bind it to a chosen host,
assemble it, and pass the resulting config/material handles to a Zim cache or
activation operation. The exact constructor spelling and lifecycle remain proposed.
Top-level CONFIGS and named YAML definitions can compile to the same semantics;
the current named-definition YAML shape does not have to become the native API.

This requires actual domain engineering. The existing shell worker cannot execute
an arbitrary in-process TypeScript processor closure encoded into JSON. I lean
toward a native CONFIG construction/candidate service as the destination, retaining
external processors through explicit adapters. Complete operations and optional
separately prepared candidates should share that implementation.

### A rich public operation contract, with open domain protocols

My lean on question 1 is a public **bound program**: typed public request, domain
admission, scoped execution, typed result/error and optional domain protocols.
Admission returns selected facts, observations, guards and deferred readiness
obligations. Membership and occurrence are separate values. Shared initialization
and revisioned mutable collaboration are substantive capabilities of the host.

Use native Workflow/Activity exports with annotations for the public integration,
ordinary functions/Effects inside domains, and a distinct managed invocation service
for admission/setup/history. Keep executor/profile integration separable from the
operation's domain semantics. Effect's raw `execute` is not automatically a managed
CFR call. Requiring every helper to become a Workflow would obscure normal code.

Optional typed protocols can expose build products, candidate transactions,
receiver acceptance, material projection, status or recovery. Each protocol has a
domain owner and useful imported types. This provides breadth without a central
kind switch or a mandatory all-purpose lifecycle that every operation imitates.
Native/library calls and pre-deployment operations remain first-class without
creating a synthetic `.d` membership.

### Failure semantics must become easier to use, not remain hidden

The verified current contrasts are especially instructive:

- Ordinary CONFIG input mutation calls rebuild and returns 4 on failure while
  explicitly retaining the input edit (`files/config/inputs.ts`, lines 83–93).
- Config-remote put restores the previous selected link or removes the new one
  when rebuilding fails (`files/config-remote/runtime.ts`, lines 27–53).
- MCP processes later receivers after a target failure and reports known
  post-commit uncertainty (`runtime/configs/mcp/invocation.ts`, lines 343–425).
- Keybinding fanout returns on the first nonzero receiver result
  (`runtime/keybindings/invocation.ts`, lines 440–459).

Those policies can be redesigned deliberately; a shared runner must first make
their extent and outcome visible. A universal rollback hook or one batch default
would otherwise quietly invent behavior. CONFIG's complete-candidate validation
also requires an owner-controlled inner extension point, rather than a generic
before/after-operation wrapper.

Together the surveys support broad construction around domain services, native
programs, explicit binding, typed material/results and declared lifecycle policies.
The old execution authorities and source layout are replaceable. The `.d` surface
is valuable as an inspectable collection interface, while the complete system must
also support native construction, dynamic work, multiple targets and library use.

## Connections and verification

- [Runtime reading map](/design/runtime-direction/index.md) preserves the proposals
  and current operational evidence; this inquiry adds a source-grounded CONFIG and
  binding account rather than accepting the previous architecture wholesale.
- [Original composition brief](/design/compfuzor-runtime/composition-problem0.gpt6a.md)
  is precedent for broad contributions, material/exposure relationships and shared
  runtime before the deployment's first write.
- [Reset draft](/design/compfuzor-runtime/reset-draft0.gpt6a.md) supplies the native
  authoring, mutable initialization and occurrence argument this inquiry extends.
- [CONFIG simplification](/doc/config/simplification.md) provides behavior to
  preserve and demonstrated deletion of accidental machinery; its historical
  implementation sequence is not a new scope restriction on this commission.
- [Runtime config-lane assessment](/design/runtime-config-lane/assessment0.gpt61sol.md)
  is an earlier concrete example of execution-model convergence failing to follow
  from merely adding a config action name.

Evidence is source/history inspection and attributed prior reports. No current
live health, working SDK, crash-atomicity, or new runtime conformance is claimed.
