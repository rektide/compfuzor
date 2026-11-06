---
type: ArchitectureSurvey
title: Public operations as bound native programs — a broad Compfuzor survey
description: Independent source-grounded design for an extensible native operation and composition contract, shaped by CONFIG transactions, execution contexts, mutable collaboration, receiver protocols, build tools and material delivery rather than a smallest action API.
resource: /design/runtime-direction/operation-survey0.gpt61sol.md
status: proposed
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-06}
sources:
  - resource: opencode://ses_e507b6b83ffe9kumqAYUigFJOj
    title: playful-wolf — independent broad operation/composition survey commissioned by cosmic-rocket; current code inspection, native contract design and document verification
  - resource: /design/runtime-direction/index.md
    title: Current reading map and standing of preceding proposals
  - resource: /design/runtime-direction/direction0.gpt6a.md
    title: November proposal assessed as a proposal rather than an accepted implementation specification
  - resource: /design/compfuzor-runtime/reset-draft0.gpt6a.md
    title: October native composition, bound domains, init, workspace and shared-provider goals
  - resource: /design/compfuzor-runtime/composition-problem0.gpt6a.md
    title: Original human ambition and concrete architectural tests
  - resource: /design/compfuzor-runtime/effect-draft2.gpt6a.md
    title: Shared extensible init and normal mutable collaboration, particularly sections 4–6
  - resource: /doc/config/definitions.md
    title: Complete CONFIG identities, literal ENV selection and domain installation ownership
  - resource: /files/config/runtime.ts
    title: Actual admission, frozen context binding and complete CONFIG dispatch
  - resource: /files/config-run.sh
    title: Actual candidate production, transaction validation, check/stdout and sequential rollback-assisted publication
  - resource: /files/config/registration.ts
    title: Coherent input-registration batch, rollback and post-commit cleanup limits
  - resource: /files/actions/runtime.ts
    title: Existing graph preflight, authored-body bridge and typed-action execution boundary
  - resource: /files/actions/operations.ts
    title: Closed domain union and existing domain admission reuse
  - resource: /files/flow/runtime.ts
    title: Catalog-authorized exec flow and distinct status policy
  - resource: /files/runtime/compfuzor-runtime.ts
    title: Multicall alias selection and physical-module deployment coupling
  - resource: /runtime/configs/mcp/invocation.ts
    title: Newly implemented guarded fanout, original transaction hooks and uncertain outcomes
  - resource: /runtime/keybindings/invocation.ts
    title: Prospective receiver admission and actual fail-fast batch execution
  - resource: /runtime/registry/README.md
    title: Current passive rendezvous and layer-local administration, separate from accepted native membership
  - resource: /files/zim/runtime.ts
    title: Host install, producer import, registry preflight and distinct partial-effect sequences
  - resource: /files/zim/activation.ts
    title: Upstream render-only paired preflight, loaders, caches and dotfile wiring
  - resource: /zim2.opt.pb
    title: Restored numbered Zim reference, inspected after the user's correction; top-level CONFIG authoring, isolated roots and prepared loaders
  - resource: /mise2.opt.pb
    title: Restored numbered Mise reference, inspected after the user's correction; isolated config selection, staged Bash targets and shared cache roots
  - resource: /files/mise2/mise2-config.zsh
    title: Restored early native selection contribution, distinct from the promoted ordinary-name module
  - resource: /vars/common.yaml
    title: Current Go, Rust, Node, Bun and Python behavior and policy
  - resource: /files/sidepkg/assemble-sysext.ts
    title: Native library/CLI, package resolution, recursive deployment, generation publication and partial results
  - resource: /files/repart/repart.ts
    title: Explicit slot preparation, exclusive installation records and separate default activation
  - resource: /design/compfuzor-runtime/environment1.gpt61sol.md
    title: Prior selected ENV and live-shell probe, used as attributed design evidence rather than rerun
  - resource: /node_modules/effect/src/workflow/Activity.ts
    title: Installed rc.118 Activity input limitations, memoization and interruption policy
  - resource: /node_modules/effect/src/workflow/Workflow.ts
    title: Installed rc.118 Workflow annotations, schemas, identity, handler Layers and compensation limits
  - resource: /node_modules/effect/src/workflow/WorkflowEngine.ts
    title: Installed rc.118 memory-engine result identity and registration behavior
verification:
  scope: Current source, selected fixtures, maintained guides and recent path history; no runtime implementation or deployment
  result: Proposed interfaces and modules are illustrative and not typechecked; explicit-file Markdown/OKF checks passed
---

# Public operations as bound native programs

## Verdict

**Compfuzor needs an open contract for bound programs, not a larger action-step
union and not just annotated shell commands.** Keep native Effect composition;
make public operations expose typed requests, domain-owned admission, execution
requirements, interpretable outcomes and optional typed protocols. Give native
Workflows and Activities the public annotations and execution adapters needed to
participate. Do not make their persistence machinery the domain model.

The full destination should serve builders, receivers, producers, material
consumers, inspectors, host preparation, administrative operations and custom
programs. It should also make the existing roles easier to author and reuse.
This survey does **not** select a smallest API or commission an implementation.

My strong recommendations:

1. **Separate definition, request, binding, membership and occurrence.** One
   definition can have many bindings and homes; two intended calls remain two
   occurrences. Neither a filename nor a Workflow cache key is all these identities.
2. **Let CONFIG shape the contract now.** A complete definition, context, selected
   recipes, transaction hook, input inventory and installation owner are substantive
   operation inputs. CONFIG is not orthogonal post-processing of a generic action.
3. **Admission returns an inspectable, typed, sealed invocation**, with captured
   decisions, deferred conditions and domain guards. It is not just a yes/no callback,
   and it is not the same thing as preparing candidates or acquiring a mutation lock.
4. **Use ordinary native programs for control flow.** Collections are declarative
   memberships; a program chooses when and how to consume them. No mandatory custom
   workflow AST, speculative generator execution, or central domain-kind union.
5. **Provide extensible init and revisioned mutable run data.** Preserve immutable
   observations separately. Mutation can affect a future admission, not redirect an
   already sealed receiver. Domain persistence remains domain-owned.
6. **Represent partial effects and uncertainty explicitly.** Completion, convergence,
   material availability, exposure and activation are different claims. No generic
   rollback, exactly-once, read-only-status or resume promise follows from Effect.
7. **Replace the competing execution authorities.** Reuse their behavioral seams
   and fixtures, not their directory identities. There is no reason to retain
   `files/actions/` or `files/runtime/` as permanent architectural layers.
8. **Treat `.d` as an excellent operator-facing membership projection, not the
   universal operation representation.** A host-local library call or a program
   preparing a not-yet-created deployment must not need a fake action publication.

## Scope and evidence standing

**Current human authority:** during this survey the user explicitly clarified that
the promoted Zim changes are **not must-do**, that they were upset by those changes,
and that neither style is selected. They requested restoration of `zim2.opt.pb` and
`mise2.opt.pb` as key references. That clarification supersedes any design-acceptance
inference from promotion/rollout documents. The parent reports exact reference-file
restoration in `ca7c3921` and companion restoration in `dbce3f96`; I inspected the
restored bytes and compared both pairs below. Those restorations do not restore the
entire historical shared runtime or establish live health.

This is an independent response to the broad commission from parent session
`ses_e5094afe9ffebi5LDbkqt5UVmu`. I read the preceding direction, reset draft,
composition brief and relevant earlier init/ENV work; I did not read the parent's
new same-wave documents. Current behavior below is based on actual files and
selected fixtures, supplemented by maintained operational accounts. No live
machine, playbook, domain test or host operation was run for this survey.

The starting working-copy parent was `443e75b3` and the working copy contained
unrelated beads, root README, fclones, package and tsconfig work. Those changes
are not mine and are not part of this proposal. The line ranges below identify
the inspected current source; later edits can move them. Recent path history
was inspected with `git log`, not inferred solely from the proposal chronology.

Important currency corrections to the November proposal:

- MCP rendezvous/delivery is **implemented**, including guarded native CONFIG
  transactions: `0a62ad11`, `beeaadd0`, and the [current guide](/doc/mcp/registry.md).
  Generated ordinary/combined install cutover is still absent. This is stronger
  evidence than an adjacent unbuilt MCP proposal.
- Passive CONFIG file offers/receivers are also implemented (`76e551ef`,
  `b5d868cb`, `899edc2b`), with real tmux authors. They deliberately do **not**
  inherit MCP dispatch or compatibility semantics.
- Zim loader projection now uses upstream `block-in-file --render-input`
  (`a72fb079`). It no longer stages temporary managed blocks to read them back.
  Current code still installs from the original template after paired preflight;
  that is not an immutable prepared-payload transaction.
- Ordinary `mise.opt.pb` and `zim.opt.pb` now opt into catalog execution. Existing
  callers and stale generated membership matter; they are not grounds for keeping
  a second executor permanently or reducing the design ambition. This is source
  observation, **not endorsement of the promotion or its CONFIG construction style**.

The [reading map](/design/runtime-direction/index.md) remains the navigation home.
The recommendations here differ from its predecessor proposals where the source
or the present commission warrants it; they do not declare those proposals accepted.

## 1. What operations actually do today

### A. BINS is a small program authoring system, not an exec list

[`files/_bin`](/files/_bin), lines 2–108 and 118–185, carries helper layering,
environment setup, variables, cwd, early/generated/content/exec/late bodies,
bypass, children, and footer restoration. In particular:

- `helpers: false` is a distinct no-framework envelope, not an empty helper list.
- Deployment-rooted orchestrators compute a root from realpath, while ordinary
  legacy helpers can preserve inherited `DIR`. The ENV_CONFIG path restores
  execution identity after application ENV loading.
- Missing selected basedirs can intentionally print a skip and exit zero; strict
  mode is opt-in. Process exit zero alone therefore cannot establish useful work.
- In a guarded authored compositor the body's `late` is before children. In the
  other path it is after children. Extracting everything into generic before/after
  hooks without reading that distinction changes behavior.
