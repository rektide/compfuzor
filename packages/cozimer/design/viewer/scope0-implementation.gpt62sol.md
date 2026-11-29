---
type: ImplementationGuide
title: Registry and availability, first slice
description: CLI choices, read-only evidence joins, registry conformance and discovery-host results for the first all-kinds viewer.
resource: /packages/cozimer/design/viewer/scope0-implementation.gpt62sol.md
status: draft
generated: { by: "model:openai/gpt-6.2-sol", at: 2026-11-26 }
sources:
  - { resource: "opencode://ses_de6e566b9ffe4VPZZ92c7wx2M8", title: "Implement the first all-kinds viewer and compare direct, runtime and account evidence" }
  - { resource: /packages/cozimer/design/viewer/scope0.glm54.md, title: "Scope and operator decisions" }
  - { resource: "https://github.com/rektide/compfuzor/blob/39b6d35b525079c680b6301ec5624f2129ed17ca/runtime/registry/read.ts", title: "Registry projection at the reference checkout used for conformance" }
  - { resource: "https://github.com/rektide/compfuzor/blob/39b6d35b525079c680b6301ec5624f2129ed17ca/library/filter_plugins/config_registry.py", title: "Fixed-depth CONFIG descriptor destinations and emitted MCP source selectors" }
  - { resource: "https://github.com/rektide/figments/blob/ef12dfa8315f0563122810805827f87eb8d93ed4/src/discovery/resolve.ts", title: "Whole-definition precedence and symlink participation" }
  - { resource: /packages/cozimer/tests/fixtures/registry-expected.json, title: "Projected runtime captures for the seven collections" }
---

# Registry and availability, first slice

The [scope decision](scope0.glm54.md) left a useful gap: the registry is the
authority for registration, but it cannot tell whether an unregistered offer
exists or whether an account has taken it. The [CLI](../../doc/README.md#build-and-usage)
now exposes these as separate observations. Neither implies the next.

## Commands and evidence

- **`cozimer registry [COLLECTION] [--scope user|system] [--source direct|runtime] [--runtime PATH] [--json]`**.
  With no filter it inspects all seven collections in both scopes. Named
  collections accept the rendezvous path or Compfuzor alias; other safe
  relative collection paths use direct topology only. Each listing declares
  its witness. The direct version applies root-major config overlays and
  `.mask.d` siblings, then validates the observed winning descriptor for known
  collections. It retains lower slots without treating them as winners. A
  `/dev/null` control requires both the lexical link destination and the actual
  device. A failed root marks its snapshot incomplete. The alternate witness
  uses Node, no shell, the trusted runtime entry from the CLI, environment or
  conventional source checkout, and only exit-0 JSON. A nonzero exit marks the
  collection and scope unknown rather than treating stdout as an empty result.
- **`cozimer available [--kind keybindings|zim|mcp|config-files] [--zim-dir PATH] [--json]`**.
  The direct registry witness is joined to fixed-depth deployment paths;
  canonical `etc` identities deduplicate aliases, not distinct deployments
  naming the same thing. `/etc/opt/<deployment>`, user config deployments and
  the Compfuzor data `etc` inventory hold `etc` files directly. `/opt`,
  `/usr/local/src` and `~/.local/opt` use `<deployment>/etc`. Catalogs supply
  name, directory, playbook and action families, not evidence of offers.
  An owned descriptor joins registry slots by exact physical path, not just
  ID. Unmatched effective slots remain visible as registry-only rows. Rows
  carry independently witnessed rungs; account membership can exist without
  a registry registration. Relative playbook markers are shown as authored.
- **`cozimer zim [FILTER] [--config-dir PATH]`** replaces the old implicit
  command without a compatibility alias. It continues to read assembly text
  separately from availability's import evidence.

For Zim, a row is a provider offer, with fragment results under it. Active and
`.disabled` spellings are checked by channel and name; an import confirms
selection when it resolves to the fragment's path. A same-name different
target is not evidence for that offer. No assembled-text join was added to
`available`. For MCP, a row represents a named payload, receiver inventory
entry, or offered record, with the portfolio offer ID kept separate from the
record ID. Where an offer names its own payload explicitly, the payload and
offer share the row. A shorthand without an explicit offer gets at most a lead
from catalog type. Exact or lead IDs are matched only against client map keys;
`disabled` is true, false, unspecified, or unknown when malformed. No MCP
payload bytes are needed, and no client command, URL, header or environment
value is matched or rendered. Keybinding and file rows have no account join.

## Verification

[Registry fixtures](../../tests/fixtures/registry-input.json) materialize low,
missing, high and masks layers. The captured projection is from
`node files/runtime/compfuzor-runtime.ts registry list --collection ALIAS --scope user --json`
with four explicit `--root` arguments and `--write-root` set to the low layer.
Only completeness, root status/detail, states, winning and observed slots,
and path/slot facts are kept; fixture paths are stored relative to the fixture
root. The failed-root fixture captures runtime exit 2 and checks the direct
reader's unknown rendering. The availability fixture checks fixed depth,
alias deduplication, the account joins and text/JSON redaction using sentinel
URL, header, environment and argv values. `cargo nextest run` passed all four
tests; `cargo clippy --all-targets` was clean.

On the discovery host, 2026-11-26, using `target/debug/cozimer`:

| Check | Observed |
| --- | --- |
| Direct registry | 14 complete snapshots. `hex`, `umbriations`, `niri` and `umbriel` active in user keybindings. Twelve collection/scope combinations empty, including all seven system combinations. |
| Availability | 65 rows: 10 unregistered Zim offers, 8 keybinding rows and 47 MCP rows, no config-file rows. UID 1000 had `55-tper.conf` taken at `/home/rektide/.config/zsh/zimrc.d/55-tper.conf`. MCP: 29 exact IDs, 10 leads, 8 without an ID. |
| Runtime registry | Same projected snapshots as direct, including roots and slot paths; only witness differs. |
| JSON parity | All 65 availability rows in the same order as text, with matching kind, collection, identity, owner, rungs, state and proof path. Both registry text witnesses print the same four states. |

The CONFIG files location was confirmed in the compiler and tested with a
fixture, not observed on this host. Per-file Rust reads cap at 4 MiB, directory
listings at 16,384 entries, and runtime output at 16 MiB with a 10-second
deadline per invocation. `libc` supplies nonblocking opens for file-type races
and the effective UID without a name-service lookup.

## Remaining boundaries

Only the current filesystem account is checked, without impersonation or
cross-account discovery. Amp client output, client formats beyond the two
documented map shapes, and MCP leads without catalog names remain unverified.
Copied Zim imports cannot prove origin by path alone. Relative or environmental
CONFIG selectors that cannot be resolved literally under the owner are not
bound. Direct descriptor validation mirrors the current reference schemas;
future schema changes need new captures. Registry comparisons are not atomic
across concurrent edits. Drift reports, live views, receiver admission and
write operations remain later slices. No installation or publication was done.
