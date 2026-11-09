---
type: ComparativeAnalysis
title: Tangled CLI clients — atgc vs tg vs tang
description: Code-grounded comparison of the three local Tangled CLI checkouts (atgc, tg, tangled-cli/tang) across purpose, commands, architecture, auth, API currency, forge/git coverage, quality, dependencies, and maintenance, to inform an adoption decision.
status: draft
generated:
  at: "2026-11-08"
  by: "model:zai-coding-plan/glm-5.3#max"
resource: /design/tangled-clients/compare0.glm53m.md
sources:
  - title: atgc — Rust Tangled CLI by permadeath.com (ngerakines), analyzed at origin/main b46c46a4 (2026-11-08)
    resource: "/home/rektide/archive/permadeath.com/atgc"
  - title: tg — Go Tangled CLI by Aly Raffauf, analyzed at origin/master 55df0ae (v0.9.0, 2026-11-07)
    resource: "/home/rektide/archive/aly.codes/tg"
  - title: tangled-cli/tang — Node/TS Tangled CLI by Mark Bennett, analyzed at origin/main 8cd6ee0 (2026-06-24)
    resource: "/home/rektide/archive/markbennett.ca/tangled-cli"
  - title: Comparative analysis session — read all three checkouts at their origin tips and wrote this document
    resource: "opencode://ses_e424e233affedsOCiD0YEeRyVJ"
---

# Tangled CLI clients — atgc vs tg vs tang

Cross-comparison of the three Tangled CLI clients checked out locally, read at
their code, to inform the human decision "which one to fully adopt". Analysis
date 2026-11-08.

**Method note.** All three checkouts are colocated jj+git repos whose working
copies were detached at commits *older* than the fetched origin tips; every
citation below is from `git show <origin-tip>:<path>` / `git grep <origin-tip>`,
not from the (stale) working trees. Tips verified:

