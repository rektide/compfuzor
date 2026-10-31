---
type: Design
title: OpenCode V2 legacy-to-facet adoption and deliberate retirement
description: Concrete source and installed-artifact map for separate server and CLI CONFIG definitions, preserving the real user directory and handmade settings before scoped archival.
resource: /design/opencode-config/cleanup0.gpt61sol.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#xhigh', at: 2026-10-31}
sources:
  - resource: opencode://ses_e6c5d705fffeki3Fe1jNQvqK8K
    title: kind-circuit — inspect source and redacted live/deployed configuration, map native facets and retirement artifacts, and design a no-live-effects adoption boundary
  - resource: opencode://ses_e6f388578ffemMmH20EsZweC2I
    title: Parent commission and retirement-reference repair after removing the obsolete CORS generator; no live migration
  - resource: /doc/config/README.md
    title: Shared toolkit reading map and separation of controller declarations from deployed runtime
  - resource: /doc/config/consumer-toolkit.md
    title: Placement, canonical assembly, copy publication, array behavior, and no automatic pruning
  - resource: /doc/config/definitions.md
    title: Independent complete definitions and selected-spec remote delivery
  - resource: /opencode.src.pb
    title: Existing aggregate, legacy fragments, directory-link installer, scoped service ENV, and lifecycle interfaces
  - resource: /mcp-cli.src.pb
    title: Separate consumer schema and runtime-environment behavior that must not inherit OpenCode's off policy
  - resource: /files/config-processor.sh
    title: jq object merge, explicit array concatenation, object-slot replacement, and trusted environment expansion
  - resource: /library/filter_plugins/config_definitions.py
    title: Complete-definition packaging, default exposure, bound aliases, and output collision checks
  - resource: /library/filter_plugins/config_context_compile.py
    title: Non-config install ownership suppresses ordinary aggregate installation without removing explicit commands
  - resource: /tasks/compfuzor/gen_mcp.tasks
    title: Pre-modernization portable producer emission; producer data is separate from consumer connection policy
  - resource: /context7.src.pb
    title: Legacy dollar-reference API-key producer
  - resource: /otel-mcp-server.src.pb
    title: Legacy OpenCode wrapper generation and cwd-dependent installer
  - resource: /rustdocs-mcp-server.src.pb
    title: Per-crate wrapped legacy records and installer
  - resource: /zai-mcp.opt.pb
    title: Legacy envsubst wrappers that materialize credentials
  - resource: /opencode-openai-codex-auth.src.pb
    title: Separately installed old auth plugin; presence is not V2 compatibility
  - resource: /opencode-skills.src.pb
    title: Legacy plugin declaration is not needed to preserve native skill directories
  - resource: /design/opencode-config/legacy-cors.md
    title: Retirement receipt for the inspected host generator that wrote an application-config field not read by foreground serve
  - resource: /vars/opencode.yaml
    title: Existing shared ports, credential-source location, and discovery contract stay owned here
  - resource: file:///home/rektide/.config/opencode/opencode.json
    title: Private live server configuration inspected structurally without printing credential values
  - resource: file:///home/rektide/.config/opencode/cli.json
    title: Private live terminal configuration inspected for exact preferences and ordered plugin options
  - resource: file:///etc/opt/opencode-git/opencode.json
    title: Deployed aggregate structurally compared with the live user file; credential values not printed
  - resource: file:///etc/opt/opencode-git/config/default/spec.json
    title: Observed canonical-only old recipe and input binding
  - resource: /doc/playwright/README.md#opencode-v2-and-compfuzor-config
    title: Prior verified application use and explicit distinction between deployed aggregate and live user config
  - resource: /doc/config/log.md#2026-09-26
    title: Earlier mcp-cli portable adoption and explicit stale-artifact cleanup precedent
  - resource: /design/env-pollution/opencode-fix0.glm53fx.md
    title: Preserve unit-only runtime ENV and credential override rather than importing deployment identity
  - resource: file:///home/rektide/src/opencode-working/packages/cli/src/server-process.ts
    title: Inspected working-tree launch source — foreground mode has no ServiceConfig fallback or application-config CORS read
  - resource: file:///home/rektide/src/opencode-working/packages/cli/src/services/service-config.ts
    title: Service configuration and registration have different config/state paths
  - resource: file:///home/rektide/src/opencode-working/packages/schema/src/config.ts
    title: Inspected working-tree native application config excludes cors and legacy server fields
  - resource: https://opencode.ai/v2/docs/migrate-v1
    title: Supported normalization, ignored legacy fields, all-at-once nested conversion, and terminal/plugin breaks
  - resource: https://opencode.ai/v2/docs/config
    title: V2 config locations and runtime environment/file references
  - resource: https://opencode.ai/v2/docs/cli/config
    title: One global cli.json, terminal-only settings, and live valid-edit reload
  - resource: https://opencode.ai/v2/docs/cli/keybinds
    title: Verified dotted tab/message command IDs and comma-separated alternatives
  - resource: https://opencode.ai/v2/docs/plugins
    title: Ordered plugin directives and application-level plugin discovery
  - resource: https://opencode.ai/v2/docs/build/plugins
    title: Server and terminal parts of the same package and V2 compatibility boundary
  - resource: https://opencode.ai/v2/docs/permissions
    title: Last matching ordered rule, agent append semantics, and retired doom_loop action
  - resource: https://opencode.ai/v2/docs/mcp-servers
    title: Native records, whole-server replacement, disabled state, and runtime reference vocabulary
