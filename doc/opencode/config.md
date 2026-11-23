---
type: Guide
title: OpenCode server and CLI configuration facets
description: Adopt personal settings, assemble two native V2 outputs, explicitly apply copies, and register portable MCP services with client-owned activation defaults.
resource: /doc/opencode/config.md
status: active
generated: {by: 'model:openai/gpt-6-astra', at: 2026-10-31}
sources:
  - resource: opencode://ses_df5652e5dffecTQ5GGixtjdpSh
    title: Link current deployment-level facilities to the proposed runtime design for session-local agent assignments
  - resource: opencode://ses_e6f388578ffemMmH20EsZweC2I
    title: Human-approved modernization; parent chooses two recipes in one definition, integrates adoption and native actions, and verifies isolated delivery and Context7
  - resource: /design/opencode-config/cleanup0.gpt61sol.md
    title: Sol inventory of live personal settings, stale artifacts, and launch-plane CORS discrepancy
  - resource: /design/opencode-config/assembly0.gpt61sol.md
    title: Sol action-routing analysis and verified typed publication alias
  - resource: /opencode.src.pb
    title: Native recipes, primary-only user context, facet paths, and typed apply operation
  - resource: /files/opencode/adopt-config.ts
    title: Bounded private strict-JSON capture and legacy normalization
  - resource: /tests/integration/opencode_config.test.py
    title: Real declaration render, adoption, independent apply, shared assembly rollback, and secondary isolation
  - resource: /tests/integration/mcp_cli_config.test.py
    title: Other-client activation default, command/environment adaptation, and file-copy proof
  - resource: /tests/integration/context7_consumers.test.py
    title: Same real Context7 producer rendered and applied through both client recipes, then refreshed with unevaluated runtime credential references
  - resource: /doc/config/consumer-toolkit.md
    title: Shared assembly, publication, input toggles, and representation semantics
  - resource: https://opencode.ai/v2/docs/cli/keybinds
    title: Literal dotted command IDs and native binding shapes
  - resource: https://github.com/upstash/context7
    title: Hosted endpoint and current documentation tools used in the CLI smoke test
---

# Two outputs, one assembly definition

`opencode.src.pb` declares two independently selectable recipes in its ordinary
CONFIG definition:

| Recipe | Output | Owned concerns |
|---|---|---|
| `server` | `opencode.json` | Providers/models, ordered permissions/plugins, runtime settings, MCP registrations |
| `cli` | `cli.json` | Terminal preferences, literal dotted keybinding IDs, terminal plugins |

One definition lets the native action accept `server`, `cli`, or both. A combined
assembly shares candidate validation and rollback. Two independent definitions
would make the current aggregate action forward a recipe selection to both,
including the definition that does not own it. The earlier cleanup proposal's
two-definition suggestion is superseded by this selection-aware design.

Primary user context outputs are individual files under the XDG OpenCode config
directory. Its input bindings point back to the canonical deployment facets;
copying outputs does not create a second mutable input inventory. The directory,
skills, secrets and discovered plugins retain their own ownership. Secondaries
are canonical-only and retain their existing `OPENCODE_CONFIG_DIR` routing.

## Assemble, check, apply, activate

From the rendered deployment:

```sh
bin/config-assemble.sh --context canonical server cli  # stage in ETC
bin/assemble-config.mjs --check server cli             # compare to user files
bin/assemble-config.mjs --stdout cli                  # one candidate
bin/apply-config.mjs --strategy copy server cli        # copy staged outputs
```

`apply-config.mjs` is a typed binding to CONFIG's existing **publish** operation,
not another writer. `publish-config.mjs --strategy copy` is equivalent;
`--strategy link` deliberately selects links instead. Publication reads existing
canonical output, without rebuilding it, and is atomic per file rather than a
multi-file rollback transaction. Stage again after changing inputs.

