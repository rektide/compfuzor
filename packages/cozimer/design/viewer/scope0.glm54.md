---
type: Proposal
title: All kinds, shallow — the first slice beyond Zim
description: Measured state of Compfuzor's rendezvous registry on the discovery host, the operator's scope decisions, and the plan for a kind-agnostic listing with a handoff for implementation.
resource: /packages/cozimer/design/viewer/scope0.glm54.md
status: draft
generated: { by: "model:zai-coding-plan/glm-5.4", at: 2026-11-25 }
sources:
  - { resource: "opencode://ses_df34f1b93fferuUVPPEqI72dyQ", title: "Build and install — deploy cozimer, add its compfuzor playbook, measure the registry and record the scope decisions" }
  - { resource: /packages/cozimer/design/viewer/reader0.gpt62a.md, title: "The viewer proposal this slice follows" }
  - { resource: /packages/cozimer/design/discovery/compfuzor0.gpt62sol.md, title: "Producer and registry research at Compfuzor 1641e1a9" }
  - { resource: "https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/runtime/registry/README.md", title: "Rendezvous registry: roots, state, registration and administration" }
  - { resource: "https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/runtime/registry/policy.ts", title: "Root order for the user and system scopes" }
  - { resource: "https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/runtime/registry/read.ts", title: "Snapshot projection: payload validity, scope and completeness" }
  - { resource: "https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/runtime/cli/registry.ts", title: "The seven collections and the CLI verbs" }
  - { resource: "https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/doc/mcp/registry.md", title: "MCP declarations, install-offer and its visibility boundary" }
  - { resource: "https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/doc/config/file-contracts.md", title: "CONFIG file offers and receivers; first section" }
  - { resource: "https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/design/config-registry/adopters0.gpt61t.md", title: "Adopter inquiry; opening and adoption lines" }
  - { resource: "https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/tests/integration/config_registry_mcp.test.py", title: "The test that injects MCP_REGISTRY and CONFIG_RECEIVERS" }
  - { resource: "https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/cozimer.src.pb", title: "The deployment playbook added in the same session" }
  - { resource: "file:///home/rektide/src/figments/src/discovery/resolve.ts", title: "EntryState and drop-in resolution at ef12dfa8" }
  - { resource: "file:///home/rektide/.local/share/compfuzor", title: "Live registry roots, deployment descriptors and runtime catalogs, read 2026-11-24 as names and states only" }
---

# All kinds, shallow — the first slice beyond Zim

**The registry is the right backbone and nearly empty.** Compfuzor's
rendezvous registry already spans four kinds, but on the discovery host only
keybindings has registered anything. A reader that trusted the registry
alone would report no Zim and no MCP offers. The first slice therefore places
every kind on one ladder from payload to registration, reads the registry
roots directly by default, and joins offers to an account only where a cheap
exact check exists: Zim now, MCP by id.

## Situation and present ask

- cozimer at `a39e5c50` reads assembled `zimenv` and `zimrc`
  ([`src/zim.rs`](../../src/zim.rs), [`src/main.rs`](../../src/main.rs)). Compfuzor
  deploys it through [`cozimer.src.pb`][playbook]. Origin has no `main` yet,
  so that playbook cannot run.
- The [viewer proposal][reader0] set two views, My Zim and Available Here,
  and a build order: close one Zim row, broaden to offers, follow an MCP
  offer into a receiver.
- The operator asked here to go beyond Zim to other configuration, to use the
  registration system, to see things offered but not taken, to cover any
  kind, and much later to add and remove.
- Since the proposal: the registry was read and measured, and the operator
  settled the slice's scope.

## The registration system as built

A [`Domain`][model] names a collection and how to decode, identify, enable and
scope its descriptors. Owners keep descriptors in their own deployments; a
registration is a symlink to one. The [CLI][cli] exposes seven collections:

| Kind | Collections |
| --- | --- |
| keybindings | `keybindings/providers.d`, `keybindings/consumers.d` |
| Zim | `zim/providers.d` |
| MCP | `configs/mcp/providers.d`, `configs/mcp/consumers.d` |
| config files | `configs/files/providers.d`, `configs/files/consumers.d` |

[Roots][readme] come from [`policy.ts`][policy]. User scope searches the XDG
data directories lowest first, then each XDG config directory together with a
`.mask.d` sibling; registration writes to the first data directory. System
scope uses `/usr/share`, `/usr/local/share`, `/var/lib` and `/etc` under
`compfuzor/system/`. An identity is a filename stem. A `.disabled` suffix
retains a definition without participating, a `/dev/null` link masks, and a
same-layer tie is a conflict ([Figments][figments], `ef12dfa8`, linked into
Compfuzor as `figmen-ts`). States are `active`, `disabled`, `masked`,
`conflict` and `invalid`; [`read.ts`][read] turns `enabled:false` into
`disabled`, an identity or scope disagreement into `invalid`, and refuses a
lookup while any root has failed.