verification: Read-only filesystem metadata and strict JSON inspection; no secret values printed, application command executed, playbook rendered, service changed, live config written, or artifact archived. Application behavior remains to be verified after isolated implementation and separately authorized adoption.
---

# OpenCode V2: preserve, split, then retire

## Scope and evidence boundary

This is the commissioned cleanup map, **not an applied migration**. The parent
owns `opencode.src.pb` and `mcp-cli.src.pb`; F owns shared CONFIG import/reference
work, and G owns portable/legacy MCP producer modernization. This document owns
neither of those implementations. The [reading map](/design/opencode-config/README.md)
connects this proposal to maintained CONFIG contracts.

Use two complete CONFIG definitions, `server` and `cli`, sharing the stock
runtime. Assemble canonical files, then explicitly copy those **files** into
the existing user directory. Retire the old wrapped `mcp/` input after harvesting
its non-MCP contributions. Archive exact retired artifacts deliberately; never
infer cleanup from a render, a missing declaration, or a filename wildcard.

All observations below are from 2026-10-31. Reading a record, finding an executable
bit, or finding a symlink is not proof a server/plugin/old helper works. No
OpenCode executable, MCP connection, service restart, or old installer was run.
The Playwright guide records earlier real application tests; they are not a new
verification of today's files. Concurrent modernization may supersede source
details: reread the final parent/F/G implementations before execution.

JSON is currently strict jq input. OpenCode accepting JSONC does not make CONFIG
accept JSONC; JSONC/JSON5 work is deferred to `compfuzor-config-json-family`.

## Observed surfaces are not interchangeable

| Surface | Observed representation and consequence |
|---|---|
| `~/.config/opencode/` | Real directory, not a symlink. Preserve it. |
| `~/.config/opencode/opencode.json` | Regular file. Mixed legacy MCP/permission/update/server fields plus native `providers` and ordered `plugins`. Handmade adoption source. |
| `~/.config/opencode/cli.json` | Mode 0600 regular file with current terminal preferences and plugin options. Separate adoption source. |
| `/usr/local/src/opencode-git/etc` | Symlink to `/etc/opt/opencode-git`. Preserve this deployment-layout link; the prohibition is on replacing the **user config directory**. |
| `/etc/opt/opencode-git/opencode.json` | Different aggregate: old OpenRouter Kimi overrides, old Codex plugin, old keybind IDs, legacy MCPs mostly enabled, and one unguarded portable Playwright record. **Unsafe as a replacement for the live file.** |
| `/etc/opt/opencode-git/config/default/spec.json` | Only `canonical` context; recipe ID `opencode`; inputs `base.json`, `etc_d/*.json`, wrapped `mcp/*.json`, portable `mcp-portable/*.json`. No user-file copy apply exists here yet. |
| `/etc/opt/opencode-git/mcp-portable/playwright.json` | Symlink to `/etc/opt/playwright-mcp-git/mcp.json`. Physical membership is currently active, and record has no native `disabled` key. |
| Live MCP declarations | 22 typed legacy records all `enabled:false`; five enabled-only legacy tombstones; native `playwright` and `playwright-chrome` both `disabled:true`. No live-state connection claim follows. |
| User ancillary material | `AGENTS.md` links to `~/AGENTS.md`; seven agent files; `plugin/opencode-shell-sessionids`; skills, themes, secrets, prompts, hooks, memory-banks, package/lock files, backups, and quota material. Not cleanup targets. |

The playbook's `install-config-user.sh` would refuse this real directory; it does
not describe current installed ownership. That script was **not found** in the
inspected deployment bin directory. The generated README's directory-link story
must therefore be replaced, not treated as something already installed.

## Concrete native facet map