A plain `assemble-config.mjs server cli` instead assembles and commits directly
at the user receiver. This is also a supported apply path, and its combined
validation is transactional. `--check` and `--stdout` do not write outputs.
Normal unit/binary installation does not publish OpenCode configuration.

Application activation is separate. Valid CLI edits reload in supported V2 TUIs;
server changes may need the deployment's managed `bin/restart.sh`. File assembly
does not establish the loaded configuration or current MCP connections.

The [named ambient-agent proposal](/design/compfuzor-runtime/ambient-agents0.gpt62sol.md)
addresses a separate boundary: admitting an individual central session's named
children and allocating resources to them. The deployment facets do not
implement that session-local runtime design.

## Facet layout and merge rules

| Input | Shape |
|---|---|
| `server/base.json` | Generated native defaults and editor schema |
| `server/facets/*.json` | Wrapped native settings; personal capture is `90-personal.json` |
| `server/providers/*.json` | Raw provider object; filename becomes the provider ID |
| `server/permissions/*.json` | Raw arrays appended in lexical file order |
| `server/plugins/*.json` | Raw arrays appended in lexical file order; options/order retained |
| `server/mcp/*.json` | Raw complete server records, replaced by server identity |
| `cli/base.json` | Native CLI editor schema |
| `cli/facets/*.json` | Wrapped terminal settings; adopted personal values follow defaults |
| `cli/plugins/*.json` | Raw ordered terminal plugin arrays |

Object settings deep-merge; ordinary arrays replace. The explicit array inputs
append without sorting or deduplicating their contents. Provider and MCP slots
replace complete records rather than recursively retaining obsolete fields.

The generated navigation defaults use native `session.tab.previous` and
`session.tab.next`. Personal bindings override those scalar defaults. Maintain
one authoritative personal keybinding map in `cli/facets/90-personal.json`;
do not layer overlapping object-valued bindings across facets, since ordinary
deep merge could retain stale event options. These IDs are literal object keys.

Inputs are strict JSON. JSONC/JSON5 parsing is deferred to
`compfuzor-config-json-family`; structured in-place JSON contribution editing in
block-in-file remains a separate future design.

## Adopt handmade settings

The helper requires explicit source files and a **new** destination. It validates
both sources before creating that destination, archives byte-exact originals,
and writes mode-0600 facets beneath mode-0700 directories. It prints paths only.
Literal credentials in old files remain private captured values; adoption does
not convert them into provisioned runtime credentials.

```sh
root="${XDG_STATE_HOME:-$HOME/.local/state}/compfuzor"
mkdir -p "$root"
capture="$root/opencode-adoption-$(date +%Y%m%d%H%M%S)"
node bin/adopt-config.ts \
  --server "$HOME/.config/opencode/opencode.json" \
  --cli "$HOME/.config/opencode/cli.json" --destination "$capture"
```

Use the actual XDG source path when customized. Existing JSONC files need an
explicit strict-JSON conversion before this helper; do not leave an independently
loaded JSONC sibling contributing stale values during cutover.

The capture separates providers, permissions, plugins and terminal settings.
Supported legacy update/permission/plugin/MCP fields are converted. Legacy and
native permission/plugin arrays retain their normalizer order. Unsupported
legacy shapes fail with a request for explicit migration rather than losing
settings. Legacy server/keybind fields and incomplete MCP tombstones are recorded
in the manifest and original archives. Every complete captured MCP is parked
as `server/mcp/<name>.json.disabled`; registration chooses when it becomes
visible (assembled disconnected).

For first adoption into the new facet directories, review the manifest and copy
the selected settings facets into the corresponding deployment inputs. Register
wanted captured MCP records separately as links so a later producer refresh can
replace their source while preserving their disabled/enabled choice:

```sh
cp -a "$capture/server/facets/." etc/server/facets/
cp -a "$capture/server/providers/." etc/server/providers/
cp -a "$capture/server/permissions/." etc/server/permissions/
cp -a "$capture/server/plugins/." etc/server/plugins/
cp -a "$capture/cli/." etc/cli/
bin/config-assemble.sh --context canonical server cli
bin/assemble-config.mjs --check --quiet server cli
```

