---
type: ImplementationCheckpoint
title: Both sides of the tmux CONFIG file contract
description: Narrowed declaration-only implementation with real manager input advertisements, independent persistence file offers and passive shared-registry publication.
resource: /design/config-registry/tmux-declarations0.gpt61sol.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#xhigh', at: 2026-11-06}
sources:
  - resource: opencode://ses_e50b545f2ffeyg1TXcCL6XtVnO
    title: proud-island — implement and verify the narrowed both-sides declaration slice commissioned through the parent session
  - resource: opencode://ses_e523f8142ffesRnzEuwxjJAtPa
    title: Parent commission and operator correction toward authoring and generation, not a tmux executor
  - resource: /design/config-registry/adopters0.gpt61t.md
    title: Concrete tmux producers, manager bindings and independent-definition evidence
  - resource: /design/config-registry/implementation0.gpt61sol.md
    title: Existing MCP compiler and registry reuse boundary
  - resource: /doc/config/file-contracts.md
    title: Maintained declarations, generated locations and passive-publication boundary
  - resource: /tests/filter_plugins/config_files.test.py
    title: Exact ownership, destination derivation, independent bindings and rejection tests
  - resource: /tests/integration/config_registry_files.test.py
    title: Real isolated manager and producer generation and passive publication
---

# Outcome and scope

The narrowed ask was to get **both sides to declare their files via CONFIG
generation**. Both TPM-compatible managers now advertise their existing receiving
input, and independent Resurrect/Continuum deployments offer their original files.
No ticket was created or reopened. Starting Beads export changes are unrelated and
remain outside owned commits. No live deployment or registry was touched.

Code checkpoint: `76e551ef` — exact CONFIG file offers and tmux receiver bindings,
passive shared-registry collections, rebuilt runtime and regression fixtures.
`b5d868cb` separately tightens passive descriptor audience validation to literal
`user`/`system` values, with a malformed-array regression and rebuilt bundle.

The maintained [authoring guide](/doc/config/file-contracts.md) contains examples.
Actual declarations are in [`vars/tmux-plugins.yaml`](/vars/tmux-plugins.yaml),
[`tmux-resurrect.etc.pb`](/tmux-resurrect.etc.pb) and
[`tmux-continuum.etc.pb`](/tmux-continuum.etc.pb). Both managers import the shared
receiver declaration. Each uses its own deployment `NAME` as part of its ID.

## Implemented seam and reuse boundary

- `sub_config.tasks` compiles CONFIG definitions, then exact receivers and
  `CONFIG_OFFERS`; existing `gen_config.tasks` alone merges their contributions.
  Offers work without defining a dummy CONFIG recipe or input. Unused offers do
  not cause unrelated `ETC_FILES` content to be eagerly templated.
- `receiver_binding()` factors common exact definition/recipe/remote input/context
  binding out of MCP's compiler. Another CONFIG_DEFAULT cannot redirect it. File
  descriptions retain native inventories through the owned spec; they do not
  inherit MCP's canonical-only inventory admission restriction.
- MCP's object placement, JSON deep merge, env-reference capabilities, fuzings
  restriction and existing descriptor shape remain in MCP-specific validation.
  Its runtime admission/execution implementation is unchanged.
- `CONFIG_OFFERS` references existing `ETC_FILES` identities or exact compiled
  definition/recipe outputs. `compile_family_entries()` is extracted from the
  filesystem compiler so source destinations follow the actual writer's
  precedence. There is no duplicate absolute path list, arbitrary source-path
  declaration or deployed-directory scan. Filename and list order stay literal.
- Minimal passive file provider/consumer domains make descriptors actually usable
  with shared registry register/status/list/explain/administration. They validate
  ownership and binding **shape**, not tmux syntax or executable compatibility.
  Contracts are explicitly authored names, not inferred from `.conf` or copied
  MCP transport/reference fields.
- Existing bundled runtime packaging, passive shell endpoints, paired policy
  compilation, reference publication and layer administration are reused. New CLI
  collections are `config-file-providers` and `config-file-consumers`; no new
  executor, alias family, native transaction or installation operation was added.
  Rendering never writes actual XDG rendezvous state.

# Verification

- New file compiler tests pass: both actual producers; exact remote binding;
  independent definition/default; emitted ETC identity and real `dest` precedence;
  compiled output references; literal order; invalid/ambiguous/missing references;
  no directory/line/glob offers; pure contribution packaging.
- Existing MCP compiler tests pass. Real OpenCode/mcp-cli/Amp declarations and
  independent binding, split-inventory and shorthand/named offer checks remain.
- Filesystem artifact and runtime-bundle compiler tests pass after the shared
  destination helper extraction.
- **5 Vitest files / 68 tests pass**, covering the new passive file domains,
  existing MCP admission/native execution, registry reference registration and
  administration. An initial concurrent run timed out one existing MCP test at
  its 5-second default; the unchanged suite passes with `--testTimeout 20000`.
- The new isolated real-declaration integration passes against the deployed
  bundle: both manager advertisements and both exact offered files, another
  CONFIG default, no render/status publication, explicit reference-only
  registration and paired policy, no aggregate/native root creation.
- Existing tmux integration passes: reverse-arrival `80`/`99` assembly order,
  direct delivery, disabled retention, unrelated-definition isolation and existing
  owner operations. Its stale 15-minute aggregate assertion and maintained guide
  were corrected to the producer's already-authored **120**; settings were not
  changed to satisfy the test. Its independently simulated 15-minute live-status
  fixture remains intentional.
- Existing isolated MCP deployed integration passes across real Context7 /
  Playwright records and OpenCode/mcp-cli/Amp clients after compiler factoring.
- Syntax checks pass for both managers and both producers.

- `pnpm check` and `pnpm build` pass; typechecking, formatting and lint include the
  new file domains/tests. The checked-in single runtime bundle was rebuilt because
  passive CLI collections were added. New descriptors need no sibling checkout or
  node_modules on the receiving machine.
- `rkt check --okf` passes on the six owned knowledge documents, including both
  maintained indexes, the tmux guide, registry guide, authoring guide and checkpoint.

These are isolated configuration/descriptor proofs, not live deployment, network
health or full native application-schema proofs.

# What is now possible; what is not

Both ends can be authored and generated without knowing a manager deployment
path. Their exact owner-held descriptors can be deliberately published and
inspected together through existing registry tools. Registration state remains
distinct from native input membership and loaded tmux state.

The existing `install-tmux.sh HOST_DEPLOYMENT_DIR` still calls the same CONFIG
remote put with the same payload name/content. Nothing automatically consults
these descriptions to deliver files. No generic file `install-offer`, compatible
dispatch, multi-manager fanout, receiver-driven collection, activation, plugin
download, host collection, automatic prune or live deployment was commissioned
or built. Future operative work must choose one manager deliberately, validate
the fresh exact binding/inventories and handle trusted tmux code/dependencies;
matching contract strings alone do not do that. Existing published canonical
symlinks still observe bytes changed by the existing explicit delivery path.

The parent owns integration into `/design/registry-discovery/README.md`; that file
is intentionally untouched here.