Recommended exact interface names for the parent are below. They are a proposal,
not a second specification engine. Keep both definitions' canonical `etc` at the
existing `ETC` root so outputs remain `etc/opencode.json` and `etc/cli.json`.
Each definition has one recipe named `main` and a `user` context with
`scope:user`, `root:config`, `subpath:opencode`, and whole-output `install:copy`.
Use `CONFIG_DEFAULT: server`; operator instructions still name the definition.

That user binding is **primary-instance only**. Secondary instances already
select their own canonical ETC through `OPENCODE_CONFIG_DIR`; preserve that
server routing and do not publish either definition over the primary's user
files. CLI settings are one account-global `cli.json`, not isolated by a server
config-directory override. Secondary canonical CLI output may be assembled for
inspection, but installing it into the shared user path requires a separate
explicit choice. Cross-deployment conflicts are not caught by one deployment's
definition compiler.

During first adoption, `install_owner: opencode` can keep both definitions out of
ordinary `install.sh` while retaining explicit `config-install.sh` calls. This is
an existing supported ownership control, not a new readiness database. Do not
silently make generic installation overwrite the handmade files before capture.
The parent can deliberately change ownership after adoption has been agreed.

| New canonical input | Shape / placement | Retained, replaced, or retired contribution |
|---|---|---|
| `server.d/00-base.json` | Wrapped object, first | Schema only; replaces `base.json` after capture. |
| `server.d/20-update.json` | Wrapped object | Replace `autoupdate:false` with `update:"disable"`. Keep existing launch ENV updater guard independently. |
| `server.d/30-experimental.json` | Wrapped object | Retain live `experimental.location_idle_timeout:"8 hours"`. Do not infer a compaction policy or new defaults. |
| `providers.d/*.json` | Raw provider object; `place: {at: providers, as: object}` | Filename is provider ID. Harvest live native OpenRouter, OpenAI, and ZAI settings; replace legacy singular `provider` wrappers. |
| `permissions.d/*.json` | Raw arrays; `place: {at: permissions, as: array}` | One ordered policy stream. Replace singular `permission` and retire unused `doom_loop`. |
| `server-plugins.d/*.json` | Raw arrays; `place: {at: plugins, as: array}` | Retain complete live server plugin sequence and options. Do not re-add old Codex/skills packages automatically. |
| `mcp-portable/*.json` | Raw complete records; object placement at `mcp.servers` | Only MCP input. Consumer-specific initial off policy/reference adaptation belongs to F's shared interface. No wrapped legacy input. |
| `server-local.d/*.json` | Wrapped objects, last | Deliberate non-MCP site overrides. Not an automatic dump of every legacy key; complete MCP identity changes use raw-record placement. |
| `cli.d/*.json` | Wrapped objects | CLI schema, appearance, session, tabs, diffs, navigation; use `https://opencode.ai/v2/cli.json` as CLI `$schema`. |
| `cli-plugins.d/*.json` | Raw arrays; `place: {at: plugins, as: array}` | Retain exact terminal plugin order and options separately from server plugins. |
| `cli-local.d/*.json` | Wrapped objects, last | Explicit local terminal overrides. No server/MCP/provider inputs here. |

Suggested input order is exactly the table order within each definition:
server scalar objects → providers → permissions → server plugins → portable MCPs
→ server local; CLI scalar objects → CLI plugins → CLI local. Named glob sets
can use those directory names without `.d`; do not reuse the old ambiguous `mcp`
target. Only inputs intended for remote administration should opt into `remote`.

No single recipe should assemble both outputs, and no third definition should
claim them. CONFIG provides no cross-definition transaction. A user context
should publish the assembled output rather than seed a second editable input
tree beneath `~/.config/opencode/`. The desired file-copy operation is
`config-publish.sh --definition ID --context user --strategy copy main` after
canonical assembly; ordinary `config-install.sh --strategy copy` is also available
but includes input synchronization. Neither command replaces the directory.

### Preserve current provider and model choices

Adoption should structurally compare these **non-secret** values, not substitute
older deployed fragments or guessed new defaults:

- `providers.openrouter.models["z-ai/glm-5.3"]`: name `GLM 5.3`,
  `body.provider.order = [wafer, morph, relace, baidu]`, `allow_fallbacks:false`.
- `providers.openrouter.models["z-ai/glm-5.3-flash"]`: name `GLM 5.3 Flash`,
  order `[open-inference, relace, morph, near-ai]`, `allow_fallbacks:false`.
