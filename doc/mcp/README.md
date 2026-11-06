---
type: Guide
title: Portable MCP producers and client receivers
description: Declare one or several service records with gen_mcp, register them explicitly with CONFIG consumers, and keep client activation and runtime credentials separate.
resource: /doc/mcp/README.md
status: active
generated: {by: 'model:openai/gpt-6-astra', at: 2026-10-31}
sources:
  - resource: opencode://ses_e51cfb7f9ffei4Dc8FpjNBo9Gn
    title: Connect portable guidance to the implemented opt-in registry workflow
  - resource: /doc/mcp/registry.md
    title: Exact advertised CONFIG receivers and guarded direct MCP fanout
  - resource: opencode://ses_e6f388578ffemMmH20EsZweC2I
    title: Commission producer modernization, review portable argument/reference behavior, and integrate the Context7 two-client pilot
  - resource: /tasks/compfuzor/gen_mcp.tasks
    title: Single-record shorthand and named connection records
  - resource: /context7.src.pb
    title: Hosted Context7 with optional runtime bearer reference
  - resource: /playwright-mcp.src.pb
    title: Local browser commands and separately configured profiles
  - resource: /mcp-cli.src.pb
    title: Active-by-default CLI receiver and native command/environment projection
  - resource: /amp.opt.pb
    title: Amp receiver with literal amp.mcpServers placement and env renaming
  - resource: /tests/integration/amp_config.test.py
    title: Real amp recipe assembled at an isolated receiver
  - resource: opencode://ses_e66e8bb4effex0EvsysmJpr0IN
    title: Verify amp's native settings schema from the installed CLI and modernize amp.opt.pb
  - resource: /doc/opencode/config.md
    title: Default-off OpenCode receiver, adoption and assemble/apply workflow
  - resource: /tests/integration/mcp_servers.test.py
    title: Isolated producer generation and invalid declaration coverage
  - resource: /tests/integration/context7_consumers.test.py
    title: Real Context7 record consumed by both client recipes
  - resource: opencode://ses_e66e8bb4bffe6tA83NeIWhZ1jX
    title: Deployed-path proof of the fresh producer-to-receiver chain (2026-11-01)
---

# Producer data, consumer selection

`gen_mcp.tasks` contributes portable records to `ETC_FILES`. It does not modify
OpenCode or another client. A consumer explicitly registers a record with its
CONFIG input, chooses a name, assembles its native representation, and applies
the output. These use the existing CONFIG runtime, not a separate MCP installer.

For opt-in cross-deployment discovery and direct fanout, see the
[advertised MCP receiver guide](./registry.md). It reuses these portable records
and receiver-owned CONFIG translations. Ordinary generated install cutover is
not part of that first usable build.

## One service

For a remote service:

```yaml
MCP_URL: https://mcp.example.test/mcp
MCP_HEADERS:
  Authorization: 'Bearer ${DOCS_API_KEY}'
```

For a local process:

```yaml
MCP_COMMAND: [node, '{{REPO_DIR}}/server.js']
MCP_ENV:
  DISPLAY: ':0'
  API_TOKEN: '${API_TOKEN}'
```

Both emit `etc/mcp.json`. Declare only one of `MCP_URL` and `MCP_COMMAND` in the
shorthand. Local `MCP_ENV` may also be a list of names, producing `${NAME}`
references for those values. Remote headers belong with `MCP_URL`.

Legacy `ENV.mcp_arg_*` declarations append `--flag=value` arguments. Declared
static values are rendered into argv, so a profile path or channel does not
depend on exporting a synthetic variable into the consuming process. An explicit
`${NAME}` value remains a runtime reference. Prefer explicit command arrays or
the service's own configuration file when expressing complex arguments.

## Several services

```yaml
MCP_SERVERS:
  docs:
    type: remote
    url: https://mcp.example.test/mcp
  browser:
    type: local
    command: [node, '{{REPO_DIR}}/cli.js', --config, '{{ETC}}/browser.json']
    environment: {DISPLAY: ':0'}
```

These become `etc/mcp/docs.json` and `etc/mcp/browser.json`. A collection may
coexist with shorthand where an existing single-record path is retained. Names
are filename-safe identities. Records carry connection data; producer-side
`enabled`/`disabled` fields are rejected. The consumer owns activation.

