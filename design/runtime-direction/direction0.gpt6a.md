---
type: ArchitectureProposal
title: Runtime direction after operational use — facets, exact membership, bound execution
description: Standalone reassessment of CFR after October–November deployment work, integrating action drop-ins and multicall facets with domain-owned operations, target-local execution, and a replacement-oriented landing sequence.
resource: /design/runtime-direction/direction0.gpt6a.md
status: proposed
generated: {by: 'model:openai/gpt-6-astra#xhigh', at: 2026-11-05}
sources:
  - resource: opencode://ses_e51ec450dffebrDA6ZWuzchJ3E
    title: kind-forest — broad source/history assessment and standalone runtime revision, commissioned as an unaccepted proposal
  - resource: /design/bins-facets/facets0.glm53max.md
    title: Operator's action-drop-in and multicall-facet idea, with its original open questions
  - resource: /design/compfuzor-runtime/reset-draft0.gpt6a.md
    title: October 12 predecessor architecture
  - resource: /design/compfuzor-runtime/reset-assessment0.gpt6a.md
    title: Predecessor source assessment and Effect integration hazards
  - resource: /design/compfuzor-runtime/composition-problem0.gpt6a.md
    title: Original composition, material placement, and shared-bootstrap commission
  - resource: /design/runtime-direction/recovery0.glm53fx.md
    title: Recovered direction and historical evidence, read as a dated account
  - resource: /design/runtime-direction/docs-survey0.glm53fx.md
    title: Earlier adoption distinctions and unresolved architecture
  - resource: /tasks/compfuzor.includes
    title: Actual generation, materialization, and automatic-execution order
  - resource: /tasks/compfuzor/fs_hierarchy.tasks
    title: Target-side preservation probes and path-owning-family permissions
  - resource: /tasks/compfuzor/gen_go.tasks
    title: New module-root, argument, build-output, and install-selection validation
  - resource: /tasks/compfuzor/gen_misebin.tasks
    title: Target-side executable capability binding
  - resource: /vars/common.yaml
    title: Current Go, Rust, Node and Bun execution bodies and policy
  - resource: /files/_bin
    title: Real helper, body, cwd, bypass and child-loop semantics
  - resource: /library/filter_plugins/bin_composers.py
    title: Existing action sets, phase ordering and contiguous subsystem composition
  - resource: /library/lookup_plugins/merge_subsys.py
    title: Current BINS fold differs from environment fold
  - resource: /doc/actions/README.md
    title: Shipped audience admission and named-family contract
  - resource: /design/action-audiences/composition0.glm53m.md
    title: Operator ruling preserving the audience cap and choosing named leaves
  - resource: /design/build-lanes/modularization0.glm53max.md
    title: Build-lane proposal and explicit ruling that manual DIR overrides are used
  - resource: /design/env-pollution/opencode-fix0.glm53fx.md
    title: Scoped service-environment correction and its deployment boundary
  - resource: /doc/config/gen2-cutover.md
    title: Live gen2 flow evidence and duplicate numbered-file redeploy failure
  - resource: /doc/config/definitions.md
    title: Independent CONFIG identities, ENV selection and execution-context separation
  - resource: /doc/config/simplification.md
    title: Preserved behavior, deletion discipline and completed Zim substitution removal
  - resource: /doc/mcp/README.md
    title: Real producer/receiver reuse and consumer-owned activation
  - resource: /doc/grub/README.md
    title: New receiver with separate assembly, publication and menu regeneration
  - resource: /doc/misebin.md
    title: Real executables, sudo-user selection and capability checks
  - resource: /doc/sidepkg/README.md
    title: Manager-owned child deployments, retained generations and separate activation
  - resource: /doc/btrfs/README.md
    title: Portable build trees, installation records and target-specific boot boundaries
  - resource: /doc/mkosi/toolkit.md
    title: Shared image payload and private guest runtime prerequisites
  - resource: /runtime/registry/README.md
    title: Existing observation and rendezvous boundaries
  - resource: /design/config-registry/receiver0.gpt61sol.md
    title: Concurrent proposed MCP rendezvous and source/probe correction on canonical output visibility
  - resource: /design/config-registry/readiness0.gpt61sol.md
    title: Proposed bounded receiver landing, read during the final corpus pass
  - resource: /design/backup/draft0.gpt61sol.md
    title: Adjacent proposal exposing late systemd-generation and outcome-contract needs
  - resource: /package.json
    title: Actual Effect rc.118 pin, Node engine range and local Figments dependency
  - resource: /node_modules/effect/src/workflow/Activity.ts
    title: Installed Activity annotations and interruption retry behavior
  - resource: /node_modules/effect/src/workflow/WorkflowEngine.ts
    title: Installed memory-engine result keys and occurrence-isolation requirement
verification:
  scope: Source and history inspection, dated operational reports, and local document checks
  result: Proposed interfaces and layouts are unimplemented; prior runtime checks are attributed, not rerun
---

# Runtime direction after operational use

**Make Compfuzor's deployed action structure the visible face of one shared
runtime: ordered `build.d/`, `install.d/` and other action collections, linking
to cohesive `facet.d/` implementations. Preserve domain-owned transactions and
native Effect composition behind that surface.**

This is a standalone proposal for review, not an accepted architecture or an
implementation instruction. It revises the October 12 direction using actual
subsequent work. The [reading map](index.md) preserves the preceding arguments.
The [facet proposal](/design/bins-facets/facets0.glm53max.md) is the direct source
of the `.d/` layout idea; the publication, binding and sequencing recommendations
below are this revision's additions.

My main change of emphasis: **start with a real action-surface replacement,
including ordinary redeployment, rather than making managed shell ENV the
gateway to the whole runtime.** ENV remains an important domain and a strong
test of shared initialization. The immediate architectural pressure is now
composition spread across several authorities, coupled to paths, environments
and generated representations that have been exercised on real machines.

## Reading routes

