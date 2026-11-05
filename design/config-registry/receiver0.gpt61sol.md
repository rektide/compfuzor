---
type: Design
title: CONFIG receiver rendezvous, with portable MCP as the first domain
description: Build-ready owner-held receiver and offer contracts, layered registration topology, guarded CONFIG delivery, real cross-client examples, and bounded implementation acceptance.
resource: /design/config-registry/receiver0.gpt61sol.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-05}
tags: [config, registry, mcp, receivers, discovery, ownership]
sources:
  - resource: opencode://ses_e51ed188affe2KmvDK6kMRoGaA
    title: calm-falcon — design the CONFIG receiver registry and MCP build sequence from current implementation, without production changes
  - resource: /runtime/registry/README.md
    title: Existing owner-reference rendezvous, root-major policy, admission guards and prospective publication
  - resource: /runtime/registry/model.ts
    title: Small domain interface and registry policy types
  - resource: /runtime/registry/policy.ts
    title: Actual XDG and separate system root construction
  - resource: /runtime/registry/register.ts
    title: Initial-disabled owner publication and preserved local reference slots
  - resource: /runtime/registry/guard.ts
    title: Exact pre-state or admitted reference-publication guard
  - resource: /doc/config/definitions.md
    title: Independent complete definitions and deployment-bounded remote fanout
  - resource: /doc/config/consumer-toolkit.md
    title: Contexts, input registration, placement, initial state, source copies and output publication
  - resource: /library/filter_plugins/config_definitions.py
    title: Complete-definition spec identity, packaging and collision checks
  - resource: /library/filter_plugins/config_compile.py
    title: Remote glob normalization and processor/placement compilation
  - resource: /tasks/compfuzor/sub_config.tasks
    title: Current definition compilation seam
  - resource: /files/config-remote/runtime.ts
    title: Actual link-only remote mutation, preflight, rebuild and rollback
  - resource: /files/config/registration.ts
    title: Existing multi-input refresh and restoration helper, including source copies
  - resource: /files/config/assembly.ts
    title: Context-bound invocation of the sole CONFIG transaction runner
  - resource: /files/config-run.sh
    title: Candidate validation, transaction hook, publication and rollback boundary
  - resource: /runtime/keybindings/invocation.ts
    title: Existing fixed receiver admission and prospective owner-reference precedent
  - resource: /doc/mcp/README.md
    title: Portable service grammar and current real client contracts
  - resource: /tasks/compfuzor/gen_mcp.tasks
    title: Exact shorthand and named producer record generation
  - resource: /opencode.src.pb
    title: Separate server/CLI recipes, staged application policy and server MCP placement
  - resource: /mcp-cli.src.pb
    title: Command/args/env receiver with native dollar-reference expansion
  - resource: /amp.opt.pb
    title: Literal dotted native settings key and no runtime variable expansion
  - resource: /context7.src.pb
    title: Real credential-free or runtime-reference remote producer
  - resource: /playwright-mcp.src.pb
    title: Real main and named local records with literal display coordinates
  - resource: /doc/opencode/config.md
    title: Private capture, disabled adoption links, explicit apply and client activation distinctions
  - resource: /design/registry-discovery/ownership0.gpt6a.md
    title: Owner declarations, reusable runtime tools and advertisement versus acceptance
  - resource: /design/fuzings/contract1.gpt6a.md
    title: Native input membership and refreshable source copies without another configuration engine
---

# Recommendation and standing

**Build a CONFIG receiver rendezvous, beginning with the MCP domain.** Use
`configs/mcp/consumers.d` for receivers and `configs/mcp/providers.d` for offers.
Each slot references an owner-held descriptor. A receiver advertises an exact
CONFIG definition, recipe, remote input and intended consumer context, plus an
explicit MCP contract. A producer discovers compatible participating receivers
and feeds their existing CONFIG input/assembly machinery.

This is a design commissioned by the operator through parent session
`ses_e523f8142ffesRnzEuwxjJAtPa`, not implementation authorization. Paths, fields
and commands marked proposed below are not shipped interfaces. The appealing
`~/.config/compfuzor/configs/mcp/` direction is retained, with the important
distinction that **installation publishes references in XDG data; XDG config
holds operator policy**.

The recommended first usable build is deliberately staged: producer installation
updates registered input links and validates/commits each receiver's canonical
configuration. It does **not** publish to the running client's file, connect an
MCP, restart a service, source a producer environment or collect older providers
automatically. Those are separate operations, not consequences of discovery.

## Decisions proposed for acceptance

1. Domain-grouped paired collections under `configs/mcp/`; reuse the registry,
   not a parallel discovery implementation.
2. One stable receiver ID names one definition/recipe/input/context binding in
   an audience. It is not a client format, deployment path or glob pattern.
3. Explicit versioned portable-record compatibility, not `*.json` inference.
4. Stage-only producer fanout first; preserve explicit client publication.
5. Link registrations first, retaining native disabled state and conservative
   automatic source ownership. Preserve existing explicit source-copy refresh
   capabilities; do not quietly reinterpret adopted regular files.
