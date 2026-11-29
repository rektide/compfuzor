---
type: ResearchEvidence
title: Compfuzor's Zim and MCP discovery evidence
description: Follow native producer artifacts from playbook to deployment, distinguish advertisement from consumer selection and actual use, and bound what a read-only viewer can claim.
resource: /packages/cozimer/design/discovery/compfuzor0.gpt62sol.md
status: draft
generated: {by: 'model:openai/gpt-6.2-sol', at: 2026-11-24}
sources:
  - resource: 'opencode://ses_df478810fffeHnX0a3rSJU5Lfg'
    title: Read Compfuzor's generators and history; inspect representative /opt deployments without invoking them
  - resource: 'file:///home/rektide/comp/tasks/compfuzor/gen_zim.tasks'
    title: Zim synthesis, user import bridge and host assembly artifacts
  - resource: 'file:///home/rektide/comp/library/filter_plugins/registry_compile.py'
    title: Exact Zim provider descriptor and passive registration endpoints
  - resource: 'file:///home/rektide/comp/files/zim/runtime.ts'
    title: Consumer import inventory and host activation boundaries
  - resource: 'file:///home/rektide/comp/tasks/compfuzor/gen_mcp.tasks'
    title: Portable MCP payload generation and opt-in offer packaging
  - resource: 'file:///home/rektide/comp/doc/mcp/registry.md'
    title: Native delivery and visibility boundary for advertised MCP offers
---

# Compfuzor's Zim and MCP discovery evidence

**Conclusion:** start with the artifacts emitted by Compfuzor, but do not treat
any one directory as *the* roster. A deployment can offer a fragment that no
shell selects; a Zim host can assemble a fragment from a producer that has no
current registration; an MCP receiver can include a record without connecting it.
The Zim generator's “MCP-style” comment describes the producer/receiver pattern,
not a dependency on the Model Context Protocol or shared activation semantics.

**Scope:** static source, history and bounded readback on 2026-11-24, from
`~/comp` → `~/src/compfuzor`, at Git HEAD
`1641e1a9d769811509d066a669d64f24711b8d2e`. The checkout had unrelated
changes; no evidence below depends on those changes. The names and counts in
the deployment section are observations of one machine, not valuations of all
profiles or a claim that deployed artifacts match this revision. Inspected
metadata, selected JSON structure and booleans, and Zim text as inert data. No
playbooks, installers, status scripts, shells/plugins from these deployments,
or client/service probes were run; no payload or environment values are quoted.

## ZIM_* declarations to files

1. **Render.** [`tasks/compfuzor.includes:79–99`][task-order] imports the MCP
   generator independently; environment and CONFIG synthesis precede Zim. In
   [`tasks/compfuzor/gen_zim.tasks:36–140`][zim-gen], `ZIM_MODULE` and
   `ZIM_MODULES` combine with optional generated modules for `ZIM_ENV` and
   `ZIM_ARRAYS`. `ZIM_ENV` projects only explicitly named keys out of effective
   `ENV`/`ENV_LIST` plus priority overrides (missing keys are errors); it is not
   an import of every key in `env.export`. `ZIM_ARRAYS` provides native Zsh
   arrays, including `path` tied to `PATH`. For both, a nonempty current value
   takes precedence unless `COMPFUZOR_ENV_OVERWRITE` matches. `_NAME`/`_PHASE`
   variants of the two knobs override generated names and placement. Nested
   values are templated at the synthesis task (`template_value`); surviving
   Jinja markers in emitted fields are rejected. `ZIM_BYPASS` gates generation;
   the presence of `ZIM_HOST`, not a truthy value check, selects host behavior.
