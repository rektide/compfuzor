---
type: ImplementationCheckpoint
title: Persistent registry layer administration
description: Domain-neutral enable, disable, mask and unmask with explicit target roots, owner preservation, projected before/after explanations and guarded delivery.
resource: /design/registry-discovery/administration0.gpt61s.md
tags: [registry, administration, ownership, layers, masks, participation]
status: draft
generated: { by: model:openai/gpt-6.1-sol#high, at: 2026-11-05 }
verified: { by: model:openai/gpt-6.1-sol#high, at: 2026-11-05 }
stale_after: 2026-12-05
sources:
  - resource: /design/registry-discovery/implementation3.gpt61s.md
    title: Accepted advertised-native predecessor and administration exclusion
  - resource: /design/registry-discovery/selection0.gpt6a.md
    title: Invocation-only force and distinct storage, metadata, mask and group controls
  - resource: /design/registry-discovery/ownership0.gpt6a.md
    title: Owner-held declarations and reusable runtime ownership
  - resource: /design/registry-discovery/rendezvous0.gpt6a.md
    title: Domain-neutral library, reference rendezvous and layered controls
  - resource: /runtime/registry/admin.ts
    title: Implemented layer edits, topology projection and observation guards
  - resource: /runtime/cli/registry.ts
    title: Public administration commands, dry-run, policy binding and completion
  - resource: /tests/registry-discovery/admin.test.ts
    title: Isolated library, source CLI and bundled-runtime proofs
  - resource: /tests/integration/registry_keybindings_generated.test.py
    title: Actual generated owner declarations using administration before native force, group and mask checks
  - resource: opencode://ses_e51ed6c64ffetgElhms96Ykre3
    title: Commissioned Sol high persistent administration implementation, verification and semantics checkpoint
---

# Commission and landing

The operator commissioned Sol high for **persistent registry administration (#2)**:
deliberate enable/disable/mask/unmask, writable-layer targeting, before/after
explanations. This implements that repository capability, not live registry changes
or deployment. Parent session: `ses_e523f8142ffesRnzEuwxjJAtPa`.

The implementation lives in the shared [registry library](/runtime/registry/README.md#persistent-administration),
not a keybinding-only controller. [The CLI](/runtime/cli/registry.ts) exposes the four
verbs, `--target-root`, `--dry-run`, structured plans and text explanations. The
committed deployment bundle includes it. No CONFIG/MCP receiver schema, consumer
provider-collection feature, group administration, automatic prune or owner relocation
was added.

# Deliberate semantics

The smallest complete surface uses existing registry representations rather than
inventing a parallel state database or changing domain schemas:

- **One declared layer per edit.** Default `policy.writeRoot`; explicit `targetRoot`
  must already occur in the bound low-to-high policy. No inferred target from the
  winner, privilege escalation, write probing or silent fallback. Default user/system
  locations remain unchanged. Custom keybinding policy pairs are honored and guarded.
- **Enable/disable are slot participation.** Rename a local valid reference or
  operator definition without editing bytes. In an empty layer, reference the valid
  descriptor selected at/below that layer using its exact physical path. Lower roots
  may be read-only and are never changed. This pins the owner locator: descriptor edits
  remain visible, but later lower registration retargets do not redirect the upper ref.
- **Metadata is not registry-owned.** Enabling `enabled:false` is blocked with an
  owner-edit / invocation-force explanation, not silently successful while disabled.
  No payload copies or schema-specific setters are introduced. This is intentionally
  not a persistent override of an owner's explicit participation declaration.
- **Masks retain definitions.** An empty layer can acquire a `/dev/null` mask even
  without a definition. Existing masks are idempotent. A co-located definition is
  blocked, not deleted, moved or overwritten; the operator chooses another configured
  control root. Unmask deletes just that layer's observed mask and reveals retained
  lower disabled/invalid/conflicting/missing state. Enable never implicitly unmasks.
- **Layer outcome differs from effective outcome.** Higher controls stay authoritative
  while a lower local edit is allowed and explained. No command imports a higher
  override into an empty lower layer. Mask at/below target blocks enable/disable;
  higher masks remain effective. Force stays invocation-only and cannot veto masks.
- **Ambiguity is not authorization.** Conflicting target slots block every operation.
  Invalid/conflicting selected definitions block enable/disable without fallback.
  Separate higher masks can cover lower ambiguity. Occupied destinations, including
  non-discoverable entries, are not deliberately replaced. Physically aliased roots
  are rejected rather than modeling the same directory as two writable layers.

The explicit block on metadata enables and co-located masks is the conservative
ownership boundary, not an undisclosed fallback. A future owner-editing interface or
independent participation override would need a separate product decision and durable
format; this implementation does not smuggle either into `enable`.

# Projection and delivery

The [Figments seam](/runtime/discovery/figments.ts) now re-resolves caller-projected
captured observations. [The reader](/runtime/registry/read.ts) shares domain projection
with administration. Plans retain the selected identity's full observed topology,
file bytes/parent guards, target slots, and physical parents for all roots. Prediction
uses the exact admitted descriptor when its new slot does not yet exist; no temporary
registry mutations or rescans manufacture an after-state.

Application binds the request back to its plan, verifies the captured state, edits
one local slot, then verifies the predicted post-state. Exact replay accepts only
that pre-state or intended post-state. Unrelated identities and optional-root creation
are tolerated; same-ID additions/retargets/alternate spelling, payload edits, failed
roots, root-parent redirection and policy-document changes are not blessed as fresh
admission. New symlinks use the shared delivery executor's exclusive creation, not
replacement delivery that could overwrite another owner. Existing local slots use
filesystem rename/unlink.

These remain best-effort observation guards. There is no lock, atomic filesystem
compare-and-swap, cross-command/native transaction or automatic rollback. Concurrent
mutation can race a rename/unlink; a post-edit mismatch is reported and left for
inspection, not reconciled or pruned. JSON plan guards are internal inspection detail,
not a new public durable transport schema. No native activation claim follows from
registry state.

# Verification

Initial coherent implementation: commit `068d0a77`, **16 new administration tests**
passed. The broader focused suite passed **19 files / 126 tests**, `pnpm check` and
`pnpm build` passed, and the refreshed committed bundle executed administration in
isolated CLI tests. The follow-up added explicit default-XDG/custom-pair CLI coverage,
retained paired policy selection through completion, and expanded text explanations
with exact local paths, storage and metadata facts.

Final verification:

| Check | Outcome |
| --- | --- |
| `pnpm exec vitest run tests/registry-discovery tests/action-audiences tests/config-keybindings/domain.test.ts tests/config-keybindings/registration.test.ts` | **19 files / 127 tests passed**, including **17 administration tests**. |
| `pnpm check` | Passed configured formatting, lint and tsgo. The guide's first formatting check failed, was corrected, then the full check passed. |
| `pnpm build` | Passed; committed `runtime/compfuzor-runtime.mjs` refreshed (~1.20 MB). Unchanged archive bundle was not included in owned changes. |
| `python3 tests/integration/registry_keybindings_generated.test.py` | Passed actual generated media-keys, Niri, Umbriel, named Niri receiver and Zim owner declarations using the committed bundle. Disable/enable/mask/unmask now use the public admin CLI instead of manual fixture renames/links. Existing native force, group-disable preservation, mask veto and rollback checks remain. |
| Rekon `check --okf` on the maintained guide and this checkpoint | Passed document links, structure and native session provenance. |

The new coverage proves exact relative-reference/extension retention, regular
operator-file renames, owner reinstall preservation, read-only lower ownership,
lower filename enable vs metadata refusal, absent masks, retained disables,
higher masks/overrides, no downward imports, target conflicts/invalid definitions,
undiscoverable destinations, lower invalid/conflict revelation, byte/topology/parent
guards, identity-local concurrency, missing-root creation, system/domain neutrality,
and source/multicall/bundled CLI dry-run/text/JSON/completion behavior. Every fixture
uses project scratch and explicit roots; CLI HOME and all XDG roots/search paths are
isolated. No test invokes a live user/system registry, sudo, service or deployment.
The generated proof additionally shows that registry enable itself leaves accepted
membership untouched and subsequent ordinary delivery retains the consumer-owned
disabled producer group; a mask installed by administration still vetoes force.

# Connections and remaining scope

- [Ownership clarification](/design/registry-discovery/ownership0.gpt6a.md): this
  extends registry participation controls while preserving deployment payload ownership.
- [Selection decision](/design/registry-discovery/selection0.gpt6a.md): persistent
  slot changes complement, not replace or broaden, invocation-only force-enable.
- [Advertised-native predecessor](/design/registry-discovery/implementation3.gpt61s.md#maintained-interface-and-scope):
  administration is now supplied; its other exclusions remain intact.
- [Consumer advertisement and membership](/doc/config/keybinding-consumers.md#owned-advertisement-not-accepted-membership):
  registry participation does not change consumer-owned groups or closed membership.
- [Registry guide](/runtime/registry/README.md#persistent-administration): maintained
  operator/library contract and isolated command example; this checkpoint preserves
  the choices and evidence instead of becoming a second maintained manual.

The parent owns integration into the discovery corpus index; this slice deliberately
does not edit `design/registry-discovery/README.md`. Concurrent CONFIG/MCP receiver
design is separate and does not acquire runtime behavior from this administration work.
