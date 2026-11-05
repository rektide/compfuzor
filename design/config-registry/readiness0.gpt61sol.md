---
type: ImplementationPlan
title: CONFIG MCP registry — first-build handoff
description: Concrete starting slice, source seams, decisions and stop conditions for implementing the commissioned receiver-registry design after authorization.
resource: /design/config-registry/readiness0.gpt61sol.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-05}
modified: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-05}
sources:
  - resource: opencode://ses_e51ed188affe2KmvDK6kMRoGaA
    title: calm-falcon — preserve build readiness, then correct accepted force semantics, topology-dependent staging and current publication aliases after review
  - resource: /design/registry-discovery/handoff0.gpt6a.md
    title: Accepted force-enable semantics for default collection and explicit subsets
  - resource: /files/config-run.sh
    title: Real runner probe confirms symlinks follow canonical replacement while copies and separate hardlinks retain old bytes
  - resource: /files/config/publication.ts
    title: Existing receiver-owned copy/link publication
  - resource: /library/filter_plugins/action_audiences.py
    title: Read-only compiler probe verifies publish.mjs aggregate and publish-config.mjs subgroup
  - resource: /mcp-cli.src.pb
    title: Current documented publish.mjs command and copy default, which does not establish existing topology
  - resource: /design/config-registry/receiver0.gpt61sol.md
    title: Full proposed contracts, policy, examples and acceptance
  - resource: /files/config-remote/runtime.ts
    title: Existing direct remote operation to factor without behavioral change
  - resource: /files/config/registration.ts
    title: Existing multi-record refresh/rollback primitive to reuse
  - resource: /tasks/compfuzor/sub_config.tasks
    title: Post-definition compilation seam for receiver packaging
  - resource: /tasks/compfuzor/gen_mcp.tasks
    title: Exact emitted MCP records, before any registry additions
  - resource: /runtime/registry/README.md
    title: Shared discovery and registration dependency; persistent admin is concurrent work
---

# Ready to build, not yet commissioned to implement

The [design](./receiver0.gpt61sol.md) recommends paired
`configs/mcp/providers.d` and `configs/mcp/consumers.d` collections. XDG data holds
installer-created owner references; XDG config holds operator overrides/masks.
The first build updates two real clients' canonical configs through their existing
independent CONFIG transactions, without an additional client publication call.
Staged isolation is demonstrated only with absent/independent-copy destinations;
an existing client symlink to canonical follows the update. Receiver-owned
publication semantics remain authoritative; no universal approval gate is added.