2. **Write.** [`library/filter_plugins/zim_fragment.py:177–388,486–682`][fragment]
   normalizes strings or mappings. A fragment is normally comments plus
   `zmodule …`; a bare module name, repository, or absolute path may be the
   source. A `.zsh` source or `file: true` renders to
   `zim-modules/<name>/init.zsh`; generated env, arrays, aliases, functions and
   completions can use the same module layout. Completions can have their own
   `functions/` files. Disabled local entries still have a declaration but do
   not cause an `init.zsh` to be emitted (an old file may still exist).
   The `ETC_FILES` names are **relative to `ETC`**, compiled by
   [`tasks/compfuzor/compile_artifacts.tasks:1–22`][compile-artifacts]. As
   [Compfuzor's guidance][comp-guidance] explains, system `.opt.pb` defaults
   to `/opt`, `.src.pb` to `/usr/local/src`, `.etc.pb` to `/etc/opt`; a
   deployment's `etc` often aliases `/etc/opt/<NAME>`, while an `.etc.pb` owner
   can have `ETC` equal to `DIR`. These are defaults, not discovery boundaries.
3. **Classify by layout.** Contributor files live at
   `ETC/zim/<channel>/{active,disabled}/NN-name[-description].conf`; host-authored
   inputs live directly in `ETC/<channel>.d/` as `.conf` or `.conf.disabled`.
   `zimrc` (interactive) is the default channel; `zimenv` is early (including
   noninteractive startup). Filenames carry two-digit sort phases: `core` 20,
   `prompt` 40, `tools` 55, `completion` 70, `late` 85, or explicit 00–99.
   `enabled` defaults to true. Channel plus complete filename, not just
   module basename, identifies a fragment slot; same channel/filename across
   states is a conflict. Filename `name` is not authoritative for the upstream
   module name or path; don't try to reverse the optional description from a
   hyphen-separated filename.

## Three different mechanisms called registration

| Mechanism | Durable evidence | What it does **not** mean |
|---|---|---|
| Zim producer offer | `ETC/zim-provider.json` v1: producer `id`, exact `fragments[]` with `channel`, `name`, `path`, `enabled`; an optional explicit registration link in `compfuzor/zim/providers.d/<id>.json` | Neither a selected host nor an imported fragment |
| Zim host locator | `<XDG_CONFIG_HOME>/zsh/zimfw.conf` by default, a symlink to the host's canonical `ETC/zimrc`; `zim.spec.json` describes the host and its contexts | Not a provider registry or a per-shell module inventory |
| Consumer acceptance | Exact input slots, native assembled output, and separately projected/applied startup or client files | An input slot need not have reached assembly; assembled bytes need not have reached a running shell/client |

**Offer.** [`library/filter_plugins/registry_compile.py:26–50`][registry-compile]
adds owner-held `zim-provider.json` for nonhost generators and passive
`register-zim-provider.sh` / `status-zim-provider.sh` commands (`run: false`,
`compose: false`, user scope). The runtime validator
[`runtime/zim/registry.ts:6–53`][zim-registry] requires v1, absolute paths,
safe filenames and unique channel/fragment pairs. It distinguishes optional
*offer-level* `enabled` from each fragment's initial state. The shared
[rendezvous policy][registry-policy] has user XDG data roots below user XDG
config roots with mask layers interleaved per config root, and a distinct
system audience. An active reference, `.json.disabled`, descriptor-level
`enabled:false`, and a higher `/dev/null` mask are separate facts; disabling
or masking a registration does not revoke native inputs. Registration is
not run just by rendering the offer. The registry reads declarations; it
does not scan the contributor's disk for unlisted payloads.

**Host selection and import.** The generated user bridge in
[`gen_zim.tasks:142–218`][zim-bridge] first uses `ZIM_HOST_DIR`, otherwise
tries `ZIM_CONFIG_LINK` then the conventional user locator (resolving it and
checking candidate installer paths), finally falls back to `/opt/zim-main`.
It calls one host's `install-zim-context.sh` and can pass a context. That host
imports **from the supplied deployment directory**, scanning
`etc/zim/<channel>/{active,disabled}/*.conf`, not enumerating the provider
registry or consuming `zim-provider.json`. [`files/zim/runtime.ts:227–296`][zim-import]
accepts files and symlinks, rejects same-channel duplicate slots and passes
`initiallyDisabled` to CONFIG `putInput`; [`files/config/inputs.ts:162–211`][inputs]
preserves a consumer's already chosen active/disabled spelling. It assembles
and builds touched channels; this is not the full install. The separately
invoked [`files/install-zim-donor.sh:1–28`][donor] promotes sources into
**canonical** inputs, not the user's inputs. It is not an automatic side
effect of user import. A newer renderer tombstones `install-zimfw.sh` for
contributors, but that old installer name survives on older deployments.

**Complete install.** [`zim.opt.pb:13–88`][zim-host] binds the two channels to
ordered CONFIG block inputs and a user context with separate outputs and
startup wiring. [`zim_context_compile.py:125–165`][zim-context] writes
`zim.spec.json` v2 and references the exact CONFIG definition; previous v2
artifacts can lack `configSpec` and use `etc/config.spec.json` by runtime
fallback. [`files/zim/runtime.ts:142–225,298–317`][zim-install] selects the
context, publishes/assembles configs, projects loaders/wiring and builds caches,
then publishes the host locator subject to registry preflight/skip. These
stages have distinct results; config publication can be skipped and registry
link publication can fail or be bypassed. The projected loader/cache/status
is disk-level evidence, not telemetry for an existing Zsh process. The
alternative [`zim2.opt.pb`][zim2-host] has its own configured locator under
`zsh/zim2/`; mere presence of a `zim2` deployment does not make it the
default target of a contributor import.

## MCP: similar offer, different consumer semantics

- **Portable payload only.** [`tasks/compfuzor/gen_mcp.tasks`][mcp-gen]
  emits `ETC/mcp.json` from one `MCP_COMMAND` (local argv, optional `MCP_ENV`)
  *or* `MCP_URL` (remote, optional `MCP_HEADERS`). `MCP_SERVERS` adds
  `ETC/mcp/<id>.json` records and can coexist with shorthand. Portable records
  do not encode producer-side activation; connection descriptions can contain
  secrets even without an `environment` field (argv, URL, headers). Do not
  expand runtime references to inventory a record.
- **Explicit portable import.** [`doc/mcp/README.md:39–49,102–141`][mcp-guide]
  documents explicit CONFIG inputs; [`opencode.src.pb:889–933`][oc-config]
  writes `mcp.servers.<id>` and defaults enrolled records to `disabled:true`.
  [`mcp-cli.src.pb:14–50`][mcp-cli] and [`amp.opt.pb:24–58`][amp] assemble
  into different client-native shapes without that default. A CONFIG-disabled
  membership slot can omit the record entirely; OpenCode's native disabled
  record stays visible but does not connect by default. Assembly, publication,
  application loading, connection/authentication, and actual calls are distinct.
  The [OpenCode V2 MCP guide][oc-mcp] independently distinguishes configured
  `disabled:true` from runtime disconnect, which does not alter configuration.
- **Separate opt-in fanout.** [`library/filter_plugins/config_registry.py`][mcp-compile]
  compiles `MCP_REGISTRY` into `ETC/configs/mcp/provider.json` referencing exact
  portable records (no payload copies); `CONFIG_RECEIVERS` can advertise an
  exact CONFIG definition/recipe/input/context in
  `ETC/configs/mcp/consumers/<audience>/<id>.json`. Render alone does not
  publish either. The collections are `configs/mcp/providers.d` and
  `configs/mcp/consumers.d` under the Compfuzor registry roots. The explicit
  `mcp install-offer` path can pick compatible advertised receivers, admit
  exact records, and assemble canonical outputs; ordinary portable manual
  imports do not require these descriptors. See the [MCP registry guide][mcp-reg]
  and [`runtime/configs/mcp/invocation.ts`][mcp-invoke]. Delivery does not run
  another client publication, reload, or probe. A consumer symlink to the
  canonical output can see changed bytes without another publish; an
  independent copy cannot. `--force-enable` is only registry admission for
  that invocation; it does not change membership, masks, or connection state.

## Bounded deployment observations

Paths below are shown through their observed `/opt` exposure unless noted.
“Present” means the named file was readable or resolved to an existing file;
it does not establish successful activation, installation history, or health.

| Observed | What this proves, and its limit |
|---|---|
| `/opt/zim-main/etc` → `/etc/opt/zim-main`; v2 `etc/zim.spec.json` references `etc/config/zim/spec.json` in the owner tree; `etc/config.spec.json` also exists. The account's default XDG `zsh/zimfw.conf` resolves to `/etc/opt/zim-main/zimrc`. Canonical `zimrc.d` contained 38 `.conf` slots (2 symlinks) and 30 `.conf.disabled` slots (e.g. `40-agnoster.conf.disabled`); `zimenv.d/20-zim-mise.conf` was present. | Genuine host artifacts and a default locator. These are canonical slots, not a count of loaded modules or even of assembled declarations. The current recipe's `25-user-bin.conf` was not observed on disk here. |
| `/opt/zim2-main/etc` → `/etc/opt/zim2-main`; `etc/zim.spec.json` is v2 with no `configSpec` member; `etc/config.spec.json` exists. Canonical `zimrc.d` had 34 `.conf` and 30 `.conf.disabled`. The conventional `zsh/zim2/zimfw.conf` was not present in the current account's XDG config root. | A second, older-shaped host is installed; cannot infer it is selected, never used, or not reachable using another context or root. |
| [`term-preserver.opt.pb:105–112`][tper] declares phase-55 `tper` from a repository shell directory. `/opt/term-preserver-git/etc/zim/zimrc/active/55-tper.conf` is named in its v1 `etc/zim-provider.json` (`enabled:true`); passive register/status and current user installer are present. `tper` was not found in the two inspected canonical `zimrc` outputs. | Non-MCP offer present, no acceptance demonstrated in those canonical outputs. Absence there is not evidence about other contexts. A repository directory reference need not have an `ETC/zim-modules` directory. |
| [`atuin.src.pb:95–99`][atuin] declares `atuin-emergency`; `/opt/atuin-git` → `/usr/local/src/atuin-git`, with `etc/zim/zimrc/active/56-atuin-emergency.conf`, `etc/zim-modules/atuin-emergency/init.zsh`, and `bin/install-zimfw.sh`, but no `etc/zim-provider.json`. | An older non-MCP contribution is discoverable from fragments even when no manifest was emitted. `atuin.opt.pb` is a separate recipe; the similar name doesn't identify the same fragment or owner. |
| `/opt/opencode-git/etc/zim-provider.json` names `54-opencode-git-env.conf` and `55-opencode-client-args.conf`; both payloads exist. The same producer's channel directory also contains `55-opencode-git-env.conf` and `55-opencode-service.conf`, with older flat `.conf` files under `etc/zim/` as well. `/opt/zim-main/etc/zimrc.d/` links to the two **unlisted** channel files, and their exact fragment text was found in the canonical assembled `etc/zimrc`. | A coexisting manifest, observed disk inventory, and actual canonical consumption are not interchangeable. The unlisted paths are residue relative to the present descriptor; their presence in assembled output is real, not a reason to hide them as irrelevant or assume an approval decision. |
| [`deepwiki.opt.pb`][deepwiki] → `/opt/deepwiki-main/etc/mcp.json` (portable remote); [`cratedocs-mcp.src.pb`][cratedocs] → `/opt/cratedocs-mcp-git/etc/mcp.json` (portable local, through `/usr/local/src`); [`zai-mcp.opt.pb`][zai] → `/opt/zai-mcp-main/etc/mcp/z-{read,reader,search,vision}.json` (named output). No opted-in offer descriptor was found at the canonical path in these samples. | Portable producer payloads are deployed even without rendezvous advertisements. File/record shape is not availability of a process, endpoint, or credential. |
| `/opt/glm-mcp-opt/etc/mcp/opencode-glm-mcp.json` is one of five `opencode-*.json` files there; the sampled record is a native wrapper with top-level `mcp`, not a portable record. `/opt/zai-mcp-opt/etc/mcp/` exists but was empty, unlike `zai-mcp-main`. | Legacy-looking deployed residue: recognize as a wrapper shape or unsupported artifact, not a portable service merely because it sits under `etc/mcp/`. No claim here about who still uses it or its exact generating revision. |
| `/opt/mcp-cli-git/etc/mcp-portable/context7.json` → `/etc/opt/context7-git/mcp.json`; that target exists and the receiver's `etc/mcp_servers.json` has `mcpServers.context7`. `/opt/opencode-git/etc/opencode.json` contains `mcp.servers.context7`; all 21 records in that canonical output were `disabled:true`. The account's XDG `opencode/opencode.json` was a regular file with 25 such records, 24 explicitly disabled. | Native enrollment and canonical assembly are observable, and the account's file can differ from the canonical one. Neither count is a loaded-client or connection inventory. |
| `/opt/context7-git` and `/opt/playwright-mcp-git` were dangling aliases; the actual `/usr/local/src/context7-git/etc/mcp.json` and `/usr/local/src/playwright-mcp-git/etc/mcp.json` were present. The latter `/opt` alias targeted a missing `.test-agent` render location. | An `/opt` scan alone gives both false negatives and bad candidates. Do not recursively mine staging trees or assume the deployment name is a verified owner. |

The conventional per-user XDG **home** data/config collection directories for
Zim providers and MCP providers/consumers were absent in this snapshot.
No claim is made about other XDG roots, masks, system policy roots, alternate
accounts, or explicit policies. Manifest + registration script proves neither
the presence nor the absence of an actual registration somewhere else.

## History that changes how to read the disk

These are transitions in source, not stamps for the installed files:

| Compfuzor commit | Reader-relevant transition |
|---|---|
| [`12d8c91f`][h-start] (2026-07-22), [`df01cfe2`][h-channel] and [`2cf94574`][h-split] (2026-09-01) | Initial Zim generator used flat `etc/zim/` and `etc/zim-disabled/`; later writers added named channels and split `zimenv`/`zimrc` instances. Preserve flat artifacts as legacy evidence, not current import inputs. |
| [`b8c26e25`][h-offer] (2026-10-07), [`c17892ef`][h-user] (2026-10-16), [`bdfe508b`][h-promote] (2026-11-05) | Exact passive owner rendezvous; one named user import target (`install-zim-user.sh`); ordinary `zim.opt.pb` adopts verified gen2 behavior. The [cutover report][cutover] documents an earlier case where a provider fragment existed but the user import had not been completed. |
| [`00b893c7`][h-portable] (2026-09-26), [`ec35fd90`][h-named] (2026-10-31), [`beeaadd0`][h-mcp] (2026-11-06) | MCP replaces client-specific adapter bins with portable CONFIG input, adds named records, then adds explicit offers/exact receivers. [Producer guidance][mcp-guide] warns that rendering doesn't prune old wrapper artifacts. |

## Implications for a viewer-first Rust tool

- **Represent separate claims, not one `active` flag.** Suggested labels:
  `declared`, `payload present`, `advertised` (with effective participation),
  `offered enabled/disabled`, `selected in <context>` (active/disabled input
  spelling), `in assembled output`, `published`, `cache/loader evidence`.
  If using `available` as a view, define it as present payloads within the
  observed roots, with separate filters for advertised or selected; it is
  not a claim of executable, connection, or command readiness.
  `Loaded`, `connected`, and especially `used` require additional evidence;
  default them to *not observed*, not false. Neither generator supplies a
  universal usage record, invocation history, supported capability list, or
  guarantee that the current shell's environment accepted a value. “Usage”
  as instructions may be a playbook README/comment or external module doc,
  not a required manifest field; keep it separate from runtime usage.
- **Prefer exact descriptors and context evidence; reconcile rather than
  overwrite.** Read known schemas, offer paths and discovered host bindings.
  Record each evidence edge separately with scope, link path and physical
  target. Distinguish missing, inaccessible, dangling, malformed, conflicting,
  active slot, disabled slot, masked, and unlisted residue. A descriptor is
  authoritative for what it offers, not for everything another importer may
  see. Don't suppress unregistered host-authored entries or conflate phases,
  channels, identically named fragments from independent owners, or file copies
  and links. Copies can lack provable producer provenance.
- **Use bounded fallback adapters, not a recursive index or shell evaluator.**
  Accept declared roots/hosts, standard scoped locators, v2 `configSpec` and its
  compatibility fallback, and a bounded optional deployment scan for missing
  descriptors, with provenance for *why* an artifact is listed. Report flat
  legacy layouts and native MCP wrappers without converting them or treating
  them as current offer inputs. Do not resolve arbitrary shell expressions;
  conservative `zmodule` token inspection plus a raw/deferred status is enough
  for unsupported syntax. No sourcing, templating, plugin reads at startup,
  network checks or activation commands in the viewer's default path.
- **Default to safe summaries.** Typed JSON and file metadata are sufficient
  for paths, identity, transport category, shape, slot and link observations.
  Do not expose argv, URLs, headers, environment maps, or raw shell snippets in
  default terminal/JSON output or diagnostics. Resolve/check symlinks with
  bounds, read only expected regular files, and preserve permission errors;
  do not open `/dev/null` masks as manifests or chase unknown links into user
  secrets. Make a synthetic mixed-generation fixture from these shapes rather
  than copying production configuration bytes.

[task-order]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/tasks/compfuzor.includes#L79-L99
[zim-gen]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/tasks/compfuzor/gen_zim.tasks#L36-L140
[fragment]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/library/filter_plugins/zim_fragment.py
[compile-artifacts]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/tasks/compfuzor/compile_artifacts.tasks#L1-L22
[comp-guidance]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/AGENTS.md#L53-L66
[registry-compile]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/library/filter_plugins/registry_compile.py#L26-L50
[zim-registry]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/runtime/zim/registry.ts#L6-L53
[registry-policy]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/runtime/registry/policy.ts#L21-L46
[zim-bridge]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/tasks/compfuzor/gen_zim.tasks#L142-L218
[zim-import]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/files/zim/runtime.ts#L227-L296
[inputs]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/files/config/inputs.ts#L162-L211
[donor]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/files/install-zim-donor.sh#L1-L28
[zim-host]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/zim.opt.pb#L13-L88
[zim-context]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/library/filter_plugins/zim_context_compile.py#L125-L165
[zim-install]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/files/zim/runtime.ts
[zim2-host]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/zim2.opt.pb
[mcp-gen]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/tasks/compfuzor/gen_mcp.tasks
[mcp-guide]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/doc/mcp/README.md
[oc-config]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/opencode.src.pb#L889-L933
[mcp-cli]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/mcp-cli.src.pb#L14-L50
[amp]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/amp.opt.pb#L24-L58
[oc-mcp]: https://opencode.ai/v2/docs/mcp-servers
[mcp-compile]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/library/filter_plugins/config_registry.py
[mcp-reg]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/doc/mcp/registry.md
[mcp-invoke]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/runtime/configs/mcp/invocation.ts
[tper]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/term-preserver.opt.pb#L105-L112
[atuin]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/atuin.src.pb#L95-L99
[deepwiki]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/deepwiki.opt.pb
[cratedocs]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/cratedocs-mcp.src.pb
[zai]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/zai-mcp.opt.pb
[h-start]: https://github.com/rektide/compfuzor/commit/12d8c91f
[h-channel]: https://github.com/rektide/compfuzor/commit/df01cfe2
[h-split]: https://github.com/rektide/compfuzor/commit/2cf94574
[h-offer]: https://github.com/rektide/compfuzor/commit/b8c26e25
[h-user]: https://github.com/rektide/compfuzor/commit/c17892ef
[h-promote]: https://github.com/rektide/compfuzor/commit/bdfe508b
[cutover]: https://github.com/rektide/compfuzor/blob/1641e1a9d769811509d066a669d64f24711b8d2e/doc/config/gen2-cutover.md#L156-L167
[h-portable]: https://github.com/rektide/compfuzor/commit/00b893c7
[h-named]: https://github.com/rektide/compfuzor/commit/ec35fd90
[h-mcp]: https://github.com/rektide/compfuzor/commit/beeaadd0