- `providers.zai-coding-plan.settings.timeout = 600000`.
- `providers.openai.models` retains the exact IDs `gpt-5.6-sol`,
  `gpt-5.6-terra`, `gpt-5.6-luna`, `gpt-6-astra`, `gpt-6.1-sol`, and
  `gpt-6-luna`; each has `limit:{context:990000,input:920000}`. Do not rename,
  delete, or “correct” old model overrides during config migration.
- Live global config has no top-level `model` or `default_agent` selection.
  Do not invent either from this session's model or the old deployed aggregate.

V1-to-native conversion is optional for unchanged supported settings; where an
entry is converted, convert that whole provider/model entry coherently. Native
`providers` wins conflicts with singular `provider`; keeping both does not make
lost legacy customization reliably visible. Archive old Kimi model overrides,
do not reactivate them as if they were the user's current selections.

### Ordered plugins and permissions are behavior

Preserve the live **server** plugin order (all paths below have prefix
`file:///home/rektide/src/`):

1. `openvariant/src/plugin`
2. `openretitle`
3. `opencode-session-load/src`
4. `opencode-backgrounder`
5. `openquarter`
6. `openpetname/src`
7. `{package: opencode-lastact/src, options:{slots:[prompt,sidebar]}}`
8. `opencode-quota-plus/dist`

Preserve the live **CLI** order and full options:

1. `opencode-quota-plus/dist`
2. `opencode-mc-nice`: `{mode:sections,rolledUp:{enabled:false,disabled:true}}`
3. `opencode-tool-progress`: `{interval_ms:2000,max_items:2}`
4. `opencode-lastact/src`: `{slots:[prompt,sidebar]}`
5. `opencode-vimnav/src`: `{binds:{previous:false,next:false}}`
6. `openpetname/src`: `{display:sidebar,showFamily:compact}`

These are installed declarations, **not tested V2 plugin entrypoints**. The local
`plugin/opencode-shell-sessionids` discovery entry is an additional surface and
stays in place. Some packages appear in both server and CLI arrays; server plugin
packages can supply terminal parts automatically. Do not silently deduplicate or
relocate those declarations without inspecting the packages' actual parts and
their desired options. Porting a V1 API is separate from renaming `plugin`.

CONFIG's ordinary jq object merge replaces arrays. Explicit `place.as:array`
concatenates raw arrays in input/file order; object-wrapped `plugins` fragments
would instead replace the previous array. Preserve order within files; use a
single captured array initially, then deliberately split into numbered facets
if useful. Do not sort, set-deduplicate, or index-merge plugins or permissions.
Plugin `-id`, `*`, and later re-enable directives are significant.

Raw object placement replaces a whole MCP slot. A later **wrapped** object
fragment would instead deep-merge that slot and can leave a former local
`command` behind when changing it to a remote `url`. Keep complete same-name
record changes in the raw placement input, not wrapped local overrides.

V2 permission evaluation is last matching rule wins; native application layering
and agent rules append in their documented order. Keep that distinct from
CONFIG's preassembly. Current live singular permission behavior can be expressed
as the following ordered array (the last three entries are redundant under the
broad allow but preserve recognizable GSD/external-directory intent):

```json
[
  {"action":"*","resource":"*","effect":"allow"},
  {"action":"read","resource":"~/.config/opencode/get-shit-done/*","effect":"allow"},
  {"action":"external_directory","resource":"*","effect":"allow"},
  {"action":"external_directory","resource":"~/.config/opencode/get-shit-done/*","effect":"allow"}
]
```

This preserves the existing permissive posture; it is not a security hardening
proposal. `doom_loop` is not a current Core action and should be archived rather
than advertised as effective. Do not add `session.permissions:autoaccept` to CLI
as a supposed replacement for server permission rules.

### CLI preferences supersede the old tabs fragment

Retain `theme:{name:aura,mode:dark}`, `animations:true`, `diffs.wrap:word`,
`session:{sidebar:hide,scrollbar:true,thinking:hide}`, and
`tabs:{layout:horizontal,indicators:status}`. Preserve omitted preferences as
omitted rather than baking every upstream default.

Retain the verified dotted IDs and exact alternatives:

```json
{
  "keybinds": {
    "session.tab.previous": "alt+h,alt+up,ctrl+[",
    "session.tab.next": "alt+l,alt+down,ctrl+]",
    "session.message.previous": "ctrl+pageup",
    "session.message.next": "ctrl+pagedown"
  }
}
```

Retire `etc_d/keybind-tabs.json` as server input. Its legacy underscore names and
`ctrl+h`/`ctrl+l` choices must not overwrite the user's newer bindings. Preserve
old `tui.json`, `tui.json.bak`, and `tui.json.bare` as history; current `cli.json`
already exists, so do not trigger/rely on first-run automatic terminal migration.
Do not reactivate its old `opencode-quota-finer` entry.