- Children inherit exported shell state and cwd, not shell functions/options merely
  because their parent initialized them. A native wrapper cannot erase that process
  boundary by calling setup once.

[`bin_composers.py`](/library/filter_plugins/bin_composers.py), lines 130–318,
adds named families, explicit action classification, audience partition, stable
lane order and contiguous subsystem grouping. It does not make lanes global
barriers: a grouped subsystem lands at its earliest lane and then runs whole.
`uninstall` reverses lanes, not arbitrary domain effects.

[`bins_run.tasks`](/tasks/compfuzor/bins_run.tasks), lines 2–19, is another
execution plane: Zsh shell startup influences PATH; `run`, args, become or certain
exec records can trigger execution. `requires_fs` can gate it. Runtime bypass,
generation suppression, privilege and automatic scheduling are consequently not
one boolean. A new contract should have explicit scheduling policy, not preserve
the accidental rule “become means run.”

**Required roles:** opaque process, authored pipeline, setup contribution,
bound child invocation, collection, optional skip and deployment-time trigger.
The future native interface must make these roles composable without requiring
authors to reconstruct `_bin` in TypeScript.

### B. Audience actions have a valuable admission barrier and a closed interior

[`files/actions/runtime.ts`](/files/actions/runtime.ts), lines 54–123 and
125–202, preflights declared executables and nested families, creates a prepared
session for typed domains, preserves root setup, then runs children sequentially.
[`operations.ts`](/files/actions/operations.ts), lines 22–107 and 109–201,
delegates to actual domain admission/execution, but its `PreparedOperation` union,
branching parser and verification switch know every supported domain.

