---
type: DesignInquiry
title: Shared registries, domain receivers, and layered participation
description: Revised architecture separating discovery, registry resolution, catalog projection, receiver roles and operation selection, with disabled declarations alongside masks.
resource: /design/registry-discovery/direction0.gpt6a.md
tags: [registry, catalog, receivers, disabled, masks, configuration, discovery, cli]
status: draft
generated: { by: model:gpt6a, at: 2026-10-06 }
verified: { by: unverified }
stale_after: 2026-11-06
sources:
  - resource: /design/registry-discovery/init0.gpt6a.md
    title: Broadened operator direction
  - resource: /design/registry-discovery/evidence0.gpt6a.md
    title: Existing code, local library investigation and executable probes
  - resource: /design/runtime-sourcing/receiver-plan0.gpt6a.md
    title: Predecessor implementation plan
  - resource: /design/compfuzor-runtime/effect-draft2.gpt6a.md
    title: Native contributions and per-collector discovery semantics
---

# What changes in the plan

The [earlier plan](/design/runtime-sourcing/receiver-plan0.gpt6a.md) put catalog
mechanics inside `files/config/keybindings/receivers/` and made mask/unmask the
participation control. The operator's correction exposes a larger seam:

1. **Disabled declarations are normal retained configuration.** Masks add a
   separate veto. CONFIG and Zim already provide substantial disabled-state prior art.
2. **Receiver is a domain role used beyond keybindings.** Zim hosts accept channel
   contributions; CONFIG input targets accept imported configuration material.
3. **Several collections exist, with different membership and execution rules.**
   Shared lookup does not imply the same default selection, payload or publisher.
4. **Layered configuration should be a real extension point.** Figments and
   standalone Firmaments both have useful, verified composition capabilities.

Recommendation: put reusable discovery/state/registry machinery outside
keybindings, prove it against CONFIG/Zim as well, and let catalogs inspect those
registries while domain operations retain their own admission and lifecycle.

# 1. Vocabulary based on roles, not inheritance

These are proposed terms for this work, not a claim the whole repository already
uses them consistently.

| Term | Meaning | Concrete example |
|---|---|---|
| **Source** | An origin from which declarations or values are observed | One drop-in root, a manifest, an explicit host link, a config provider |
| **Registration** | A named declaration making something available in a collection | A Niri profile advertisement, a contributed Zim fragment |
| **Registry** | Named declaration lookup with an explicit identity, source and admission contract | Keybinding receivers; Zim hosts; one context's CONFIG input collection |
| **Catalog** | An inspectable index/projection of resources and their relationships | Existing deployment catalog; a registry listing with source/state explanations |
| **Receiver** | An entity playing the role of accepting a declared class of contribution into an owned context | A Niri profile/context accepting keybinding producers; a Zim host accepting channel fragments |
| **Target** | The selected object of a particular operation | The receiver targeted by install; the stored settings source targeted by an edit |
| **Adapter** | Implementation that interprets a domain contract | Niri native config renderer; CONFIG fragment import; Zim host activation |

A receiver can be an **entry in** a registry. A target is how an operation refers
to what it selected. Neither needs to implement a generic catalog interface.
Registry implementations vary by their source/admission contract, not by making
every resource inherit from a collection class.

For code, stop using one ambiguous `Target` name for both receiver identity and
`niri | umbriel`. Prefer `ReceiverId` and `AdapterId`/`NativeFormat` where those
meanings differ. A Firmaments `SettingsTarget` identifies writable storage and is
not interchangeable with a Compfuzor receiver selection.

The existing runtime catalog also has an explicitly opted-in execution-authority
role. Preserve its closed workload/flow contract. A unified inspection command
can expose registry projections without making discovery automatically authorize
flow execution.

# 2. Shared machinery and domain-owned behavior

```mermaid
flowchart TD
    SourcePolicy[Explicit source and search-root policy] --> Discovery[Ordered entry observations]
    Discovery --> Registry[Registry resolution: identity, layers, state, provenance]
    ConfigSources[Configuration contributions] --> Layering[Layered settings snapshot]
    Layering --> Registry
    Registry --> Catalog[Catalog and explain projections]
    Registry --> Selection[Domain operation selects entries]
    Selection --> Admission[Bind and validate complete operation]
    Admission --> ConfigCommit[CONFIG candidate publication]
    Admission --> ZimLifecycle[Zim assembly and activation]
    Admission --> OtherLifecycle[Other domain-owned operations]
```