6. Producer-driven delivery first. Later host-driven collection is a distinct
   opt-in use of the same offers, not a prerequisite or a background reconciler.

# Verified ground: what is already here

| Existing capability | Source and consequence |
|---|---|
| Complete independent CONFIGs | [definitions](/doc/config/definitions.md), [compiler](/library/filter_plugins/config_definitions.py): each gets `identity`, exact spec, recipes, contexts and install owner. `instances.json` is local binding inventory, not host discovery. |
| Named remote inputs | [compiler](/library/filter_plugins/config_compile.py): `remotes[input]` binds recipe, concrete canonical directory, filename pattern, disabled suffix and initial state. |
| Remote delivery with rebuild | [runtime](/files/config-remote/runtime.ts): `put` refreshes a link, preserves active/disabled spelling and restores it on failed canonical rebuild. `put-matching` preflights all deployment-local targets, then retains individual successes. |
| Multi-input source-registration transaction helper | [registration](/files/config/registration.ts): `withInputBatch` refreshes links or declared source copies, backs up regular files, preserves disabled slots and restores ordinary failures around one CONFIG callback. Reuse this for multi-record MCP offers. |
| Native candidate publication | [assembly](/files/config/assembly.ts) calls the [sole runner](/files/config-run.sh); recipe validation and `transaction_validate` precede output publication. A completed call is not preparation for another publisher. |
| Shared receiver rendezvous | [registry](/runtime/registry/README.md): owner symlinks, whole-definition layers, literal IDs, disabled entries, masks, root errors and exact admitted publication guards. |
| Concrete portable MCP data | [gen_mcp](/tasks/compfuzor/gen_mcp.tasks): one `mcp.json` or named `mcp/<id>.json`; local/remote connection records, no activation fields. |
| Different real consumers | [OpenCode](/opencode.src.pb), [mcp-cli](/mcp-cli.src.pb), [Amp](/amp.opt.pb): receiver-owned placement, argv/env adaptation, activation and reference semantics already differ. |

The missing feature is **cross-deployment advertised CONFIG receiver selection**.
It is not a missing JSON reducer, configuration transaction engine or universal
installation framework. No live deployments or private config files were read
for this design. Client behavior here is grounded in the maintained guide,
playbooks and existing integration sources; no OpenCode API investigation was
needed, and none is claimed.

# Path topology and ownership

## Repository code, deployment data and host rendezvous are different homes

Proposed layout:

```text
# Reusable repository source
runtime/configs/
  model.ts                         # small shared CONFIG binding types, if needed
  mcp/
    contract.ts                    # portable record grammar and feature matching
    registry.ts                    # two Domain<T> definitions
    invocation.ts                  # fixed MCP fanout admission/execution
files/config-remote/
  operations.ts                    # factored importable existing delivery operations
  runtime.ts                       # existing direct CLI, retaining its contract

# In each receiver's OWN ETC, never shared runtime source
<receiver ETC>/configs/mcp/consumers/user/opencode-main.server.user.json
<receiver ETC>/config/default/spec.json

# In each producer's OWN ETC
<producer ETC>/configs/mcp/provider.json
<producer ETC>/mcp.json             # existing portable payload, unchanged

# Default USER publication: installer writes references here
~/.local/share/compfuzor/configs/mcp/
  consumers.d/opencode-main.server.user.json -> <receiver-owned descriptor>
  providers.d/context7-git.json -> <producer-owned descriptor>

# USER policy: operator-authored whole overrides and masks
~/.config/compfuzor/configs/mcp/
  consumers.d/
  consumers.mask.d/
  providers.d/
  providers.mask.d/
```

Thus the suggested `~/.config/compfuzor/configs/mcp/` is a useful visible policy
home, not a new store of copied client settings. No registry leaf contains the
MCP payload or credentials. An operator may put an explicit descriptor or link
in a config layer; self-registration must not overwrite it.

Generated paths use actual `ETC` and `BINS_DIR`, not a reconstructed
`/opt/<name>/etc`. `.etc.pb` deployments and custom definition `etc` already make
that reconstruction wrong. Reference resolution is relative to the **physical
owner descriptor directory**, never the rendezvous symlink directory.

## Reuse the existing policy exactly

For each collection, `registryPolicy(collection, audience, capturedEnv)` supplies:

- User data roots in low-to-high order, then **root-major** config roots; each
  config root's definitions precede its mask layer. User data-home is writable
  registration storage. Defaults include normal XDG search directories.
- Whole definitions only: a higher disabled or invalid declaration never falls
  back to a lower active declaration or field-merges with it. A higher config
  definition can override a lower root's mask; its own local mask still wins.
- `.json.disabled`, payload `enabled:false` and `/dev/null` masks are independent
  facts. Same-layer alternate-slot conflicts fail; failed roots block admission.
- System roots, independently: `/usr/share/compfuzor/system/<collection>`,
  `/usr/local/share/compfuzor/system/<collection>`, writable
  `/var/lib/compfuzor/system/<collection>`, and `/etc/compfuzor/system/` definitions
  plus mask sibling. HOME/XDG are ignored. No implicit sudo.