This revision follows preserved predecessor `8ed049c4`. It restores the accepted
force-enable semantics and corrects publication/alias claims, without production
code or live deployment changes. The [design's publication account](./receiver0.gpt61sol.md#publication-representation-what-canonical-only-actually-means)
records the actual runner/compiler probes and the copy/link/hardlink distinctions.

## Human/parent choices

The recommendation is ready as written if these defaults are acceptable:

1. **Canonical-update pilot**, proved as staged delivery under explicit absent/
   independent-copy conditions; linked clients may already observe changes.
   Preserve receiver-owned publication operations, not a universal manual apply.
2. **Opt-in advertisements and producer delivery**, no automatic discovery of
   arbitrary CONFIG globs and no retroactive host collection on receiver install.
3. **Conservative automatic collisions**: existing same-source links refresh;
   foreign/adopted sources require explicit direct receiver `put`; regular adopted
   copies are not silently converted.
4. **Domain-grouped collections**, preserving the proposed `configs/mcp/` home
   while using existing `.d` conventions and the data/config policy distinction.

These are proposed decisions, not implied human acceptance. Shared registry
enable/disable/mask/unmask work is an interface dependency owned by another Sol;
coordinate its finished CLI/domain registration seam rather than editing it now.
The accepted `--force-enable` semantic is not a new choice: it works for default
collection and explicit subsets, leaves saved state intact and never bypasses
masks, audience checks or schema/native validation.

## First coherent implementation slice

**Goal:** passive receiver/offer publication plus direct guarded staged fanout
from Context7 into actual OpenCode-server and mcp-cli CONFIGs in isolated roots.
Complete the design's slices 1–2 before integrating ordinary composed install.

### Source seams

| Area | Concrete change |
|---|---|
| `files/config-remote/runtime.ts` | Extract importable target/name/slot admission and delivery primitives. Preserve direct CLI flags, symlink-only behavior, errors and rollback. Do not start a second remote manager. |
| `files/config/registration.ts` | Reuse `withInputBatch` for all records of one receiver, with one assembly callback. Existing copy support must remain intact even though the pilot is link-only. |
| `runtime/configs/mcp/contract.ts` | Strict portable JSON grammar and pure feature/reference matching. Keep native projection in receiver CONFIG specs. |
| `runtime/configs/mcp/registry.ts` | Two small `Domain<T>` declarations, binding decode/validation and physical-owner selector resolution. |
| `runtime/configs/mcp/invocation.ts` | Capture fixed selection/guards, preflight all receivers, perform one batch+CONFIG callback per receiver and retain sibling success. |
| New controller receiver compiler | Consume compiled independent definition map after `config_definitions_compile`; emit exact owned descriptors and passive endpoints. Validate selected definition/recipe/input/context, not CONFIG_DEFAULT. |
| `tasks/compfuzor/gen_mcp.tasks` and narrow offer compiler | Package exact generated shorthand/named record list behind MCP_REGISTRY opt-in, never glob residue. |
| Existing runtime/registry CLI integration | Add two known MCP collections to the finished shared admin/inspection interface; make policy-pair binding reusable rather than importing a keybinding-named policy module indefinitely. |
| Existing multicall dispatcher/build | Add the MCP command and bundle its source into the same installed artifact. No extra worker installation or client checkout imports. |

Suggested new tests: `tests/config-registry/contract.test.ts`,
`tests/config-registry/admission.test.ts`, controller compiler tests, and
`tests/integration/config_registry_mcp.test.py`. Fit actual repository test
conventions; these names are suggestions, not new test frameworks.

### Exact first proof

1. Render actual Context7, OpenCode and mcp-cli into disposable deployment roots;
   supply isolated HOME, all XDG search/home roots, and a complete explicit
   provider/consumer policy pair. Bypass package/repository/service/bin effects.
2. Passively register the two owned receiver descriptors. Assert only symlinks
   appeared in the chosen data collections; no config-overlay or client file
   changed. Re-registration retains a disabled slot and refuses a foreign owner.
3. Dry-run one offer. Assert stable IDs, exact `default` definitions, server versus
   mcp-cli recipes, selected input paths and two receivers; no writes or validators.
4. Establish absent destinations or inspect independent copied files explicitly;
   a declared `install: copy` alone is insufficient. Execute. Assert two canonical
   inputs reference the same Context7 payload;
   actual outputs have `mcp.servers.context7` versus `mcpServers.context7`, with
   OpenCode `disabled:true` and mcp-cli active membership. Under those explicit
   topology conditions, client files stay absent or byte-identical to their
   initial fixtures. In a separate historical-symlink fixture, assert the client
   path sees updated canonical bytes without a publication call; a separate
   hardlink retains old bytes under the real rename-based runner. Do not add
   automatic conversion/fencing merely to force every case into staged isolation.
5. Render authenticated Context7 using references only. Rerun; verify OpenCode
   `{env:CONTEXT7_API_KEY}` and mcp-cli `${CONTEXT7_API_KEY}`, without any key read
   from the environment. Assert explicit Amp selection rejects reference mismatch.
6. Force a real receiver validator failure after registration is staged. Assert
   that receiver's old links/disabled state and old native output are restored,
   the other receiver still completes, and aggregate failure identifies both.
7. Deliver real Playwright main+named records as one receiver batch and prove no
   partial first-record output on second-record failure. Check argv splitting and
   `environment` to `env` adaptation in actual client recipes.
8. Check existing receiver publication in the disposable HOME separately:
   OpenCode `bin/apply-config.mjs --strategy copy server`, mcp-cli
   `bin/publish.mjs --strategy copy`. Assert copy publication detaches an existing
   client symlink. The verified mcp-cli aggregate delegates to a generated CONFIG
   subgroup whose `publish-config.mjs` alias also exists; use the documented
   aggregate in examples. Do not claim reload, authentication or network-service
   health from file equality, or invent a registry-wide approval requirement.
9. Exercise `--force-enable` with default collection and explicit subsets; disabled
   registrations participate without saved-state edits, while masks/audience/
   schema/native validation remain enforced and input/client disables are retained.

### Before checkpointing

Retain direct `config_remote.test.py`, definition/context/processor tests and
the existing cross-client Context7/Amp integration behavior. Run focused new
Vitest/compiler/integration checks, `pnpm check`, then `pnpm build` and the bundled
entry tests. Follow repository stage commits with explicit owned paths; no live
install or push is part of this proof.

## Next checkpoint, before generated install cutover

Review the fixed batch representation and guard integration first: no new
registry scan after authored effects, no overwritten transaction hook, no second
publisher after a completed CONFIG call, and no records widened through a mutable
glob. Then integrate typed MCP prepared operations, exact prospective receiver
references and ordinary audience install in the design's slice 3. The existing
`install-offer` prepared-action branch currently assumes keybindings; it needs an
explicit domain discriminator, not an accidental reuse of that assumption.

Stop for a shape decision if implementation requires a universal schema plugin
framework, persistent CONFIG membership database, automatic cleanup or hidden
client activation. None is required for the described first proof. Existing linked
output visibility is not a new activation hook: report/test it rather than adding
fencing machinery. At ordinary-install integration, explicitly decide whether
producer delivery invokes the receiver owner's existing publication operation;
do not impose manual review/apply as the universal alternative.