Use the producer playbook's native browser/service configuration for profiles,
paths and runtime behavior. A service being represented in JSON does not prove
its executable, endpoint or credentials work.

## Context7 pilot

`context7.src.pb` describes the hosted `https://mcp.context7.com/mcp` endpoint.
It no longer runs a global package installation for that remote connection.
The default record needs no credential. Setting
`CONTEXT7_AUTHENTICATED=true` emits an `Authorization: Bearer ${CONTEXT7_API_KEY}`
header reference; the receiving process must supply that key at runtime.

Import the same `etc/mcp.json` separately into each receiver:

```sh
/usr/local/src/opencode-git/bin/config-remote.mjs put mcp-portable \
  /usr/local/src/context7-git/etc/mcp.json context7.json
/usr/local/src/mcp-cli-git/bin/config-remote.mjs put mcp-portable \
  /usr/local/src/context7-git/etc/mcp.json context7.json
```

| Consumer | Projection | New registration | Runtime references |
|---|---|---|---|
| OpenCode | `mcp.servers.context7` | Registered, assembled `disabled: true` | `${NAME}` translated to `{env:NAME}` |
| philschmid/mcp-cli | `mcpServers.context7` | Active membership | `${NAME}` retained |
| Sourcegraph Amp | `amp.mcpServers.context7` | Active membership | `${NAME}` retained literally; amp expands nothing |

OpenCode keeps every registration visible but disconnected (assembled with
`disabled: true`); connect one on the fly through `/mcps`:

```sh
/usr/local/src/opencode-git/bin/config-remote.mjs put mcp-portable \
  /usr/local/src/context7-git/etc/mcp.json context7.json   # registered, disconnected
/usr/local/src/opencode-git/bin/config-remote.mjs disable mcp-portable context7.json   # truly off
/usr/local/src/opencode-git/bin/config-assemble.sh --context canonical server
/usr/local/src/opencode-git/bin/apply-config.mjs --strategy copy server
/usr/local/src/mcp-cli-git/bin/publish-config.mjs --strategy copy
```

Remote put/enable/disable rebuild the selected canonical recipe. Publication
applies those bytes to the receiver; loading them in a running application is
another operation. Re-registering an existing source preserves its membership
state. Visible-disconnected injection is an OpenCode receiver policy, not a
portable-record flag or a default imposed on other clients.

For Playwright, the OpenCode command array and `environment` pass through; the
mcp-cli and amp receivers split it into `command` plus `args` and rename
`environment` to `env`. Amp additionally addresses its one literal
`amp.mcpServers` root settings key as a segment list (`at: ["amp.mcpServers"]`)

Amp's harvested authenticated records (context7, github) therefore carry
literal credentials today: amp performs no runtime substitution, so references
would break auth. Those portable records and the published settings are
mode 0600; convert them to references only if amp gains substitution support.
— its loader reads dotted root keys, not nested objects — and it keeps
`${NAME}` references literally, expanding nothing at launch. Both consumers
preserve literal display values. The same browser
profile should not be opened concurrently by competing clients.