- [What changed](#direction-ground): evidence and corrections to the old baseline.
- [Destination](#direction-model): concepts and ownership in one place.
- [Facet layout](#direction-facets): what authors and operators would encounter.
- [Membership publication](#direction-publication): the important addition to `.d/`.
- [Execution](#direction-execution): selection, ordering, admission and outcomes.
- [Compiler](#direction-compiler) and [bootstrap](#direction-bootstrap): implications
  for `tasks/`, target binding and shared delivery.
- [Worked cases](#direction-cases): builds, receivers, ENV and material consumers.
- [Landing and decisions](#direction-landing): coherent replacements and open choices.

<a id="direction-ground"></a>

## 1. The current system has earned a different starting assessment

### Scope of this assessment

I read the runtime lineage and facet/build-lane proposals, inspected the current
task pipeline and its **complete net `tasks/` diff** from
`25fb7774b0bdab79f82370c9a209fe3aeca336d2` (October 12) to
`f48ad480b2e0ef6a21275a3d733f2b579303a19b` (November 5), and followed related
history through `vars/`, `library/`, `files/`, `runtime/` and maintained docs.
Selected implementations were read directly; the table distinguishes those
observations from other sessions' operational reports.

The starting working copy also contained registry/discovery refactoring and
beads changes. Those are concurrent work, not a landed capability assumed here.
This assessment did not inspect live deployments or reproduce operational tests.
It is broad architectural sampling, not a complete fleet audit.

| Change since the previous direction | Evidence and standing | Consequence for the proposal |
|---|---|---|
| Gen2 flow execution has been used live | [Nanomachine cutover](/doc/config/gen2-cutover.md): actual install and status through `compfuzor-flow.sh`, with fresh-shell checks | Retire “only a contained dry-run” as the current description. These are real callers to replace deliberately. |
| Numbered flow files collided during a normal redeploy | Same report, [redeploy issue](/doc/config/gen2-cutover.md#redeploy-issue-actually-encountered); source naming in [runtime_catalog.py](/library/filter_plugins/runtime_catalog.py) | Membership publication is a first-slice requirement. Merely changing `.json` schedules into numbered symlinks reproduces the problem. |
| Named audience families are established authoring | [Ruling and landing](/design/action-audiences/composition0.glm53m.md), [action contract](/doc/actions/README.md#composition-tiers) | Preserve named contributions and broad/narrow navigation. The global audience cap remains deliberate, including its accepted omission behavior. |
| Go gained concrete build/install knowledge | `9b14e3c8`, `e867c88c`, `084be0a8`, `8c0c9ef4`, `7f4b6130`; [generator](/tasks/compfuzor/gen_go.tasks), [current Dolt](/dolt.src.pb) | Do not re-propose the old missing module-root fix. A facet can now join existing build outputs, install selection and copy/link policy. |
| Tool choice became explicit target-side work | `73b5eaf7`, `5bbafe3c`, `5f1258e3`; [misebin](/doc/misebin.md) | Bind actual executables and capabilities in the target execution environment. A Node version floor or an absolute mise shim is insufficient. |
| Remote preservation required target observations | `fd527940`; [fs_hierarchy.tasks](/tasks/compfuzor/fs_hierarchy.tasks) replaced controller-side existence tests with target `stat` | Every observation needs a location and execution identity. “Path exists” is not a context-free fact. |
| Permissions needed path ownership, not task ownership | `709bef22`; [fs_base](/tasks/compfuzor/fs_base.tasks), [hierarchy](/tasks/compfuzor/fs_hierarchy.tasks), [link plan](/tasks/compfuzor/link_plan.tasks) | The creator of a directory must not overwrite its owning family's policy. Carry ownership through synthesis. |
| Lazy templating repeatedly crossed the wrong boundary | `62d151e4`, `24abdc07`, `ec35fd90`; [Zim generator](/tasks/compfuzor/gen_zim.tasks), [systemd generator](/tasks/compfuzor/vars_systemd_unit.tasks), [MCP generator](/tasks/compfuzor/gen_mcp.tasks) | Resolve nested declarations in their owning task scope before passing plain data onward. The runtime should not inherit deferred Jinja. |
| CONFIG gained varied, useful consumers | [MCP](/doc/mcp/README.md), [Kanata](/doc/input/kanata.md#composable-native-keymaps), [GRUB](/doc/grub/README.md), terminal configs such as [Kitty](/kitty.etc.pb) | Receiver-owned interpretation is working. A general runtime should compose these operations rather than absorb their schemas. GRUB evidence is isolated testing, not deployment. |
| Teardown and reporting became more regular | `ef8b8c6e`, `51f7f246`, `12f7bd74`, `3f959ccd`; [CONFIG commands](/doc/config/README.md#public-commands) | Include uninstall and status in the destination, while preserving their different execution/result policies. Seed-backed toggles from the regularity proposal must not be assumed shipped. |
| Zim's custom substitution engine was deleted | `5794d30c`, [completion account](/doc/config/simplification.md#1-delete-the-custom-zim-substitution-engine) | Remove it from the future deletion list. Preserve the new block-in-file dependency and demonstrated behavior. |
| Material and activation are now concrete multi-stage concerns | [sidepkg](/doc/sidepkg/README.md), [btrfs slots](/doc/btrfs/README.md), [image toolkit](/doc/mkosi/toolkit.md) | Realization, installation, exposure and activation need distinct observations. Existing generations and domain receipts are useful evidence, not things to replace with a universal journal. |

### `tasks/` is changing through operational pressure

The changes are not predominantly a march toward a new executor. They make the
existing declaration-to-artifact path more precise:

- Systemd defaults now enrich **declared** stanzas; defaults do not invent a
  stanza (`a4758c1f`). Absence, explicit suppression and an empty declared map
  have meaning.
- Fresh-account/user installs gained self-sufficient paths and one named target
  per concern (`ad29f9d8`, `c17892ef`). Installation audience cannot be inferred
  from where the deployment's bytes happen to live.
- `gen_mcp` now validates structured argv and named records, materializes nested
  values, and gates against stale facts. A producer contributes connection data;
  the receiver owns enabled/disconnected policy.
- Download generation stopped treating `SRC_DIRS` as a boolean (`5cbc9620`).
  The type of a collection matters before a filesystem executor sees it.
- Argument-bearing helpers let `misebin` reuse one resolver for several tools.
  This is a good small shared capability, not a reason to invent a universal
  toolchain manager.

The [actual include sequence](/tasks/compfuzor.includes) still matters. Systemd
generation occurs early; most domain generators follow it. Artifact compilation
runs before LINKS synthesis and again after catalog generation. Automatic BINS
execution occurs after filesystem materialization. `gen_passwords` can persist
secrets, and `gen_misebin` invokes target tools during the nominal variables
section. Thus “compile is pure” is an architectural aspiration, not a description
of every current task.

The [backup proposal](/design/backup/draft0.gpt61sol.md#fit-with-compfuzor) exposes
the next pressure: adding timer roots in a late generator misses the already-run
systemd generator. This deserves a compiler-side answer independent of whether
CFR executes the eventual job.

### Corrections to preserve explicitly

1. **Existing runtime work is useful and exercised.** Its current limitation is
   multiple partial composition authorities, not universal dormancy.
2. **The facet layout is still design.** Rust's new `clean-rust.sh` /
   `build-cleanup.sh` multicall pair is a small landed precedent, not the layout's
   implementation.
3. **Go's old diagnosis is historical.** Its new manifest is not a fully adopted
   generic build-row schema. In particular the current install body still uses
   the legacy single-output fallback when `GO_INSTALL_BINS` is absent/empty;
   the new facet must specify that policy rather than call every output installed.
4. **Manual inherited `DIR` is intentional in some uses.** The explicit
   [operator ruling, under “Operator rulings (2026-10-16)”](/design/build-lanes/modularization0.glm53max.md)
   blocks an unannounced global pinning change. A new managed interface can bind
   its target explicitly without rewriting the old interface's contract.
5. **Names do not establish release obligations.** The root private package says
   `1.0.0`; some design prose invokes a “below 1.0” default. Assess real callers
   and persisted state, not that slogan, when deciding a cutover.

<a id="direction-model"></a>

## 2. Destination: a small shared runtime over owner-native work

The proposed runtime, **CFR**, makes work discoverable, selectable, composable
and explainable. Ansible continues to compile declarations and materialize
deployments. Domain implementations continue to decide what their operations
mean and how they validate and commit.

| Concept | Meaning |
|---|---|
| Facet | A concern's coherent implementation and bindings: for example Go build/install/status, or one GRUB receiver's operations. Not necessarily one giant file. |
| Operation | A callable definition with input, outcome and execution requirements. It may be a native Workflow/Activity or an opaque executable adapter. |
| Membership | One named placement of an operation into an action collection, with its audience, order and binding. |
| Occurrence | One intended call during one run. Calling status before and after work creates two occurrences. |
| Deployment | The particular workload/spec/material being operated on. |
| Provider | The selected implementation closure: runtime code, SDK/dependencies and shared worker assets. |
| Receiver | A domain-owned destination with its own selection and commit rules. |
| Execution context | Where and as whom code runs, including tools, environment and cwd. Distinct from receiver audience. |
| Publication | One current selection of generated action membership and its associated bindings. Old publications can remain on disk. |

```text
playbook declarations ──→ domain compilation ──→ deployed facets + memberships
native modules / explicit local drop-ins ──────────────────────┘
                                                               │
CLI / action entry / direct member / imported native call       │
              └─→ bind target + provider + publication ─→ select + admit
                                                        │
                                             Effect composition
                                                        │
                               complete domain operations / opaque processes
                                                        │
                                        domain outcomes + invocation history
```

This retains the previous ambition: native TypeScript contributions, meaningful
broad/narrow operations, shared extensible init, mutable typed collaboration,
durable history, material/exposure understanding and a shared bootstrap. The
change is to make the action surface itself a convincing first consumer of
those capabilities.

Four reusable boundaries suffice:

1. **Observe and select:** ordered membership, provenance and exclusions.
2. **Admit and bind:** domain inputs, target, audience, resources and tools.
3. **Execute and report:** native Effect work or an honest process leaf.
4. **Project material:** optional domain descriptions for packaging/delivery.

Do not require a material ledger to run a bin, a CONFIG context to install a
systemd unit, or a registered advertisement to interpret an already selected
ordinary input. A facet is a home for behavior, not a new universal domain schema.

<a id="direction-facets"></a>

## 3. Give BINS two visible axes: action membership and facet implementation

### Operator-facing layout

This is the proposed **visible view**, before showing its publication backing:

```text
bin/
  build.sh                         generic bound entry
  install.sh                       declared default audience
  install-user.sh                  explicit audience entry
  install-system.sh
  status.sh
  build.d/                         default view → build-system.d/
  build-system.d/
    010-mise       -> ../facet.d/mise
    050-rust       -> ../facet.d/rust
    090-rust-clean -> ../facet.d/rust
  install.d/                       default view → install-user.d/
  install-user.d/
    050-zim        -> ../facet.d/zim
  install-system.d/
    050-rust       -> ../facet.d/rust
  status.d/                        default view → status-user.d/
  status-user.d/
    050-zim        -> ../facet.d/zim
  facet.d/
    rust                           executable facet entry, any supported language
    mise
    zim
```

The example intentionally has different defaults for build and install. Only
offered action/audience pairs get real collections. Unqualified aliases select
the declared default; they do not combine user and system work. `install.d/`
must never silently mean “everything we found.”

I recommend **qualified sibling directories** (`install-user.d/`,
`install-system.d/`) over scope encoded in each member basename. Scope then
appears once in the collection identity. The simple unqualified `.d/` names
remain useful aliases. A bare facet invocation requires an explicit operation;
it never guesses install from the absence of context.

The actual filename can retain `.sh`, `.ts` or `.mjs`; extensions identify
delivery/runtime needs, not action semantics. Ordinary utility commands need
not join an action merely because they live in BINS.

### A facet can share behavior without hiding operation differences

For Rust, build/install/clean share profile and output resolution. They still
have different arguments and effects. The `090-rust-clean` build membership
explicitly binds operation `clean`, role `post-build`, and the existing opt-in
gate. It does not select `build` merely because its parent directory says build.

Similarly, `systemd` can expose unit-specific operations through one shared
implementation and per-unit bindings. A hundred units need not mean a hundred
copies of the installer, or one opaque “do everything” operation. Facet
granularity should follow shared invariants and domain ownership.

The authoring contract needs these pieces, regardless of final YAML spelling:

```yaml
# Proposed normalized contribution, not accepted BINS syntax.
facet: rust
implementation: rust
bindings: {spec: etc/rust.json}
memberships:
  - id: rust.build
    action: build
    audience: system
    operation: build
    order: 50
    automatic: false
  - id: rust.install
    action: install
    audience: system
    operation: install
    order: 50
    automatic: false
  - id: rust.post-build-clean
    action: build
    audience: system
    operation: clean
    role: post-build
    order: 90
    automatic: false
```

Under this proposal, stock declarations such as `RUST: true` would produce this
through their domain compiler. A native module can export annotated operations and inert
membership data directly. A consumer can contribute a new membership referring
to an existing operation without editing that operation's implementation.
These are alternative authoring inputs to one normalized boundary, not three
lists authors must keep synchronized.

Native modules remain normal importable TS modules, grouped by domain, with
public annotated Workflow/Activity exports and lazy handler Layers. Helper
exports are ordinary code. Direct invocation enters the same managed runner;
import does not start work. No mandatory authored workflow AST is introduced.

Use `<deployment>/runtime/` as the default native contribution root, recursively
discovering `.ts`/`.mjs` modules under a stated exclusion policy for `.d.ts` files,
dependencies and hidden/VCS trees. Additional roots are explicit; symlinks need
declared source-root boundaries. Provider built-ins supply implementations, not
another deployment's workload. Canonical module identity prevents duplicate
imports; conflicting public identities fail. Refreshing authored memberships
publishes a new action view rather than making an already running aggregate
rescan a moving source tree.

### Invocation-name dispatch needs both paths and explicit binding

Retain the facet idea's key affordance: calling an action-directory link tells
the entry which action membership was selected. Capture that **invocation
path before resolving the implementation**. Resolve the containing action view
to the chosen publication, then bind its member; separately resolve the facet
implementation. A global alias may require following a bounded symlink chain
to the known deployment entry.

The current [multicall dispatcher](/files/runtime/compfuzor-runtime.ts) already
retains an invocation chain, but ultimately derives deployment from its physical
module location. That last rule cannot survive moving implementation into a
shared host provider. Nor can `_bin`'s “two parent directories above realpath”
rule survive nested action directories.

Record the deployment locator and member binding explicitly. Numeric order,
filename extension and executable realpath are not deployment identity. Moving
a link from `build.d/` to `install.d/` cannot invent an unsupported operation or
an audience the facet has not offered.

### Share initialization code; do not assume parent shell state propagates

The original proposal's “one wrapper instead of seven” is a good implementation
goal, but a trampoline cannot establish Bash options/functions in an arbitrary
exec'd child. Direct member invocation also has no parent trampoline.

Use one shared entry/setup implementation, invoked at every managed boundary:

- Native calls reuse scoped services in process.
- Shell facets source a common shell support file where necessary; each process
  establishes its own strict-mode and function requirements.
- Prepared environment/tool/cwd bindings cross exec boundaries explicitly.
- A direct member creates a run and performs admission just like a narrow CLI
  invocation. It does not evade setup or guards.
- Existing raw legacy commands remain opaque adapters. Their independent direct
  invocation cannot be claimed to have passed through CFR.

This removes duplicated implementation, not the necessary per-process setup.

<a id="direction-publication"></a>

## 4. Publish exact generated membership, not an accumulating directory

**The most important refinement to the facet proposal is publication semantics.**
The gen2 incident already demonstrates the failure: insertion changes ordinal
filenames, regeneration leaves old paths, and directory discovery finds both.
Sparse numeric prefixes reduce churn but do not solve deletion, reordering,
renaming or a changed default audience.

### Recommended backing: retained action publications

For generated membership, write a complete new publication beneath a dedicated
deployment-owned action store, then replace one `current` reference:

```text
bin/
  .actions/
    current -> generations/g2
    generations/
      g1/                          retained predecessor
      g2/
        deployment.json            target locator, format/provider requirements
        bindings.json              facet/member bindings, not another schedule
        facet.d/...
        build.d -> build-system.d
        build-system.d/...
        install.d -> install-user.d
        install-user.d/...
        install-system.d/...
  facet.d -> .actions/current/facet.d
  build.d -> .actions/current/build.d
  install.d -> .actions/current/install.d
  # Qualified public views follow the same pattern.
```

Publication is narrowly about **the generated executable surface**. It is not
an atomic deployment of all CONFIG outputs, repositories, packages or host
state. Retaining an old action publication does not undo domain effects or make
running it against newer data automatically valid.

Rules:

1. Build a complete candidate with unique stable membership IDs, valid bindings,
   executable targets and compatible resources before switching `current`.
2. Directory entries own membership and order. `bindings.json` supplies facts
   filenames cannot carry: operation/role, domain inputs, guards and protocols.
   It is generated from the same contributions; the reader checks agreement.
   It is not a second authored execution plan.
3. Order prefixes are presentation/scheduling coordinates, not IDs. Reordering
   `rust.build` changes its coordinate without creating a different operation.
4. A run resolves `current` **once** and retains physical generation paths.
   Nested collection reads use that same publication. A later render cannot
   add children to an already admitted run.
5. Publication uses an exclusive publisher boundary and same-filesystem atomic
   reference replacement. Failed candidates never become current; interrupted
   candidates remain inspectable. Readers either see the previous complete
   publication or the next one.
6. Old generations remain. Omission changes the newly declared current view;
   it does not delete old files. No automatic garbage collection is proposed.
7. Stale public aliases validate availability against the selected publication.
   They fail as unavailable, not as successful empty work or cross-scope fallback.

A facet's external legacy executable or mutable development source may still
change. The publication guarantees exact **membership and bindings**, not an
immutable transitive code snapshot unless its delivery profile actually packages
that closure. Report that distinction.

### Keep a genuine local drop-in lane

Generated generations must not become a reason to forbid an operator's simple
drop-in. Recommend a separate, explicit local layer:

```text
bin/local/build-system.d/095-site-check
bin/local/facet.d/site-check
```

A single executable can be an opaque local member; it need not become a native
module. Its filename supplies a stable local member name and order. Richer
bindings are optional explicit adjacent metadata. It receives no hidden domain
admission guarantee beyond what it declares.

Generation never rewrites this layer. The collector observes generated and local
membership together, records both origins, and captures the selected set before
execution. For the initial contract, duplicate IDs are errors; replacement or
disable of a generated membership requires an explicit control naming that ID,
not a higher rank that accidentally happens to win. Reuse Figments observation
where it fits, with an action-specific identity adapter; a rank-changing stem
is not a stable identity by itself.

Local observations need guards before effects: changed selected links or metadata
invalidate the selection rather than silently substituting new work. These are
best-effort filesystem observations, not locks over an operator's writable tree.
An immutable local-code claim requires copying/publishing the relevant closure.

**Tradeoff:** `ls bin/build.d/` shows generated membership; local overrides require
also looking at the explicit local layer, or using `cfr list/explain`. The
original single-directory sketch's perfect `ls = whole schedule` property is
weaker with layers. I prefer that honest cost to either losing local additions
on regeneration or running stale generated members forever. A simpler one-tree
layout is viable if every generated rename/removal is deliberately retired at
each publication; that makes routine render reliability depend on that work.

<a id="direction-execution"></a>

## 5. One selector and runner, with several execution policies

### Navigation and arguments

Proposed CLI and bound-entry spellings:

```sh
cfr --deployment /opt/example list build --audience system
cfr --deployment /opt/example explain build/rust --audience system
cfr --deployment /opt/example plan install --audience user --json
cfr --deployment /opt/example run build/rust --audience system -- --locked
bin/build.sh --only rust -- --locked
bin/build-system.d/050-rust --locked
```

`--only` selects exact declared names or explicit path prefixes, not substring
globs such as `*rust*`. Collection selection preserves the parent order; argument
order does not secretly reorder its members. `--` separates runner selection
from operation argv. Broad heterogeneous runs do not blindly broadcast domain
options: options must be valid for the selected bindings, otherwise use a narrow
operation. An opaque legacy adapter can explicitly preserve old argv forwarding.

Routes consist of declared segments: `apply/network/extra-addr` is narrower than
`apply/network`. Hyphens in a facet name are not additional hierarchy. Removing
a route component selects the declared containing collection, with the same
audience and policy, not every filename sharing a textual prefix.

### Grouping, order and repeated calls

An action directory is an ordered collection of members. A member can be a
complete operation or an explicitly declared nested collection. Arbitrary
subdirectories are not recursively executed by accident.

- Preserve the existing **complete-subsystem grouping** when adapting legacy
  BINS. Its earliest-member lane placement is not a global phase barrier.
- For new pipelines, prefer explicit named stages where an actual prerequisite
  exists. Within a stage, numeric order is visible and deterministic. If an
  author also declares `before`/`after`, compilation must reject an inconsistent
  schedule rather than execute an order different from the published one.
- Complete domain transactions are indivisible members. A staged parent can
  only split assembly/publication when the domain exports genuinely separate
  operations.
- Narrow selection does not guess prerequisites from names. An operation either
  explicitly includes a prerequisite, checks it, or explains why it cannot run.
- Detect collection cycles using the active traversal path. Deduplicate repeated
  discovery of the same membership, not distinct authored calls to one operation.

`status-before → apply/network → status-after` contains two status occurrences.
Two memberships linking to the same facet file also remain distinct when they
have different IDs/roles. Realpath equality is never an execution-cache key.

### Admission and the init workspace

Bind the deployment, provider, publication, audience and execution context first.
Extensible shared init then offers `observe → adjust → resolve`: domains can
contribute observations, collaborators can change typed settings, and domains
resolve effective inputs. Nested managed work shares this workspace.

Keep three kinds of state distinct:

1. **Immutable observations and admissions:** selected source bytes/locators,
   original defaults, target paths and receiver bindings.
2. **Mutable run data:** schema-validated settings, intentions and results,
   with a revision and writer occurrence. Begin with serial writers.
3. **Domain persistence:** CONFIG commits, receiver membership, build artifacts,
   shell receipts and installation records. Their domain remains the owner.

All known selected bindings are admitted before the first authored body, retaining
the current audience-action guarantee. Admission need not require an output that
the body is supposed to create. Changing HOME, a profile selector or application
ENV later cannot redirect an admitted destination.

Dynamic native work can create a later admission boundary. The plan marks it;
it cannot pretend all possible future operations were preflighted. Mutable run
data can inform future admissions, not mutate the destination of previous ones.

### Policies are not all `run-parts`

| Collection/operation | Recommended behavior |
|---|---|
| Build/install/apply aggregate | Sequential, stop on failure by default; preserve domain-complete outcomes. |
| Status aggregate | Collect every selected reporter's outcome; distinguish drift, not-applicable and evaluation failure. |
| CONFIG remote fanout | Keep its current all-target admission and per-target rollback/continue semantics as one complete domain batch. |
| Uninstall | Execute explicitly contributed teardown. Legacy reversed lanes may be imported; no automatic synthesis of inverses from install. |
| Clean/prune/recovery | Explicit operations and opt-ins; directory membership does not authorize automatic scheduling. |

The [current status loop](/files/status/status.sh) already distinguishes reporter
exit-2 meanings through metadata, but skips missing executables. The proposed
managed view should report a declared missing reporter as unavailable/error,
not healthy silence. Preserve exit codes/signals alongside interpreted outcomes.
An opaque exit 0 means process success; it does not establish convergence or a
known skip. Add an optional structured result protocol without parsing human
stdout or requiring every old script to implement it.

The [automatic BINS lane](/tasks/compfuzor/bins_run.tasks) presently treats `run`,
`args`, `become` and certain `exec` records as triggers. In the new normalized
contract make **automatic invocation an explicit property**, separate from
membership and privilege. `build.d/` presence alone does not run a build during
render; `become` alone should not mean “schedule this.” Map existing triggers
deliberately during adoption. Preserve the distinct generation, Ansible-run and
manual-runtime bypass planes.

The Ansible invocation set must also have one owner: call the selected managed
members/aggregate once, rather than retain the old per-bin run loop alongside
an automatic action root that invokes those same children again.

An audience cap remains a deliberate availability filter. The accepted
[policy-grain ruling](/design/action-audiences/composition0.glm53m.md#ruling)
does not become a new compile error. `explain` can show excluded memberships;
inspection is not a reversal of the operator's accepted behavior.

### Native Effect and history

Retain Effect as the selected foundation and Workflow/Activity as the native
public composition forms. Use ordinary typed services and `Effect.fn` helpers
inside domains. CFR adds membership, binding and occurrence management rather
than reproducing Effect's execution language.

The installed package is still **4.0.0-rc.118**. Source inspection confirms that
the memory engine keys Activity results by workflow execution ID, activity name
and attempt; Activity construction also supplies interruption retry behavior.
Therefore the runner must supply a fresh run ID and distinct occurrence-bound
workflow execution identities. Public Activity adapters can use the predecessor's
small child-Workflow boundary; a second call must not silently return the first
status observation. Disable automatic mutation retry in the initial profile and
verify signal/interruption handling explicitly. These are integration requirements,
not a claim that the previous unimplemented wrapper is already correct.

Persist a compact invocation journal by default: requested selection, publication,
provider/tools, occurrence starts, outcomes, safe state-transition summaries and
domain receipt references. Establish a writable journal before managed mutation;
a journal failure after effects leaves an unknown/incomplete outcome and stops
later work. Never rerun host effects merely to repair the journal.

This first profile is fresh, finite execution. General durable resume needs code
and selection retention, position-correct workspace reconstruction, and each
domain's unknown-outcome recovery. A cached Activity result or an old successful
journal is not evidence that today's host is healthy. Existing domain receipts
stay useful without acquiring a CFR-issued provenance prerequisite.

### Inspection must remain truthful

- **Catalog:** available definitions, observed memberships, provenance and exclusions.
- **Plan:** the exact selected collection and currently admitted bindings; opaque
  script bodies and dynamic continuations are marked.
- **Trace:** actual managed occurrences, attempts and outcomes.

Use the same immutable selection value for plan and execution within an invocation.
A saved plan needs source/publication guard checks before later execution. Do not
simulate a generator with invented results. Importing trusted native modules can
execute top-level JS; a strictly data-only catalog reads generated metadata and
labels its revision. Domain validators belong to explicit check/admission behavior,
not a supposedly harmless inventory command that secretly runs every facet.

<a id="direction-compiler"></a>

## 6. Let the compiler finish its contributions before publishing them

The runtime cannot repair meanings lost by compilation. Keep the existing
`sub_*`/`gen_*` split, but make the shared-artifact boundaries explicit enough
that new domains can join them without knowing incidental import geography.

Recommended evolution of the current pipeline:

```text
normalize declarations in their owner scope
  → collect domain intent, including units/tool requirements/facet bindings
  → synthesize shared consumers (systemd, LINKS, CONFIG workers, status)
  → finalize action publication and remaining filesystem artifacts
  → materialize on target
  → perform explicitly selected automatic invocations
```

Use a small documented set of compiler passes and declared producer/consumer
dependencies, not a runtime-wide dependency graph or repeated “until stable”
evaluation. The next subsystem needing generated services should contribute
unit intent before systemd finalization, rather than invoke the systemd generator
again from an unrelated late task. The two existing artifact snapshots have a
specific purpose; replace their overlap only when the finalization boundary
accounts for every late artifact.

Concrete obligations:

- Materialize nested declarations through the task templar before validation and
  serialization. Keep application literals such as `${TOKEN}` distinct from
  unresolved Jinja; don't reject useful native syntax by a crude brace search.
- Give collections explicit shapes. Empty/suppressed/absent are not synonyms.
  Do not leak a previous play's facts into a later producer. The documented
  [multi-playbook templating issue](/.beads/issues.jsonl) remains relevant;
  isolated per-play data and tested same-process repetition are needed before
  promising that boundary is fixed.
- Preserve target-side `stat`, dangling-link preservation, `once` semantics and
  owning-family permissions. A declaration's normalized path includes its base
  and target environment; a controller path must not answer a target question.
- Keep domain spec generation separate from template text. Prefer one domain
  spec plus a reusable facet over growing executable bodies inside
  `vars/common.yaml` indefinitely. Move shared Go/Rust logic as it is replaced,
  rather than copying the whole common registry into a new framework.

### Composition is not textual body merging

`merge_subsys` still folds BINS current-first with `bins_generated`; the earlier
proposal to reverse precedence has not landed as a global rule. Changing that
now as a side effect of moving filenames would be unjustified.

For **new facet declarations**, recommend:

- an implementation/body claim replaces that facet implementation as a unit;
- metadata patching is explicit and preserves the body;
- additional work is a distinct membership, not concatenation of two bodies;
- conflicts between independent owners are errors unless an explicit replacement
  names the overridden identity;
- attribution records replaced as well as effective contributions.

Legacy `early/content/generated/late/run_all` mixtures remain one opaque operation
until deliberately extracted. The actual `_bin` template has conditional placement
of `late` relative to children; “late always means after children” is not a valid
migration assumption. New native pipelines express that sequencing directly.

<a id="direction-bootstrap"></a>

## 7. Bind execution where the work actually runs

### More than deployment versus provider

The old root separation remains necessary. Image and remote use make another
distinction unavoidable:

| Coordinate | Example |
|---|---|
| Controller source | Checkout whose Ansible/Jinja compiles a deployment |
| Runtime provider | Host package/checkout supplying CFR and shared workers |
| Workload deployment | `/opt/example`, owning specs and action publication |
| Execution environment | Local host, remote target account, or explicitly entered guest |
| Material target | A native receiver path or an offline tree being edited |

An offline `/mnt/slot/etc/fstab` is not the running host's `/etc/fstab`. An
image builder's Node path is not a valid guest interpreter. User audience does
not imply a home-local deployment; system audience does not grant root.

Do not solve this by prefixing every absolute path with a generic `targetRoot`.
Domain adapters explicitly support the target modes they understand. Running
`systemctl` against an offline tree, for example, requires a distinct operation
contract. Ansible/SSH/nspawn remain execution transports; CFR need not become a
fleet scheduler to receive a properly bound context inside one of them.

### Tool binding and environment

Reuse [misebin's implemented selection](/doc/misebin.md): authoritative explicit
pin, real mise-selected executable as the right user, capable non-shim PATH
candidate, and a labeled last-resort discovery path. Record the choice and
capability check. A removed explicit pin fails; silently using another tool
would change the operation. The new host runner itself needs a bootstrap tool
binding before application ENV or shared init can run.

Source TS requires a capability-tested runtime and ordinary package resolution,
not merely `node >= N`. The [image toolkit](/doc/mkosi/toolkit.md#runtime-handling)
already probes actual guest execution and uses a private real Node path. Keep
that stronger evidence standard for CFR bootstrap outside the source checkout.

Application ENV, execution identity, tool pins and service/manager publication
are separate projections. A child's environment is explicitly constructed;
shared in-process work must not temporarily rewrite global `process.env`.
Keep the selected-default ENV capability and domain-specific local-override
policy; do not make every build source a service's complete environment.

For the new managed interface, `--deployment` or its bound entry selects the
workload. Existing manual `DIR=… old-bin` behavior remains an old-interface
obligation until a deliberate cutover. Provide explicit managed retargeting for
facets that support it, and reject opaque scripts whose baked paths cannot be
rebound. Do not silently interpret an incidental inherited DIR as that request.

### Shared provider and terminating bootstrap

Retain the [sourcing direction](/design/runtime-sourcing/direction0-syn.gpt61sol.md):
editable `changed → canonical → deployed` preference, with its SHA-512 deployment
baseline. Keep three selections separate: one implementation provider, many
workload contributions, and domain-specific receiver rendezvous.

Select a **whole compatible closure**: JS/TS, SDK/Effect packages, CONFIG worker,
processors and shared assets. The current [assembly adapter](/files/config/assembly.ts)
still derives deployment/cwd from the worker pathname; introduce explicit
deployment and worker-resource bindings before advertising a shared worker.
A newer JS entry over an incompatible old shell worker is not a valid provider.

Recommend one versioned host provider package/slot, plus normal package dependency
links for authored native modules. Packaged `.mjs` and capability-tested source
TS can coexist; no custom module loader or magical global npm resolution.
The local `figmen-ts` source link in the current package is a development
arrangement, whereas the deployed omnibus bundles it. A new delivery must
deliberately supply the corresponding dependency closure.

Bootstrap must terminate:

1. Ansible or an explicit local installer establishes a usable interpreter and
   provider closure without invoking an absent global `cfr`.
2. That provider's local bootstrap command exposes the host entry using existing
   link/copy primitives, with an explicit prefix and execution identity.
3. Deployment-bound entries use a small locator protocol to select the provider
   and action publication before loading the full runtime.
4. Missing/incompatible providers fail before work with examined locations.
   Once selected work starts, failure never causes a retry through a fallback
   provider.

Hashing a mutable checkout records observations, not immutable code under
concurrent edits. Reproducible delivery needs a packaged closure. Version the
bootstrap, contribution and domain worker interfaces explicitly; a single
runtime version number cannot establish all of their compatibility.

<a id="direction-cases"></a>

## 8. Walk the destination through present work

### A. Dolt and term-preserver: begin with real build facets

**Dolt:** compile its existing `GO_BASEDIR: repo/go`, output/target and exposure
policy into one Go binding. `build.d/…go` and `install.d/…go` call the same
facet's different operations. Install reads the same output description as
build. A declared build manifest is not a claim that bytes already exist, and
listing a directory never widens install selection. Validate selected outputs
before installing; keep copy/link semantics explicit.

**Term-preserver:** preserve the stock Rust build, copy installation and Zim
contribution. Its [current playbook](/term-preserver.opt.pb) declares
`link-siblings.sh` as `run: true`, while `BINS_RUN_BYPASS: true` suppresses
automatic execution and the name does not place it in `build.sh`. Source
inspection therefore does not establish that manual `build.sh` prepares those
siblings. The facet pipeline should explicitly include/check that prerequisite,
using the canonical checkout location, rather than infer it from a comment or
successful previous machine state.

The new Rust cleanup membership is opt-in and separate from producing outputs.
Build, inspect, copy-install and clean can share output knowledge without making
clean automatic or treating copied installed bytes like live target-tree links.
Test this in a fresh deployment and after an ordinary re-render, not only on
the developer's already-prepared checkout.

### B. OpenCode/MCP and GRUB: shared contribution, different acceptance

A portable MCP record can feed multiple CONFIG receivers. Each receiver owns
its representation, registration state, application-specific disconnected state
and publication. CFR composes those complete operations with exact receiver
bindings; it does not add an MCP activation flag to producer data.

The concurrent [CONFIG receiver proposal](/design/config-registry/receiver0.gpt61sol.md)
extends this toward advertised cross-deployment MCP fanout; it remains proposed,
not a capability this revision assumes. Its
[representation correction](/design/config-registry/receiver0.gpt61sol.md#publication-representation-what-canonical-only-actually-means)
is important now: updating canonical output is already visible through a client
symlink to that path. An independent copy retains its old bytes; a separate
hardlink also retains them under the current rename-based runner. Thus “no extra
publish call” does not prove staged isolation. Report the actual topology and
preserve receiver-owned publication behavior; do not add a universal manual
approval or copy-conversion requirement to make the diagram look cleaner.

OpenCode's named system build/install family and user-default config family stay
different selections. The new action tree should make that distinction easier
to see, preserving the accepted global cap and the six fixed CONFIG command
operations through thin entries if those commands remain the chosen interface.

GRUB supplies a stronger activation test: CONFIG assembles a native defaults
fragment; install publishes that fragment; apply checks it and regenerates a
validated menu candidate. Compression contributes ordinary receiver data. The
runtime must preserve those steps and their owner, not equate a successful
CONFIG commit with boot readiness or make `install` invoke `grub-install`.

More generally, action labels are conventions, not proofs of effect extent:
some current systemd installers enable/start units. Plans should describe the
operation's actual effects. Preserve adopted behavior or change it explicitly;
do not proclaim that every existing install is inert activation-wise.

### C. Selected ENV: a native collaboration test, still worth building

Bind an exact ENV definition/recipe/context and read its selected literal
contributions through the existing parser. Retain defaults and winning-source
provenance separately from effective values. A proxy domain can then derive
args from the effective URL without absorbing the application's CLI precedence.

An explicit live-shell refresh needs that shell's observations and receipt:
unchanged managed values follow changed defaults; detected edits remain held;
pin/reset expresses intent; missing/empty are distinct; removed defaults do not
automatically unset values. Apply and acknowledgment occur in the caller shell,
not in a child pretending to change its parent. Preserve the narrower policy
and unresolved choices in the [environment probe](/design/compfuzor-runtime/environment1.gpt61sol.md).

This is an excellent **native operation inside the first integrated runtime**.
It need not delay the simpler action publication/direct-invocation proof, nor
expand into a machine-wide environment manager before build facets are useful.

### D. Confext, sidepkg and root slots: material is an optional domain view

Let domains project material records when useful: owner, observed source bytes,
base root, destination, mode, copy/link policy, external references and evidence.
Reuse `_ARTIFACTS`, LINKS and actual build outputs without declaring any one of
them a complete package manifest.

For `build/confext/iface`, select already-rendered `/etc` destinations, validate
mode/link/collision policy and build a directory artifact with proper release
metadata. Packaging does not invoke install/apply to discover its payload and
does not require that legacy bytes were produced or receipted by CFR. Explicit
larger workflows can request realization first.

Sidepkg now demonstrates the analogous relationships in real use: manager-owned
child, public exposure, retained artifact generation, registration, then merge.
It also demonstrates declared recursion rather than a global dependency graph:
package asks become children; dependency metadata does not authorize recursively
deploying everything. A CFR collector should respect that boundary.

Root-slot tooling adds another distinction: portable tree production, target
installation, target-specific configuration, boot preparation and activation.
Keep its incomplete-install records authoritative. A runtime success cannot
promote an incomplete/empty slot or claim a successful boot. Runtime history
links those records instead of trying to replace their recovery rules.

Finally, project-storage preparation must be callable **before** checkout and
the first deployment write. A host provider can receive an explicit intended
root and storage policy; an action stored inside the not-yet-created deployment
cannot be its own prerequisite.

<a id="direction-landing"></a>

## 9. Recommended landing sequence: useful replacements with evidence

These are proposed commissionable slices, not work authorized by this document.

| Slice | Useful result and required proof | Replacement/removal |
|---|---|---|
| **Action publication and one real build facet** | One Go or Rust deployment gets the visible `.d/` surface, stable memberships, direct/broad/narrow invocation and a common runner. Re-render after insert/reorder/remove/default change; prove no stale generated member enters the current run. Prove an explicit local drop-in and a missing prerequisite. | Replace that deployment's generated `run_all` authority and independent catalog scheduling with the publication reader. Keep domain build behavior. |
| **Shared provider outside the checkout** | Run the same facet from a host provider against another deployment, under a clean account/environment. Prove real-tool capability checks, absent provider failure, compatible packaged/source delivery, signals and journal failure boundaries. | Remove per-deployment shared implementation copies for the adopted closure; retain deployment bindings and necessary legacy leaves. |
| **Complete CONFIG and mixed audience operation** | Adopt an existing named family with two independent definitions or a real receiver. Preserve all-known-binding admission, receiver-local rollback and status interpretation. Exercise explicit user/system entries and intentional cap omission. | Remove that family's central prepared-domain switch dependency and competing shell/native composition path. Retain exec transport wherever a shell still owns child invocation. |
| **Native collaboration and explicit pipeline** | Selected ENV observation plus one typed init adjustment consumed by later operations; status before/after both execute. Extract one authored pipeline, preserving its actual argv/body/child order. | Replace the adopted opaque root and its body bridge; remove a competing ENV writer only when the managed bridge really owns that binding. |
| **Material consumer and pre-write preparation** | Build an iface confext from existing bytes without installation; prove a target-local preparation before first write. Compare with existing sidepkg/slot evidence. | Avoid install-as-packaging, forced receipts and duplicate material schemas. |
| **Remaining authority retirement** | Inventory actual callers, including gen2 flows and status units; adopt one coherent surface at a time with current health/behavior checks. | Retire `files/flow`, duplicate filename classification and old action-session machinery when their final callers move. Do not delete useful domain adapters or historical evidence. |

The first two slices should form one integrated demonstration before calling
this a runtime replacement. A filesystem reshuffle that still calls two
independent schedulers is not that result. Nor is another abstract dispatcher
probe detached from the real playbooks.

### Cutover discipline justified by actual persisted deployments

Before changing a deployed public path, inventory its representation, target
chain and known callers. Stage the complete replacement publication/provider,
exercise it against the intended bindings, then deliberately switch that
aggregate's authority. Regular-file-to-symlink collisions require an explicit
owned-path replacement; do not hide them behind generic force or leave a
declared command knowingly dangling.

Use existing explicit tombstones/removal mechanisms for enumerated predecessor
paths where appropriate. Their continued presence must not become a permanent
remove/recreate loop. Unrelated deployed files remain. A return to the prior
action publication is a command-surface rollback only; domain state recovery
uses the domain's own procedure.

### Required behavioral demonstrations

The useful acceptance evidence is small in number but consequential:

1. Same operation through imported native call, root entry and direct member has
   the same deployment/audience binding and outcome interpretation.
2. One selected publication remains stable while a new publication is installed;
   failed publication leaves the prior one usable; repeated render is coherent.
3. A same-file facet used twice executes twice; a collection cycle fails; a
   mixed-phase legacy subsystem retains its actual group order.
4. Invalid receiver binding fails before authored work, including under a
   runtime bypass; a later environment change cannot redirect admitted work.
5. A controller and target with contradictory path existence produce the correct
   target-side preservation result. A root-run child uses the selected real tool,
   not an accidental root mise configuration.
6. Status reports all results and absent reporters; uninstall removes only
   explicitly owned state; process interruption does not become automatic retry.
7. At least one old execution authority and its redundant metadata generator are
   actually removed for the adopted surface.

<a id="direction-decisions"></a>

## 10. Recommendations, alternatives and unresolved choices

| Question | My recommendation | Cost / what could change it |
|---|---|---|
| Is this primarily a new runtime or a bin cleanup? | One runtime with filesystem-visible membership; both should share the same resolved selection. | Directory-only cleanup is cheaper, but does not solve admitted native composition or duplicate authority. |
| How should generated `.d/` membership update? | Retained complete publications plus one current reference; explicit local layer. | More layout than a plain directory. A measured, reliably owned single-tree replacement protocol could justify simplifying it. |
| Where does audience live? | Qualified sibling action directories, with unqualified default aliases. | More directories; materially clearer than per-leaf scope suffixes or hidden facet-internal selection. |
| Does every operation need a native rewrite? | No: native Workflow/Activity for new composition, opaque executable admission for existing work. | Opaque work gives weaker plans/results. Rewrite where shared invariants and removal justify it. |
| Does a facet own all stages of a concern? | Cohesive implementation and data, separately callable operations. | Avoid turning systemd/config facets into enormous indivisible actions; complete domain transactions remain complete. |
| Does history imply resume? | Durable invocation history now; finite fresh execution first. | General resume remains unbuilt until domain recovery and state replay agree. |
| Should ENV remain the first gate? | Keep it as the first rich collaboration example, after/alongside the action-surface proof. | If immediate operator value centers on shell refresh, it can still ship independently without becoming a prerequisite. |
| What changes in `tasks/`? | Explicit contribution/finalization boundaries and owner-scoped materialization, adopted with concrete domains. | No wholesale Ansible replacement; a compiler pass must earn itself by removing a demonstrated ordering dependency. |

Exact public command spelling, local override controls, publication-store naming,
native SDK annotations and provider slot layout remain reviewable. The preceding
sections specify the behavior those choices must preserve. In particular, the
publication-plus-local-layer choice is a substantive extension of the original
facet sketch and should be reviewed as such.

**The direction I would put on the books:** adopt the facet/drop-in idea as the
runtime's public composition surface; solve exact generated membership alongside
it; keep domains in charge of their effects; make target/tool/environment binding
explicit; and demonstrate the architecture by replacing a real build/install
surface through a normal redeploy. That is the shortest convincing path from
today's hard-won incremental capability to the broader CFR ambition.

## Evidence boundaries and connected work

This proposal's evidence is source/history inspection and attributed operational
records. Proposed names, normalized data and layouts have not been implemented
or executed. Installed Effect source informed the occurrence/retry requirements;
it does not verify their CFR integration. Markdown checks establish document
structure, local references and session provenance, not architecture correctness.

- [Runtime reading map](index.md) — current entry point and preserved lineage.
- [Facet sketch](/design/bins-facets/facets0.glm53max.md) — the direct design input;
  this revision resolves some of its tensions and adds publication semantics.
- [Build-lane proposal](/design/build-lanes/modularization0.glm53max.md) — related
  authoring/fold work; its actual operator rulings constrain this proposal.
- [Gen2 cutover](/doc/config/gen2-cutover.md) — current live-use evidence and the
  exact-membership failure motivating the publication recommendation.
- [Registry library](/runtime/registry/README.md) — reusable observation and
  rendezvous, not a universal authority over action membership or acceptance.
- [CONFIG receiver proposal](/design/config-registry/receiver0.gpt61sol.md) and
  [bounded handoff](/design/config-registry/readiness0.gpt61sol.md) — adjacent
  unimplemented domain extension; its topology-aware publication account sharpens
  the receiver case without making that extension a CFR prerequisite.
- [Backup proposal](/design/backup/draft0.gpt61sol.md) — a proposed additional
  domain that tests compiler contribution order and complete outcome reporting.
- [Original reset](/design/compfuzor-runtime/reset-draft0.gpt6a.md) — predecessor
  argument for bound domains, native composition and shared implementation;
  preserved as evidence rather than silently rewritten.