Shared user offers in `/usr/share/compfuzor/configs/mcp/` are **not** system-audience
offers under `/usr/share/compfuzor/system/configs/mcp/`. A local-process record
also names executables on this host; this design does not make that record
portable to a different machine or user account automatically.

Reuse explicit root policies and the owner-held provider/consumer policy-pair
shape for isolated operation. Proposed `MCP_REGISTRY_POLICY` binds both roles
per selected audience; a supplied missing side/audience is an error, never a
fallback into live defaults. The current binder is keybinding-owned: factor its
policy-pair binding into a shared helper only when implementing the second caller,
preserving existing tests. Do not duplicate it or change the pending admin APIs.

# Contracts: enough identity, no second engine

## Receiver descriptor

Proposed generated JSON, with absolute selectors for clarity:

```json
{
  "version": 1,
  "id": "opencode-main.server.user",
  "audience": "user",
  "enabled": true,
  "accepts": {
    "contract": "compfuzor.mcp.server/v1",
    "transports": ["local", "remote"],
    "optionalFields": ["environment", "headers"],
    "references": "rewrite-env"
  },
  "config": {
    "spec": {"path": "/owned/opencode/etc/config/default/spec.json"},
    "definition": "default",
    "recipe": "server",
    "input": "mcp-portable",
    "context": "user",
    "runner": {"path": "/owned/opencode/bin/config/run.sh"}
  },
  "registration": "link"
}
```

`id` is a literal safe registry stem, explicit and stable across a deployment
move. Two OpenCode instances can use `opencode-main.server.user` and
`opencode-lab.server.user` despite sharing the same client schema. Definition
and recipe names are local: `default/server/mcp-portable` is not globally unique.
Audience is a registry namespace; the ID need not encode it, although the shown
spelling is legible. Renaming the ID requires explicit retirement of the old
slot; registration does not guess that one identity replaces another.

`definition` must equal the captured spec's `identity`; `recipe` must contain
exactly the advertised named remote input and agree with `spec.remotes[input]`.
Changing CONFIG_DEFAULT cannot redirect this binding. Neither producers nor
ambient `DIR`, CONFIG context flags or environment variables select another spec.
Selectors can use the existing inert `PathSelector` shapes; bind them once after
selection. Do not add a new interpolation language.

For the first slice, the intended `context` is noncanonical, declared in this
spec and of the advertised audience. Remote registration and assembly operate
on canonical material; `context` identifies the separately publishable client
destination. All inputs of the selected recipe in that context must resolve to
the same canonical input inventory, as the three pilot playbooks already declare.
Reject a split-input context rather than claiming that staging updates it.
Canonical context's internal `scope: system` does **not** make a user receiver
system-owned: check audience against the intended consumer context, not canonical.

One receiver owns this canonical input selection and one intended destination.
Do not advertise two independent receivers sharing the same canonical input
collection; they would share membership, not independent disabled state. Reject
duplicate bindings at compilation and cross-receiver physical input/output aliases
at batch admission. More destinations sharing membership need explicit future
modeling, not accidental duplicate delivery.

The descriptor does not repeat `place`, `envsubst`, native validators, installation
owner or output paths. Those remain in the captured receiver spec. Its MCP decoder
checks that the claimed capabilities are supported by the input declaration:
`json-deep-merge`, object placement, reference mode consistent with `envsubst`,
and no automatic shell-valued `envsubst.file` in this pilot. Native correctness
still depends on receiver-authored schema/validation; a declaration of capability
is not proof that an arbitrary installed client accepts it.

## Producer offer descriptor

Proposed Context7 owner descriptor:

```json
{
  "version": 1,
  "id": "context7-git",
  "enabled": true,
  "contract": "compfuzor.mcp.server/v1",
  "records": [
    {"id": "context7", "source": {"path": "/owned/context7/etc/mcp.json"}}
  ]
}
```

The provider ID identifies the owner offer, not a client. Record IDs select the
client server names and become `<id>.json` input filenames. A multi-record
Playwright descriptor lists `playwright` and `playwright-chrome`, pointing at
the existing shorthand and named files. IDs must pass both registry-safe and
destination-filename validation; they never contain a disabled suffix. Distinct
providers claiming `context7` do not acquire a right to replace one another.

The compiler derives exact sources from `gen_mcp`'s emitted records, not a walk
of every `mcp/*.json` left in a deployment. It rejects duplicate record IDs,
including shorthand/named collisions. The wrapper may have participation metadata;
portable payloads still cannot have producer-owned `enabled` or `disabled` fields.

The same descriptor can be passively registered into either audience's provider
collection; the invocation and policy choose the audience. A receiver is always
audience-bound. Registering a provider does not mean any receiver imported it.

## Compatibility algorithm

The domain owns the **specific** `compfuzor.mcp.server/v1` grammar, matching the
existing named producer grammar: local has nonempty string argv `command`, optional
string-map `environment` and string `cwd`; remote has nonempty `url` and optional
string-map `headers`. Types and mutually exclusive fields are checked; unsupported
fields and activation flags fail. Validate both rendered shorthand and named JSON
at runtime, rather than trusting Ansible variables were the only possible author.

For each explicitly selected record, derive required transport, optional fields
actually present and occurrence of `${NAME}` references in string values. Match:

