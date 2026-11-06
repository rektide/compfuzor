---
type: ImplementationGuide
title: Advertised MCP CONFIG receivers
description: Opt-in owner-held MCP offers, exact CONFIG receiver bindings and guarded direct delivery through existing native transactions.
resource: /doc/mcp/registry.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-06}
sources:
  - resource: opencode://ses_e51cfb7f9ffei4Dc8FpjNBo9Gn
    title: Implement and verify the commissioned CONFIG MCP registry slices 1–2
  - resource: /runtime/configs/mcp/invocation.ts
    title: Fixed admission and independent receiver transactions
  - resource: /library/filter_plugins/config_registry.py
    title: Exact owner-held descriptor packaging and passive endpoints
  - resource: /tests/integration/config_registry_mcp.test.py
    title: Real Context7 and Playwright cross-client deployed proof
---

# Advertise deliberately, deliver explicitly

The [portable producer grammar](./README.md) remains unchanged. Registry support
is opt-in: no arbitrary CONFIG discovery and no glob of producer residue. The
[registry library](/runtime/registry/README.md) supplies owner references,
whole-definition overlays, disables, masks and administration.

## Controller declarations

Add an exact advertisement beside the receiver's existing CONFIG declarations:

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

For `mcp-cli.src.pb` use `recipe: mcp-cli` and
`references: native-dollar-env`; for `amp.opt.pb`, `recipe: amp` and
`references: none`. IDs distinguish deployments, not client schemas. A secondary
OpenCode without a user context cannot advertise that context. All selected
recipe inputs must explicitly bind their canonical inventories. The compiler
rejects unknown bindings, duplicate input ownership, incompatible placement or
reference settings and split inventories. CONFIG_DEFAULT cannot redirect an
advertised independent definition.

The compiler writes
`ETC/configs/mcp/consumers/<audience>/<id>.json`, referencing the exact owned
`ETC/config/<definition>/spec.json` and runner. Passive endpoints are
`bin/register-mcp-consumer-<id>.sh` / `status-mcp-consumer-<id>.sh`.
Rendering never publishes a registry reference or applies client configuration.

Opt a producer into exact offer packaging:

```yaml
MCP_REGISTRY:
  id: context7-git
  name: context7
  receivers: null
```

`name` is required for shorthand `mcp.json`; MCP_SERVERS keys name their own
records. Shorthand/named IDs must not collide. `receivers: null` or omission
selects all compatible participating receivers; a list selects an exact subset;
`[]` publishes without delivery. No existing playbook is automatically opted in.
`ETC/configs/mcp/provider.json` references existing emitted payloads, not copies.
Passive endpoints are `bin/register-mcp-provider.sh` / `status-mcp-provider.sh`;
the declaration's `scope` defaults to user and may explicitly select system.

## Public commands

```sh
/receiver/bin/compfuzor-runtime.mjs registry register \
  --collection config-mcp-consumers --scope user \
  --source /receiver/etc/configs/mcp/consumers/user/receiver-id.json
/producer/bin/compfuzor-runtime.mjs mcp install-offer \
  --offer /producer/etc/configs/mcp/provider.json --scope user --dry-run
/producer/bin/compfuzor-runtime.mjs mcp install-offer \
  --offer /producer/etc/configs/mcp/provider.json --scope user --json
```

Repeated `--target ID` narrows the authored receiver subset, never broadens it.
Repeated `--record ID` selects exact offered records before compatibility matching.
Each receiver must accept every selected record. Default collection skips disabled,
masked or incompatible receivers with reasons; explicit selection rejects them
before effects. Invalid/conflicting observed declarations and failed roots fail
closed. Zero compatible receivers may publish and succeed with zero delivery.

`--force-enable` admits disabled provider/receiver registrations in both default
collection and explicit subsets. It changes no saved state, cannot bypass masks,
schema/audience/native checks, and cannot enable a disabled CONFIG input or client
connection. Shared `registry enable|disable|mask|unmask` supports
`config-mcp-providers` and `config-mcp-consumers`, retaining its layer-local and
owner-metadata semantics. Registry controls never remove installed MCP inputs.

Collection paths are `configs/mcp/providers.d` and `configs/mcp/consumers.d`.
Default publication is in XDG data; higher operator overrides/masks are in XDG
config. System audiences use separate system roots. Relative selectors bind at
the physical owner, not the registry link.

### Explicit paired policy

MCP and shared registry commands accept `--registry-policy PATH`. A supplied
version-1 document requires both sides of the selected audience, with no fallback:

```json
{
  "version": 1,
  "audiences": {
    "system": {
      "providers": {"roots": [{"relative": "p"}], "writeRoot": {"relative": "p"}},
      "consumers": {"roots": [{"relative": "c"}], "writeRoot": {"relative": "c"}}
    }
  }
}
```

MCP_REGISTRY_POLICY packages the policy beside generated descriptors and binds
passive endpoints to it. Its controller declaration uses native selector shorthand
(absolute/relative strings, or env/default mappings); emitted JSON uses compiled
path/relative/env selectors above. Incomplete pairs never enter live defaults.

## Transaction and visibility boundary

Admission captures selected descriptors, records, exact spec/runner/leaf locators,
registry observations, complete recipe inventories, slots and aliases before any
publication/input mutation. Dry-run is read-only admission, not native validation.
Late receivers cannot join; late matching inputs cannot silently widen candidates.

Delivery preserves active/disabled spelling, batches all selected records through
withInputBatch and invokes the sole CONFIG runner once per receiver. Its private
transaction wrapper checks captured guards, runs the original hook with its native
candidate-map environment, then checks again before publication. Ordinary native
failure restores that receiver's inputs/output; later receivers still run and keep
their successes. JSON reports updated/failed or known post-commit cleanup uncertain
outcomes. Aggregate failure is nonzero. Cleanup exceptions are not proof of rollback
or safe retry. Guards are observations, not locks or crash atomicity.

Absent slots or existing links to the same physical source are allowed. Foreign
links and regular adopted files fail preflight. Deliberate retargeting remains the
existing receiver config-remote put operation. Removed offer records are not pruned.

Only canonical assembly runs: no extra client publication, reload, connection or
producer environment sourcing. Absent files stay absent; independent copies retain
old bytes until existing publication. A client symlink to canonical **already sees
updates**; a separate hardlink retains the old inode under rename-based commit.
No universal manual approval gate or automatic copy conversion is imposed.

Existing publication remains receiver-owned:

```sh
/opencode/bin/apply-config.mjs --strategy copy server
/mcp-cli/bin/publish.mjs --strategy copy
```

OpenCode retains disabled:true and rewrites `${NAME}` to `{env:NAME}`; mcp-cli
retains `${NAME}` and projects argv/environment; Amp rejects referenced records
rather than fetching credentials. File delivery proves neither reload nor health.

Generated ordinary/combined install cutover and receiver-driven collection remain
later slices. See the [implementation checkpoint](/design/config-registry/implementation0.gpt61sol.md).