## Discovery: what was observed, including inert entries

One filesystem module should understand entry topology and configured filename
conventions. It enumerates enabled names, disabled alternatives and masks as
observations; it does not erase disabled entries by globbing only active names.

It retains logical identity, physical path, source root, layer position, storage
representation, and observed-state information. The domain supplies its naming
contract: CONFIG keeps literal fragment filenames, keybindings may use JSON IDs,
and phase prefixes are not stripped universally.

Ordinary symlinks are first-class observations. `/dev/null` masks are recognized
before a regular-file reader follows them. Missing optional roots differ from
unreadable roots. Root precedence, filename ordering and execution order are
separate facts.

## Registry: resolve names and explain state

A registry is parameterized by its source/admission rules and domain schema. Its
view retains both effective entries and the explanations for suppressed, disabled,
masked or invalid entries. Closed manifest membership and open directory membership
are distinct source adapters. A singleton host link is another source adapter.

Common behavior earns its keep across domains:

- stable identity and duplicate/conflicting-slot detection;
- ordered source resolution and provenance;
- retained disabled state and mask vetoes;
- inspectable lookup failures and explicit missing identity;
- observed selection guards;
- optional, explicitly addressed administrative writes.

Payload composition is not automatically deep merge. A registry can choose
whole-definition precedence, while a layered settings source contributes
field-level overrides. If a domain opts into merged definitions, it validates the
result and constrains identity/adapter fields. A generic merge must not accidentally
combine one host's adapter with another host's profile or membership directory.

## Domain selection: available does not mean run everything

| Domain | Selection policy |
|---|---|
| Keybinding producer installation | All enabled, unmasked compatible receivers by default; explicit subset supported |
| Zim producer import | One selected host/context, using explicit choice or its declared/default locator |
| CONFIG assembly | Selected declared recipes, with their declared input-discovery rules |
| Deployment flow | The catalog's closed declared invocation set and allowed site changes |
| Mise cache actions | Explicit area/action selection and cache-specific availability rules |

This is the most important limit on reuse: **default-all is keybinding policy,
not the definition of a registry**. Moving discovery into a common module must not
cause Zim imports or cache operations to run against every object found.