Administration (`enable`, `disable`, `mask`, `unmask`) changes registry
participation only. Admission exists as `keybindings install-offer` and
[`mcp install-offer`][mcp]. Not supplied: Zim consuming a registered offer,
consumer-driven provider collection, a generic file `install-offer`, and
MCP's generated action integration.

## What is registered on the discovery host

Observed 2026-11-24 through `registry list --json` from the source entry and
bounded scans of the deployment layout. Names and states only; no payload
value was read out.

| Kind | Registered, user scope | On disk, not registered |
| --- | --- | --- |
| keybindings | `hex`, `umbriations` (providers); `niri`, `umbriel` (consumers), all active | not counted |
| Zim | none | 10 deployments carry `etc/zim-provider.json`; 3 have `bin/register-zim-provider.sh` |
| MCP | none | no offer or receiver descriptors; 17 shorthand `mcp.json` and 17 named `mcp/<id>.json` records under `/etc/opt` |
| config files | none | none found here |

System scope is empty for all seven collections. Registration is opt-in by
design ([adopters inquiry][adopters]) and has not reached Zim or MCP:

- No playbook declares `MCP_REGISTRY`; the integration test [injects it][test].
- Three playbooks declare `CONFIG_OFFERS` ([file contracts][file-contracts])
  and `vars/tmux-plugins.yaml` declares `CONFIG_RECEIVERS`; none of those
  deployments is rendered here.

Further observations that shape the slice:

- **Runtime catalogs.** 178 deployments under `/etc/opt` ship
  `compfuzor-runtime/catalog.json` with the deployment's name, type,
  directory and source playbook, its subsystem contributors, and its actions
  by family. It says what is deployed, not what is offered. One `uninstall`
  action exists among them.
- **Deployment roots.** `/opt/*` (often links into `/usr/local/src`),
  `/etc/opt/*`, `/usr/local/src/*`, `~/.local/opt/*`, `~/.config/*`, and
  `~/.local/share/compfuzor/etc/*` (7 deployments).
- **A recursive walk is not viable.** Following symlinks to depth 7 under
  `/usr/local/src` exceeded 120 seconds and matched
  `mkosi-git/var/output/…/etc/zsh/zim-provider.json`, a built image tree.
  Discovery must test exact paths inside each deployment's `etc`.
- **MCP records do not all carry an id.** A shorthand `mcp.json` has `type`
  and `url` keys only. Named records take their id from the filename, and
  receivers name imported records as `etc/mcp-portable/<id>.json`
  (`mcp-cli-git` links them to producers; `amp-main` holds 10 files).
- **Client files.** `~/.config/opencode/opencode.json` lists 25 ids under
  `mcp.servers`: 24 with `disabled: true`, one without the flag.
  `~/.config/mcp/mcp_servers.json` lists 2 under `mcpServers`, with `command`,
  `args` and `type` keys. `~/.config/amp` exists and was not inspected.
- **Bundle stderr.** `runtime/compfuzor-runtime.mjs registry list …` exits 0
  with correct JSON on stdout and also prints an `unprocessable-content`
  line about an unexpected `registry` on stderr. The source entry,
  `files/runtime/compfuzor-runtime.ts`, is clean.

## Decisions

The operator chose these in the session above, on 2026-11-24 and 2026-11-25.

| Question | Decision |
| --- | --- |
| What "not installed" means | Offered on this host, not taken by a given account. |
| Where registry state comes from | Either, selected by a flag; default is reading the roots directly. |
| What "monitor" produces first | An on-demand listing. |
| The first slice | All kinds, shallow. |
| Extras in the slice | MCP membership by id; JSON output. |
| Delivery | A design note, then implementation in a fresh session. |

Not chosen, and still open for later: in-repo-but-not-deployed;
present-but-off as its own view; a drift report; a live view; MCP in depth
first; switching registration on first.

## The slice

### What a user can run

Command names are a sketch for the implementer to settle.

```sh
cozimer available                  # every offered thing on this host
cozimer available --kind mcp       # one kind
cozimer registry                   # registration state, read from the roots
cozimer registry --source runtime  # the same, asked from Compfuzor's runtime
cozimer available --json           # the same rows as data
```

### One ladder for every kind

| Rung | Evidence |
| --- | --- |
| payload | a record or fragment exists in a deployment |
| offer | the owner's descriptor file exists |
| registered | a registry entry exists, with its state and layer |
| taken | a named account has selected it |

A row lists the kind, the id, the owning deployment and its source playbook,
the rungs reached, and the path that proves the furthest rung reached. "Not
taken" is a statement about one account, so the listing names the account it
checked. For keybindings and config files this slice leaves "taken" unchecked
and says so.

### Sources and rules

1. **Registry roots (default).** Mirror the [`policy.ts`][policy] root order
   and the Figments resolution for the seven collections. Accept any other
   collection path by hand and render it generically: id, state, layers,
   source path. A failed root prints as unknown, never as absent.
2. **Registry through the runtime (`--source runtime`).** Run
   `registry list --collection C --scope S --json` for each collection, parse
   stdout, require exit 0 and ignore stderr. Label each row with the witness
   that produced it.
