---
type: ImplementationGuide
title: Rendezvous registry library
description: Owner-held registration references, layered inspection, persistent participation administration and domain admission boundaries.
resource: /runtime/registry/README.md
status: draft
generated: { by: model:openai/gpt-6.1-sol#high, at: 2026-11-05 }
updated: {by: 'model:openai/gpt-6.1-sol#xhigh', at: 2026-11-06}
verified: { by: model:openai/gpt-6.1-sol#high, at: 2026-11-05 }
stale_after: 2026-12-05
sources:
  - resource: opencode://ses_e50b545f2ffeyg1TXcCL6XtVnO
    title: Add passive CONFIG file collections without introducing native dispatch
  - resource: opencode://ses_e51cfb7f9ffei4Dc8FpjNBo9Gn
    title: Add MCP collections and the shared paired-policy binder after direct-fanout verification
  - resource: /runtime/registry/admin.ts
    title: Guarded layer-local administration and before/after projection
  - resource: /runtime/registry/register.ts
    title: Owner reference publication and preservation rules
  - resource: /runtime/registry/policy.ts
    title: XDG and audience-separated system roots
  - resource: /tests/registry-discovery/admin.test.ts
    title: Isolated library, CLI and deployed administration acceptance
  - resource: opencode://ses_e51ed6c64ffetgElhms96Ykre3
    title: Implement persistent registry administration and document its ownership and layer semantics
---

# Rendezvous registry library

The library observes owner declarations, not accepted native membership. Producers
and consumers keep manifests/profiles in their own deployments. Rendezvous entries
are symlinks to those exact descriptors; the registry never copies their payloads.

```ts
import { keybindingConsumers } from "../keybindings/registry.ts";
import { registryPolicy } from "./policy.ts";
import { inspectRegistry, lookup } from "./read.ts";
import { register } from "./register.ts";

const policy = registryPolicy(keybindingConsumers.collection, "user", { ...process.env });
await register({ domain: keybindingConsumers, policy, source: "/owned/consumer.json" });
const snapshot = await inspectRegistry(keybindingConsumers, policy);
const receiver = lookup(snapshot, "deck-main"); // identity is not its native adapter
```

[`Domain<T>`](/runtime/registry/model.ts) supplies collection, decoding, identity,
participation and optional audience. The shared reader consumes Figments inventory,
whole-definition resolution and captured winner loading through
[`runtime/discovery/figments.ts`](/runtime/discovery/figments.ts). JSON inspection
retains root reports, every identity observation, conflict layers, payload errors
and independently retained storage/participation facts.

## Root and state policy

[`registryPolicy()`](/runtime/registry/policy.ts) binds the invocation environment.
User precedence is low-to-high: reversed XDG data roots, then root-major reversed
XDG config roots (each root's definitions followed by its mask layer). A higher
config declaration overrides a lower config mask; the local mask still wins.
Collections are safe domain-grouped relative `.d` paths, including `keybindings/providers.d`,
`keybindings/consumers.d`, `zim/providers.d`, `configs/mcp/providers.d` and
`configs/mcp/consumers.d`, `configs/files/providers.d` and
`configs/files/consumers.d`; mask siblings use `.mask.d`.
Registration writes only the user XDG data-home collection. System scope ignores
HOME/XDG and uses explicit `/compfuzor/system/<collection>` system locations,
separate from shared user offers in XDG_DATA_DIRS; no automatic sudo is performed.
Generators bind this default at invocation unless an explicit policy is supplied.

`explicitPolicy(scope, roots, writeRoot)` replaces defaults. Paths must be absolute,
writeRoot must occur in roots, and repeated roots retain their last occurrence.
Missing optional roots remain visible; failed roots make the snapshot incomplete,
block lookup and registration, and make CLI list exit 2.

- `.json.disabled` retains a definition but excludes ordinary participation.
- Payload `enabled:false` is independently retained; it can disable an active slot.
- A higher `/dev/null` symlink masks an identity without removing its definitions.
- Higher disabled/invalid definitions never fall through or field-merge with lower ones.
- Same-layer alternate slots conflict. IDs are literal safe stems, including dots.

## Registration and status

[`planRegistration()`](/runtime/registry/register.ts) emits a disposition, exact
source/destination, participation, observation guard, and ordinary LINKS v1 material.
`register()` replans immediately before delivering via existing LINKS primitives.
Current owner references are no-ops; disabled filename slots and their spelling
are retained. A new initially disabled descriptor uses a disabled slot. Operator
regular files or references to another owner are blocked rather than overwritten.
Higher masks/overrides do not block passive lower owner publication. Plans expose
local `disposition`/`participation` and independent pre-publication `effective.state`.
A mask occupying the writable slot produces blocked material with no links;
registration never unmasks. Execution policy, unlike publication, must reject masks.
Changing an owner locator across an existing slot currently requires explicit
operator action; no inferred ownership permits retargeting.

These are best-effort observation guards, not locks or immutable payload snapshots.
Captured reads do not rescan or widen membership, but bytes are read at load time.
Native admission must add its own selection/content guards before publication.

## Persistent administration

[`planAdministration()` / `applyAdministration()` / `administer()`](/runtime/registry/admin.ts)
provide domain-neutral `enable`, `disable`, `mask` and `unmask`. They alter registry
participation only: no native assembly, installation, consumer membership update,
descriptor editing or automatic prune. The same interface works for provider and
consumer collections, including Zim offers.

Every request names an ID and **one target root**. The default is `policy.writeRoot`
(the user data-home or system `/var/lib` publication layer), not the effective winner
and not the highest writable directory. `targetRoot` / CLI `--target-root` can select
any configured root explicitly; roots are not added or reordered. Filesystem permissions
still apply; there is no privilege escalation, writable-root probing or fallback.
Use `list --json` to see `policy.roots` before choosing a control layer. With the
default policy, a separate local mask normally belongs to the final user config
`<collection>.mask.d` root, or `/etc/compfuzor/system/<collection>.mask.d` for system
scope. `--write-root` retains its owner-publication meaning; it requires explicit
`--root` values. Keybinding `--registry-policy` pairs also work for administration.

| Operation | Target-layer behavior                                                                                                                                                                    |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `enable`  | Remove the observed `.disabled` suffix, retaining extension spelling, bytes and link target. If the layer is empty, expose the exact valid lower descriptor through an active reference. |
| `disable` | Append `.disabled` to the observed active slot. If empty, expose the exact valid lower descriptor through a disabled reference.                                                          |
| `mask`    | Create `<id>.json -> /dev/null` in an empty layer, even if no definition exists. An existing mask is current. Never replace or relocate a co-located definition.                         |
| `unmask`  | Remove only the mask observed in the target layer. Definitions and masks elsewhere are never removed; absence of a local mask is current.                                                |

Enable/disable resolve a definition **at or below** the target, never import a higher
override into a lower layer. Empty-layer references bind the descriptor's physical
path, not the lower registration locator: they keep tracking that owner's descriptor
edits but do not automatically follow a later retarget of the lower registration.
Read-only lower roots are untouched. A higher effective control/override remains
authoritative; a successful local edit can therefore leave effective state unchanged.
Plans explain this, rather than pretending local writes guarantee activation.

`enabled:false` remains owner-held metadata, separate from the slot name. `enable`
is **blocked** until that metadata is changed at its owner; it neither rewrites the
descriptor nor makes a central payload copy/participation override. `disable` may
still retain an independently disabled slot. For one invocation, domain tools may
offer `--force-enable`, which stays invocation-only and cannot bypass masks.
Neither kind of registry control enables consumer-owned producer groups or nested
actions/bindings; those remain [consumer policy](/doc/config/keybinding-consumers.md#owned-advertisement-not-accepted-membership).

A mask at/below the target blocks enable/disable: unmask that layer deliberately
first. Conflicting target slots block all operations; invalid/conflicting selected
definitions block enable/disable without lower fallback. A separate higher mask may
cover a lower invalid/conflicting identity, and unmask exposes that state honestly.
Occupied destinations (including undiscoverable directories/special entries) are
never deliberately replaced. Physically aliased roots are rejected for administration
instead of treating two names for one directory as independent layers.

Plans contain the local effect and independent effective `before` / predicted `after`
states, storage state, metadata participation, reason, and observation guards. CLI
`--dry-run` explains without writing; ordinary application verifies the exact planned
topology, descriptor bytes, slot entries and physical root parents before and after
the edit. Failed roots block the operation. Replaying that exact plan accepts only
the captured pre-state or its exact intended post-state; fresh same-state commands
are idempotent. Unrelated identities and optional-root creation do not invalidate a
plan. These are best-effort guards, not locks or a filesystem/native transaction:
concurrent writes can still race a rename/unlink, and a post-edit guard failure is
reported, not automatically rolled back. No follow-up registry scan widens the plan.

```sh
# Isolated example: lower definitions, owner-publication layer, separate controls.
node runtime/cli/registry.ts disable deck-main \
  --collection keybinding-consumers --scope user \
  --root /isolated/vendor --root /isolated/data --root /isolated/masks \
  --write-root /isolated/data --target-root /isolated/data --dry-run --json
# Remove --dry-run to persist that layer-local edit.
# Use mask/unmask deck-main --target-root /isolated/masks with the same policy.
```

CLI returns 0 for changed/current (including a shadowed local change), 1 for a
blocked plan, and nonzero for invalid requests, acquisition/write errors or changed
guards. JSON distinguishes `applied:false` plans from successfully verified edits.
The [administration checkpoint](/design/registry-discovery/administration0.gpt61s.md)
records the implementation choices and verification boundary.

## CLI and checks

The `config-file-providers` / `config-file-consumers` collections expose
[CONFIG file declarations](/doc/config/file-contracts.md) through the same passive
registration and administration interface. Their decoder validates ownership and
binding shape only: registration does not read payload files, bind a live CONFIG
spec, infer domain compatibility or execute delivery. Tmux is the first author;
there is no generic file `install-offer` command.

```sh
node runtime/cli/registry.ts list --collection keybinding-consumers --scope user --json
node runtime/cli/registry.ts explain deck-main --collection keybinding-consumers --scope user
node runtime/cli/registry.ts register --source /owned/consumer.json --collection keybinding-consumers --scope user
node runtime/cli/registry.ts status --source /owned/consumer.json --collection keybinding-consumers --scope user
node files/runtime/compfuzor-runtime.ts registry --help
pnpm exec vitest run tests/registry-discovery/registry.test.ts
pnpm check
```

Use repeated `--root /absolute/path` and `--write-root /absolute/path` for isolated
commands instead of live XDG paths. `complete --word explain --word ''` exposes
tab completion against an observed snapshot; it currently provides static verbs,
collection/scope values, explain/admin IDs and admin target roots. Custom policy
selection is retained by completion. `complete -- WORDS` uses tab's normal
protocol; `complete bash|zsh|fish|powershell` prints setup without installing it.

Source imports require the installed `figmen-ts` sibling link and its source tree;
no absolute checkout paths are embedded in production imports. The committed
deployment artifact now bundles Figments, confbox, Router and tab alongside the
existing native/CONFIG closure; no receiver-side sibling checkout or node_modules
is required. Source development still uses `.ts` entries.

See the [library predecessor](/design/registry-discovery/implementation0.gpt61s.md)
and [combined/policy checkpoint](/design/registry-discovery/implementation2.gpt61s.md)
for domain schemas, evidence and remaining integration decisions.

## Advertised keybinding execution

```sh
node files/runtime/compfuzor-runtime.ts keybindings install-offer --manifest /owned/keybinding-producer.json
node files/runtime/compfuzor-runtime.ts keybindings install-offer --manifest /owned/keybinding-producer.json --target deck-main --force-enable
node files/runtime/compfuzor-runtime.ts registry complete bash
node files/runtime/compfuzor-runtime.ts keybindings complete bash
```

[`admitKeybindingBatch()`](/runtime/keybindings/invocation.ts) admits all compatible
active consumers by default or a declared/CLI subset. Disabled registration slots
and `enabled:false` metadata require `--force-enable` for explicit selection and
are otherwise skipped in default collection. Force is invocation-only, remains in
serialized admission, never removes masks, and does not enable consumer-owned
producer groups or individual actions/bindings.

Consumer profile selectors reuse [`PathSelector`](/files/config/context.ts), with
inert shape validation during inspection and binding only after selection. Relative
selectors/defaults bind against the owned descriptor's physical directory. Native
adapter/schema/audience/profile checks still apply under force.

The complete receiver IDs, profiles, roots, manifest/resources and guards are bound
before authored action bodies. Each receiver retains its existing independent
CONFIG membership/native commit. Selected registry topology and captured input
bytes are checked before execution and around native transaction validation.
Ordinary producer install publishes its prospective owned manifest reference, then
executes the frozen receiver batch. Ordinary owned-host install can bind its packaged
description prospectively and publishes its reference after successful native work;
assemble/check does not advertise. Separate generated registration endpoints support
passive publication while native work is disabled, masked or not yet installed.

## Combined first install and custom policy pairs

Owner-held selection may add scoped exact references, without pretending they are
observed registrations:

```json
{
  "version": 1,
  "receivers": null,
  "prospectiveConsumers": { "user": [{ "relative": "consumers/user/niri.json" }] }
}
```

Existing effective registrations/controls take precedence. Combined generated
actions admit these inputs before authored bodies, then bootstrap/publish owned
hosts before running the producer's fixed batch. Repeated `--target` on a combined
action narrows producer delivery; it does not replace an owned host's native format.

`RegistrationPlan.expectation` accepts its exact captured pre-state or only the
intended owner-reference publication, preserving all other observations and slots.
It carries byte/physical-parent guards. Multiple operations can recognize that
specific benign publication idempotently; foreign refs, masks, conflicts, descriptor
edits and alternate-slot changes fail. Native work never trusts a freshly observed
post-publication provider as a new admission. A higher effective producer declaration
must agree on the owned operative manifest (identity/order/resources/native targets);
participation controls may differ but cannot redirect workloads silently.

Both public native and passive keybinding entries accept `--registry-policy PATH`.
Generated `KEYBINDING_REGISTRY_POLICY` emits that owner-held document and locator:

```json
{
  "version": 1,
  "audiences": {
    "system": {
      "providers": {
        "roots": [{ "relative": "isolated/providers.d" }],
        "writeRoot": { "relative": "isolated/providers.d" }
      },
      "consumers": {
        "roots": [{ "relative": "isolated/consumers.d" }],
        "writeRoot": { "relative": "isolated/consumers.d" }
      }
    }
  }
}
```

Roots reuse PathSelector, bind at invocation, and resolve relative to the policy
document's physical directory. The selected audience requires **both** sides; a
missing side/audience never falls back to live defaults. No supplied document means
the normal XDG/system policy. The bound pair and document guards survive typed
transport/body environment changes. See [policy binder](/runtime/registry/pair.ts)
and [SYSTEM/combined proof](/tests/integration/registry_combined_generated.test.py).

MCP uses the same publication/administration library with explicit CONFIG bindings;
see the [MCP receiver guide](/doc/mcp/registry.md) for its direct install-offer surface.
Its generated ordinary/combined action integration is not yet implemented.

Not supplied yet: Zim registered-offer consumption, consumer-driven provider
collection, or alternate runtime-source
selection. Host assembly still reads closed accepted membership only.
