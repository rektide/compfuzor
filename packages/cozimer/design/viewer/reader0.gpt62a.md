---
type: Proposal
title: From my Zim to the Compfuzor offers browser
description: A viewer-first product direction grounded in the user and host disagreeing about the same contribution.
resource: /packages/cozimer/design/viewer/reader0.gpt62a.md
status: proposed
generated: { by: "model:openai/gpt-6.2-astra", at: 2026-11-24 }
sources:
  - { resource: "opencode://ses_df478c7eeffep24nts5T57eC0U", title: "Join the producer and consumer traces and exercise the initial Rust reader" }
  - { resource: /packages/cozimer/design/discovery/compfuzor0.gpt62sol.md, title: "Sol high's Compfuzor generator, registration and installed-instance map" }
  - { resource: /packages/cozimer/design/discovery/user-zim0.gpt62a.md, title: "Trace actual user Zim and client configuration" }
---

# From my Zim to the Compfuzor offers browser

**Start with “My Zim.”** I should be able to find a command I recognize, learn what it adds, and follow it back to the playbook or deployment. The second way into the same browser is “Available here”: start with a provider and see what, if anything, takes its offers. I'd keep `cozimer` as the working name. `cozictl` makes sense if managing those relationships becomes a job in its own right.

## One row worth building for

Here is the proposed detail view for `tper`. The underlying observations come from [the deployment survey](../discovery/compfuzor0.gpt62sol.md#bounded-deployment-observations) and [the user trace](../discovery/user-zim0.gpt62a.md#what-is-in-the-configured-lanes). Only the assembly and source-link lookup ship in the [initial reader](../../README.md).

```text
tper · terminal session and project completion
  Offered by        term-preserver-git · zim-provider.json lists 55-tper.conf
  My Zim            interactive · zimrc:102–107 · imported by symlink
  Startup plan      functions directory on fpath · provides _tper
  Canonical host    no matching block in zim-main's zimrc
  How to use        Tab completion for tper / term-preserver (from #compdef)
```

An offer is a producer's declaration of what exists; an advertisement is a registration visible in a particular registry scope. Neither establishes that a consumer accepted it. In the other direction, the user importer scans a supplied deployment's active/disabled directories. Two OpenCode fragments actually made it into `zimrc` despite being **unlisted in the current descriptor**. An `advertised` filter is useful; an `advertised` admission requirement would make the browser lie by omission.

## Two views, one Rust reader

| View | Default question | Useful detail |
| --- | --- | --- |
| **My Zim** | What is in this context, and what does it add? | Switch between user and canonical; group by early/interactive, keep fragment order. Open a row for the purpose, module/function/completion, selected slot, assembly line and cache reference when recognizable. Show disabled choices separately. |
| **Available here** | Which deployments offer something, and to whom? | Group by producer and contribution kind. Show exact Zim fragments or MCP server IDs, the registry scope and state, and each receiver's input and assembled record. Include recognizable legacy payloads with their disk paths. |

Use the same detail view in both directions. Model observations about a contribution **in a particular context** with a supporting path and optional line. Preserve alias and resolved paths, duplicates and disagreements. Keep an unrecognized registry kind visible by collection and identity if known; add typed adapters for its semantics when a real playbook needs them. No new registry format or daemon is needed for these questions.

For **status**, prefer “present in Alice's OpenCode file, explicitly disabled” to “MCP inactive.” For **usage**, show instructions or a documentation pointer and identify their source. A `#compdef`, a public function name or a playbook README can help even when there is no usage field. Neither source files nor file timestamps can tell us when a person last invoked the capability. Live client status and per-call observations would need their own attributed integration.

## Recommended build order

1. **Close the loop for one Zim row.** Extend the marked-block reader with context inputs (`.conf` vs `.conf.disabled`), cache `source`/`fpath` observations and an exact join to `zim-provider.json` by channel and file. Use the host spec to find paths and label the selected context; keep explicit roots for other deployments. Demonstrate `tper`, both OpenCode env occurrences and the comment-only unlisted service fragment before adding UI chrome.
2. **Broaden to offers.** Enumerate the native scoped Zim and MCP registry collections with their precedence, disabled references and masks. Supplement them with an explicitly bounded scan of known deployment layouts; retain missing descriptors, unlisted fragments, broken aliases and unknown formats as such. No recursive crawl through repos, logs or environment files. This step answers “what else could I use?” even before a refresh of all playbooks.
3. **Follow an MCP offer into a receiver.** Start with OpenCode and the `context7` record in `mcp-cli`. Show portable record → receiver membership → canonical config → user's file, distinguishing an absent member from a present, explicitly disabled one. Only display identity, transport and state by default. Add a searchable two-pane terminal browser and machine-readable output over the same observations once these two walks work.

The useful test corpus is small: one producer selected only by the user, one manifest-less producer, one unlisted-but-selected file, one disabled input, a broken alias and one MCP record explicitly disabled by its receiver. Build fixtures from those shapes rather than copying live shell or client configuration. Management can build on this later: the browser should first be able to explain **which owner and context** an action would change.