The [action contract](/doc/actions/README.md#admission-and-authored-work) is
stronger than “check permissions before running”: selectors, roots, profiles,
strategies and exact resources bind before authored bodies can change HOME/XDG
or create prerequisites. The source fixture
[`action_domains.test.py`](/tests/integration/action_domains.test.py), lines
59–80, 110–179 and 184–224, explicitly tests those hostile late changes, bypass,
root setup once, private transport and signals. I inspected it, not reran it.

Preserve that behavioral bar. Replace its Linux-owner-process JSON session as the
main in-process abstraction; it is a compatibility transport, not the conceptual
meaning of admission. Adding a fourth domain should not require extending the
central union or teaching a generic runner how to validate its inner fields.

### C. Catalog and flow are useful observations but a narrow second authority

[`runtime_catalog.py`](/library/filter_plugins/runtime_catalog.py), lines
108–130, 170–194 and 262–358, derives execution projections from BINS and
STATUSES. It keeps attribution and correctly refuses simultaneous audience-action
and unscoped catalog execution. It also reproduces classification, phase mapping,
numbered invocation files and a fixed build/install/status vocabulary.

[`files/flow/runtime.ts`](/files/flow/runtime.ts), lines 72–172, supports only
exec handlers, forwards signals, and has special legacy-status result handling.
Its dry-run checks an executable locator; it is not domain admission or native
candidate validation. A status exit 2 can mean not-applicable rather than error.
The [gen2 operational account](/doc/config/gen2-cutover.md) reports why accumulating
numbered generated files is unsafe under ordinary redeploy.

**Reuse:** attributed inventory, exact membership validation and protocol-aware
legacy adaptation. **Replace:** this second execution language and its duplicated
closed verb list when the same public operations become authoritative.

### D. CONFIG is the strongest current operation family

The next section treats CONFIG in detail. Its general lesson is already clear:
an operation may select and bind structured domain data, invoke trusted processors,
validate a complete candidate closure, then publish through an owner-specific
commit boundary. The meaningful output is not just stdout or an exit number.

### E. Zim is a host/contribution lifecycle, not CONFIG with an extra callback

[`files/zim/runtime.ts`](/files/zim/runtime.ts), lines 142–225, performs optional
canonical assembly, receiver CONFIG installation, activation and registry linkage.
A bypassed CONFIG install can continue only if its required outputs already exist.
The new registry parent-creation and canonical-assembly options are explicit.
Registry preflight is currently after other installation effects, so a registry
failure is not a “no mutation” result.

Producer import, lines 227–295, discovers active/disabled contributions, installs
them without per-fragment rebuilding, assembles touched channels and builds caches.
An earlier channel/registration can remain if a later step fails. This is not the
same transaction extent as one CONFIG recipe batch.

[`activation.ts`](/files/zim/activation.ts), lines 144–177 and 229–259, joins
both loader render/syntax checks before writing either loader, then installs two
loaders, builds two caches, and wires dotfiles last. That order expresses a real
availability obligation. Syntax preflight does not make the whole sequence atomic,
nor freeze source template bytes for the later installation reread.

Current [Zim declarations](/zim.opt.pb), lines 13–59 and 64–88, keep complete
definition `zim`, its installation owner, arbitrary CONFIG contexts and separate
activation roots. The [consumer fixture](/tests/integration/zim_consumer.test.py),
lines 306–365 and 419–515, exercises relocation, coexistence, sole install ownership,
bypass and activation health. Its Zim controller is a fixture; it is not proof of
every real plugin's startup behavior.

**Required roles:** complete host installation, producer delivery, channel rebuild,
activation-specific inspection, paired preflight and owner-native recovery.
Zim advertisements in the shared registry do not yet drive ordinary host import.
These are roles the general model should support, not a ruling that the current
installer, named definition or activation sequence is the chosen new design.

### F. Mise exercises native configuration without a mandatory CONFIG graph

[`mise.opt.pb`](/mise.opt.pb), lines 24–54 and 218–291, combines a native
`mise settings set`, independent Bash blocks, a Zim contribution, cache observation,
an explicit config-lane catalog generator, and status reporter arguments.
The disabled manager-environment bridge at lines 7–23 is evidence that one ambient
environment channel was undesirable, not a requirement to reinstate it in shared init.

`MISE_CONFIG_DIR` is intentionally caller-selectable; changing the generated root
must reach shell activation and maintenance consistently. The two Bash writes are
independent native block installations. They must not become one CONFIG definition
merely to fit the general interface. Conversely, a common typed block provider could
be useful to both Mise and CONFIG without assigning either ownership of the other.

**Required roles:** native external-tool settings, independent blocks, contributed
shell material, computed inventory, expensive/fast observation modes and explicit
destructive maintenance. Sharing a provider does not merge these lifecycles.

### The restored numbered references are not a superseded style mandate

Direct comparison of [zim2.opt.pb](/zim2.opt.pb) with [zim.opt.pb](/zim.opt.pb)
and [mise2.opt.pb](/mise2.opt.pb) with [mise.opt.pb](/mise.opt.pb) reveals two
separable changes that must not be conflated as “promotion”:

| Concern | Restored numbered reference | Current ordinary-name version |
|---|---|---|
| CONFIG construction | `zim2`, lines 15–62: top-level CONFIGS/CONFIG_CONTEXTS and CONFIG_INSTALL_OWNER; one complete legacy/default binding | `zim`, lines 15–59: named `CONFIG_DEFINITIONS.zim`, explicit ZIM_CONFIG_DEFINITION and ZIM_CONFIG_CONTEXTS fallback |
| Consumer paths/selectors | `zsh/zim2`, separate caches and `ZIM2_CONFIG_FILE`/`ZIM2_ENV_CONFIG` selectors | Ordinary config/cache roots and native ZIM selectors |
| Loader and wiring | Numbered loader root, HOME dotfile wiring and removal of old ordinary-name blocks | XDG loader root, ZDOTDIR selectors and removal of numbered blocks |
| Loader remedy | Prepared loaders tell the user to run the deployment's broad `install.sh` | Focused `install-zim.sh` remedy |
| Mise config selection | `mise2`, lines 28–60, and [early module](/files/mise2/mise2-config.zsh): native MISE_CONFIG_DIR can override MISE2_CONFIG_DIR/default in activation | One native MISE_CONFIG_DIR/default chain and renamed contribution |
| Mise install target | Staged Bash files under `~/.config/mise2/`; native settings use MISE2_CONFIG_DIR/default; staged Zsh cleanup paths | Ordinary Bash startup files, native MISE_CONFIG_DIR selection and actual ZDOTDIR cleanup |
| Mise storage | Explicit comments retain shared cache/data roots despite isolated config | Ordinary roots, still native cache/data override semantics |

The numbered Zim reference **already uses** CONFIG candidate assembly, separate
activation contexts, projected prepared loaders and the catalog-execution flag.
Thus it is not evidence for an entirely different executor. The salient construction
difference is top-level/default CONFIG versus named complete-definition integration,
alongside real isolation/wiring changes. I should not erase that difference by
calling the numbered files obsolete, nor invent a separate engine that their bytes
do not contain. The broader user concern may also include earlier intermediate
iterations; the parent is independently reconstructing that history.

There is a concrete consistency issue in the restored Mise reference: activation
uses `MISE_CONFIG_DIR → MISE2_CONFIG_DIR → default`, whereas its settings command
at lines 232–233 chooses `MISE2_CONFIG_DIR → default` and can overwrite a native
caller selection. That is a reference behavior to assess, not a rule the new model
must enshrine. It strengthens the case for a domain-selected effective config
view shared by relevant operations while leaving scope for deliberate distinct views.

Restoration alone is not an execution proof. Current
[`gen_zim.tasks`](/tasks/compfuzor/gen_zim.tasks), lines 190–218, discovers the
ordinary registry/fallback, not a numbered fallback. Shared
[`mise-cache.ts`](/files/mise-cache.ts), lines 84–90 and 689–691, and
[`config-mise-cache.ts`](/files/config-mise-cache.ts), lines 65–70 and 216–219,
now key rendered defaults on `mise_config_dir`, not `mise2_config_dir`;
[`status-mise-zsh.sh`](/files/status-mise-zsh.sh), line 30, also expects the
ordinary variable. No claim of a fully restored historical runnable closure follows.
The parent reports the playbook syntax checks passed; I did not rerun them.

**Design consequence:** complete-definition identity is a useful capability, but
`CONFIG_DEFINITIONS.zim` is not the chosen construction style. A legacy/default
definition, a named resource, a native domain builder or a purpose-built Zim
configuration program are alternatives. Keep the ability to compose independent
configuration worlds and expose their actual transaction/activation semantics;
do not require authors to reproduce the promoted YAML shape. Current behaviors
below are evidence and potential obligations for actual callers, not blanket vetoes
on better replacements. Changing a behavior needs an explicit design choice, not
conservatism merely because that behavior is the newest implementation.

### G. Registries are rendezvous, not automatic composition authorization

[`Domain<T>`](/runtime/registry/model.ts), lines 10–17, is already open over
decoder, identity, participation and audience. The
[registry guide](/runtime/registry/README.md#persistent-administration) and
[`runtime/discovery/figments.ts`](/runtime/discovery/figments.ts), lines 16–48,
distinguish whole-definition layered observations, masks, disabled definitions,
captured winner loading and exact owner references. This is useful infrastructure.

The current MCP batch
[`invocation.ts`](/runtime/configs/mcp/invocation.ts), lines 96–341, binds an
owned offer, selected records, complete receiver inventories, runner/leaf resources,
slot topology and registry guards before effects. Lines 349–425 preserve each
receiver's native CONFIG batch, original transaction hook and post-commit cleanup
uncertainty while continuing later receivers. Advertisement can survive native
rejection. A receiver symlink to canonical output can already observe new bytes.

By contrast, [`keybindings/invocation.ts`](/runtime/keybindings/invocation.ts),
lines 266–295 and 440–459, supports prospective owned receivers but currently
**stops on the first nonzero receiver execution**. Do not describe every receiver
batch as continue-on-error. That is domain policy to expose, not normalize away.

[CONFIG file declarations](/doc/config/file-contracts.md#deliberate-boundary)
describe exact owned files and receiving inputs, but do not implement operative
admission/delivery. A matching declared contract is not established native
compatibility. The broader operation API must allow new protocols, not turn all
registrations into MCP or all advertised producers into accepted inputs.

### H. Build tools share jobs, not one universal build command

[`gen_go.tasks`](/tasks/compfuzor/gen_go.tasks), lines 9–71, validates module
root, structured argv/environment, build outputs and **separate install selection**.
[`vars/common.yaml`](/vars/common.yaml), lines 289–364, preserves the legacy
single-output fallback when the install selection is absent/empty. Its copy policy
exists because service sandbox traversal can make a healthy source link unusable.

The Rust bodies, lines 501–613, contain profile/package/features/lock choices,
output resolution, metadata-driven discovery and two different install behaviors:
copy/link built outputs versus `cargo install --path`. Lines 614–750 add a distinct
cleanup policy whose post-build alias is opt-in and whose full mode checks installed
symlinks. Metadata is an operation-time discovery, not pure declaration reading.

Node/Bun/Python, lines 374–479 and 783–815, exercise dependency preparation,
bootstrap, script discovery, package-manager global links, virtualenv sourcing and
native command hooks. Some operations execute package-authored scripts. They are not
automatically equivalent to a hermetic compiler invocation.

**Required roles:** tool/target-specific request decoding, dependency preparation,
pure output resolution where possible, effectful output discovery where necessary,
artifact production, explicit exposure, installation and separately authorized cleanup.
A common `BuildProducts` protocol is useful; one universal build input schema is not.

### I. Systemd is a different binding and authority domain

[`vars_systemd_unit.tasks`](/tasks/compfuzor/vars_systemd_unit.tasks), lines
335–491, synthesizes per-unit/scope/instance installation bindings and LINKS records.
[`install-unit.sh`](/files/systemd/install-unit.sh), lines 35–129, chooses
representation, delegates publication, reloads the selected manager and optionally
enables/starts fully typed unit targets. Those are several effects, not a CONFIG
context or automatically reversible transaction.

The earlier [systemd assessment](/design/install-context/systemd0.unknown.md)
is valuable precedent for separating manager scope from CONFIG context. Its old
bounded bug list must be checked against current fixes: current sources already
support copy/link records and reject user units with system-only directory maps.
Do not copy the historical diagnoses as current facts.

**Required roles:** unit/manager-specific binding, authority routing, publication,
reload, enablement and runtime activation. Offline installation needs explicitly
supported domain behavior; prefixing host paths with an image root does not make
`systemctl --user` operate inside that image.

### J. Materials already have multiple roots and owners

[`compile_artifacts.tasks`](/tasks/compfuzor/compile_artifacts.tasks) passes
the existing filesystem-family declarations to a shared compiler.
[`fs_hierarchy.tasks`](/tasks/compfuzor/fs_hierarchy.tasks), lines 2–10,
67–83, 85–109 and 130–217, distinguishes materialized and exposed roots, path-owning
permissions, target-side existence observations, `once`, dangling links and writes.
These are useful material facts to project, not information to reconstruct by
scanning the whole deployment after the fact.

The [task pipeline](/tasks/compfuzor.includes), lines 31–37, 76–146 and
175–253, is also a composition system: systemd synthesis precedes late domain
generators; artifacts are compiled twice around later contributions; filesystem
materialization precedes automatic BINS execution. Tool selection and passwords can
already cause effects during the nominal variables stage. A proposed pure compiler
must distinguish those actual effects, not rename the stage and claim purity.

### K. Sidepkg is already a substantial native library program

[`assemble-sysext.ts`](/files/sidepkg/assemble-sysext.ts), lines 294–372,
770–860, 1523–1795 and 1797–1997, exposes typed request/result structures,
injectable dependencies, read-only resolution/plan, per-package errors, owner evidence,
locks, recursive Ansible rendering, verified downloads, material extraction, retained
generation manifests, aliases/exposure and atomic `current` selection. Its direct
entry detection is separate from its importable exports.

This is an especially useful tracer for native authoring: it already does more than
the old action languages describe. CFR should make its observations and suboperations
publicly composable, rather than require translating the whole program into a new
list of instructions. A new managed program could expose later discovered child
deployments through explicit admission frontiers.

There are honest limitations to retain: per-package failure is currently a string
outcome; cleanup can reject after a generation moved; completed-generation reuse
is a domain check, not fresh verification of every payload byte. The implementation
also explicitly removes an incomplete selected generation under its own protocol
(lines 1626–1632). General no-prune guidance is not a factual claim that no existing
domain ever performs bounded cleanup. CFR must not introduce new automatic cleanup
under the guise of adopting the operation.

The [sidepkg account](/doc/sidepkg/README.md#assembly-and-activation-are-separate)
distinguishes assembly, discovery registration, system-wide refresh and host/application
visibility. Its live package receipts are attributed evidence, not rerun here.

### L. Repart/btrfs and mkosi reject a single generic target root

[`repart.ts`](/files/repart/repart.ts), lines 1083–1209 and 1252–1317,
requires a writable exact top-level btrfs mount, rejects nested mounts/aliases,
separates slot preparation and installation, and writes an exclusive attempt record.
Failure retains the partial slot. Lines 1037–1070 select only eligible nonempty
root slots for default activation; even success is not proof of boot readiness.

[`toolkit.postinst.sh`](/files/mkosi/toolkit.postinst.sh), lines 23–54, binds
private mise/Node state in the guest and tests the actual guest tools. The builder's
Node and a version string alone are insufficient. The
[toolkit guide](/doc/mkosi/toolkit.md#compression-before-target-identity) describes
explicit-file compression processing that can edit an offline fstab without a remount.

**Required roles:** host preparation before a deployment exists, material-only targets,
entered guest execution, explicit mounted filesystem identity, installation attempts,
separate activation and domain-native recovery. These are not future inventions
needed only for hypothetical distributed orchestration.

## 2. CONFIG must shape the general contract

### Independent dimensions, not one `config` path

The complete identity is at least:

```text
deployment + CONFIG definition + selected operation + context + recipe selection
    + input/receiver selection where applicable + execution/provider binding
```

Definition identity separates complete namespaces and transactions. Context selects
consumer paths and representations; it is not execution identity or privilege.
Recipe selects production/validation semantics. Input identifies a mutable receiving
slot or ordered contribution set. The installation owner decides which complete
domain operation participates in broad install.

These are useful distinctions and a current-code vocabulary, **not a requirement
that every future native author writes these exact five YAML layers**. In particular,
the restored numbered Zim uses the simpler top-level/default construction. A native
module may construct a complete domain resource directly, and a future domain may
offer better concepts than the existing context/recipe spelling.

[`config_definitions.py`](/library/filter_plugins/config_definitions.py),
lines 18–115, independently compiles definitions, detects output/command collisions,
records exact specs, emits one shared engine and binds canonical builds per definition.
[`context.ts`](/files/config/context.ts), lines 125–209 and 245–328, separates
inert selector validation, runtime-root resolution and selected recipe binding.
[`runtime.ts`](/files/config/runtime.ts), lines 94–215, demonstrates how to
freeze a selected context into absolute input/output bindings without demanding
that authored prerequisite files already exist.

A new `Operation<Input, Result>` with only a callback would lose these decisions
or hide them in arbitrary closures. That would make explaining, reusing and guarding
an invocation harder than today. Conversely, duplicating all of them into a global
`OperationKind = Config | Zim | ...` would freeze CONFIG's current shape into the kernel.

### There are several real transaction extents

| Current operation | Extent and failure meaning | Source receipt |
|---|---|---|
| CONFIG assemble of selected recipes | Produce all private candidates, validate recipes and complete map, stage entries, then sequential rename with ordinary-failure restoration. No cross-directory crash-atomicity or reader isolation. | [runner](/files/config-run.sh), 101–194 and 196–292; [fault fixture](/tests/integration/config_transaction_faults.test.py), 84–181 |
| Ordinary assemble-mode install | Seed/sync inputs, then complete CONFIG assembly. Seed effects are not one universal transaction with output publication. | [install.ts](/files/config/install.ts), 34–57 |
| Whole-output publish | Copy/link selected canonical outputs independently; collect failures. No candidate assembly/validation first. | [publication.ts](/files/config/publication.ts), 15–31 |
| Ordinary context input mutation | Mutate input, then rebuild; failed rebuild explicitly says mutation remains and returns 4. | [inputs.ts](/files/config/inputs.ts), 83–93, 163–212, 214–273 |
| Config-remote mutation | Preserve/restore the selected link around rebuild; matching fanout admits all and continues later targets after failure. | [remote runtime](/files/config-remote/runtime.ts), 27–53, 116–159, 203–238 |
| Coherent producer input batch | Deliver a closed batch and invoke one complete native operation; ordinary non-success restores input slots. Post-commit exceptions cannot undo native publication. | [registration.ts](/files/config/registration.ts), 136–208 |
| MCP offer | Passive provider publication plus independent per-receiver input/native transactions; partial success and known post-commit uncertainty are reported. | [MCP invocation](/runtime/configs/mcp/invocation.ts), 343–425 |

**Do not give a generic `rollback()` hook a meaning stronger than any of these.**
Preserve the complete operation boundary; optional compensation is a separate
domain operation with its own conditions and outcome. The exact commit extent
belongs in the public description and execution result.

### Prepare, inspect and apply are not synonyms

The shell runner's check and stdout modes still run selected processors and trusted
validators in private scratch. Status calls `evaluateAssembly` and can execute that
same work ([status.ts](/files/config/status.ts), lines 33–48 and 148–181).
They do not publish selected CONFIG outputs, but that is not a sandbox guarantee
about arbitrary custom commands. A low-cost representation inventory and full
candidate evaluation deserve different inspectable operations/profiles.

[`config_compile.py`](/library/filter_plugins/config_compile.py), lines 22–38,
177–240 and 457–478, already supports built-in reducers, external processor argv,
input-specific adaptations and native variable-reference projection. The
[processor implementation](/files/config-processor.sh), lines 39–122, distinguishes
explicit trusted environment sourcing from purely textual reference rewriting.
Shared init must not silently source a producer's entire ENV to interpret a portable
MCP record or turn `${TOKEN}` data into ambient expansion.

The transaction hook at [runner lines 186–194](/files/config-run.sh) receives the
**complete candidate map before publication**. A generic outer “before operation”
hook is too early; an “after operation” hook is too late. MCP correctly composes its
guards and the original hook *inside* that boundary. This is a domain-owned extension
point, not an argument for making CONFIG's internal phases the universal scheduler.

The [GRUB receiver](/doc/grub/README.md#ownership-and-phases) is another concrete
counterexample to universal stage names: CONFIG commits a canonical staged defaults
fragment; install publishes a native defaults drop-in; apply generates and checks a
menu candidate. A distro kernel/package hook can later consume the installed defaults
independently. Neither successful CONFIG assembly nor a CFR journal can prove all
future activation pathways are mediated by CFR. No live bootloader switch is claimed
by that guide's isolated verification.

### General consequences

The public contract needs to support:

- Several typed inputs: user request, publication binding/defaults, effective init
  settings, sealed domain admission and execution-time candidate/source observation.
- A domain program that both prepares and commits; a separate genuine candidate
  protocol only when that domain chooses to expose one.
- Structured observations and results rich enough to describe canonical/consumer
  copy/link/assembly representations, inactive routes, evaluation failure and local
  edits. Do not reduce all state to “installed.”
- Guard hooks at the owner-controlled validation/commit boundary, and declared
  transaction extent without a generic promise that every operation is transactional.
- Independent definition and input identities throughout publications, library calls,
  journals and receiver advertisements. `CONFIG_DEFAULT` is navigation/default
  selection, not receiver authority.

## 3. The core concepts and their owners

| Core concept | Kernel responsibility | Domain responsibility |
|---|---|---|
| Public definition | Discover native identity, schemas, provenance, ABI and annotations; reject conflicting definitions | Name the job and its native success/error types |
| Subject/execution binding | Bind provider, entry provenance, optional deployment/publication, execution environment and caller identity | Decode a receiver, unit, slot, image, shell or other target; reject unsupported modes |
| Request/admission | Decode requests, run selected admission frontier, seal its result and record revisions | Select effective defaults, resolve addresses, inspect conditions, freeze resources, assert ownership and return guards |
| Membership | Stable ID, explicit operation reference, binding, route, order and collection policy | Contribute a meaningful placement; installation ownership and domain stages stay explicit |
| Occurrence/attempt | Parent/run identity, distinct calls, trace, cancellation and attempt policy | Business idempotency and safe retry/recovery semantics |
| Init/workspace | Scoped service lifetime, typed revisioned cells and explicit contribution ordering | Original observations, mutable settings/intents, pure resolution and effective domain views |
| Outcome | Preserve Effect Exit/cause and process code/signal; structured reporting and journal | Commit knowledge, convergence, partial effects, domain receipts, health and recovery decisions |
| Protocol/capability | Open typed interface negotiation and discovery | Material projection, build products, receiver acceptance, status rows, candidate transactions and recovery APIs |

This is a **broad contract with a modest semantic kernel**, not a small product.
The breadth comes from open domain interfaces and native programs, rather than
putting every domain's fields into one central schema.

Several concepts explicitly do **not** become universal:

- CONFIG context, Zim channel, systemd manager, btrfs scheme and pacman repository;
- canonical assembly, publication, registration, exposure and activation;
- all-or-nothing fanout, candidate DAGs, automatic inverses or global dependency solving;
- a machine-wide asset/ownership database, ambient environment manager or scheduler.

Native schemas should validate requests, admission snapshots and public results at
trust/storage boundaries. Typed services supply behavior. Generic capability IDs
are namespaced/versioned; consumers import their typed tokens. Discovery does not
grant arbitrary JS safety, filesystem permission or privilege.

## 4. A proposed full operation surface

The examples below are **design sketches**, not current APIs or compiled TypeScript.
`Cfr.*`, domain services and shorthand codec types are proposed. Upstream
Workflow/Activity shapes were checked against installed Effect `4.0.0-rc.118`.

### Four values, not one ever-growing descriptor

```ts
// Conceptual SDK types. Codec carries Type/Encoded and boundary validation.
interface PublicContract<I, A, BindError, BindServices> {
  readonly version: 1;
  readonly request: Codec<I>;
  readonly admitted: Codec<A>;
  readonly description: string;
  readonly tags: readonly string[];
  readonly init: InitProfileRef;
  readonly execution: ExecutionProfile;
  readonly protocols: readonly ProtocolOffer[];
  readonly admit: (input: I) => Effect.Effect<Admission<A>, BindError, BindServices>;
}

interface Admission<A> {
  readonly value: Readonly<A>;             // domain's sealed decoded invocation
  readonly evidence: readonly ObservationRef[];
  readonly conditions: readonly ConditionReport[]; // includes deliberately deferred checks
  readonly effects: readonly EffectClaim[];       // declared extent, not a sandbox proof
  readonly workspaceReads: readonly CellRevision[];
  readonly verify: Effect.Effect<void, StaleAdmission, ObservationServices>;
}

interface Membership<I> {
  readonly id: string;                    // stable independently of directory rank
  readonly operation: PublicOperationRef<I>;
  readonly input: I;                      // or schema-backed publication binding
  readonly collection: CollectionRef;
  readonly route: readonly string[];
  readonly order: Ordering;
  readonly policy: InvocationPolicy;      // automatic invocation is explicit
}

interface Invocation<A> {
  readonly run: RunId;
  readonly occurrence: OccurrenceId;
  readonly parent?: OccurrenceId;
  readonly binding: ExecutionBinding;
  readonly admission: Admission<A>;
}
```

The native executable remains the Workflow/Activity value. The contract is attached
through typed annotations; membership is a separate inert export when useful.
There is no required `defineModule` envelope or duplicate executable body in JSON.
Error/service parameters remain domain-generic; the displayed guard service/error
names stand for an open protocol boundary, not a central union of all domain errors
or all possible Effect dependencies.

An admission has a serializable projection plus live verifier/service references.
Only the projection is catalog/journal data; saving it does not serialize a closure,
permission or lock. A saved plan must revalidate under the selected code/protocol
before execution. Fresh admission can be preferred where a domain cannot guard
reuse meaningfully. Secret-safe history projections are independent of full codecs.

`ExecutionProfile` should describe finite versus long-lived/suspending work,
retry/interruption behavior, required services, stream/resource handling and the
implemented delivery profile. Do not equate one trait `mutation` with all policy:
package downloads, scratch writes, native validation, registry edits, live manager
changes and disk activation deserve distinguishable claims. Unknown opaque bodies
say unknown. These claims inform selection/authorization; trusted JS can evade them.

### Native Workflow export: complete CONFIG assembly

```ts
// runtime/config/operations.ts — proposed owner-native public module
import { Effect } from "effect";
import { Workflow } from "effect/workflow";
import * as Cfr from "@compfuzor/runtime";
import { Config, AssembleRequest, AssembleAdmission, ConfigResult, ConfigError } from "./service.ts";

export const assemble = Workflow.make("config.assemble", {
  payload: {
    call: Cfr.CallIdentity,                // run + occurrence, not a global business key
    input: AssembleAdmission,              // native payload IS the admitted domain schema
  },
  success: ConfigResult,
  error: ConfigError,
  idempotencyKey: ({ call }) => Cfr.occurrenceKey(call),
}).annotate(Cfr.Public, {
  version: 1,
  request: AssembleRequest,               // public request differs from bound payload
  admitted: AssembleAdmission,
  description: "Assemble selected recipes in one complete CONFIG transaction",
  tags: ["config", "assembly"],
  init: Cfr.standardInit,
  execution: Cfr.finiteMutation({ automaticRetry: false }),
  protocols: [Config.materials, Config.transactionDescription],
  admit: Config.admitAssembly,
}).annotate(Cfr.Handler, () => AssemblyLive);

const AssemblyLive = assemble.toLayer(({ input }) => Effect.gen(function* () {
  const config = yield* Config;
  return yield* config.assemble(input);    // sole worker; already commits in apply mode
}));
```

The public request could select definition/context/recipes and evaluation mode.
The admitted schema holds the exact selected spec, resolved paths, worker resources,
policy and observation references. A request may explicitly point to an independent
CONFIG resource instead of requiring a deployment-local default exposure.

The request annotation does not pretend to be an upstream Workflow payload schema:
it is the CFR request-to-native-payload adapter. This distinction is necessary and
should be obvious in SDK types. Success/error identity stays with the native value.
The lazy handler annotation does not acquire locks or start work during discovery.

### Native configuration construction belongs in the ambition too

The preceding example invokes a CONFIG resource. A broadly useful native authoring
contract should also permit a module to **construct that resource**, select/extend
its inputs and compose its complete transaction without first inventing a playbook
and generated spec pathname. Otherwise native programs remain second-class callers
of a controller-only configuration language.

For example, one possible domain-owned API is:

```ts
// Proposed CONFIG authoring, NOT a mandatory CFR AST or existing implementation.
export const shellConfig = Config.resource({
  identity: "shell-config",
  contexts: shellReceiverContexts,
  recipes: {
    zimenv: Config.blocks({
      inputs: earlyShellContributions,
      validate: Zsh.syntax,
    }),
    zimrc: Config.blocks({
      inputs: interactiveShellContributions,
      validate: Zsh.syntax,
    }),
  },
});

// This public Workflow's native handler can use the typed resource directly.
const selected = yield* shellConfig.bind({ context: shellContext });
const transaction = yield* selected.admit({ recipes: ["zimenv", "zimrc"] });
const assembled = yield* transaction.run();
return yield* Zim.activate({ config: assembled, policy: activationPolicy });
```

This resource can be exposed through a typed `config.resource/v1` protocol/export,
not forced into a universal `Resources = Config | Build | Image` union. Top-level
legacy CONFIGS, complete named YAML definitions and native resource authoring are
alternative inputs to the domain's semantics. They need not all survive forever,
and the preferred API should be chosen by authoring clarity and actual capabilities,
not by the accident that promotion used `CONFIG_DEFINITIONS.zim`.

This would require actual CONFIG engineering. The current shell worker accepts
spec data and executable leaves, **not arbitrary in-process TS processor closures**.
A native builder can first compile executable adapters/typed specs to that worker
contract, or a future native candidate engine can deliberately replace the worker
while retaining/revising its guarantees. Passing an unencodable closure in a JSON
spec is not an implementation. Likewise, a transaction handle needs scoped candidate
storage, exact commit guards and expiration/recovery semantics before separate
prepare/commit becomes public. These costs belong to the domain, not a new kernel
instruction language.

New construction can also remove accidental boilerplate: infer input/output references
from typed handles, retain independent configuration identity without every author
writing an alias index, and reuse a block provider directly for Mise. The operation
contract must leave room for those improvements rather than freezing today's generated
leaf layout or requiring an independent CONFIG document for every small native block.

### Native Activity export: useful observation, not a hidden argument closure

```ts
// runtime/rust/operations.ts — proposed public Activity, normal private helpers
import { Effect } from "effect";
import { Activity } from "effect/workflow";
import * as Cfr from "@compfuzor/runtime";
import { RustCall, RustOutputs, RustError, Rust } from "./service.ts";

export const outputs = Activity.make({
  name: "rust.outputs",
  success: RustOutputs,
  error: RustError,
  execute: Effect.gen(function* () {
    const { input } = yield* RustCall;
    const rust = yield* Rust;
    return yield* rust.inspectOutputs(input);
  }),
  interruptRetryPolicy: Cfr.noInterruptRetry,
}).annotate(Cfr.Public, Rust.outputContract)
  .annotate(Cfr.ActivityInput, { service: RustCall, schema: Rust.outputAdmission });
```

Upstream Activity has no argument schema. The request service must be supplied by
an **occurrence-specific invocation**, not a handler captured once with the first
call's input. A fresh child Workflow per occurrence can provide the service and
yield this original Activity, retaining the annotation/definition identity.
That is a real integration cost; a magic `invoke(activity, input)` without a service
or payload adapter has not solved it.

### Public calling, membership and protocols

```ts
// runtime/site/composition.ts — one operation can have several homes
export const serverSettings = Cfr.membership({
  id: "opencode.server.assemble",
  operation: ConfigOperations.assemble,
  input: { definition: "default", context: "user", recipes: ["server"] },
  collection: configureUser,
  route: ["opencode", "server"],
  order: { rank: 50 },
  policy: { automatic: false },
});

export const checkConfiguredServer = Cfr.membership({
  id: "opencode.server.verify-after-apply",
  operation: ConfigOperations.status,
  input: { definition: "default", context: "user", recipes: ["server"] },
  collection: verifyUser,
  route: ["opencode", "server"],
  order: { rank: 50 },
  policy: { automatic: false },
});

// Native bodies use typed calls; string lookup is only an external/discovery boundary.
const selected = yield* Cfr.select(configureUser, { under: ["opencode"] });
const admitted = yield* Cfr.admitAll(selected);    // one exact frontier
yield* Cfr.executeSequential(admitted);

// Optional typed protocol, not a switch on domain === "rust".
const products = yield* Cfr.protocol(RustOperations.build, BuildProducts.v1);
```

`Cfr.invoke(publicOperation, request, { occurrence })` combines ordinary managed
admission/execution for a single call. A composition that needs the all-known-inputs
barrier uses select/admitAll/execute explicitly. A domain batch may itself expose
one closed admission with target summaries; the kernel does not have to split its
receivers into an authored instruction tree.

Protocols are imported typed tokens, implemented by domain services/annotations.
For external scripts, expose schema-versioned protocol descriptions/results through
query/invoke, rather than arbitrary serialized callbacks. Missing required protocols
fail before work; optional protocols are visible as absent. Generic code does not
need a compile-time union of every possible protocol.

## 5. Binding, init and admission are a staged contract

### Bind every managed boundary, but do not require fictitious coordinates

At entry, establish provider closure, source revision observations, entry provenance,
run identity, execution environment, caller identity and explicit subject selection.
A deployment-bound entry additionally binds the deployment and action publication.
A host operation may name a prospective deployment root or explicit material target
without an existing deployment. A pure imported resolver may need none of those.

An absent deployment/publication is an explicit supported binding form, **not**
“guess from cwd/`DIR`.” An operation requiring a deployment rejects it. An operation
creating the deployment uses the requested future identity. Otherwise early runtime
bootstrap and pre-write btrfs preparation cannot participate honestly.

The [current multicall entry](/files/runtime/compfuzor-runtime.ts), lines 60–109
and 169–190, preserves invocation-chain spelling but derives the workload from
the physical module path. That is precisely what must stop when the implementation
is shared. The same applies to [assembly.ts](/files/config/assembly.ts), lines
58–74: the current worker pathname still supplies deployment cwd/ENV. A spec's
`deploymentRoot` partly corrects worker execution, but does not make this adapter
an explicitly bound shared-worker interface.

Nested work shares run services, but **does not inherit one universal target**.
Importing producer ENV into a Zim host uses at least two deployments. A parent
can open a new explicit binding/frontier for a child deployment, with a publication
map pinned per deployment. Reusing the parent provider does not select its workload.

### Extensible init should be a program, not mandatory global ENV synthesis

Recommended standard profile:

```text
bootstrap binding
  → discover exact known contributions
  → init/observe: retain selected domain observations
  → init/adjust: ordinary typed settings/intent mutations
  → init/resolve: pure domain resolution where possible
  → select/admit known requested work
  → execute programs, opening later explicit frontiers if needed
```

Init contributions use the same membership and native invocation facilities.
They declare the services/cells they consume and their ordering relative to an
actual named stage or predecessor. This does not create an implicit scheduler
from every cell read. No repeated “evaluate until stable” system is needed.

Keep three categories visible:

1. **Observation:** selected source/default bytes, paths, receipts, registry view,
   caller state and their provenance. Retain the original rather than overwriting it.
2. **Mutable collaboration:** domain-scoped settings, intended inputs, overrides,
   resolutions and results; revisioned, schema-checked, with writer occurrence.
3. **External domain state:** CONFIG outputs/membership, caches, native settings,
   slot records and shell receipts. Updating a workspace field does not update it.

Mutability is normal. Allow replacing prior contributed settings, not just appending
claims. Snapshot reads plus set/update/remove or atomic revision-checked transitions
avoid shared-object races. Use full coordinates in keys: deployment/definition/context
or shell owner as appropriate. A central unqualified `Environment` or `ConfigInputs`
cell would recreate the accidental coupling this design is meant to remove.

“All selected bindings before effects” needs a precise scope: before the first
**authored mutation in that admitted batch**. Bootstrap/read observations and trusted
shell setup may have effects; label them. An effectful init contribution is real work
with its own admission/policy, not a loophole preceding the admission guarantee.
Standard observational init should not provision tools, assemble all CONFIGs or
activate anything merely because it was loaded. An explicit program may do so.

### Binding versus late source/candidate readiness

Some inputs must be sealed before any body; others are legitimately created earlier
in the same native pipeline. Bind addresses and selectors first; observe/validate
the eventual content at the declared readiness boundary. Record both.

For example, freeze `ENV definition env / client recipe / canonical context` and
its output identity before a build. Assemble that definition in the program, then
read its selected literal inputs or generated projection at an explicit later
observation. Do not reject a fresh deployment merely because that projection does
not yet exist, and do not let late HOME redirect its consumer.

This suggests two kinds of admission condition:

- **Satisfied observation guard:** exact spec/descriptor/default bytes and selected
  roots used now; recheck at the appropriate commit boundary.
- **Deferred readiness obligation:** named producer result/path/tool capability to
  be checked after the explicit producer; never report it as already validated.

Domains decide whether a changed source invalidates an admitted request, is allowed
through a named expected transition, or requires new admission. Registry code already
models a specific benign owner-reference publication separately from arbitrary
retargeting. Generalize the ability to carry domain guard protocols, not a generic
“anything written by this run is safe” exemption.

### Publication-time and admission-time information

| Capture in generated/publication binding | Bind/observe at invocation or a named later frontier |
|---|---|
| Stable memberships, operation refs, relative locator bases and declared order | Exact publication selected for each deployment; entry spelling and source observations |
| CONFIG definition/spec reference, context offer/mapping, recipe/input identity, installation owner and declared strategies | Decoded selected spec, audience assertion, effective strategy, HOME/XDG/env selectors, exact resolved paths and ownership guards |
| Systemd unit variants, instance targets and offered manager scopes | Real manager/caller identity, native tools, privilege policy, selected representation and current unit state |
| Build declaration, module root, declared outputs/install subset and requested tool requirements | Actual executable/capability binding, source/lock/profile selection, metadata-discovered outputs and eventual produced bytes |
| Receiver/offer description and declared compatibility contract | Registry snapshot, participation, exact selected receivers and source records; native compatibility/slot/alias guards |
| Material locations, intended destinations, mode policy, exposure relationships | Existence/content/mode observations, image/mount identity, candidate validation and later activation readiness |

A generated publication may embed a complete spec snapshot for coherent binding.
Its contract must say which bytes are pinned and which locators remain mutable.
It must not freeze the render controller's HOME/tool paths as target identity or
capture every future drop-in's bytes at render time. Conversely, a spec reference
without a revision/guard is not an immutable input just because the action directory
itself is a retained generation.

### Scoped setup and resources are more than defaults

After sealing a known admission frontier, execution acquires its required scoped
Layers/resources, verifies the relevant observations and executes the native body.
Provider-wide services such as process execution can be shared; locks, candidate
directories, output streams and request services often belong to one occurrence or
domain transaction. Layer memoization is useful resource reuse, not permission to
share one mutable request across every invocation.

An operation may acquire an exclusive domain lease at execution and recheck its
earlier guards under that lease. Inspection/admission should not quietly take a
mutation lock and retain it indefinitely while the user reads a plan. Some domains
need stronger reservation/preparation protocols; expose those as explicit effectful
operations with expiry/recovery, not invisible admission work. Finalizers release
resources; they are not automatically compensation for completed external changes.

The contract should also support streamed progress/data and a terminal typed result,
without forcing large artifacts into Workflow payloads or stdout buffers. Use scoped
stream handles or material references for those outputs, and explicit lifetimes for
library callers. Durable replay of live handles is unsupported unless its profile
defines an independently reopenable representation. Artifact/result references should
remain useful to non-CFR consumers rather than requiring a global runtime database.

## 6. Unlike native author modules through the same model

### Build with CONFIG prerequisite, reusable products and explicit exposure

```ts
// Handler body of a proposed project Workflow; native control flow is ordinary TS.
const configAndBuild = yield* Cfr.admitAll([
  Cfr.request(ConfigOps.assemble, { definition: "env", context: "canonical" }),
  Cfr.request(RustOps.build, { profile: "release", package: "proxy" }),
]);
yield* Cfr.execute(configAndBuild[0], { occurrence: "environment" });
const built = yield* Cfr.execute(configAndBuild[1], { occurrence: "rust" });
yield* workspace.set(BuildResult.for(subject), built, { transition: "remember-build" });

// Installation is a deliberate next operation, not an implication of BuildResult.
yield* Cfr.invoke(RustOps.installProducts, {
  products: built.products,
  selection: ["proxy"],
  representation: "copy",
  destination: selectedBinDirectory,
}, { occurrence: "expose-proxy" });
```

The admitted build knows where its required ENV will come from but validates the
produced projection when executing. Build products describe source, target ABI,
profile, observed content and relocation constraints. Install can consume those
products without rescanning a directory or guessing every output is installable.
Cleanup remains a separately offered operation checking live exposure dependencies.
Domain-authored destructive settings such as Node pruning are not added implicitly
to unrelated providers by a generic install protocol.

### Complete Zim host and producer pipeline

```ts
// Proposed host Workflow composition; no split of CONFIG's private commit.
const producer = yield* Cfr.bindDeployment(producerLocator);
const host = yield* Cfr.bindDeployment(hostLocator);
const inputs = yield* Cfr.invoke(EnvOps.assemble, producerEnvRequest, {
  binding: producer, occurrence: "producer-env",
});
const hostInstall = yield* Cfr.admit(ZimOps.installHost, {
  hostContext: "desktop",
  configDefinition: "zim",
  registryParent: "require-existing",
}, { binding: host });
yield* Cfr.execute(hostInstall, { occurrence: "host" });
yield* Cfr.invoke(ZimOps.importProducer, {
  producer, preparedEnvironment: inputs, channels: ["zimenv", "zimrc"],
}, { binding: host, occurrence: "import" });
```

This is a proposed more precise program, not a claim that current Zim has these
admission functions. The domain may admit host and future producer inventory earlier
if it can represent prospective material accurately. If import discovers generated
fragments only after producer work, it opens a later explicit frontier and the plan
states so. Earlier successful producer assembly is not rolled back by a host failure.

Zim retains responsibility for paired loader preflight, cache order, dotfile wiring
and the chosen registry behavior. A site init contribution can change the requested
cache policy before host admission; it cannot later redirect a sealed host context.
Mise's Bash blocks can use independent native block operations in the same parent
program without becoming additional recipes in Zim's transaction.

### Receiver fanout and domain-native candidate hooks

```ts
// A proposed public MCP Workflow handler delegates to a domain batch service.
const admitted = yield* Mcp.admitOffer({ offer, records, receiverSubset });
const report = yield* Mcp.deliver(admitted, {
  policy: "continue-independent-receivers",
  guardCandidateCommit: Mcp.checkAdmittedInventories,
});
yield* workspace.set(McpResult.for(offer), report, { transition: "record-delivery" });
return report;
```

The outer runtime owns one occurrence and nested target summaries; MCP owns exact
record compatibility, registry controls, registration batch, original CONFIG hook
composition and each receiver's native commit. The hook executes in the candidate
closure boundary, not as an ordinary sibling selected by `.d` order.
The public result distinguishes skipped incompatibility, admission rejection,
updated receivers, failed/rolled-back receivers and uncertain post-commit cleanup.

A future file-offer domain can implement a **different** delivery protocol that
retains its exact named input/contract identity. Registry observation can be shared
without granting currently passive tmux advertisements an automatic delivery role.
Consumer-driven collection likewise needs explicit receiver-owned selection and
admission; it must not appear as an incidental consequence of generic discovery.

### Sidepkg: pure resolution, late children and retained artifacts

```ts
const asks = yield* Cfr.invoke(ConfigOps.assemble, packageListBinding, {
  occurrence: "package-asks",
});
const resolved = yield* Cfr.invoke(SidepkgOps.resolve, {
  list: asks.output, repositories: repositoryPolicy,
}, { occurrence: "resolve-packages" });

// A new frontier admits exact resolved packages/paths; resolution errors remain data.
const batch = yield* Cfr.admitAll(resolved.valid.map((pkg) =>
  Cfr.request(SidepkgOps.assemblePackage, { package: pkg, policy: payloadPolicy })
));
return yield* Cfr.executeCollecting(batch, { occurrence: "packages" });
```

Pure reducers such as ask parsing or generation-digest construction stay ordinary
functions. Reading repository databases and checking tool availability are observations.
Downloading, recursive rendering, extraction and selecting current are effects.
The produced extension generation has its own manifest/verification references.
An explicit manager-level activation operation can consume that result later; the
mere presence of material does not authorize a machine-wide sysext refresh.

### Offline tree versus running manager

```ts
yield* Cfr.invoke(FstabOps.edit, {
  target: { tree: installedSlot, file: "etc/fstab" },
  policy: targetMountPolicy,
}, { occurrence: "configure-slot" });

// Not inferred from configure-slot, install-tree or an audience flag.
yield* Cfr.invoke(BtrfsOps.selectDefault, {
  filesystem: explicitTopLevelMount,
  slot: verifiedSlotIdentity,
}, { occurrence: "activate-slot" });
```

Fstab's domain can support an explicit offline file. Systemd's live-manager operation
rejects an offline material target unless a distinct supported adapter is selected.
Guest commands require a guest execution binding and tools checked there. The
generic runtime should offer transport/process services, not reinterpret all paths
or assume a foreign architecture is executable on the builder.

### Selected ENV, pure decisions and acknowledgment by the real owner

```ts
const defaults = yield* Cfr.invoke(EnvOps.snapshot, exactRecipeBinding, {
  occurrence: "defaults",
});
const intent = yield* workspace.read(ProxyIntent.for(shellBinding));
const decision = Proxy.resolve(defaults, shellObservation, shellReceipt, intent);
yield* workspace.set(ProxyDecision.for(shellBinding), decision, {
  transition: "resolve-proxy",
});
// A shell-owned bridge applies/checks/acknowledges; spawning a child is not acknowledgment.
return decision;
```

This follows the prior [selected ENV findings](/design/compfuzor-runtime/environment1.gpt61sol.md#5-boundary-plan-apply-acknowledge),
which are an attributed isolated probe, not a landed new-CFR feature. Source defaults
remain inspectable while overridden. Derived args remain proxy-domain policy. The
shell owns unexported scalar observation, assignability and its local receipt. An
Effect Context service or shared init cannot mutate the calling shell by magic.

## 7. Composition, hooks and observations without a new execution language

### Keep five mechanisms distinguishable

| Mechanism | Meaning | What it must not imply |
|---|---|---|
| Imperative native pipeline | Program explicitly calls operations and uses results/branches | Statically know every future call or split an inner transaction |
| Declarative membership | Named placement into a collection with binding/order/policy | Run just because discovered, or infer prerequisites from names |
| Pure resolution | Function of explicit data with no external observation | Fetch current machine state or apply decisions |
| Effectful observation | Read files/tools/registry/native state, with location and cost | Be effect-free because the public route is `status` or `plan` |
| Dynamic frontier | Later explicit discovery/selection/admission | Retroactively widen a frozen earlier collection or claim all-run preflight |

Broad/narrow routes select declared semantics. A navigable parent can be inventory
only; only explicitly runnable collections execute. Tags are useful query metadata,
not accidental install membership. A membership can refer to a complete program or
a nested collector. Collection cycles use the active traversal path, not a global
“have seen definition” set that would suppress intentional repeated work.

Order is local to a collection/program. Expose serial fail-fast, collect-all reporters,
bounded parallel independent work and explicit stage barriers as reusable helpers.
Parallel execution requires actual claims/coordination for shared mutable resources;
a rank or `before` annotation is not a filesystem lock. Preserve legacy grouping
when adapting it; new native parents may deliberately express stronger barriers.

### Three different kinds of hook

1. **Composition hook:** inert membership in an explicitly consumed stage/extension
   point. It can add setup, work or observation; ordering and failure policy are
   part of the consuming program.
2. **Domain hook:** typed processor, candidate validator, installation extension or
   recovery procedure inside the domain owner's controlled boundary. CONFIG's
   transaction validator is the decisive example. The owner defines legal reads,
   writes, resources and failure semantics.
3. **Runtime observer:** tracing/journal/report projection around an occurrence.
   It cannot silently mutate the admitted domain inputs or turn a failed effect
   into success. A post-commit observer failure records a secondary failure/unknown
   reporting state; it is never justification for rerunning the host mutation.

An unrestricted global middleware stack is tempting but dangerous: independently
installed wrappers could retry, rewrite inputs, nest init or compensate operations
without the domain's knowledge. Prefer explicit typed extension points and an
owned runtime policy layer. Custom programs remain free to compose deliberately.

### Catalog, plan, validation and trace

- **Catalog:** inert contract/membership/source facts. Trusted module import can
  execute top-level JS; for strictly data-only inspection read a generated manifest
  and show its source revision. No pretending annotation discovery is a sandbox.
- **Selection/admission plan:** selected known memberships, effective bindings,
  omissions and conditions, with opaque bodies/dynamic frontiers labeled. A saved
  plan is not a serialized native program or immutable code closure.
- **Validation:** explicitly selected effectful domain work. CONFIG candidate
  validation can execute subprocesses and hooks without publishing its outputs.
- **Trace/outcome:** actual calls, attempts, guards, transitions, commit evidence and
  results. A Workflow execution plan declared in prose is not the trace.

The runtime can expose all four through one query/library surface without making
every public operation support every product. Unsupported precision is explicit.

## 8. Outcomes, policy, history and recovery

### Preserve several independent result dimensions

A useful common outcome envelope should retain:

```text
occurrence state: completed | failed | interrupted | suspended | unknown
raw execution: Effect Exit/cause, or process code + signal
domain result: typed success/report or typed error, including target subresults
effect knowledge: not-started / no-change / changed / partial / unknown
evidence: observed at, binding/source revisions, domain receipt/material refs
reporting: complete or incomplete journal/cleanup, with secondary causes
```

These are suggested semantic dimensions, not a claim one total enum can express
all native health. A completed status can report drift; a process success can be a
known skip or opaque success; a failed Zim installation can already have changed
loaders; an interrupted slot install can retain an exclusive incomplete record.
Keep typed domain findings rather than flattening them into one `success` bit.

Policy needs explicit treatment of:

- automatic invocation versus offered membership versus manual execution;
- generation suppression, concern bypass and required-dependency skip behavior;
- hard audience/manager assertions versus privilege authorization;
- retry, cancellation, timeout and subprocess descendant handling;
- status/report aggregation versus mutation fail-fast versus domain fanout policy;
- safe history projection and secret-bearing inputs/results;
- implemented finite, long-running and durable execution profiles.

[misebin](/doc/misebin.md#pins-and-discovery) is useful tool binding, not privilege
authorization. User-managed executables run as root remain trusted user code.
Admission/path containment likewise does not sandbox shell bodies or imported JS.

Bypass policy is operation-specific, not simply “all mutations in this domain skip.”
The [current CONFIG toolkit](/doc/config/consumer-toolkit.md#runtime-bypass) explicitly
keeps requested assemble/status/sync/publish/input repair active while bypass suppresses
ordinary install. New composition should carry invocation purpose/policy through the
managed boundary and make the domain's choice inspectable. It must not silently turn
an existing explicit repair into a skip merely because a generic nested-call wrapper
applies COMPFUZOR_CONFIG_BYPASS everywhere. Any revised stronger bypass policy is a deliberate
new-interface decision with a required-dependency result, not inferred compatibility.

### Workflow and Activity are useful, but impose real costs

Installed source receipts:

- [Activity.ts](/node_modules/effect/src/workflow/Activity.ts), lines 38–86,
  120–158 and 193–217: success/error schemas and typed annotations exist, but no
  input schema; only completed results memoize; suspension can repeat earlier effects;
  interruption retry is built in, and exhausted interruption can become a defect.
- [Workflow.ts](/node_modules/effect/src/workflow/Workflow.ts), lines 47–151,
  325–402 and 442–474: native payload/success/error schemas, annotations, deterministic
  idempotency-derived execution IDs and lazy handler registration are real mechanisms.
  Its compensation warning, lines 153–163, explicitly excludes nested Activities.
- [WorkflowEngine.ts](/node_modules/effect/src/workflow/WorkflowEngine.ts),
  lines 462–471 and 750–825: memory execution state is keyed by execution ID, registration by
  workflow tag, and Activity results by execution ID/name/attempt. Services captured
  by registration cannot casually change per call without an explicit call boundary.

Therefore:

1. Supply a fresh run and distinct occurrence identity for independent calls.
   `status-before` and `status-after` cannot share an Activity cache address just
   because they use the same inputs. Business idempotency is an additional domain
   contract, not deduplication inferred from request equality.
2. Use an explicit Activity request-service/child-Workflow adapter or equivalent
   occurrence isolation. Never rename upstream values through nonexistent helpers
   or wrap `.execute` again without accounting for existing retry behavior.
3. Register lazy handlers with the right scoped services. Dynamic modules, conflicting
   tag identity, package/Effect ABI duplication and service lifetimes need actual
   integration tests, not only static metadata schemas.
4. Disable implicit mutation retry. Verify interruption/cause propagation with real
   process adapters. A chosen empty retry schedule does not by itself prove the
   upstream interruption-defect conversion is the desired public outcome.
5. Keep ordinary helpers, reducers and services ordinary. Do not turn every `stat`,
   parser or in-memory update into a separately journaled Workflow merely to make
   all code look uniform. Native programs may call private helpers directly.
6. Treat finite, durable/resumable and long-lived service execution as distinct
   advertised profiles. Supporting the full ambition does not mean promising
   crash-safe resume before retention/reconstruction/recovery are implemented.

My lean is to retain annotated Workflow/Activity as the primary public native forms,
matching the human direction, with a pluggable executor interface behind them.
**Do not make raw upstream `.execute` synonymous with a managed CFR invocation.**
The managed helper performs binding/admission/setup/policy/history; direct native
execution is an explicitly lower-level API unless its definition itself enforces
the same services. Domain library helpers can remain independently useful without
claiming managed history or preflight.

### Workspace replay and external recovery are separate problems

Mutation of run data must occur through explicit transitions. With cached Activities,
return the observation/result and apply its transition in the surrounding program;
otherwise replay skips the in-body mutation. Any future stateful convenience helper
must record/reapply transitions at the correct workflow position and revision.
Hydrating the final workspace then rerunning earlier resolution is incorrect.

A compact durable invocation journal is worth having independently of a durable
Workflow engine: record selected provider/publication, known admissions, occurrence
starts/results, safe transitions and domain receipt references. Journal failure
after effects is not safe-retry proof. History is not current host health or a new
ownership authority for pruning.

Recovery should be an optional **domain protocol**: inspect an incomplete attempt,
classify known effects, offer explicitly conditioned repair/finish/compensation,
and return fresh observations. Repart's incomplete record, sidepkg's completed
generation and CONFIG's ordinary rollback supply different recovery evidence.
A generic `resume RUN` must not blindly replay effects from an uncertain tail.

## 9. What to reuse, extract, replace or retire

| Existing piece | Recommendation | Reason / replacement obligation |
|---|---|---|
| Domain CONFIG binding, selected-name helpers, delivery and native transaction worker | Reuse behavioral core; extract explicit input/environment/resource bindings | Already handles difficult representation/validation cases. Remove physical-worker-path and global-env assumptions before shared-provider use. |
| CONFIG compiler/definitions and owner-native declarations | Reuse semantic work; allow better native construction and deliberate replacements | No second manually synchronized operation manifest. Support independent configuration identity without mandating the promoted named-YAML style. |
| CONFIG candidate validators and input batch | Reuse within domain; expose typed protocols where valuable | Their commit extent and cleanup limits are real. An Effect port alone adds no transaction guarantee. |
| `files/actions/operations.ts` union and switch | Replace with domain-owned public contracts/executor adapters | Currently the central extensibility bottleneck; keep its admission invariants/fixtures, not its domain switch. |
| Action session transport and authored-body bridges | Retain only for specifically adapted opaque legacy bodies; retire when no callers need them | Native in-process services do not need Linux process-ancestry JSON transport. Preserve shell export/cwd/$0/late semantics before deleting a bridge. |
| `files/actions/runtime.ts`, `files/flow/runtime.ts`, shell compositor execution | Converge on one selection/admission/execution authority for adopted work | Do not retain three independent scheduling interpretations of the same memberships. Existing gen2 callers require an intentional cutover. |
| Catalog attribution and observable membership | Reuse/project from common definitions | Remove duplicate phase/classification logic and closed build/install/status execution projection. Keep useful passive inventory. |
| Registry `Domain<T>`, Figments observation, guarded registration/admin | Reuse as domain rendezvous infrastructure | Already open over payload; does not decide accepted membership. Action memberships may use another identity adapter. |
| MCP/keybinding batch semantics | Preserve and expose distinct policies/results | Do not flatten fail-fast keybindings and continue-on-error MCP into a falsely universal batch guarantee. |
| `_bin` helpers, BINS authoring, ordinary opaque tools | Adapt deliberately, retain utility roles | Not all bins are action members. Keep process setup and raw/source distinctions; extract native domains when that removes actual authoring complexity. |
| Go/Rust common bodies | Extract cohesive providers with typed specs/products | Avoid copying long shell/Jinja bodies into a new executor. Profile/output/exposure knowledge can be shared without erasing native build tools. |
| Systemd compiler/install bindings | Preserve owner-native scope/unit semantics; offer typed native operations as a coherent replacement | Shared publication is not shared context/authority. Preserve direct-unit selection and meaningful complete install. |
| Existing artifact compiler/LINKS projections | Reuse for material and exposure descriptions | Already encodes source/destination bases and modes. Enrich provenance/relocation facts instead of inventing ownership by scanning bytes. |
| Sidepkg/repart domain records | Keep as domain evidence | Runtime history must link, not replace, generation/attempt records. Do not infer global safe replay. |
| `files/runtime/compfuzor-runtime.ts` closed multicall/root inference | Replace as managed entry; optional thin legacy locator adapter | Its useful alias-chain handling can move. Physical implementation location cannot select a workload once code is shared. |

### Source layout is not an execution boundary

The current [Vite config](/vite.config.ts), lines 5–23, builds
`files/runtime/compfuzor-runtime.ts` into `runtime/compfuzor-runtime.mjs`; `runtime/`
also contains native registry/config/keybinding source and vendored `zimfw.zsh`.
This mixed source/output arrangement is historical, not a semantic need to maintain
both an “actions runtime” and a “runtime runtime.”

For new implementation, I prefer one source home such as:

```text
runtime/
  operation/             public annotation contracts, invocation, protocol negotiation
  execution/             binding, admission frontiers, workspace, process/history adapters
  discovery/             module/membership observation and catalog projection
  config/                complete CONFIG operations and worker resource binding
  zim/                   host/contribution/activation operations
  builds/{go,rust,...}/   native specs, products, build/install/clean operations
  registry/              existing rendezvous library
  materials/             shared typed projections; domain consumers remain separate
```

An equally coherent alternative groups host/runtime infrastructure under `runtime/core/`
and domains as siblings. Choose one, not both. Build artifacts can move to an explicit
distribution home when that slice is commissioned; do not bulk-move historical files
as research work. Shell workers/templates can remain under `files/` as assets while
their selected resource closure is explicit. A public SDK is a package boundary,
not another parallel semantic runtime tree.

The controller remains Ansible/Python unless separately commissioned. Its producer/
finalizer sequencing still needs improvement: collect generated unit/material intent
before common consumers finalize it. That is a compiler contract, not something a
native runtime magically fixes by having hooks. Existing `merge_subsys` has family-
specific folds ([source](/library/lookup_plugins/merge_subsys.py), lines 111–151);
do not change all precedence as a side effect of introducing native operations.

## 10. Full-ambition capability and conformance agenda

These are design acceptance tests and useful future capabilities, **not authorization
to implement them all or a smallest-slice gate**. They test whether the common
contract is worth having across unlike work.

| Capability/test | What it establishes |
|---|---|
| Two complete CONFIG definitions with identical local recipe/input names, different contexts/owners | Definition identity is substantive and never collapses through CONFIG_DEFAULT or a global workspace key. |
| Native build with generated ENV prerequisite and explicit copy/link product installation | Address admission can precede source readiness; result-fed composition avoids directory inference. |
| One operation in two collections, status before/after with identical inputs | Membership/occurrence differ from definition and no accidental Activity memoization suppresses observation. |
| Mutable init adjusts settings consumed twice, then attempts a post-admission redirect | Normal collaboration works; sealed targets do not drift with later settings/HOME/XDG. |
| Direct entry, central CLI, Ansible trigger and imported managed call | Same provider/subject/publication/setup/admission/policy; no accidental rooting from implementation realpath. |
| A host-preparation operation before deployment creation | Shared bootstrap and prospective subject identity terminate without fake deployment files or a preinstalled global command. |
| Zim host plus ENV producer plus independent Mise Bash operations | Complete transactions/activation order remain domain-owned while common native composition is useful. |
| Restored numbered Zim/Mise construction versus ordinary-name construction and a native resource author | Compare clarity, selector consistency and capability without declaring promotion accepted or requiring every author to recreate its YAML layers. |
| MCP batch with one native failure and one post-commit cleanup failure | Successes retained; failed/uncertain target outcomes and provider publication remain truthful. |
| Passive tmux file offer and an explicitly selected delivery extension | Registry observation is reusable without inventing compatibility or activation. |
| Offline fstab edit, guest tool probe and separately requested btrfs default change | Material target, execution environment, native capability and activation are not one targetRoot flag. |
| Sidepkg resolve → dynamically created child deployments → retained material refs | Late discovery can participate through explicit frontiers without an authored AST or whole-run preflight fiction. |
| Candidate-map hook rejects a selected source change before CONFIG publication | Domain hooks execute at the real inner boundary and preserve original validators. |
| Packaging rendered iface material without install/apply | Material projection includes destination/mode/relocation facts; production/exposure/activation are independent. |
| Interrupt, journal failure and stale saved-plan tests | Cause/signal and uncertainty survive; failed reporting never authorizes an automatic repeated mutation. |
| An extra native domain package exported without editing kernel switches | The open protocol/annotation design is real, including deployed dependency and Effect ABI delivery. |

Broader capabilities this model should deliberately enable include receiver-driven
collection under explicit receiver policy, reusable native block/file transaction
providers, build-product inspection and packaging, consistent domain recovery commands,
typed expensive/fast status, streaming observations and custom composed programs.
Those are more valuable than merely reducing the number of generated wrapper files.

## 11. Consequential forks and my lean

### Annotated native values versus a custom operation wrapper

**Lean: annotate native Workflow/Activity values**, with ordinary typed domain services
and a small explicit request/admission executor adapter. This respects native authoring
and avoids a parallel execution language. The cost is real Activity argument/occurrence
adaptation and Workflow handler/profile integration.

Alternative: a generic typed Effect-function public operation, with Workflow/Activity
as optional executor profiles. This would reduce durability machinery for simple
finite operations and is technically attractive. It changes the earlier human native-
export direction and should be an explicit decision, not an accidental implementation
shortcut. Do not require all internal helpers to be public Workflows either way.

### Universal prepared transaction versus complete domain program

**Lean: complete domain programs, with optional typed candidate/commit protocols.**
CONFIG supplies enough structure to enrich the shared model but not grounds to force
Zim caches, systemd managers, shell acknowledgment and btrfs install records into its
transaction phases. Export preparation/commit separately only where the domain can
retain and guard the actual candidate/resources and define failure/recovery honestly.

### `.d` as truth versus `.d` as one publication view

**Lean: exact generated membership publication plus an explicit local lane**, as the
November proposal argues, but treat it as a collection projection. Stable membership
identity and revision-bound binding must not depend on numeric rank. Native imports,
host operations and dynamic programs remain first-class without a directory entry.
The `.d` affordance should improve visible operation selection, not dictate native
schemas or conceal duplicate generated schedules in adjacent JSON.

### Broad init versus domain-selected init

**Lean: extensible standard init with domain-selected projections and typed cells.**
Do not initialize every domain or source whole producer ENV on every call. Most
operations get useful shared observations; bootstrap/pure/catalog operations have
appropriate reduced profiles. Explicit reload is a new observation/frontier.

### Durable execution now versus designed-in future profiles

**Lean: design the interfaces for durable and long-lived profiles, implement guarantees
only per tested profile.** Fresh finite execution and durable history already provide
meaningful value. General resume requires retained code/dependencies/selections,
position-correct workspace reconstruction and domain unknown-outcome recovery.
Promising less than “exactly once” is not reducing ambition; it is refusing an invented
guarantee while preserving the architecture needed to build stronger ones.

## Connections and verification boundary

- [November direction](/design/runtime-direction/direction0.gpt6a.md#direction-model):
  agreement on explicit identity, owner-native operations and exact publication;
  extension here is the fuller public protocol/admission surface and CONFIG-shaped
  counterexamples. Its proposed first build slice does not define this survey's scope.
- [October reset](/design/compfuzor-runtime/reset-draft0.gpt6a.md#4-shared-init-admission-frontiers-and-mutable-collaboration):
  retains native programs, shared init and mutable collaboration; this survey makes
  deferred readiness and prospective/nondeployment subjects explicit rather than
  treating every call as an existing deployment action.
- [Composition brief](/design/compfuzor-runtime/composition-problem0.gpt6a.md#concrete-design-tests):
  original tests for broad/narrow navigation, multiple homes, material placement and
  pre-write preparation; they remain important beyond any particular `.d` layout.
- [CONFIG definitions](/doc/config/definitions.md) and
  [simplification](/doc/config/simplification.md): authoritative current domain meaning
  and deletion precedent. The simplification document also retains historical sections;
  current source and completion notices govern the findings here.
- [Restored Zim2](/zim2.opt.pb) and [Mise2](/mise2.opt.pb): key alternative
  construction/isolation references restored at the user's request; neither their
  latest shared-helper compatibility nor ordinary-name promotion is design acceptance.
- [Current registry](/runtime/registry/README.md), [MCP delivery](/doc/mcp/registry.md)
  and [passive files](/doc/config/file-contracts.md): concrete open-domain precedent and
  evidence that a reusable observation library does not require universal dispatch.
- [Btrfs delivery](/doc/btrfs/README.md) and [image toolkit](/doc/mkosi/toolkit.md):
  force target/execution/material separation; their mocked/isolated evidence does not
  establish real disposable-filesystem installation or hardware boot.
- [Selected ENV findings](/design/compfuzor-runtime/environment1.gpt61sol.md):
  a useful pure-resolution/owner-acknowledgment oracle, not a compulsory first slice
  or proof that managed shell refresh has landed.

No runtime, declaration or playbook implementation was changed. Examples are not
compiled interfaces, upstream source inspection is not execution conformance, and
inspected fixtures are not newly passing tests. The owned document alone is checked
with Rekon's Markdown/OKF checker and committed separately for parent integration.