3. **Runtime catalogs**, for what is deployed, from which playbook, with
   which actions.
4. **The deployment layout**, for unregistered offers and payloads. Test
   exact relative paths inside each deployment's `etc`:
   `zim-provider.json`, `configs/mcp/provider.json`,
   `configs/mcp/consumers/<audience>/<id>.json`,
   `configs/files/{providers,consumers}/<audience>/<id>.json`,
   `keybinding-producer.json`, `keybindings/consumers/<audience>/<id>.json`,
   `mcp.json` and `mcp/<id>.json`. The files layout is read from a compiler
   format string and should be [confirmed][config-registry].
5. **Zim join.** Match a descriptor's `fragments[]` (channel and name)
   against `<config-dir>/<channel>.d/<name>` and its `.disabled` spelling.
   The assembled-block reader already shows the next rung.
6. **MCP membership by id.** Ids come exactly from named records and receiver
   inventories. A shorthand record's id can only be inferred from the
   deployment's type, and is reported as a lead. For each id, report whether
   each known client file lists it and, where the file has one, its
   `disabled` flag. An absent flag is a third state, not `false`.
7. **JSON output.** `--json` emits the rows the text listing shows, with
   rungs, witnesses and the source used.

### What does not change

Read-only. No shell evaluation and no network. Bounded reads, as today. No
argv, URL, header or environment value from an MCP record is ever printed or
matched. A relative source marker is never resolved against the working
directory. The tool never claims loaded, connected or used.

### Tests and acceptance

Build fixtures from these shapes, not from live configuration:

- the overlay rules, one case each: a higher definition wins, `.disabled`
  retains without participating, a mask vetoes, a same-layer tie conflicts,
  `enabled:false`, an identity or scope disagreement, a failed root;
- conformance: a captured `registry list --json` for each fixture, which the
  direct reader must reproduce;
- a sentinel URL and header in an MCP fixture that must not appear in text or
  JSON output.

On the discovery host the slice is done when:

- `cozimer registry` shows the four keybinding entries active and the other
  collections empty, matching the runtime;
- `cozimer available` lists the ten Zim offers as unregistered, with
  `55-tper.conf` taken by this account, and the MCP payloads;
- `--source runtime` yields the same registry rows;
- `--json` parses and carries the same rows as the text.

### Later

- **Add and remove.** The owners' operations today are the participation
  controls, the two `install-offer` commands and Zim import through the
  host's script. I found no removal primitive for offers in the registry,
  MCP, keybinding or Zim runtime code. cozimer should plan over each owner's
  operation and show the plan before running it, and "remove" would begin as
  disable or mask. Keeping the owning deployment and its available
  operations in each row now makes that a thin layer.
- **Depth per kind.** MCP from record through receiver to the client's
  published file; acceptance for keybindings and config files; the
  in-repo-but-not-deployed view; a drift report; a full-screen browser.

## Handoff

- **Read first.** This note; [`src/main.rs`](../../src/main.rs) and
  [`src/zim.rs`](../../src/zim.rs) at standalone revision `a39e5c50`; the registry [README][readme]
  and the [`policy.ts`][policy] and [`read.ts`][read] code; the
  [MCP guide][mcp].
- **Checks.** `cargo nextest run` and `cargo clippy --all-targets`, as for
  the reader today.
- **New dependency.** Catalogs and client files are JSON. cozimer has only
  `clap`; reading JSON properly wants `serde` and `serde_json`.
- **Open for the implementer.** Subcommands or flags, since breaking the CLI
  is acceptable before 1.0; how another account is named, because one
  account cannot read another's `0700` configuration; whether
  `--source runtime` should locate a runtime by itself; how leads are marked
  in the text listing.
- **Not verified here.** The Amp configuration format; the files-provider
  descriptor layout beyond the compiler's format string; other hosts;
  registry behavior for identities beyond the documented cases.
- **Unrelated prerequisite.** The deployment playbook needs `main` published
  at `github.com/rektide/cozimer`.

Compfuzor links are pinned to `bfd13354`, which holds every cited file as
read.

[readme]: https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/runtime/registry/README.md
[model]: https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/runtime/registry/model.ts
[read]: https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/runtime/registry/read.ts
[policy]: https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/runtime/registry/policy.ts
[cli]: https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/runtime/cli/registry.ts
[figments]: file:///home/rektide/src/figments/src/discovery/resolve.ts
[mcp]: https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/doc/mcp/registry.md
[file-contracts]: https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/doc/config/file-contracts.md
[adopters]: https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/design/config-registry/adopters0.gpt61t.md
[test]: https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/tests/integration/config_registry_mcp.test.py
[config-registry]: https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/library/filter_plugins/config_registry.py
[playbook]: https://github.com/rektide/compfuzor/blob/bfd13354dc857cd0e487f653e09236299e4e58e3/cozimer.src.pb
[reader0]: reader0.gpt62a.md