- atgc: `origin/main` = `b46c46a4` (2026-11-08, "feat(help): print the exit
  status table in atgc --help")
- tg: `origin/master` = `55df0ae` (2026-11-07, "release: v0.9.0")
- tangled-cli: `origin/main` = `8cd6ee0` (2026-06-24, "fix: reuse valid access
  tokens instead of refreshing every command"); the tree renames the binary to
  `tang` (npm `@markbennett/tang`, `package.json`)

## Summary table

| Axis | atgc (Rust) | tg (Go) | tang (Node/TS) |
|---|---|---|---|
| Version / maturity | v1.0.0 (2026-11-04), 20 tags | v0.9.0 (2026-11-07), 9 tags | 0.0.1, no tags |
| Purpose | Full Tangled CLI + agentic worktree workflows ("ATproto Git Client", README) | "Analogue to the GitHub CLI (gh)" (README) | "Manage issues and repository context" (README) — issues-focused, LLM-friendly |
| Top-level commands | 19 (auth, key, migrate, repo, pr, issue, run, release, string, search, browse, doctor, logs, api, agent, report, www, about, completion) | ~10 (auth, issue, pull/pr, repo, pipeline, ssh-key, string, browse, man, completion) | 5 (auth, issue, ssh-key, context, config) |
| Auth | Scoped OAuth only (no app passwords), jacquard lib, per-DID sharded session files, multi-account, per-worktree identity | OAuth (indigo) + app-password headless option, OS keyring + file fallback, multi-account + switch, git-credential helper, short-lived service tokens | App-password login via @atproto/api, OS keychain, **single account** |
| API namespace | `org.tangled.*` everywhere (incl. new `review.patch`/`submitPatch`); legacy NSID referenced only for old records | `org.tangled.*` primary; `org.tangled.temp.*` reads; leftover `sh.tangled.git.mergeCommit`, `sh.tangled.knot.version` | Writes legacy `sh.tangled.repo.issue` to the **user's own PDS**; reads via third-party Constellation indexer |
| Forge features | PRs (versions, interdiff, merge), issues, inline review patches, releases + artifacts, CI runs (watch/logs/trigger/approve), repo create/fork/delete, search, strings, doctor, migrate | PRs, issues, CI pipelines (trigger/approve/retry/logs), repo create/fork/stars/edit, labels, attestations, strings, search, ssh keys | Issues only (list/create/view/close/reopen); ssh-key *verify* only |
| Git interop | Clone sets identity + hooks; `pr checkout` fetches version head from knot; `pr diff \| git apply` clean; pager/range-diff delegated to git; worktree-aware | Clone with DID-based remotes surviving renames; `pull checkout` downloads + applies patch; git credential helper for HTTPS push | Read-only: parses tangled.org remotes for context; no clone/push/PR |
| Tests | 1,426 test fns; 36 integration flow files over a mock PDS/PLC/Bobbin/knot harness | 358 test fns in 78 files, incl. fuzz + upstream integration tests | 21 vitest files, unit-level with mocked @atproto/api |
| CI | `.tangled/workflows/ci.yml` present but self-described UNVERIFIED (no runner attached) | 5 `.tangled/workflows/*` (build, test, website) | `.tangled/workflows/ci.yml` (lint/typecheck/test) |
| Deps / install | ~20 direct crates, lean; `cargo install --git` (not on crates.io) | Go 1.26, indigo+cobra+viper+keyring; Homebrew tap, Nix, `go install` | Node ≥22, @atproto/api, commander, keyring; npm |
| Maintenance (last 6 mo) | 1,459 commits, tip today; 1 author + agent identities; contact-before-PR policy | 205 commits, 9 human contributors, steady 2-week releases, tip yesterday | 6 commits since May; **silent since 2026-06-24**; 2 contributors |
| Standout uniques | Agent briefing + per-agent/per-worktree credentials, audit logs, doctor, `api` passthrough, migrate, releases, Claude plugin | MCP server (tgmcp), man pages, keyring, git-credential, Homebrew/Nix, labels/stars, patch-apply checkout | Constellation cross-PDS issue aggregation, `--json` field filtering |

## atgc — Rust, by permadeath.com (ngerakines)

`~/archive/permadeath.com/atgc`, analyzed at `origin/main` `b46c46a4` (2026-11-08).

### Purpose and scope

README: "ATproto Git Client", v1.0.0, "intended for CLI workflows against
Tangled" with an explicit second mission — "agentic workflows that run on high
parallelism on git worktrees": built-in agent briefing, per-worktree credential
switching, per-agent credentials via did.bot, audit log of operations, and a
Claude Code plugin (`plugin/README.md`, marketplace install). Also notable in
README's own words: "This codebase is intended for a single user, and is
largely AI generated… Please contact @permadeath.com before sending in issues
or pull requests."

### Command surface

`Command` enum in `src/main.rs:110` — 19 families: `About, Agent, Auth, Browse,
Completion, Search, Api, Www, Doctor, Issue, Pr, Run, Release, String, Repo,
Report, Migrate, Key, Logs`. Subcommand depth from README and `src/cmd/*`:
`auth login|status|default|refresh|token|logout`; `key list|add|create|delete`;
`migrate status|import`; `repo clone|create|fork|configure|remote
add|default-branch|delete-branch|edit|delete|list|view|collaborators`;
`pr create|resubmit|list|view|diff|checkout|checks|comment|edit|merge|close|reopen`;
`issue list|view|create|comment|edit|close|reopen`; `run list|view|watch|logs|
trigger|rerun|cancel|approve`; `release list|view|download|upload|delete`;
`string list|view|create|delete`; `doctor local|remote`; `logs oauth|pds|knot|git`;
plus `api <nsid>` raw XRPC passthrough (`--host bobbin`/`knot`, `--dry-run`,
README example: `atgc api org.tangled.search.query --host bobbin`).

### Architecture

Strict layering, and the code documents it: `src/cmd/mod.rs` opens with "a
file per family, and a folder once one outgrows a file… Everything a command
needs from the outside world it asks a client for. Nothing here builds an HTTP
request or a git `Command` of its own." Layers: `src/clients/atproto` (DID,
handles, OAuth: `client/login/metadata/nonce/sessions/store/trace`, PDS,
record), `src/clients/tangled` (bobbin views, knot, spindle, comments, cob
change-objects, repo_ref, resolve, scope), `src/clients/git` (config, hooks,
ids, patch, run, ssh, worktree), `src/config` (account registry/selection,
per-identity dirs, process lock), `src/lexicon` (aturi, ticket, tangled NSIDs),
`src/term` (rendering, jsonout, no-input), `src/logging` (oauth/pds/knot/git
writers), `src/html` (OAuth callback pages). `src/clients/endpoints.rs` lists
every compiled-in host — PLC directory, Bobbin (`https://api.tangled.org`),
tangled.org site, bsky appview, knot, spindle — each env-overridable
(`ATGC_BOBBIN`, `ATGC_KNOT`, `ATGC_SPINDLE`, …), explicitly so the integration
tests can mock all of them (`tests/support/`).

### Auth and session

OAuth-only by design ("Log into ATproto via scoped OAuth (no app passwords!)",
README). Implemented on the author's published `jacquard` crate (Cargo.toml:
`jacquard = "0.12.1"`), with DPoP nonce persistence across processes
(`oauth/nonce.rs`) and a loopback callback server with a named `--port`
(`oauth/login.rs`; commit `755c0882`). Sessions are sharded per identity —
`dids/<method>/<id>/session.json` (`oauth/sessions.rs:34-46`) — replacing one
whole-file store, with a documented rationale (one refresh rewrites one small
file, not every account's record). Multi-account is first-class: keyed by DID,
"an expired session still lists in `auth status` and is still selectable,
because 'logged out' and 'the token lapsed' are different states". Global
`--account`/`ATGC_ACCOUNT`; per-worktree identity switching (commit `c150b28c`
"give a linked worktree an identity of its own"; `src/cmd/logs/git.rs`,
`clients/git/worktree.rs`).

### API coverage and currency

`src/lexicon/tangled.rs` constants: `org.tangled.feed.comment`,
`org.tangled.snippet.string`, `org.tangled.repo.createRepo|deleteRepo|
declaration|manifest|getImportStatus`. Issues and PRs are both
`org.tangled.track.ticket` records in the **repo's own account**
(`src/cmd/issue/read.rs:3-5`), PR versions are `org.tangled.review.patch` and
reviewing is `org.tangled.review.submitPatch` (`src/cmd/pr/review.rs:3-8`) —
the newest surface of the three. Vendored lexicons cover both `sh/tangled`
(legacy) and `org/tangled` namespaces plus did.bot `app/userinput`
(`lexicons/`, synced via `scripts/vendor-tangled-lexicons.sh`). Legacy records
are only referenced for reading (`LEGACY_REPO_NSID` in
`src/clients/tangled/repo_ref.rs:20`). Repo references parse from DID,
`owner/name`, tangled.org pages, knot clone URLs, ssh remotes, and at-URIs
(`repo_ref.rs:1-10`) — no literal `tngl:` scheme parser exists in any of the
three clients (see below).

### Forge features

PRs with version model (`pr resubmit` after branch changes, `--interdiff`),
inline review as patch submission, issues, **releases with artifact
upload/download** (`src/cmd/release/`), full CI run lifecycle (`src/cmd/run/`
incl. watch/logs-streaming via websocket, approve, rerun), repo
create/fork/delete/edit/collaborators, full-text search via Bobbin, strings
(pastes), key/SSH management, `migrate` — a whole importer for Tangled's 1.0
account-PDS move (`src/cmd/migrate/`), `doctor local|remote`, and `logs
oauth|pds|knot|git` — a queryable audit trail of everything atgc did
(`src/logging/`). No dedicated notifications command (none of the three has
one).

### Git interop

`repo clone` sets git identity/SSH config and hooks; `repo configure
--hook-config` declares hooks in prek.toml/.pre-commit-config.yaml
(`src/clients/git/hooks.rs`). `pr checkout` fetches the chosen version's head
commit **from the knot** and branches there — "there is no patch to apply"
(`src/cmd/pr/review.rs:20-22`), unlike patch-apply approaches. `pr diff`
delegates entirely to git's own pager stack (`git var GIT_PAGER`) and
`--interdiff` to `git range-diff`; piped output is pure patch so
`atgc pr diff 23 | git apply` works (`review.rs:15-19`).

### Quality, dependencies, maintenance

1,426 test functions across src+tests, including 36 integration flow files
(`tests/*_flows.rs`) over a mock PDS/PLC/Bobbin/appview/knot harness, plus
network-failure, exit-status, JSON-error, dry-run, and worktree-identity
suites. Tooling: git-cliff (`cliff.toml`), cargo-deny (`deny.toml`),
`committed.toml`, prek, rustfmt, identifier/doc lints, even a mutation script
(`scripts/mutate.sh`). The repo's own CI file honestly says "UNVERIFIED
against a live spindle — no CI runner is attached to this repo yet"
(`.tangled/workflows/ci.yml:1-8`) — quality lives in the local test rig, not
in attached CI. Dependencies are lean (~20 direct crates). Not on crates.io;
install via `cargo install --locked --git https://tangled.org/permadeath.com/atgc`
(README). Maintenance: 1,459 commits since 2026-05-08 (~8/day, the repo's
entire life), tip dated today; author identities are @permadeath.com (811) plus
an agent identity (611) — effectively one person and their agents; 20 tags
v0.1.0 (2026-08-06) → v1.0.0 (2026-11-04). Compfuzor scaffolds build/install
scripts at `/usr/local/src/atgc-git/bin/`.

## tg — Go, by Aly Raffauf (alyraffauf)

`~/archive/aly.codes/tg`, analyzed at `origin/master` `55df0ae` (v0.9.0,
2026-11-07). This is the Tangled client; beware unrelated `tg` tools.

### Purpose and scope

README: "an analogue to the GitHub CLI (`gh`), using Bobbin for reads and
authenticated PDS/knot writes". Ships with an agent SKILL.md, man pages,
a documentation website, and an MCP server. Distributed via Homebrew
(`alyraffauf/tap`), Nix, and `go install`.

### Command surface

Cobra registration in `internal/cli/root.go:36-70`: `auth` (login, logout,
status, token, list, switch, **git-credential**, attestations), `issue` (list,
view, create, comment, close, reopen, edit), `pull` (list, view, create,
comment, diff, checkout, close, reopen, edit, update, merge), `repo` (view,
clone, create, list, search, edit, set-default-branch, delete, fork),
`pipeline` (list, view, status, cancel, trigger, approve, retry, logs),
`ssh-key` (add, list, delete), `string` (create, list, view, delete), plus
`browse`, `completion`, `man`. Business logic lives one file per verb in
`internal/app/` (~90 files); presentation in `internal/cli/`.

### Architecture

Clean package layering by protocol surface: `atproto/` (auth manager, keyring
store, resolve, repo records, service-auth tokens, blob fetch), `tangled/`
(Bobbin lexicon client: records, listing, search, label defs, stars, blobs),
`knot/` (repo create/delete/default-branch/import-status), `spindle/` (CI:
trigger/approve/cancel/query, CBOR log subscription — `spindle/cbor.go`),
`internal/tangledlex` (schema validation, synced from upstream in commit
`7f97612`), `internal/app` + `internal/cli` (gh-style logic/presentation
split), `internal/gitutil`, `mcp/` (Python FastMCP server wrapping the tg
binary — `mcp/README.md`: "A Tangled MCP server using FastMCP, Pydantic, and
the `tg` CLI"). Config via `config.toml` + flags + env (viper).

### Auth and session

OAuth through indigo's `atproto/auth/oauth` (`atproto/auth.go`), with a
thoughtful scope set (`DefaultScopes`, auth.go:29-40) including
`repo:org.tangled.*` and `rpc:org.tangled.*?aud=*` service-auth scopes for
knot procedures — the OAuth-permission model Tangled actually requires.
Tokens in the OS keyring (`zalando/go-keyring`, `keyring_store.go`) with an
insecure-file fallback for headless keyring-less hosts; app-password login
supported for headless use (README "Authentication" cookbook). Multi-account
with `auth list`/`auth switch`/`--account`; `auth token` mints short-lived
tokens; `auth git-credential` is a git credential helper for HTTPS pushes —
"tg returns a short-lived token for the repository's Knot. It does not store
the token" (`internal/cli/auth_git_credential.go:17-25`).

### API coverage and currency

Primary namespace is current: issues and pulls are `org.tangled.track.ticket`
(`tangled/records.go:10-11`, `IssueCollection = PullCollection`), writes go
through `com.atproto.repo.createRecord` with knot procedures like
`org.tangled.repo.createRepo` (scopes above), and reads hit Bobbin
(`org.tangled.bobbin.awaitRecord`, `tangled/operations.go:13`). Flags:
`org.tangled.temp.*` endpoints for several reads — `git.formatPatch`,
`git.getRef`, `git.getBlob`, `repo.getRepoByName`, `review.listPatches`
(`tangled/operations.go:32,61`, `repo_get_blob.go:18`,
`repo_get_repo.go:84`, `repo_list_issues.go:104`) — a "temp" namespace that
presumably awaits stabilization; and two `sh.tangled` leftovers:
`sh.tangled.git.mergeCommit` (`internal/app/pull_merge.go:74`) and
`sh.tangled.knot.version` (`knot/records.go:32`). Whether the merge-commit
call still resolves on current knots is worth a live check.

### Forge features

Issues and PRs with full lifecycle plus `pull update` (new version); CI
pipelines with trigger/approve/cancel/retry and **subscribed log streaming**
(`spindle/ci_subscribe_pipeline_logs.go`); repo create/fork/edit/delete/
set-default-branch and **stars** (`repo_stars.go`); **labels**
(`internal/app/labels.go`, `tangled/label_list_definitions.go`);
**attestations** (`internal/app/attestations.go`,
`org.tangled.graph.attestation`); strings; ssh keys; search; `browse`.
No releases command.

### Git interop

`repo clone` supports SSH/HTTPS protocols, writes **DID-based remotes** that
"remain valid after handle changes, repository renames, and transfers",
verifies a custom knot against the repository record, and uses the
tangled.org proxy for auto-selected knots (README; `internal/app/repo_clone.go`).
`pull checkout` downloads and **applies the latest patch**
(`internal/app/pull_checkout.go:24-25` "downloads and applies the latest pull
request patch") — works without fetch access to the knot but diverges from
the fetch-a-commit model. HTTPS pushes get tokens via the git-credential
helper.

### Quality, dependencies, maintenance

358 test functions in 78 `_test.go` files, including fuzz tests
(`tangled/list_fuzz_test.go`, `spindle/cbor_fuzz_test.go`), upstream
integration tests (`internal/app/upstream_integration_test.go`,
`upstream_pipeline_integration_test.go`), hardening and partial-result suites.
CI: five `.tangled/workflows/` files (build, test, website, website-check)
running on Tangled's own CI — the project dogfoods the forge it targets, with
a runner actually attached. Tooling: justfile, Nix flake (devshell, packages,
treefmt). Dependencies: indigo (pinned 2026-10-27), cobra/viper, go-keyring,
charmbracelet lipgloss/glamour for rendering, gorilla/websocket — a normal
Go single-binary tree. Maintenance: 205 commits over the repo's life
(started ~May 2026), **9 human contributors** (Aly Raffauf 178, Amolith 13,
plus 7 more), releases every ~2 weeks v0.1.0 (2026-07-22) → v0.9.0
(2026-11-07, yesterday). Compfuzor scaffolds `/usr/local/src/tg-git/bin/`.

## tang (tangled-cli) — Node/TypeScript, by Mark Bennett

`~/archive/markbennett.ca/tangled-cli`, analyzed at `origin/main` `8cd6ee0`
(2026-06-24). Renamed `tangled` → `tang` (npm `@markbennett/tang` 0.0.1);
`src/index.ts:17` still names the program `tangled`. The local untracked
`pnpm-lock.yaml` is ignored per instructions.

### Purpose and scope

README: "A CLI for Tangled.org — manage issues and repository context from
the terminal. Designed to be usable by both humans and AI agents." The
README's second half is an architecture/design document (gh prior-art
analysis, "Plan:" rows) — partially aspirational relative to what's
implemented.

### Command surface

Commander registration in `src/index.ts:25-30` — five commands: `auth`
(login, logout, status), `ssh-key`, `config`, `context`, `issue` (list,
create, view, close, reopen). **No PR support, no repo operations, no CI, no
clone.** One README claim is ahead of the code: `tang ssh-key add` is
documented, but `src/commands/ssh-key.ts` implements only a `verify`
subcommand ("Verify SSH key setup for Git authentication").

### Architecture

Small and clean: `src/commands/` (5 files), `src/lib/` (api-client, session,
config, constellation, context, issues-api), `src/utils/` (at-uri, jwt,
pds-resolver, git, prompts), `src/lexicon/` (generated `lex gen-api` types
from vendored `lexicons/sh/tangled/**`). The "context engine" — parse
`.git/config` remote → resolve owner/repo → resolve DID — is the central
abstraction, matching its README philosophy.

### Auth and session

App-password login through `@atproto/api`'s `AtpAgent.login`
(`src/lib/api-client.ts:34-40`), with the PDS resolved from handle/DID first
so non-bsky PDSs work. Session stored in the OS keychain
(`@napi-rs/keyring`, `src/lib/session.ts`) plus a metadata file. **Single
account only**: login refuses when a session exists ("Run 'tangled auth
logout' first to switch accounts", `src/commands/auth.ts:31-33`). The tip
commit (`8cd6ee0`) fixed refreshing on every command by checking JWT
expiry (`src/utils/jwt.ts`, `isAccessTokenValid`) — i.e., before June the
client refreshed tokens on every invocation.

### API coverage and currency — the core problem

tang writes the **legacy** collection to the **wrong place** under the
current model: `createIssue` builds a `sh.tangled.repo.issue` record and
files it into the logged-in user's own repo via
`com.atproto.repo.createRecord` with `repo: session.did`
(`src/lib/issues-api.ts:124-136`); issue state likewise as
`sh.tangled.repo.issue.state` (issues-api.ts:304-312). Current Tangled (and
atgc/tg) model issues/PRs as `org.tangled.track.ticket` records in the
**repo's own account**. Listing bypasses any official index in favor of a
third-party backlink indexer, `https://constellation.microcosm.blue/links`
(`src/lib/constellation.ts:1,43`), used to aggregate `sh.tangled.repo.issue`
records across collaborator PDSs (issues-api.ts:168) — a hard runtime
dependency on someone else's service for the tool's primary read path.

### Forge features, git interop

Issues only (create/list/view/close/reopen); `context` (resolved DID/handle/
name); `ssh-key verify`. Git interop is read-only context parsing: matches
tangled.org SSH/HTTPS remote URLs and extracts owner/name
(`src/utils/git.ts:14-22`) — no DID-remotes, no clone, no push, no PR
checkout, despite `simple-git` being a dependency.

### Quality, dependencies, maintenance

21 vitest files covering commands and libs (including auth-token-rotation,
constellation, jwt, at-uri) with mocked `@atproto/api`; biome lint; npm CI
workflow on Tangled CI (`.tangled/workflows/ci.yml`, engine nixery) that does
appear intended to run. Dependencies: @atproto/api, commander,
@napi-rs/keyring, simple-git, zod, inquirer, cosmiconfig; Node ≥ 22;
published to npm. Maintenance: 110 commits total, 2 contributors (Mark
Bennett 104, Ken-ichi Ueda 6); a February 2026 burst, then 6 commits since
May, **last commit 2026-06-24 — ~4.5 months silent**; no tags/releases.

## Cross-cutting note: `tngl:` URIs

None of the three implements a literal `tngl:` scheme parser (verified by
grep for `tngl:`/`tngl` across all three tips). Where the wild form exists
in code it is either the `tngl.sh` PDS host (tang tests) or record extension
fields `x-tngl-editor`/`x-tngl-change` (atgc `bobbin/views.rs:117`,
`cob.rs:313`). What each actually accepts as a repo reference: atgc — DID,
`owner/name`, tangled.org URLs, knot clone URLs, ssh remotes, at-URIs
(`repo_ref.rs:1-10`); tg — `handle/repo` or repository DID, with remote
verification (`internal/app/target.go`); tang — tangled.org ssh/https URLs
only (`src/utils/git.ts:14-22`).

## Adoption considerations

Tradeoffs in brief:

- **atgc** is the deepest, most current, and best-tested client, with git
  interop that respects how Tangled actually stores PRs (fetch the version's
  commit, don't re-apply patches), and the only one with review-patch,
  releases, migrate, doctor, and an audit trail. Its risks are concentration:
  effectively one author ("intended for a single user", contact-before-PR),
  no attached CI runner (massive local test rig instead), no crates.io
  publishing, and a dependency on the author's own `jacquard` library
  tracking Tangled's API.
- **tg** is the credible community alternative: real multi-contributor
  development, disciplined 2-week releases, attached CI on Tangled itself,
  broad feature coverage, keyring-backed multi-account auth, a git credential
  helper, and the only MCP server among the three. Risks: a few
  `org.tangled.temp.*` reads and `sh.tangled.*` leftovers that need a live
  check, patch-apply PR checkout (weaker provenance than fetching the head
  commit), and it is one minor release behind atgc's 1.0.
- **tang** is not adoptable as a primary today: dormant since June, issues
  only, single account, writes the legacy `sh.tangled.repo.issue` collection
  to user PDSs, and its read path depends on a third-party indexer. Its
  constellation idea (cross-PDS backlink aggregation) is interesting
  historically but is solving a problem the official `org.tangled` +
  Bobbin model has since absorbed.

**Lean: fully adopt atgc**; keep tg as a capable secondary (especially for
MCP-driven agent sessions, man pages, and as a hedge on bus factor).

Strongest evidence for the lean:

1. API currency and model correctness: atgc writes `org.tangled.track.ticket`
   into the repo's own account and speaks the newest review surface
   (`org.tangled.review.patch`/`submitPatch`, `src/cmd/pr/review.rs`),
   matching where current Tangled reads/writes; tang writes legacy
   collections to the wrong PDS; tg is current but carries `temp.*` and
   `sh.tangled.*` leftovers.
2. Git interop fidelity: `pr checkout` fetches the version's head commit from
   the knot (`review.rs:20-22`) and `pr diff` is clean-patch-pipeable with
   git's own pager/range-diff — vs tg's patch re-apply and tang's nothing.
3. Tested depth: 1,426 test functions including full-flow integration tests
   against mocked PDS/PLC/Bobbin/knot (`tests/support/`), covering failure,
   exit-status, JSON-error, and worktree-identity behavior — roughly 4× tg's
   suite, and tang's is unit-mock only.
4. Operational fit for this operator: multi-account OAuth with per-worktree
   identity switching, per-agent credentials via did.bot, `logs`/`doctor`/
   `api --dry-run` for exactly the debugging an ATProto forge needs — and it
   is already the installed daily driver with compfuzor-managed build scripts.
5. Velocity and 1.0: tip commit dated the analysis day, v1.0.0 released
   2026-11-04, 1,459 commits in six months — the author is demonstrably
   tracking Tangled's API changes in near-real-time.

What would change the lean:

- atgc going quiet for an extended period (a month-plus with no commits)
  while Tangled's API keeps moving, with tg still releasing — the
  `org.tangled.*` surface is young and someone has to track it.
- A concrete need for tg-only capabilities as primary workflow: MCP server
  integration for agent tooling, app-password headless auth (atgc refuses
  app passwords by design), or Homebrew/Nix distribution for other machines.
- Tangled publishing an official client recommendation or the `temp.*`
  endpoints stabilizing in a way tg tracks first.
- Bus-factor concern becoming decisive: one author + agents vs a 9-person
  contributor base is a real difference in organizational risk, even at
  equal code quality.

Open questions for the human:

1. Do you need headless/app-password auth anywhere (CI boxes, containers)?
   That currently means tg; atgc is OAuth-only by conviction.
2. Is MCP integration (tgmcp) valuable for your agent sessions, or does
   atgc's Claude-plugin + `agent` briefing + per-worktree credentials model
   cover the same need well enough?
3. Should `tg pull merge`'s `sh.tangled.git.mergeCommit` and the
   `org.tangled.temp.*` reads be live-tested against current knots before
   trusting tg as the secondary? (Cheap to verify with `tg pr merge` on a
   scratch repo.)
4. Do you want releases-with-artifacts and review-patch workflows (atgc-only)
   to be part of the adopted baseline, or are issues+PRs+CI the real scope?
5. Is keeping tang around worth anything beyond its constellation idea, or
   drop it from the candidate set entirely?