### MCP adoption: preserve records, keep OpenCode off

Harvest the 22 full legacy records under their existing identities: `beads`,
`chrome-devtools-mcp`, `codanna-mcp`, `context7`, `cratedocs`, `deepwiki`, `drift`,
`github-mcp`, `jj-mcp-server`, `mcp-neovim-server`, `rustdocs-fuser`,
`rustdocs-pipewire-native-spa`, `rustdocs-pipewire-native`, `rustdocs-rfuse3`,
`rustdocs-rustix-uring`, `z-vision`, `z-reader`, `z-search`, `z-read`,
`playwright-mcp`, `playwright-mcp-remote`, and `tmux-mcp`. Convert each full record
to native shape, remove `enabled`, and set `disabled:true`. Retain the two native
`playwright` records (`playwright`, `playwright-chrome`) with `disabled:true` too.

Five live enabled-only `*-git` entries (`chrome-devtools-mcp-git`,
`codanna-mcp-git`, `jj-mcp-server-git`, `mcp-neovim-server-git`, `tmux-mcp-git`)
have no `type` or invocation. Archive these invalid/unsupported tombstones,
not fabricate executable records. Keep real historical records with different
names disabled until an operator intentionally chooses canonical identities.

Initial migration must assert every assembled OpenCode server is disabled.
Independently, new imports should default to disabled membership through F's
CONFIG remote-input policy. Disabled membership omits a record; native
`disabled:true` keeps a configured record disconnected. These are different
states; document which is used. Neither globally changes a raw producer record
or suppresses mcp-cli. Explicit later enabling must be possible; an assembler
that unconditionally forces `disabled:true` forever is not the intended design.

The observed live and deployed records contain **literal credential values** in
some Context7/GitHub/ZAI fields. Do not put captured configs or raw old wrappers
in Git, prompts, or terminal diffs. Preserve originals in the private migration
archive, and use runtime references in new adopted records:

| Field | OpenCode runtime expression |
|---|---|
| Context7 `headers.CONTEXT7_API_KEY` | `{env:CONTEXT7_API_KEY}` |
| GitHub `environment.GITHUB_PERSONAL_ACCESS_TOKEN` | `{env:GITHUB_PERSONAL_ACCESS_TOKEN}` |
| ZAI vision `environment.Z_AI_API_KEY` | `{env:Z_AI_API_KEY}` |
| ZAI remote `headers.Authorization` | `Bearer {env:Z_AI_API_KEY}` |

Keep non-secret arguments, timeouts, environment settings, graphical display
coordinates, URLs and identity names intact unless a producer repair explicitly
supersedes them. Existing `${VAR}` records can use F's declared consumer
reference-adaptation interface; do not source a whole producer `env.export` just
to bake credentials. `{env:NAME}` is OpenCode runtime substitution, not shell
expansion; missing variables become empty. mcp-cli uses its own `${VAR}` runtime
substitution, so it needs a separate consumer mapping, not OpenCode expressions.

The service's current declared ENV allowlist does not contain these MCP credential
names. A shell environment is not proof the systemd server gets them. Connection
enablement later needs a separately approved unit-scoped credential source and a
verified non-empty runtime value; no manager-wide `SYSTEMD_ENV` publication and
no return to loading the deployment identity-bearing env file. Keep the existing
`env-service` / `env-credential` / `LoadCredential` / Zim contracts unchanged here.

## Retired producers and installed-artifact ledger

Paths in this section are observed, not generated cleanup globs. “Retire” means
remove from new declarations/recipes and, on a later authorized cleanup, archive
exact admitted entries after a reference check. No automatic delete hook.

### Producer-side replacement contract for G

