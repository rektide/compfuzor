---
type: Report
title: OpenCode V2 cleanup receipt — archived retired artifacts and fresh renders
description: Per-deployment archive inventory, kept-list confirmation, and verification receipts for the 2026-11-01 operator-commissioned retirement of legacy OpenCode consumer inputs and legacy MCP producer outputs across eight deployment trees.
resource: /design/opencode-config/cleanup-receipt0.glm53max.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-11-01}
sources:
  - resource: opencode://ses_e66e8bb4cffevCqw2dYrtTNHkb
    title: curious-lagoon — execute the commissioned archive-then-render cleanup across the opencode deployment and six changed producers
  - resource: opencode://ses_e6f388578ffemMmH20EsZweC2I
    title: Parent commission of this cleanup and the ledger authority it cites
  - resource: /design/opencode-config/cleanup0.gpt61sol.md
    title: Authoritative retired-producers and installed-artifact ledger
  - resource: /design/opencode-config/README.md
    title: Reading map this receipt joins
verification: All eight renders completed failed=0 under the commissioned bypass flags (no unit restart, no bin execution, no repo/apt/module mutation). Canonical assembly, config status, remote-input listing, and read-only service checks ran as recorded below. User config SHA-256 and mtimes identical before and after. No OpenCode restart, no ~/.config write, no ~/.config/mcp access.
---

# Cleanup receipt — archive, then re-render