Producer-backed MCP registrations are already linked from their producers
(all 20, assembled disconnected — see the disposition table in the MCP guide);
register a captured record only when no current producer exists for it:

```sh
bin/config-remote.mjs put mcp-portable \
  "$capture/server/mcp/<name>.json.disabled" <name>.json
```

Other old records remain available
in the private capture until chosen. Keep that capture while registrations point
at it. The last check
normally reports drift until publication. A non-quiet check shows
values, potentially including captured credentials. Capture files are private
host state, not repository content. This copy is a one-time adoption, not a
recurring merge into the installed config. Native TUI or manual edits made later
must be incorporated into personal facets before another whole-file replacement.

## Portable MCP selection

The [producer/receiver guide](/doc/mcp/README.md) describes `gen_mcp` shorthand,
named collections, Context7, and the mcp-cli projection.

Register a producer using its portable record and an explicit consumer name:

```sh
bin/config-remote.mjs put mcp-portable /producer/etc/mcp.json context7.json
bin/config-remote.mjs status mcp-portable context7.json
bin/config-remote.mjs enable mcp-portable context7.json
bin/config-assemble.sh --context canonical server
bin/apply-config.mjs --strategy copy server
```

This receiver keeps every registration **visible but disconnected**: active
membership assembles each placed record with `disabled: true` (a receiver-side
`place.set` injection; producers stay activation-free). `/mcps` lists every
server and can connect one on the fly; disconnecting returns it to disabled.

Updating an existing registration preserves its membership state. Three
distinct states, deliberately:

| State | How | Meaning |
|---|---|---|
| Registered, disconnected | default after `put` | assembled with `disabled: true`; connect per session via `/mcps` |
| Persistent auto-connect | `server/overrides/*.json` facet `{"mcp":{"servers":{"<name>":{"disabled":false}}}}` | connects at startup |
| Truly off | `config-remote.mjs disable mcp-portable <name>.json` | omitted from assembly entirely |

The OpenCode input translates `${NAME}` to `{env:NAME}` without expanding values
or sourcing producer environment files. The running server must receive any
needed credential through its own environment configuration. The mcp-cli receiver
keeps `${NAME}` for its native runtime substitution and starts new imports active.

`mcp-cli.src.pb` targets **philschmid/mcp-cli**, not the separate mcp2cli project.
It consumes the same records, splitting command arrays into `command` + `args`
and renaming `environment` to `env` through existing placement adaptations.

## Retirement and evidence

The new OpenCode recipes do not select `etc_d/`, wrapped `mcp/`, old
`mcp-disabled/`, or the old `mcp-portable/` collection. The fresh `server/mcp/`
inventory prevents an old active Playwright link from being silently selected.
The automatic Codex-auth plugin and server-side keybindings are no longer
generated. The ineffective application-config CORS generator is
[retired with a receipt](/design/opencode-config/legacy-cors.md).

The [cleanup ledger](/design/opencode-config/cleanup0.gpt61sol.md#retired-producers-and-installed-artifact-ledger)
identifies the installed artifacts to archive deliberately after harvesting
wanted settings. Rendering does not prune historical files or producer profiles.

Verification covers isolated real Ansible generation, selected recipe copy,
personal preference preservation, reference conversion without credentials,
combined assembly rollback, and secondary isolation. A separate live smoke test
used the installed mcp-cli with an isolated credential-free Context7 config:
tool discovery, `resolve-library-id`, and `query-docs` succeeded. It did not
activate Context7 in the running OpenCode server.

A private rehearsal also captured the actual account's two JSON files and
assembled their facets in an isolated fake deployment. The resulting providers,
server plugin options/order, experimental settings, and every original CLI
field matched the capture; the assembled MCP map was empty. The private capture
and rehearsal are under `.test-agent/opencode-config/`, outside tracked sources.