| Current producer | New input contract / exact legacy disposition |
|---|---|
| `tasks/compfuzor/gen_mcp.tasks` | Continue emitting raw complete records. Consumer connection policy is not a global producer `disabled:true`. Make render-time non-secret args literal where possible. |
| `context7.src.pb` | Keep raw `etc/mcp.json`. Replace dependency on assembly-time credential expansion through declared consumer reference adaptation; keep key-based/OAuth intent explicit. Existing file presence does not prove authentication. |
| `playwright-mcp.src.pb` | Keep `etc/mcp.json` and `etc/mcp-chrome.json`, browser configs/profiles/display settings. Do not delete `/etc/opt/playwright-mcp-git/mcp/` solely because its name resembles the retired **consumer** directory. |
| `otel-mcp-server.src.pb` | Replace OpenCode-specific `env2mcp` wrapper/config/install path with raw record emission; preserve backend/url arguments and actual invocation. No deployed matching MCP artifact was found beneath the inspected producer `etc`. |
| `rustdocs-mcp-server.src.pb` | Replace `opencode-rustdocs-mcp.json.template`, old generated wrapped per-crate files and cwd-dependent `install-opencode.sh` with raw per-crate records and explicit input delivery. Preserve configured crate/features selection. Five installed wrapped filenames are listed below. |
| `zai-mcp.opt.pb` | Replace `etc/mcp/opencode-zai-*.json.envsubst` and materialized wrappers plus cwd-dependent installer. Keep vision/search/reader/zread as four identities; no credential baking. |
| Other gen_mcp consumers | Raw source `etc/mcp.json` remains useful to mcp-cli and other clients. No machine-wide legacy-producer purge. Cratedocs and Neovim legacy files discovered below require their own owned decision, not deletion by OpenCode's helper. |

### Consumer data: archive after harvesting

Under `/etc/opt/opencode-git/`, retire these from the new input walk:

- `etc_d/`: `autoupdate.json`, `gsd.json`, `keybind-tabs.json`,
  `openai-codex.json`, `permission.json`, `zai-coding-plan.json`, `cors.json`.
  Harvest applicable settings into the native facets above first. `cors.json`
  needs the launch-plane treatment below, not a native application facet.
- Entire explicitly inventoried `mcp/` wrapper collection: `autoupdate.json`,
  `beads.json`, `chrome-devtools-mcp.json`, `codanna-mcp.json`, `context7.json`,
  `cratedocs-mcp.json`, `deepwiki.json`, `drift.json`, `github-mcp.json`,
  `gsd.json`, `jj-mcp-server.json`, `mcp-neovim-server.json`, `mdns.json`,
  `openai-codex.json`, `openrouter.json`, `permission.json`,
  `playwright-mcp.json`, `tmux-mcp.json`, `zai-coding-plan.json`,
  `opencode-rustdocs-mcp-{fuser,pipewire-native-spa,pipewire-native,rfuse3,rustix-uring}.json`,
  `opencode-zai-{vision,web-reader,web-search,zread}.json`, plus local
  `chromedev.sh` and `remove-suffix.sh`. Braces abbreviate this observed finite
  list, not executable shell cleanup patterns.
- `mcp-disabled/`: 25 regular JSON files, consisting of the 19 non-beads/non-drift
  wrapped MCP filenames above plus six suffixed `*-git` variants for
  Chrome DevTools, Codanna, jj, Neovim, Playwright, and tmux. Inventory exact paths when archiving;
  this old directory is not today's `.json.disabled` membership convention.
- `base.json` after replacement, and `create-mcp-symlinks.sh`. The latter is an
  observed old helper creating `mcp-enabled/` links; no `mcp-enabled/` directory
  was present. It must not be rerun.

Retain `mcp-portable/` as the new raw-record input but reconcile its one existing
Playwright member with the initial off policy. Do not blindly preserve this
currently active link as an enabled import. Preserve original aggregate
`opencode.json` and `opencode.json.bak` privately before replacing the aggregate.
New specs supersede `config/default/spec.json`; archive that exact old spec and
the prior `config/instances.json` and `config.spec.json` before refreshing them.
The refreshed index, not any unpruned spec file, selects the current definitions.

### Installed commands: replace declarations, then archive exact stale files

Under `/usr/local/src/opencode-git/bin/`, observed stale candidates are:

```text
mcp-dropin.ts                 mcp-dropin-core.ts
config-remote.ts              links.ts
config-opencode.sh            status-config-opencode.sh
config-toggle.sh              config-processor.sh
enable-mcp.sh                 disable-mcp.sh
enable-opencode-core.sh       disable-opencode-core.sh
```

