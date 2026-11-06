---
type: Guide
title: Atuin and ordinary shell history
description: Keep chronological shell navigation and suggestions independent of Atuin search, with the workhorse slowdown observations and their limits.
resource: /doc/atuin/README.md
status: active
generated: {at: '2026-11-06', by: 'model:openai/gpt-6.1-sol#high'}
sources:
  - resource: opencode://ses_e4de9d927ffedw8vc1SKBCwW9o
    title: Diagnose workhorse Atuin complaints and install the operator-selected native-arrow and local-suggestion policy
  - resource: /files/zim/history.zsh
    title: Late shell history policy
  - resource: /atuin.src.pb
    title: Source-built daemon, socket activation, and daemon-fuzzy routing
  - resource: /atuin.opt.pb
    title: Mise binary and optional phase-90 shell integration
---

# Atuin and ordinary shell history

## Selected behavior

Both [Zim hosts](/zim.opt.pb) ([numbered variant](/zim2.opt.pb)) load
[`history.zsh`](/files/zim/history.zsh) at phase 95, after Atuin and
autosuggestions:

- Up/Down use Zsh's chronological, in-memory history; vi command-mode k/j
  do the same. Both normal and application cursor-key encodings are bound.
- Autosuggestions use Zsh's `history` strategy, not an Atuin subprocess
  for each query while typing.
- Ctrl-R opens Atuin in emacs, vi insert, and vi command mode when its
  widgets exist. Explicitly overriding vi command-mode Ctrl-R avoids fzf's
  earlier binding surviving Atuin initialization.
- Atuin's recording hooks, database, daemon, and fuzzy search remain intact.
  Existing Zsh history-sharing and persistence options are unchanged.

This is host policy, not a change to the upstream Atuin module. Phase 95
also follows the optional [phase-90 contributor](/files/atuin/atuin.zsh),
whose initializer can otherwise reintroduce Atuin's arrows and suggestions.
The [integration test](/tests/integration/shell_history.test.py) checks the
bindings, reload safety, suggestion strategy, and preservation of hooks.

## Workhorse slowdown observations — 2026-11-06

The active binary was source-built Atuin 18.23.0, with global
`search_mode = "daemon-fuzzy"`. Its search index uses frequency plus recency
ranking even for an empty query, explaining why the old Up binding did not
present newest-first history. No explicit session filter was active.

The daemon's journal contained SQLite history inserts taking about 1.04,
3.83, and 10.03 seconds. The daemon had been running since October 19 and
reported about 43 MiB swapped out. These are observations, **not proof of
the underlying cause** of the reported interactive slowdown.

At inspection time, the database had about 145,000 rows and occupied 121 MiB.
Small noninteractive queries completed in roughly 7–20 ms; a tested prefix
miss took 51–61 ms. Initial terminal output arrived promptly too, but that
alone does not measure complete result rendering or reproduce the operator's
stalls. An isolated native-arrow terminal fixture recalled newest/older/newest
correctly in under 1 ms per step, without loading recording hooks.

The selected change removes Atuin searches from navigation and suggestions;
it does not establish that intermittent recording or Ctrl-R stalls are fixed.
No database cleanup, daemon restart, or history deletion was performed.

For the separate nanomachine/Mise installation evidence, see
[contributor trials](/doc/config/contributor-trials.md#stage-3--atuinoptpb-complete).
That record tests a different host and binary; its older arrow-binding
observations describe initialization before this late host policy.