Commissioned cleanup executed 2026-11-01 (evening): archive the retired
generation into per-deployment `var/archive/<stamp>-retired/` trees (moved,
never deleted; each with a `MANIFEST.md`), then re-render the modernized
playbooks so the deployed trees carry the current generation. Authority and
exact lists: [the ledger](/design/opencode-config/cleanup0.gpt61sol.md#retired-producers-and-installed-artifact-ledger)
plus the operator commission (parent session
`opencode://ses_e6f388578ffemMmH20EsZweC2I`). 112 archived items plus eight
manifests across eight archive directories.

Every render ran with `-e REPO_BYPASS=True -e PKGS_BYPASS=True -e
APT_BYPASS=True -e MODULES_BYPASS=True -e SYSTEMD_THUNK_BYPASS=True -e
BINS_RUN_BYPASS=True` — units were rewritten on disk only, nothing was enabled,
restarted, or executed, and the harness's own `opencode.service` was never
touched beyond read-only `is-active` checks.

## A) opencode deployment

`/usr/local/src/opencode-git` (bin) + `/etc/opt/opencode-git` (ETC via the
deployment `etc` symlink). Archive:
`var/archive/20261101-2156-retired/` — 82 items.

Archived from ETC, preserving relative structure under `etc/`:

- `etc_d/` whole (7 wrapped fragments: autoupdate, cors, gsd, keybind-tabs,
  openai-codex, permission, zai-coding-plan) — superseded by `server/`/`cli/`
  facet inputs; cors wrote an unread application field; keybind-tabs carried
  legacy underscore names.
- `mcp/` whole (28 JSON + `chromedev.sh` + `remove-suffix.sh`) — the legacy
  wrapped consumer collection; some records carry literal credentials, so the
  archive stays private. Superseded by raw records under `server/mcp` with
  initial-disabled registration.
- `mcp-disabled/` whole (25 files: 19 wrapped names + six `*-git` tombstones).
- `mcp-portable/` whole (the physically-active `playwright.json` symlink;
  moved as a link, target `/etc/opt/playwright-mcp-git/mcp.json` untouched and
  still live for the producer).
- `base.json`, `create-mcp-symlinks.sh` (never rerun; no `mcp-enabled/`
  existed), `opencode.json` (old aggregate, pre-render bytes),
  `opencode.json.bak`.
- `config.spec.json`, `config/instances.json`, `config/default/spec.json` —
  the ledger's "archive that exact old spec … before refreshing them"; the
  commission's distilled list omitted them, archived per the ledger authority.

Archived from bin (top-level only): `mcp-dropin.ts`, `mcp-dropin-core.ts`,
`config-remote.ts`, `links.ts`, `config-opencode.sh`,
`status-config-opencode.sh`, `config-toggle.sh`, `config-processor.sh`,
`enable-mcp.sh`, `disable-mcp.sh`, `enable-opencode-core.sh`,
`disable-opencode-core.sh` — old-generation wrappers/toggles delegating into
retired dispatchers.

Kept-list confirmed: `bin/config.sh` (current compositor), `config-remote.mjs`,
the six `config-{install,assemble,sync-inputs,publish,inputs,status}.sh`
symlinks, `status-config.sh`, the whole `bin/config/` subtree
(`command.mjs`, `run.sh`, `processor.sh`, `processors/`,
`build-default.sh`), and the current named envelopes
(`adopt-config.ts`, `validate-config.sh`, `config-user-publish.sh`,
`apply-config*.mjs`, `assemble-config*.mjs`, `sync-inputs-config*.mjs`,
`publish-config*.mjs`, `inputs-config*.mjs`, `install.mjs`, …) refreshed by the
render (`ok=131 changed=9 failed=0`).

Render output: `server/{base.json,facets/,providers/,permissions/,plugins/,mcp/}`,
`cli/{base.json,facets/10-navigation.json,plugins/}`, fresh
`config.spec.json` + `config/instances.json` + `config/default/spec.json`
(spec now walks the new facet globs, `initial: disabled` on the
`mcp-portable` remote input), refreshed `env-service`/`env-credential`/
`opencode.service`. No stale name reappeared (render does not prune; the
archive is the only relocation).

Verification:

- `bin/config-assemble.sh --context canonical server cli` → rc=0, fresh
  minimal canonical outputs: `opencode.json` (319 B: `$schema`,
  `update: disable`, permissive permission array,
  `providers.zai-coding-plan.settings.timeout: 600000`, empty
  `mcp.servers`) and `cli.json` (143 B: `$schema` + the
  `10-navigation` keybinds).
- `bin/config-status.sh` runs (rc=2 by design: reports the user files as
  `modified` vs the fresh minimal assembly — the expected pre-adoption state —
  plus informational `alias-hazard` rows for canonical inputs living in the
  consumer ETC).
- `bin/config-remote.mjs list` → `default/mcp-portable  config=server
  destination=/etc/opt/opencode-git/server/mcp/*.json  disabled=.disabled`, rc=0.
- `systemctl --user is-active opencode.service` → `active` before and after
  every step; never restarted.
- `~/.config/opencode/opencode.json` SHA-256
  `375ec52e8506afed40fa0ae90e630ab513c97c50204f590facbd89725f64cba5`
  (mtime 2026-11-01 16:00:07) and `cli.json`
  `543baca528b4fbcea9aecdb3596f670b86121b086ccf7f47cd51b259507b6e72`
  identical before and after; nothing under `~/.config` written.

## B) Changed-producer deployments

Same archive→render cycle, same bypass flags. All renders `failed=0`.

### rustdocs-mcp-server-git — 10 items (`var/archive/20261101-2202-retired/`)

`etc/opencode-rustdocs-mcp.json.template`, the five wrapped
`opencode-rustdocs-mcp-*.json` records, `bin/install-opencode.sh`, and
`bin/config.sh` (inspected first: confirmed the template-substitution writer).
Plus `etc/fuser.json`/`etc/pipewire.json` — judgment call: unsubstituted
template copies (literal `${CRATE}`, placeholder features), archived under the
commission's "any generated legacy records" reading and flagged here.
Render (`ok=98 changed=6`) → `etc/mcp/rustdocs-pipewire.json` +
`etc/mcp/rustdocs-fuser.json` with the crate baked literally into
`["rustdocs_mcp_server", <crate>]`, `etc/crates.txt` regenerated. Kept
`bin/{build.sh,build-cache.sh,install-user.sh,install.sh}` re-rendered.

### otel-mcp-server-git — 3 items (`var/archive/20261101-2205-retired/`)

`bin/env2mcp`, `bin/config.sh` (env2mcp-era wrapper generator), and
`bin/install-opencode.sh`. The commissioned `etc/mcp/opencode-otel.json` never
existed (no `etc/` on this deployment), matching the ledger's "no deployed
matching MCP artifact" note — recorded as absent, not archived. Render
(`ok=98 changed=7`) created the ETC symlink and `etc/mcp.json`:
`["uv","run","--project","/usr/local/src/otel-mcp-server-git/repo",
"opentelemetry-mcp"]` with `BACKEND_TYPE: jaeger`,
`BACKEND_URL: http://localhost:16686/`.

### zai — two trees

`zai-mcp.opt.pb` resolves NAME=zai-mcp-main (verified empirically: the
playbook filename parses through `ansible_cmdline` to
`{type: zai-mcp, instance: opt}` and the non-`src` instance defaults to
`main`), so `/opt/zai-mcp-main` is the render target and `/opt/zai-mcp-opt`
is an orphaned older tree of the same playbook.

- `/opt/zai-mcp-main` — 5 items (`var/archive/20261101-2208-retired/`): four
  `etc/mcp/opencode-zai-*.json.envsubst` fragments +
  `bin/install-opencode.sh` (the envsubst/link writer). Render
  (`ok=96 changed=5`, "Compfuzor: `zai-mcp-main` complete") →
  `etc/mcp/z-{vision,search,reader,read}.json` with `${Z_AI_API_KEY}` kept
  literal (`Bearer ${Z_AI_API_KEY}` headers; no credential baking).
- `/opt/zai-mcp-opt` — 7 items (own `var/archive/20261101-2208-retired/`):
  four `.envsubst` fragments + three materialized `.json` (these contain
  baked credentials; private archive). The orphan tree itself was left in
  place — retiring a whole deployment is the parent's call, recorded here.

### cratedocs-mcp-git — 1 item (`var/archive/20261101-2212-retired/`)

`etc/opencode-cratedocs-mcp.json`. Render (`ok=99 changed=4`) → `etc/mcp.json`
shorthand record `["cratedocs","stdio"]`. `bin/install-opencode.sh` observed
same-era residue but deliberately left: the commission authorizes only the etc
record for cratedocs.

### mcp-neovim-server-git — 3 items (`var/archive/20261101-2215-retired/`)

`etc/opencode-mcp-neovim-server.json{,.envsubst}` + `bin/install-opencode.sh`.
Render (`ok=98 changed=4`) → `etc/mcp.json` byte-identical to the pre-render
file (SHA `0cd6c82a…`; the deployed record already had the modernized shape —
idempotent rewrite, and the render did not resurrect the archived wrappers).

### playwright-mcp-git — 1 item (`var/archive/20261101-2218-retired/`)

Only `etc/mcp-chrome.json`, per commission. Render (`ok=103 changed=3`) →
`etc/mcp/playwright-chrome.json` created with connection data identical to the
archived record (same command/config/environment), `etc/mcp.json` regenerated
with the full four-key display environment, browser configs and
`automation-masking.js` refreshed. Because this harness session carries
`DISPLAY`/`WAYLAND_DISPLAY`/`XDG_RUNTIME_DIR` but not `XAUTHORITY`,
`XAUTHORITY=/home/rektide/.Xauthority` was exported for the render so the
regenerated records keep the graphical-session coordinates the playbook
instructs capturing. Kept: `etc/mcp.json`, `etc/playwright*.json`,
`etc/mcp/` directory (producer-owned), `etc/opencode.json`, `etc/settings.json`,
`profile/`.

## C) Repo-side stragglers

`rg 'opencode-cratedocs-mcp|opencode-mcp-neovim|env2mcp|mcp-chrome\.json|opencode-zai-'`
across the repo: no live source declarations reference retired paths. Hits are
exclusively (a) `tests/integration/{mcp_servers,playwright}.test.py` — left per
commission; (b) `doc/` + `design/` history — left per commission; (c)
explanatory comments in the modernized `otel-mcp-server.src.pb` and
`playwright-mcp.src.pb` describing what replaced what — intentional
provenance, left. No cleanup needed.

## Deliberately left, with reasoning

1. `opencode` `bin/config-cors.sh` — retired by the parent's CORS-generator
   removal after the ledger was written; absent from both the ledger's stale
   list and this commission's admitted list. Parent's owned decision.
2. `cratedocs` `bin/install-opencode.sh` — same-era installer, but the
   commission admits only the etc record for cratedocs.
3. `playwright` `etc/mcp/opencode-playwright-mcp.json` — Dec 2025 legacy
   OpenCode-named record inside the (kept) named-collection dir; commission
   says "archive ONLY etc/mcp-chrome.json … everything else" stays.
4. `/opt/zai-mcp-opt` tree — orphaned deployment, only its legacy artifacts
   archived; whole-tree retirement not commissioned.
5. `opencode` inert residue per ledger: empty nested
   `opt/opencode-git/{etc_d,mcp}`, cleanup/timer unit families,
   `service-*.json`, `agent/`, `zim*`, user ancillary material.
6. Ledger-extracted `cors.json` origin list — preserved only as archived
   bytes; any launch-plane CORS feature is a separate decision
   ([legacy-cors](/design/opencode-config/legacy-cors.md)).

## Adoption boundary (unchanged)

This cleanup archived the retired generation and re-rendered canonical
artifacts. It did **not** adopt anything into `~/.config/opencode/`: the
handmade user files are byte-identical before and after, adoption remains the
separate operator-gated procedure from the
[cleanup map](/design/opencode-config/cleanup0.gpt61sol.md#one-time-adoption-and-cleanup-procedure),
and no MCP was registered or enabled (`server/mcp` is empty; the
`mcp-portable` input defaults to disabled membership).
