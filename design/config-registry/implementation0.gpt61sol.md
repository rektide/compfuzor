---
type: ImplementationCheckpoint
title: CONFIG MCP registry first usable build
description: Exact opt-in packaging, passive publication and guarded multi-record fanout through native CONFIG transactions, with real cross-client deployed proof.
resource: /design/config-registry/implementation0.gpt61sol.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-06}
sources:
  - resource: opencode://ses_e51cfb7f9ffei4Dc8FpjNBo9Gn
    title: sunny-river — implement reviewed slices 1–2 and verify the single-runtime pilot without live deployment
  - resource: /design/config-registry/receiver0.gpt61sol.md
    title: Corrected reviewed receiver contract and publication/force semantics
  - resource: /design/config-registry/readiness0.gpt61sol.md
    title: Commissioned first-build scope and exact proof
  - resource: /runtime/registry/README.md
    title: Landed administration reused by MCP
  - resource: /tests/config-registry/mcp.test.ts
    title: Fixed admission, transaction, participation, collision and visibility tests
  - resource: /tests/filter_plugins/config_registry.test.py
    title: Actual declarations and independent definition binding tests
  - resource: /tests/integration/config_registry_mcp.test.py
    title: Isolated actual Context7 and Playwright cross-client deployed proof
---

# Outcome and commission

The operator commissioned implementation through parent
`ses_e523f8142ffesRnzEuwxjJAtPa`. Ticket **compfuzor-config-mcp-registry** scopes
the [reviewed design's](./receiver0.gpt61sol.md) slices 1–2, not later generated
action cutover. The maintained [guide](/doc/mcp/registry.md) describes the public
surface. No live deployment, registry, sudo, service or client process was touched.
Unrelated Beads export rows remain out of implementation commits; the Dolt ticket
retains this session and design pointers.

First checkpoint: `beeaadd0`, exact opt-in advertisements/offer packaging,
shared policy-pair extraction, MCP CLI collections and importable remote admission.
Commit `0a62ad11` supplies guarded direct fanout and the rebuilt deployed runtime.

# Architectural choices

- CONFIG_RECEIVERS names one exact definition/recipe/input/context after independent
  CONFIG compilation. Runtime checks spec identity again and binds selectors once.
  No glob-based compatibility inference or CONFIG_DEFAULT redirection.
- MCP_REGISTRY packages exact gen_mcp shorthand/named records. Payloads remain
  owner-held. Paired configs/mcp collections use data publication/config controls.
- Shared administration is reused, not duplicated. The paired-policy binder moved
  to runtime/registry/pair.ts; keybinding callers retain a re-export/defaults.
  MCP supplies its own collections. Complete explicit audience pairs never fall
  back into live roots and bind relative to their physical owner document.
- mcp install-offer supports record/receiver narrowing, dry-run, force and JSON.
  Admission finishes for all receivers before provider publication/input changes.
  Force includes disabled default collection and subsets without saved-state edits.
  Masks, validation and nested input/client disables stay authoritative.
- Complete inventories use the real runner's find grammar. The private transaction
  plan permits exact intended link transitions, keeps unrelated input guards, and
  wraps rather than overwrites the original native transaction hook/environment.
- preflightInputBatch factors the existing helper's read-only admission;
  withInputBatch still invokes it itself. One receiver's records feed one callback
  and one native CONFIG transaction. Direct remote put retains deliberate retarget
  and link-only semantics; general explicitly declared copy support is unchanged.
- Later admitted receivers run after an individual execution failure. Successful
  siblings remain committed; provider publication may survive native failure.
  Known post-success batch/guard cleanup errors report uncertain outcomes rather
  than asserting safe retry. No second native publisher/global rollback is invented.
- Canonical-only fanout adds no client publication. Existing symlinked clients may
  see changes; copied clients retain old files until receiver-owned publication.
  No universal manual approval gate or automatic conversion was added.

The bounded compiler requires exact canonical input selectors instead of resolving
HOME/XDG on the controller. Runtime freezes the resolved canonical context. Fuzings
inventory and advertised source copies are deliberately outside this pilot.

# Verification

- **17 MCP Vitest tests**, plus existing registration tests: **3 files / 19 tests**
  passed using the real CONFIG runner/processor. Coverage includes two-record
  native commit, original hook, failure restoration/later success, pre-effects and
  transaction-boundary inventory/registry/source guards, default/subset force,
  disables/masks, provider redirection, collisions, aliases, record subsets/no prune,
  complete explicit policies and symlink/copy/hardlink visibility.
- Shared registry/policy/admin focused regressions: **5 files / 51 tests** passed.
  The previously reported broad baseline was trusted, not mechanically rerun.
- `python3 tests/filter_plugins/config_registry.test.py`: passed. Actual OpenCode,
  mcp-cli and Amp declarations compile. Independent named definitions keep exact
  identity despite another CONFIG_DEFAULT; bad bindings, duplicate IDs, split
  inventory and shorthand/named collisions fail.
- `python3 tests/integration/config_remote.test.py`: passed after slot factoring
  and registration-preflight extraction.
- `python3 tests/filter_plugins/runtime_bundles.test.py`: passed, retaining the
  existing deployed runtime packaging contract.
- `pnpm check` and `pnpm build`: passed. MCP fmt/lint is included in check and its
  tests in typechecking. The single deployment artifact has no sibling checkout or
  node_modules runtime dependency.
- `python3 tests/integration/config_registry_mcp.test.py`: passed against the
  rebuilt deployed artifact, real rendered owner declarations and portable records,
  with isolated HOME/all XDG home/search paths and complete USER/SYSTEM pairs.
- `rkt check --okf` passed on the five owned knowledge documents (usage, corpus
  index, checkpoint and the updated MCP/registry maintained guides).

The integration proves credential-free Context7 reaches actual OpenCode-server,
mcp-cli and Amp outputs. Auth refresh rewrites only OpenCode references, leaves
mcp-cli references literal without a key in the environment and rejects explicit
Amp selection. Real Playwright main/named records prove argv/environment projection.
A real native transaction failure restores OpenCode inputs/output while mcp-cli
still succeeds. Client symlinks follow updates; independent copies and separate
hardlinks retain earlier bytes. Existing OpenCode apply and documented mcp-cli
aggregate publish.mjs copy results and detach an existing symlink. Empty SYSTEM
selection publishes only into explicit disposable roots without sudo.

These are configuration/file proofs, not full client schema validation, reload,
network health, authentication, locks, crash atomicity or writer isolation.
Arbitrary validator external dependencies are not frozen. Observation guards cannot
detect change-and-change-back races; cleanup exceptions require inspection.

# Consequential review checkpoint

The usable direct build is ready for review. **Not implemented:** ordinary/combined
generated install, prepared-action MCP discriminators, prospective combined
receivers, receiver-driven collection, automatic prune, advertised source copies,
service restart or producer-triggered client publication.

Before slice 3, decide whether ordinary producer integration also invokes the
receiver's existing publication operation. Canonical-only does not imply live
isolation for symlinked clients. Reuse existing CONFIG/delivery semantics rather
than a second publisher or universal manual approval requirement. Parent owns
the broader registry-discovery index integration.