The old client-specific Otel, Rustdocs and Z.ai wrapper generators/installers
are replaced by portable records. Old installed artifacts require deliberate
cleanup; new playbook runs do not prune them. See the
[OpenCode cleanup inventory](/design/opencode-config/cleanup0.gpt61sol.md#retired-producers-and-installed-artifact-ledger)
and [CONFIG receiver operations](/doc/config/consumer-toolkit.md#portable-json-inputs).

Producer output names after modernization:

| Producer | Record |
|---|---|
| Context7 | `etc/mcp.json` |
| Playwright main | `etc/mcp.json` |
| Playwright Chrome | `etc/mcp/playwright-chrome.json` (replaces `etc/mcp-chrome.json`) |
| Otel | `etc/mcp.json` |
| Rustdocs | `etc/mcp/rustdocs-<crate>.json`, from the declared `CRATES` list |
| Z.ai | `etc/mcp/z-vision.json`, `z-search.json`, `z-reader.json`, `z-read.json` |

## Full disposition (2026-11-01)

What actually happened to every MCP producer, and where each is registered
today. "Already portable" producers needed no playbook change: gen_mcp
shorthand already emitted `etc/mcp.json`; their retired OpenCode-wrapper copies
under the old consumer `etc/mcp/` trees were archived by the sweep, and live
registrations moved to the fresh receivers.

| Producer | Repo change | Deployed record | amp | mcp-cli | OpenCode |
|---|---|---|---|---|---|
| context7 | hosted refresh, opt-in auth | fresh | live | live | registered (disconnected) |
| cratedocs | none (already portable) | fresh; wrapper archived | — | — | — |
| deepwiki | none | current | live | — | — |
| drift | none | current | live | — | — |
| github-mcp | none | current | live (literal cred) | — | — |
| jj-mcp-server | none | current | live | — | — |
| mcp-neovim-server | none; deployed wrapper archived | fresh | live | — | — |
| rustdocs | `CRATES` → per-crate records | 2 fresh | — | — | — |
| tmux-mcp | none | current | live | — | — |
| codanna-mcp | none | current | live | live | — |
| chrome-devtools-mcp | none; gen_mcp literal-args fix | re-rendered 2026-11-01 (was `${MCP_ARG_*}`-stale) | — | — | — |
| beads | none; gen_mcp `ENV:True` crash guard | current | live | — | — |
| otel | portable record + `BACKEND_*` env | fresh | — | — | — |
| zai | four `z-*.json` records | fresh | — | — | — |
| playwright | chrome → named collection | fresh ×2 | live | — | — |

The OpenCode receiver holds every producer-backed registration (2026-11-02:
20 servers), each assembled `disabled: true` — visible in `/mcps`, connectable
on the fly, omitted only by an explicit membership disable. The pending personal
adoption in `doc/opencode/config.md` remains the gate before the running server
sees any of this. The private capture holds prior records that lack a current
producer. Sweep receipts with per-file manifests: each deployment's
`var/archive/*-retired/` and
[`cleanup-receipt0.glm53max.md`](/design/opencode-config/cleanup-receipt0.glm53max.md).

## Verification

The isolated cross-client test renders the real Context7 playbook, registers its
record with both real client recipes, proves OpenCode starts inactive while
mcp-cli starts active, and applies both files into a disposable HOME. Refreshing
the same producer with authentication enabled preserves selection and yields
client-native references without a key in the test environment. No network
connection or live user configuration is needed for that test.

A separate credential-free live smoke test through installed mcp-cli succeeded
at tool discovery, library lookup, and documentation retrieval. Authentication
with a real API key and activation in the running OpenCode server are not claimed
by those receipts.

### Deployed-path proof (2026-11-01)

The whole modernized chain was then proven live on the deployed paths, fresh:
`context7.src.pb` and `mcp-cli.src.pb` were re-rendered with the
repository/package/module/systemd-thunk/bin-run bypasses (the existing
`node_modules`/`dist` stood in for the skipped `bun install`/build runs), the
fresh credential-free producer record — exactly `type: remote` plus the hosted
URL, no headers — was registered with `config-remote.mjs put mcp-portable`,
assembled with `config-assemble.sh --context canonical`, and published with
`config-publish.sh --strategy copy`. The `~/.config/mcp/mcp_servers.json`
receiver transitioned from a deployment symlink to a copied regular file,
byte-identical to the canonical output, and the `mcpServers.context7` entry
matches the producer record verbatim (url only: no args, no env). With the
installed `mcp-cli` binary reading that default receiver — no `-c` flag —
`mcp-cli info context7` listed exactly `resolve-library-id` and `query-docs`,
and a live `resolve-library-id` call for `nodejs` returned `/websites/nodejs_api`
and `/nodejs/node` among its library matches. `config-assemble.sh --check`
exits 0 in both the user and canonical contexts: the published receiver and
the canonical output are byte-stable against reassembly. Retired
pre-modernization artifacts (the `etc/mcp/` wrapped fragments, the
intermediate assembly and spec) were archived under each deployment's
`var/archive/` with manifests instead of deleted. The authenticated
(`CONTEXT7_AUTHENTICATED=true`) path of this deployed chain remains untested.