1. Exact contract/version; the `.json` extension supplies no semantic evidence.
2. Advertised transport and every present optional field supported.
3. Reference compatibility: `native-dollar-env` (mcp-cli), `rewrite-env` (OpenCode,
   verified against `envsubst.reference: "{env:%s}"`), or `none` (Amp).
   No `${NAME}` means literal values work with all three policies. Treat malformed
   dollar-brace expressions as an unsupported reference form, not silent literals.
4. The destination name satisfies the concrete remote input pattern. This is a
   final file-admission constraint, not how the schema was discovered.
5. Receiver spec, audience, selected context/input and registration topology pass
   admission; native validation still runs during the real CONFIG transaction.

Start with `environment` and `headers` supported by the two primary receivers;
do not advertise `cwd` support there without verifying the installed client's
behavior. An unsupported feature skips that receiver with a reason in default
fanout; an explicitly targeted receiver fails before effects. A receiver must
accept **all selected records**, not silently import a partial subset of one
offer. Proposed `--record ID` narrows the exact producer record set before matching.

Amp is a useful incompatibility proof: credential-free Context7 matches; an
authenticated record containing `${CONTEXT7_API_KEY}` does not. Existing private
Amp records with literal credentials are not fetched, rewritten or replaced by
this design. Do not solve Amp by sourcing producer `env.export` or reading keys
into a discovery plan. A separately commissioned materialization policy would
need its own security and lifecycle review.

# Authoring and end-to-end UX

All declarations and commands in this section are **proposed**, except the
existing CONFIG apply commands explicitly identified below.

## Receiver: one small explicit advertisement

Add beside OpenCode's existing CONFIGS, not to a producer playbook:

```yaml
CONFIG_RECEIVERS:
  opencode-main.server.user:
    domain: mcp
    definition: default
    recipe: server
    input: mcp-portable
    context: user
    accepts:
      transports: [local, remote]
      optional_fields: [environment, headers]
      references: rewrite-env
```

For mcp-cli, the same form uses receiver ID `mcp-cli-main.user`, recipe `mcp-cli`,
and `references: native-dollar-env`. For Amp it uses `amp-main.user`, recipe `amp`,
and `references: none`. `domain: mcp` selects this known contract/decoder, not
arbitrary executable plugins. Omitted `enabled` means true and registration is
link-only initially. Audience derives from the selected context's scope.

The receiver compiler runs **after** complete definition compilation, validates
the binding and writes its owned descriptor plus passive register/status entries.
No advertisement of every CONFIG, every glob or every complete definition occurs
implicitly. OpenCode's CLI recipe is not an MCP receiver merely because its
deployment also has a server recipe. Secondary OpenCode deployments lacking a
noncanonical user context cannot advertise this user receiver accidentally.

## Producer: derive sources, declare participation

An opt-in Context7 addition:

```yaml
MCP_REGISTRY:
  id: context7-git
  name: context7                  # shorthand record name; required for shorthand
  receivers: null                 # all compatible participating receivers
```

`MCP_SERVERS` keys already name their records; `name` applies only to shorthand.
With omitted MCP_REGISTRY, current render/install behavior is unchanged. This
setting packages the exact offer, selection policy and one audience-bound install
operation; it does not copy declarations into central registry directories.
`receivers: [opencode-main.server.user, mcp-cli-main.user]` selects an exact subset;
`[]` intentionally publishes the provider without delivering to any receiver.
CLI `--target` narrows an authored subset, never broadens it. Unknown, duplicate,
wrong-audience or explicitly incompatible selections are pre-effects errors.

## One offer, two genuinely different outputs

After both receivers passively register:

```sh
# Proposed passive publication; does not install/apply client settings.
/owned/opencode/bin/compfuzor-runtime.mjs registry register \
  --collection config-mcp-consumers --scope user \
  --source /owned/opencode/etc/configs/mcp/consumers/user/opencode-main.server.user.json
/owned/mcp-cli/bin/compfuzor-runtime.mjs registry register \
  --collection config-mcp-consumers --scope user \
  --source /owned/mcp-cli/etc/configs/mcp/consumers/user/mcp-cli-main.user.json

# Proposed producer operation: inspect then perform the same bounded delivery.
/owned/context7/bin/compfuzor-runtime.mjs mcp install-offer \
  --offer /owned/context7/etc/configs/mcp/provider.json --scope user --dry-run
/owned/context7/bin/compfuzor-runtime.mjs mcp install-offer \
  --offer /owned/context7/etc/configs/mcp/provider.json --scope user
```

These write two receiver-owned input links to the **same** source record:

```text
/owned/opencode/etc/server/mcp/context7.json -> /owned/context7/etc/mcp.json
/owned/mcp-cli/etc/mcp-portable/context7.json -> /owned/context7/etc/mcp.json
```

With the existing authenticated Context7 declaration, its source contains the
literal reference, never a fetched secret:

```json
{"type":"remote","url":"https://mcp.context7.com/mcp","headers":{"Authorization":"Bearer ${CONTEXT7_API_KEY}"}}
```