All have executable bits, but none was executed. Content inspection gives a
specific broken-chain warning: `config-opencode.sh` delegates to
`config.sh opencode ...`, while the installed `config.sh` is now the generic
compositor calling `config-cors.sh`, not the old CONFIG dispatcher. Its argument
contract is incompatible with that chain. Similar old toggles/remote wrappers
re-enter obsolete commands. Archive, do not alias these to a vaguely similar
new command. Use the [fixed toolkit commands](/doc/config/consumer-toolkit.md#old-to-new-command-mapping).

Retain/refresh the stock runtime, `config/{command.mjs,run.sh,processor.sh}`, fixed
`config-*.sh` commands, `config-remote.mjs`, LINKS runtime, and generated named
definition envelopes/status reporters. Do not retire the **name** `config.sh`:
it is now the legitimate generic authored-generator compositor. Its membership
must be regenerated if CORS is removed/repaired. Never identify its role from
its basename alone.

Other observed residue is **not authorized for this cleanup**:

- `cleanup.sh`, old `opencode-cleanup.{service,timer}`, old install-service/timer
  wrappers, and the current `cleanup-tmp` timer family. They need unit/reference
  and activation inspection of their own; no disable/stop/delete here.
- Empty `/etc/opt/opencode-git/opt/opencode-git/{etc_d,mcp}` nested directories.
  Inert residue, not part of this migration's file cleanup.
- Producer-owned `/etc/opt/cratedocs-mcp-git/opencode-cratedocs-mcp.json` and
  `/etc/opt/mcp-neovim-server-git/opencode-mcp-neovim-server.json{,.envsubst}`.
  Record their existence; do not reach outside the admitted consumer ledger.
- User backups, `tui.json*`, `settings.json`, package/lock/node_modules material,
  agent/skill/plugin trees, and `service-.json`, `service-local.json`,
  `service-super.json`. Service config can contain credentials; do not print it
  or mistake it for the registration in `~/.local/state/opencode/`.

### CORS and mDNS are launch-plane issues, not retained server facets

Observed `mcp/mdns.json` is `{server:{mdns:true}}`, and the live user file also
contains legacy `server.mdns`. The V2 migration guide explicitly ignores legacy
`server`. Archive the field; do not claim mDNS remains functional or substitute
new network discovery behavior during this task.

The playbook and `config-cors.sh` claim foreground serve reads top-level
`opencode.json.cors`. In the inspected working source,
`packages/cli/src/server-process.ts` selects `ServiceConfig.read()` **only in
service mode**, otherwise `{}`, and passes `options.cors ?? config.cors` to the
server. `config` there is not the application configuration. The native
application schema has no `cors` key. This is a source-established discrepancy,
not a test of today's binary or LAN access.

Therefore do not label a copied CORS fragment “working V2 config.” Preserve the
origin list privately and offer a separately scoped foreground-launch correction
(explicit supported `--cors` arguments, with deliberate dynamic-host update and
unit restart) or explicitly retire that feature. Writing `service-local.json`
would not repair the existing foreground unit, and changing to `--service`
would alter lifecycle authority. Neither is authorized by a server/CLI file split.

## One-time adoption and cleanup procedure

This procedure is prospective. Rehearse against a disposable HOME and overridden
deployment/ETC paths first. No broad HOME scan and no live helper implementation
is supplied here.

1. **Freeze the migration scope.** Resolve exactly one instance's deployment,
   canonical ETC, XDG user directory and two target filenames. Capture metadata,
   hashes and symlink text, and list exact retirement entries. Record current
   user-file hashes before constructing candidates. Unknown new entries or
   concurrent edits require review, not automatic adoption/deletion.
2. **Make a private no-clobber archive.** Suggested destination:
   `${XDG_STATE_HOME:-$HOME/.local/state}/compfuzor/migrations/opencode-config/<unique-stamp>/`,
   mode 0700. Copy the two live files and old aggregates/specs with private modes;
   preserve original metadata in the manifest. Archive symlinks as links (include
   link text and separately hash any read target), not recursively dereferenced
   producer trees. Do not commit the archive; it includes old literal secrets.
3. **Harvest into private native facets.** Read the live server and CLI files,
   partition as above, preserve full provider/model/plugin option subtrees and
   sequences, convert complete MCP records to disabled native records, and replace
   baked credential values with approved runtime references. Emit an explicit
   unknown/unsupported-key report containing names, not secret values. Never
   automatically accept a lossy conversion. Imported private facets should not be
   playbook-rendered templates that later overwrite hand-maintained choices.
4. **Render new recipes only in isolation.** No legacy wrapped glob in either
   definition. Verify paths/defaults, spec selection, strict JSON, preservation,
   initial MCP off-state, and missing-reference behavior. Stage the refreshed
   runtime and specs under an explicit later deployment approval. Rendering is
   not application validation and not permission to apply to the user files.
5. **Assemble canonical candidates, compare without leaking values.** Use the
   explicit new definitions; validate both before either publication. Comparison
   must include exact provider/model/plugin/keybind/CLI values, array order, no
   leftover singular V1 keys, no unexpected server activation, and unknown-key
   accounting. A jq parse or CONFIG success does not validate plugin loading or
   provider behavior. Avoid stdout/diff operations on old secret-bearing files.
6. **Operator-approved file-copy apply.** Recheck original hashes, real-directory
   identity and no conflicting live `opencode.jsonc`; publish only `opencode.json`
   and `cli.json` atomically as regular files, mode 0600. The definitions have
   separate transactions: if CLI publication fails after server succeeds, restore
   the first file from the private backup before calling this a completed pair.
   Do not seed/copy canonical facet trees into the user's unrelated directories.
7. **Verify application behavior deliberately.** No automatic server restart:
   this service hosts active sessions. Use parent-owned restart/health procedures
   at an agreed boundary, and verify providers/models, plugins, permission rules,
   no connected/config-enabled MCPs, and CLI options. CLI valid edits can reload
   live; server config watching is not proof all existing locations reloaded.
8. **Archive retired entries only after successful adoption.** Recheck their
   hashes/types/link text and references from current specs, bins, catalogs,
   user links and any admitted units. Move exact approved stale entries into
   the private archive, retaining original paths. Do not glob-delete or follow
   symlinks. Fail on drift/new unknown contents. Keep a completed manifest and
   archive; no automatic archive expiry or reconciliation.

Rollback restores only admitted changed files and exact archived paths, refusing
to overwrite a newer edit. Keep the user directory, credential sources, database,
native registration, agents, skills and other ancillary content untouched. Do
not point V1 at converted V2 files. No auth/token rotation, source checkout
cleanup, service registration repair, database migration, or timer churn is
implied by rollback.

An optional future helper should expose separate `plan`, `capture`, `adopt`,
`archive`, and `restore` operations over an explicit manifest. `plan` is read-only;
there is no “discover and clean everything” mode. The manifest binds one instance,
exact source/destination path, kind/hash/link text, facet mapping, approval and
archive receipt. Ordinary CONFIG commands remain the publication engine; the
helper is one-time adoption/archival assistance, not another config compositor.

## Parent handoff and acceptance gates

**Implementation seam:** `CONFIG_DEFINITIONS.server` and `.cli`, one `main` recipe
each, canonical outputs `ETC/opencode.json` and `ETC/cli.json`, user whole-file
copy contexts for the primary only, no directory-link installer, and initially non-automatic install
ownership. Use definition-qualified remote operations; F supplies the actual
schema for default-off import and runtime-reference adaptation. G returns raw
producer artifacts; neither producer nor mcp-cli adopts OpenCode's off policy.
Public commands remain the existing CONFIG surface; no per-facet engine.

**Required isolated tests:** real-directory sentinel preservation; file-only
copy with original hash guard in the adoption procedure; independent definition
selection; no wrapped legacy membership; complete provider/options preservation;
plugin/permission concatenation and last-wins exceptions; exact CLI bindings;
all imported MCPs initially off; explicit later enable works; missing runtime
credential does not trigger eager secret expansion; malformed strict JSON leaves
prior output; archived stale helper does not remain in a generated command chain;
and no service/process/credential/database effects.

Documentation verification for this design and its new reading map passed:
`rkt check --okf` checked two documents, 14 links and 40 sources. This is document
structure/provenance verification, not application or migration verification.

**Decisions still needing the parent/operator:**

1. Accept the concrete facet/input names or choose one consistent replacement;
   preserve the definition/output boundary regardless of naming.
2. Will initial off-state use native disabled records, disabled remote membership,
   or both? Initial migration must cover already-present active portable links;
   a new-import default alone cannot do that.
3. Authorize a separate CORS launch-plane repair or deliberately retire the old
   ineffective generator. Do not silently fold network/lifecycle changes into
   config migration.
4. Choose the exact live-adoption moment, archive location and credential delivery
   before enabling any MCP. No such action was authorized/executed here.

## Cross-references

- [Independent definitions](/doc/config/definitions.md#independent-complete-configs)
  supplies the existing two-definition mechanism; this proposal is a concrete
  OpenCode consumer, not an extension to that engine.
- [Consumer toolkit](/doc/config/consumer-toolkit.md#portable-json-inputs) explains
  placement/reference and transaction semantics; the map above distinguishes
  array placement from wrapped-object replacement.
- [Playwright's adoption evidence](/doc/playwright/README.md#opencode-v2-and-compfuzor-config)
  is the direct precedent for deployment/live divergence and prior application
  verification; its connected status is historical, not today's off policy.
- [mcp-cli's deployment log](/doc/config/log.md#2026-09-26) is both a portable-record
  precedent and a warning that consumer schemas/runtime substitution differ.
- [The unit-env repair](/design/env-pollution/opencode-fix0.glm53fx.md)
  constrains future credential injection: application references must not undo
  the isolation achieved by unit-only ENV.