Domain operations bind their selected observations before authored effects. Later
collections can discover later data, following the
[native runtime direction](/design/compfuzor-runtime/effect-draft2.gpt6a.md#3-default-discovery-and-loader-activities).
An admitted operation does not silently acquire new members halfway through work.

# 3. Disabled state and masks

There are at least three independent questions:

1. **Definition:** does a registration exist, and where is its configuration?
2. **Participation:** is it enabled for ordinary automatic selection?
3. **Veto:** does a mask block activation of this identity?

Availability and schema validity are further observations, not synonyms for any
of these states. An installed compositor binary is not evidence of registration.

Recommended model:

- A declaration may carry `enabled: false` as its own participation setting.
- `<name>.disabled` is a storage representation for disabled participation. Keep
  the payload available for inspection and re-enabling.
- The source's initial disabled state and the consumer/operator's later choice
  remain distinguishable. Reinstall respects the local choice, matching existing
  CONFIG `putInput()` behavior.
- A mask is a separate higher-priority negative declaration for the identity.
  It can exist before the registration. Unmask reveals the retained state,
  including an underlying disabled declaration.
- A higher-priority disabled entry must not disappear and expose a lower enabled
  copy. Active and disabled slots for one identity in the same layer are a
  conflict, matching current CONFIG/Zim admission.
- Ordinary enable does not remove a mask. Inspect shows where each state came from.

| Effective state | Automatic collection | Inspect / edit |
|---|---|---|
| Enabled, unmasked, compatible | Eligible | Available with provenance |
| Disabled, unmasked | Inert | Available; enable can change participation |
| Masked | Blocked | Mask provenance plus retained definition/state where available |
| Missing | Absent | Explicit missing-identity result |
| Invalid effective entry | Diagnosed | Failure stays visible, not converted to absence |

**One user decision remains:** does explicitly naming a disabled receiver request
a one-shot activation, or must it first be enabled? My recommendation is that it
remains inert until enabled; a future deliberate one-shot mode could express a
different intent. Masks veto either path. This is a proposal, not an inferred
authorization to settle that behavior silently.

Commands that change registry participation also need their own namespace:
`registry disable ...` must not overload keybindings' existing producer-group
`disable --group ...`. Disabling a receiver and disabling one contribution inside
that receiver are distinct operations.

# 4. How far collections should recurse

Useful nesting already exists:

```text
receiver registry
  → selected Zim host/context
    → declared zimrc/zimenv input collections
      → fragment registrations

receiver registry
  → selected keybinding profile/context
    → producer registrations
      → exact manifest resource identities
```

Represent these as **explicit references to another named collection**, opened by
the domain operation that needs it. A selected receiver may advertise its producer
rendezvous. The generic registry does not recurse into every directory-valued field.

This preserves a useful composition path without requiring a meta-registry that
discovers its own discovery rules. Initial source roots and registry definitions
are explicitly supplied. If a later collection introduces additional sources,
that is another named observation step with cycle/duplicate handling and recorded
provenance. Discovery membership is not inferred from arbitrary directory depth.

Firmaments can eventually expose registry snapshots as live items. Its keyed
families still need an explicit source of membership, and side-effectful installs
must remain commands rather than restartable configuration derivations.

# 5. XDG expansion and layered configuration

Separate three operations currently easy to conflate:

1. **Choose ordered roots:** invocation environment, XDG config/data search lists,
   selected audience, explicit project/deployment roots and write targets.
2. **Expand declared file patterns beneath those roots:** preserve root precedence,
   apply deterministic ordering within each root, retain disabled/masked identities.
3. **Compose admitted values:** use a declared merge strategy and retain provenance.

Existing scalar [`PathSelector`](/files/config/context.ts) bindings must remain
scalar. A wildcard search is a new plural discovery selector, not an accidental
extension that makes a previously singular output path resolve to many files.

Use invocation-supplied environment snapshots rather than import-time HOME/XDG
capture. Tests need unset/empty/relative XDG values, duplicate roots, config and
data lists, explicit system scope, symlink topology and stable ordering. The
earlier hardcoded two/three-directory receiver layout should be derived from this
shared root policy and reviewed with these cases, not installed as the universal
catalog layout.

The [library probes](/design/registry-discovery/evidence0.gpt6a.md#2-layering-and-xdg-project-evidence)
support these choices:

- **Firmaments standalone config** is the promising future-facing composition
  adapter: capture → compose → explain/decode, without a live board requirement.
  Resolve the private-workspace packaging and Effect-version integration before
  making it a production dependency.
- **Figments** is useful implemented prior art and a comparison adapter for
  layered settings. Its current scanner needs Compfuzor's entry classification in
  front of it, and its source entry needs a Node strip-compatible adjustment for
  a plain Node 26 development workflow.
- **gunshi-dirs-xdg** informs directory vocabulary and ordered roots independently
  of Gunshi. Its ambient defaults/existence filtering are not the final discovery
  interface.
- **xdgox** contributes the typed-facet/subcollection idea; its current empty
  implementation is not an available provider to integrate.

Choose a deliberately small **configuration-source adapter**, not an emulation of
Firmaments' whole board. Registry views consume an admitted settings snapshot;
the application chooses when to recapture. A future live board can supply newer
snapshots at later collection points without redirecting already-admitted work.

# 6. Revised code plan

## First checkpoint: shared observations and two real domains

Proposed domain-grouped homes:

```text
files/discovery/
  xdg.ts                    # explicit ordered roots from an invocation environment
  entries.ts                # files, links, disabled slots, masks and observations
files/registry/
  model.ts                  # registration identity, state and provenance
  resolve.ts                # source precedence and inspectable registry views
files/cli/
  routes.ts                 # Bombshell Router definitions
  completion.ts             # tab projection plus registry-backed suggestions
files/config/keybindings/receivers/
  registry.ts               # keybinding advertisement schema/source adapter
  invocation.ts             # domain selection and native admission
files/zim/
  registry.ts               # existing host-link and channel-roster adapters
```

Extract the shared logical-name/disabled-pair observation from
[`config/input-state.ts`](/files/config/input-state.ts) and
[`config/inputs.ts`](/files/config/inputs.ts), using
[`links/delivery.ts`](/files/links/delivery.ts) for topology. Have CONFIG/Zim's
actual fragment inventories and a keybinding advertisement registry exercise the
same observation interface. Retain each caller's pattern, membership and mutation
contract.

Build read-only `registry list` / `registry explain` through Router and tab, showing
enabled, disabled, masked, invalid and shadowed entries. This checkpoint makes the
shared model inspectable before native installer behavior changes.

## Second checkpoint: participation writes and domain selection

Add explicitly addressed enable/disable and mask/unmask operations. A write names
its writable source/slot; it never edits the merged catalog result or silently
renames a lower read-only vendor source. Check current CONFIG and remote-input
rollback contracts before extracting mutation helpers.

Implement keybindings' default-all-active selection and Zim's one-host selection
over those registry views. Use the legacy host-link source as an adapter during
Zim migration; add named host advertisements when their generated installation
and discovery path are connected. The `.disabled` and explicit-target decision
above must be settled before finalizing execution admission.

## Third checkpoint: generated host/producer integration

Reuse the earlier plan's real seams:

- [`keybindings_compile.py`](/library/filter_plugins/keybindings_compile.py),
  [`gen_keybindings.tasks`](/tasks/compfuzor/gen_keybindings.tasks), and
  [`vars/common.yaml`](/vars/common.yaml): generated advertisements plus one generic
  producer installer, with all-enabled selection supplied by the domain policy.
- [`files/actions/model.ts`](/files/actions/model.ts),
  [`operations.ts`](/files/actions/operations.ts) and
  [`session.ts`](/files/actions/session.ts): admit and freeze receiver batches
  before authored effects.
- [`membership.ts`](/files/config/keybindings/membership.ts),
  [`consumer.ts`](/files/config/keybindings/consumer.ts) and
  [`closure.ts`](/files/config/keybindings/closure.ts): preserve candidate
  membership/native publication and selected-observation guards.
- [`gen_zim.tasks`](/tasks/compfuzor/gen_zim.tasks),
  [`zim_context_compile.py`](/library/filter_plugins/zim_context_compile.py) and
  [`files/zim/runtime.ts`](/files/zim/runtime.ts): host advertisement/discovery and
  fragment import use the shared registry observations while Zim retains channel
  assembly, cache builds and activation.
- [`runtime_catalog.py`](/library/filter_plugins/runtime_catalog.py) and
  [`files/catalog/runtime.ts`](/files/catalog/runtime.ts): project registry resource
  references and inspection views, preserving closed flow authority.

Mise's cache inventory is a useful additional catalog projection after the first
two adapters establish reuse. Its area-specific execution and explicit selection
remain owned by the cache tooling.

## CLI integration choice

Use **`@bomb.sh/router`** for typed route intents and **`@bomb.sh/tab`** for completion.
The [published-package probe](/design/registry-discovery/evidence0.gpt6a.md#4-router-and-tab-are-viable-with-a-version-specific-interface)
has already exercised them with Compfuzor's Effect schemas. `files/cli/routes.ts`
owns routing; a small completion projection traverses static Router definitions
and attaches domain-specific candidate providers. Completion observes a registry
snapshot and proposes names; execution still performs full admission.

Use the verified published interface or deliberately select a newer release when
available. In particular, npm 0.7.1 checkpoint/resume differs from main's README.
Read-only setup/discovery is safe for help and completion; command effects begin
only after an execute intent and domain admission. Interactive prompting can be
added as a separate driver if a concrete operation needs it.

# Cross-references and remaining decisions

- [Evidence](/design/registry-discovery/evidence0.gpt6a.md) — primary code paths,
  exact inspected revisions and executed probes supporting this proposal.
- [Earlier receiver plan](/design/runtime-sourcing/receiver-plan0.gpt6a.md) —
  retains valuable batch-admission and CONFIG publication detail. This inquiry
  revises shared-module ownership, participation state and discovery policy.
- [Runtime sourcing direction](/design/runtime-sourcing/direction0-syn.gpt61sol.md)
  — source-provider resolution, deployment identity and workload catalogs remain
  distinct; source fallback is not the same as registry overlay precedence.
- [Native contribution direction](/design/compfuzor-runtime/effect-draft2.gpt6a.md)
  — typed native bindings and per-collector snapshots guide future integration;
  shared registry machinery must support native values as well as inert documents.
- [Consumer toolkit](/doc/config/consumer-toolkit.md) — current disabled-slot,
  receiver-context and domain-specific lifecycle contracts to preserve.

Review questions, in priority order:

1. Does explicitly naming a disabled receiver activate it once, or require enable?
2. Is `registry` the desired name for admitted declaration lookup, with `catalog`
   as the inspection/index vocabulary that can encompass several registries?
3. Which composition dependency should the first production slice use after the
   two adapters work: standalone Firmaments after version alignment, or the small
   existing mechanisms while Firmaments remains an exercised integration seam?

These decisions refine one coherent shared mechanism. They do not require deciding
the eventual depth of every nested collection or importing a live dependency
graph into today's command execution.