Existing receiver placement yields, in the OpenCode canonical server output:

```json
{"mcp":{"servers":{"context7":{"type":"remote","url":"https://mcp.context7.com/mcp","headers":{"Authorization":"Bearer {env:CONTEXT7_API_KEY}"},"disabled":true}}}}
```

The mcp-cli canonical output instead contains:

```json
{"mcpServers":{"context7":{"type":"remote","url":"https://mcp.context7.com/mcp","headers":{"Authorization":"Bearer ${CONTEXT7_API_KEY}"}}}}
```

An existing Playwright local record further demonstrates actual schema adaptation:

```json
{"type":"local","command":["node","/owned/playwright/repo/cli.js","--config","/owned/playwright/etc/playwright.json"],"environment":{"DISPLAY":":0"}}
```

OpenCode retains that argv array and `environment` under `mcp.servers.playwright`,
adding `disabled:true`. mcp-cli places it under `mcpServers.playwright`, splits
`command:"node"` and `args:[...]`, and renames `environment` to `env`. Amp uses
the same split/rename under the **literal root key** `"amp.mcpServers"`, not the
nested object `amp.mcpServers`. None of those decisions belongs to the producer
offer or shared registry. The current [real playbooks](/doc/mcp/README.md#context7-pilot)
already encode the translation; the registry must not duplicate it.

After reviewing staged changes, existing commands publish the client files:

```sh
/owned/opencode/bin/apply-config.mjs --strategy copy server
/owned/mcp-cli/bin/publish-config.mjs --strategy copy
```

These are existing explicit publication surfaces, not new registry behavior.
The first file is the user OpenCode server config; the second is
`${XDG_CONFIG_HOME:-$HOME/.config}/mcp/mcp_servers.json`. A later direct
`assemble.mjs` can validate/commit at the receiver through its same input inventory.
Neither registry delivery nor file publication proves the client process has
reloaded or a server successfully connected. Concurrent Playwright profile use
by several clients remains a real application concern, not a registry lock.

# Admission, delivery and transactions

## Freeze before effects

Proposed `admitMcpOffer()` returns an invocation-lived, versioned batch; execution
consumes that batch without rediscovering membership. It is not another durable
workflow schema. It captures:

1. Audience, environment/policy pair, offer descriptor and its exact record set.
   An effective provider override must agree on operative identity, contract and
   resolved resources for owner-install execution; it may change participation,
   not silently redirect the installing owner's workload.
2. Complete consumer registry observation and the selected eligible receiver IDs.
   Masks are skipped for implicit collection, errors for explicit selection.
   Disabled entries are skipped unless explicitly targeted with invocation-only
   force. Invalid/conflicting observed receiver declarations fail admission rather
   than being mistaken for unsupported formats. Failed roots always fail closed.
3. Captured receiver descriptors, exact definition specs, selectors bound to
   physical owner directories, runner/leaf locators, remote bindings and intended
   context. Ambient body exports cannot redirect any of these.
4. All selected record bytes and semantic matching, destination active/disabled
   slot states, and cross-target alias/source collision checks.
5. The selected recipes' complete input inventories and source guards, so a new
   unrelated glob entry appearing during body work cannot silently widen this
   batch's candidate closure. Own planned link additions are exact permitted
   transitions; existing unrelated inputs must remain unchanged.

`--dry-run` reports this selection, skipped reasons, intended input slots and
canonical outputs without creating registry roots or running effectful validators.
It is admission/plan inspection, **not** proof native candidate validation passed.
Default fanout with zero compatible receivers may publish the offer and succeed
with an explicit zero-delivery report. A nonempty explicit target set cannot
degrade into that no-op.

## Deliver through existing CONFIG, once per receiver

Factor importable remote-binding/name/slot operations out of
`files/config-remote/runtime.ts`; keep that direct CLI and its link-only semantics.
Do not spawn a receiver's arbitrary installer command supplied by a registry
descriptor. The installed shared runtime executes a known CONFIG operation
against the captured owner spec/runner.

For one receiver, register **all selected records together** with existing
`withInputBatch`, using its disabled-state preservation and normal restoration.
Then invoke `runAssembly` once on the selected canonical recipe, preserving its
native `validate`, processor leaf and spec-level `transaction_validate`. Accept
the input batch only when this single CONFIG operation completes successfully.
A two-record Playwright offer must never produce two half-offer commits merely
because the current direct `put` CLI takes one record.

Guard inputs/registry before delivery and at the existing transaction-validation
boundary, after candidate creation and before publication. Preserve the existing
transaction hook: use a private wrapper/validation plan that runs the original
hook with its candidate-map environment, then checks captured registry/source/
inventory guards. Do not overwrite native validation or call assembly twice.
Expected own input changes and exact benign owner-reference publications must be
recognized, not rejected as external races. Do not assert old input-slot guards
after intentionally changing those same slots.

The runner alone validates/stages/commits outputs. On ordinary failure the input
batch restores previous links/disabled names; CONFIG retains/restores prior valid
outputs. No extra rename-based native publisher, config-graph engine or global
membership database is introduced.

Every selected receiver is admitted before the first mutation. Runtime failure
in receiver A is reported, receiver B is still attempted, and B's success is
retained. Results identify each receiver and its staged/failed state; aggregate
failure is nonzero. This follows current remote fanout rather than the current
keybinding batch's stop-on-first-execution-failure detail.

Registry offer publication is separate from native acceptance: it may remain
published after receiver delivery fails. A successful earlier receiver is not
rolled back because a later receiver failed. Cleanup failure after commit is an
uncertain outcome, not permission to blindly retry. Existing observation guards
are not locks, crash atomicity, concurrent-writer isolation or proof against a
change-and-change-back race. Arbitrary validator/tool external dependencies are
not made immutable by capturing a CONFIG spec.

## Source collision policy

Automatic delivery must not silently retarget a same-named existing link from
another producer. In this first slice, allow an absent slot or an existing link
to the same bound source; source bytes changing at that stable owner path is
normal refresh. A different source fails preflight with the receiver, filename
and both locators, without printing record values. A deliberate new producer
locator or replacement of an adopted capture uses the existing explicit receiver
`config-remote.mjs put INPUT SOURCE NAME`, which already allows retargeting and
retains disabled state. No new broad `--force` overwrite mode is needed.

This is deliberately conservative; no inferred historical ownership or payload
hash equality establishes a right to replace somebody else's source. After an
operator's explicit retarget, ordinary producer fanout becomes idempotent again.

# Four states to keep separate

| State | Owner and behavior |
|---|---|
| Offer/receiver availability | Registry descriptor plus layer/disable/mask controls. It does not remove already installed configuration. |
| Imported input participation | Receiver's active or `.disabled` registration slot. Existing choice survives producer reinstall. |
| Native client connection default | OpenCode injects `disabled:true`; mcp-cli and Amp do not. A disconnected visible record is not a disabled input. |
| Applied/loaded application state | Explicit file publication, then any client-native reload/connect. Not established by rendezvous or staging. |

## Initial-disabled and adopted-copy behavior, precisely

- Shared registry `planRegistration` puts a **new** `enabled:false` owner
  descriptor into a disabled slot, preserves an existing disabled spelling and
  refuses foreign references/regular operator files. Re-publication does not
  unmask. Filename state and payload `enabled:false` remain independent.
- Remote CONFIG `initial: disabled` affects **new input membership only**. Later
  remote puts preserve its active/disabled choice. Current OpenCode does not use
  that flag: its active membership is visible but assembled disconnected.
- [OpenCode adoption](/doc/opencode/config.md#adopt-handmade-settings) captures
  records as private regular `*.json.disabled` files. The maintained workflow
  imports them through links to the capture, so an explicit later remote put can
  retarget that link while retaining membership state. The capture source's
  `.disabled` basename does not determine the destination's state when an
  explicit active name is supplied. Current OpenCode's receiver injection keeps
  it disconnected regardless.
- Direct `config-remote` deliberately rejects regular destination files. It
  cannot silently refresh a copied input. Generic `syncInputs` refresh and
  `withInputBatch` **can** refresh explicitly declared source copies; seed
  preserves existing entries and refresh retains disabled placement. These are
  source-registration copies, distinct from editable native output copies and
  the one-time private adoption archive.
- The first advertised MCP slice keeps remote link semantics. An adopted regular
  destination blocks automatic delivery; the operator archives/replaces it
  deliberately. A future explicit receiver copy-registration option should reuse
  `withInputBatch`, document that these are refreshable registrations and test
  retention/rollback. It must not smuggle that behavior into the existing direct
  link-only CLI or turn native editable copies into refresh targets.

The source-copy machinery already exists; rejecting uncommissioned automatic
copy adoption is not a reason to implement another engine.

## Disable/mask integration is an interface dependency

A concurrent change owns shared registry enable/disable/mask/unmask operations,
CLI, tests and docs. This design neither edits those files nor assumes their
implementation is already present. MCP adds domain collection registrations to
the finished interface, not its own admin engine.

Expected integration: persistent operations use shared guarded admin planning;
ordinary offer install respects disabled/masked entries; invocation-only
`--force-enable` requires explicit targets for disabled receivers and never
removes a mask or changes imported-input/client activation choices. A disabled
provider may likewise require an explicit force invocation. Payload false may
remain a separate reason to be disabled after a filename operation; use the
admin's actual semantics and show them, rather than claiming an enable always
overrides every participation control.

Masking a receiver prevents future fanout but does **not** uninstall its existing
MCP entries. Disabling one server input remains explicit receiver CONFIG admin.
Removing records from a refreshed offer does not prune prior input links: the
existing glob membership remains until deliberately disabled/removed. No closed
producer-group replacement semantics are borrowed from keybindings here.

# Installation order and later collection

| Situation | Required behavior |
|---|---|
| Receiver first | Render owns descriptor/spec; passive registration makes it discoverable even before live client application. Producer install later stages its contribution. |
| Producer first | Publish provider; report zero deliveries if no compatible receiver exists. Later receiver registration does not retroactively run producers. Rerun offer install explicitly. |
| Standalone receiver install | Its normal CONFIG/native install owner remains authoritative; publish its reference after successful owned work when integrating ordinary install. Passive registration is independently callable without native installation. |
| Combined first install | Compiler packages scoped exact prospective receiver descriptor references in the owner-held MCP selection document. Admission can bind them before authored bodies; existing effective registry controls win. Reference publication recognizes only the admitted exact transition. |
| Later host collection | An explicit future `collect-offers --receiver ID` selects registered providers, uses the same contract matching and fixed per-receiver input batch, and retains no-prune semantics. Not implemented or required for the pilot. |

Proposed combined selection data reuses the existing precedent:

```json
{
  "version": 1,
  "receivers": ["opencode-main.server.user"],
  "prospectiveConsumers": {
    "user": [{"path": "/owned/combined/etc/configs/mcp/consumers/user/opencode-main.server.user.json"}]
  }
}
```

Prospective references are explicit owner-held data, not fabricated observed
registrations. They supplement absence, never bypass a mask/disable/invalid
override. If an already-effective declaration redirects an owned combined
receiver's operative binding, fail rather than bootstrap one host and deliver
to another under the same name. A late new receiver is ignored until the next
admission. `--target` narrows producer fanout only; it must not change a focused
host operation's meaning, repeating the [prior regression lesson](/design/registry-discovery/implementation3.gpt61s.md#consequential-real-regression-corrected).

Use the existing prepared-action admission mechanism if composing before bodies;
add an explicit MCP operation discriminator because `install-offer` is currently
keybinding-specific in `files/actions/operations.ts`. Do not route MCP through
that branch accidentally or create another scheduler. In the staged pilot,
CONFIG/MCP has no cache/loader/bootstrap lifecycle like Zim. Do not add one.

# Alternatives and why this shape

| Alternative | Benefit | Why not the first design |
|---|---|---|
| All self-registration directly in `~/.config/...` | Looks close to the operator's suggested path | Installer writes compete with operator policy; contradicts the established data/config split. Keep config as the higher policy surface. |
| One flat `configs/receivers.d` with arbitrary schema names | Fewer collection directories | Mixes unrelated domain decode/errors and encourages a schema-plugin registry. `configs/mcp/` is a small real grouping; generalize only after another domain exists. |
| Search every CONFIG spec and match `*.json` | No authored receiver map | Infers semantic compatibility from a filename and risks feeding wrapped/native fragments into portable placement. Explicit advertisement is the authorization/contract seam. |
| Hardcoded producer list of client paths | Very small first script | Repeats deployment identity in every producer, cannot discover multiple instances and loses layer/mask controls. Retain direct remote commands as escape hatches. |
| Separate JSON-to-client adapters per producer | Easy to generate immediately | Duplicates the already working receiver-side placement and credential policies. |
| Automatic stage, copy, service reload and connect | Immediate apparent end-to-end activation | Violates OpenCode's explicit adoption/apply boundary; invents a universal activation lifecycle. |
| Universal fuze/Zim/CONFIG offer executor | Broad future vocabulary | Premature extra engine. Reuse CONFIG binding and small registry primitives; let MCP interpret connection schemas and Zim retain its own lifecycle. |

The lean is toward a **thin discovery/admission addition**, with staged delivery
that a human can understand. It becomes less attractive if users require ordinary
producer install to modify running clients immediately; that changes the acceptance
and adoption question and should be decided explicitly, not hidden in a registry
implementation. If a second real CONFIG domain needs the same binding/selection
code, extract that demonstrated common part then.

# Build slices and meaningful acceptance

These are bounded implementation stages, not time estimates or authorization to
start. See the [first-slice handoff](./readiness0.gpt61sol.md) for the concrete start.

## 1. Importable remote admission and receiver/offer contracts

- Factor remote name/binding/slot admission without changing direct CLI behavior;
  use `withInputBatch` for one multi-record receiver callback.
- Implement the MCP record grammar, two domain decoders and capability matching.
- Package CONFIG_RECEIVERS after compiled definition identity/context resolution;
  derive offer records from gen_mcp material, behind explicit opt-in.
- Add passive registry endpoints and known CLI collection entries; no global
  registration writes at render, and no native apply from registration.

**Acceptance:** actual OpenCode-server and mcp-cli declarations produce owned
descriptors bound to `default`, their exact recipe/input and user context. One
named independent definition with reused local recipe/input names also binds
correctly despite a changed CONFIG_DEFAULT. Malformed IDs/selectors, wrong
definition/recipe/context, missing remote, incompatible placement and split
inventory fail before any effects. Registry disabled/mask layering uses shared
tests rather than a second implementation.

## 2. Guarded staged fanout: first usable pilot

- Add `mcp install-offer`, `--target`, `--record`, `--dry-run`, explicit policy pair
  and machine-readable per-receiver results.
- Capture the fixed batch and preserve input/registry/native validation guards.
- One receiver input batch and CONFIG commit for all selected records; attempt
  later admitted receivers after an individual runtime failure.
- Default automatic collision policy stays conservative. Existing explicit
  receiver remote put remains the deliberate retarget operation.

**Acceptance:** one real Context7 offer stages both actual receiver outputs in
disposable HOME/XDG trees. Auth refresh translates only OpenCode references,
requires no key in the test environment, leaves mcp-cli references intact and
rejects Amp explicitly. One Playwright offer proves two records delivered in one
callback and command/args/environment differences. Client files and processes
remain untouched until explicit existing publication commands run in that
disposable HOME. Broken native validation restores the failed receiver's inputs
and outputs while a second receiver succeeds and stays installed.

## 3. Generated ordinary/combined actions and first-install proof

- Join explicit producer opt-in to ordinary audience-bound installation, with
  admission before authored bodies and fixed typed transport.
- Integrate receiver owner/passive publication and exact prospective descriptors.
- Rebuild the existing single deployed artifact; no managed-machine package
  installation or sibling source checkout is needed.

**Acceptance:** standalone receiver-first, producer-first and combined empty
registry installs all produce the documented outcomes. Combined operation honors
higher controls, unrelated owner conflicts and exact benign publication guards.
Body changes to HOME/XDG/DIR/spec locators cannot redirect execution; late
receivers cannot join a captured batch. User and system fixtures use complete
isolated paired policies, never live defaults or sudo. Standalone host flags
retain their own meaning. Render alone never mutates a rendezvous root.

## 4. Optional follow-on, not part of first-build readiness

Only after the pilot is useful: explicit host-side provider collection,
receiver-declared refreshable source-copy registration, or an explicit apply
operation that uses the intended context's existing CONFIG transaction. These
are independently selectable; none implies pruning or live client restart.
If stage then apply is added, they are two separate CONFIG transactions. Failure
of the second keeps valid staged membership but leaves the prior client file;
do not advertise cross-context atomicity.

## Regression and failure matrix

Required tests, with real workers where the property concerns publication:

- Registry: data versus config ordering, root-major lower-mask/higher-override,
  local mask, invalid higher whole definition, incomplete roots, literal dotted
  IDs, foreign source reference and operator regular-file refusal.
- Participation: disabled receiver/provider, force only explicit disabled
  selection, masks unforceable, new remote initial-disabled and later enabled/
  disabled retention, OpenCode visible-disconnected distinct from omission.
- Ownership: receiver source changes after admission, producer source changes,
  source retarget requires direct action, copied adopted input blocks, private
  capture link retarget preserves choice, no record values in logs/plans.
- Transactions: all multi-record destinations preflighted; two-record failure
  restores the whole receiver input batch; recipe and transaction hooks retained;
  successful sibling receiver survives; post-commit cleanup uncertainty visible.
- Binding: wrong definition despite valid default exposure, same local names in
  independent definitions, selected output/input physical aliases, disabled-slot
  alias collisions, destination aliases any donor, changed parent symlinks.
- Fixed selection: late receiver ignored; selected mask/override change rejected;
  new undeclared glob member during execution rejected at precommit; no rereading
  mutable spec selectors after body effects.
- No reconciliation: removing an offer or masking a receiver leaves installed
  inputs/output unchanged; smaller offer does not prune; explicit input disable
  still works; output-copy refresh is distinct from source-copy refresh.
- Real schema: actual Context7 and Playwright producers; actual OpenCode server,
  mcp-cli and Amp recipes, including literal dotted Amp key and reference rejection.

Existing foundations to retain are [remote integration](/tests/integration/config_remote.test.py),
[independent definitions](/tests/integration/config_definitions.test.py),
[Context7 clients](/tests/integration/context7_consumers.test.py),
[Amp config](/tests/integration/amp_config.test.py), shared registry tests and
prepared action tests. Mocks are adequate for batch ordering only; they do not
prove native transaction rollback or real receiver placement.

# Connections and boundaries

- [Registry ownership clarification](/design/registry-discovery/ownership0.gpt6a.md)
  is the architectural precedent: playbooks own offers and receiver descriptions;
  registry publication is not native acceptance. This design extends it to
  independently named CONFIG inputs, without replacing its owner-reference model.
- [Independent definitions](/doc/config/definitions.md#remote-input-delivery)
  supplies the delivery mechanism but intentionally bounds current matching to
  one deployment. The new rendezvous selects exact bindings across deployments;
  it does not reinterpret filename matching as schema discovery.
- [Fuzing contract](/design/fuzings/contract1.gpt6a.md#choose-native-membership-plus-thin-adapters)
  argues for native membership and thin adapters. This design agrees on input
  materialization and separate source/output copies, while using an MCP-specific
  explicit offer contract rather than general enrolled-root filename recognition.
- [MCP guide](/doc/mcp/README.md) remains the source for current manual producer/
  receiver UX; after implementation it should explain advertised discovery without
  erasing direct per-receiver operations. [OpenCode adoption](/doc/opencode/config.md)
  remains the explicit publication gate, not a registry side effect.
- [Zim complete installation](/doc/config/consumer-toolkit.md#zim-complete-installation)
  has caches/loaders/import lifecycle that MCP configuration does not have. Shared
  discovery is reusable; Zim registration/activation semantics are not universal
  CONFIG requirements, and its partial registered-offer consumption is separate work.

The parent owns outside index links. This document adds no tickets, live state,
production code, dependencies or changes to the concurrent shared admin work.
