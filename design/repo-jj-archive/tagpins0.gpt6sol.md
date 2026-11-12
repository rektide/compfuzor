---
type: Design
title: Explicit release-tag pins for jj archive deployments
description: Measured jj 0.45.1 tag behavior and a deployment design using native remote tags, exact commit targets, and retained workspace pins.
resource: /design/repo-jj-archive/tagpins0.gpt6sol.md
status: draft
generated: { by: model:gpt6sol, at: 2026-11-12 }
sources:
  - resource: opencode://ses_e2e7a0f5affey2JwnudAU7v203
    title: Tag experiments, alternatives, and implementation design; no implementation commissioned
  - resource: /tasks/compfuzor/repo_jj_archive.tasks
    title: Runner invocation and notice collection
  - resource: /tasks/compfuzor/repo_git.tasks
    title: Non-archive Git selection and remote normalization
  - resource: /tasks/compfuzor.includes
    title: Repository-lane routing; inspected with unrelated Java changes present
  - resource: /archive/src/cli/commands/deploy.ts
    title: Actual Effect CLI deploy flags and rendering
  - resource: /archive/src/cli/commands/refresh.ts
    title: Refresh flags and default fetch scope
  - resource: /archive/src/cli/failure.ts
    title: Nonzero failures with stderr diagnostics and empty stdout
  - resource: /archive/src/repository/deploy.ts
    title: Workspace admission, bookmark-only selection, and refresh handoff
  - resource: /archive/src/repository/jj.ts
    title: Bookmark inventory, revision queries, and pinned query flags
  - resource: /archive/src/repository/refresh.ts
    title: Clone, update, fetch, and branch reconciliation
  - resource: /archive/src/repository/git.ts
    title: Git adapter, environment isolation, and network-use caveat
  - resource: /archive/src/repository/health.ts
    title: Read-only preflight and bookmark-conflict inventory
  - resource: /archive/src/recovery/harvest.ts
    title: Notice shape and recovery bookmark ownership
  - resource: /roles/compfuzor_repo_notices/handlers/main.yml
    title: Generic notice rendering fallback
  - resource: /archive/README.md
    title: Deployment workspace, output, and safety contracts
  - resource: /design/repo-jj-archive/index.md
    title: Existing inquiry map
  - resource: /design/repo-jj-archive/draft1.gpt6sol.md
    title: Historical toolkit vocabulary and reserved version flag
  - resource: /tests/integration/repo_jj_archive.test.py
    title: Disposable repository, workspace, interception, and Ansible fixtures
  - resource: /podofo.src.pb
    title: Release tarball workaround and recorded bypy checksum
  - resource: /hex.src.pb
    title: Explicit dev branch precedent
  - resource: /mole.src.pb
    title: Branch selection with deployment INSTANCE
  - resource: /zx.src.pb
    title: Declared fork and branch-at-remote precedent
  - resource: /.test-agent/tagpins/README.md
    title: Local-only experiment scope and reproduction instructions
  - resource: /.test-agent/tagpins/experiment.py
    title: Disposable lightweight, annotated, collision, move, and deletion experiment
  - resource: /.test-agent/tagpins/run-6jstkhuf/transcript.txt
    title: Measured argv, return codes, stdout, and stderr on installed jj 0.45.1
  - resource: /.test-agent/tagpins/supplement.py
    title: Live advertisement, annotated repoint, and shallow tag experiment
  - resource: /.test-agent/tagpins/run-6jstkhuf/supplement.txt
    title: Measured missing-tag exit status and annotated commit movement
---

# Explicit release-tag pins for jj archive deployments

## Situation and scope

**Recommendation:** opt in with `GIT_VERSION: "tag:1.1.2"`, resolve the
selected **remote tag** through jj's native tag inventory, and materialize an
empty deployment working-copy commit on its exact peeled commit ID. Retain a
workspace-specific bookmark binding that selection to its first accepted
commit. Updating validates the live tag; it does not silently follow a moved
release. This document proposes implementation, not acceptance or landed code.

PoDoFo is the motivating consumer. Its header records the bookmark-only
limitation and the bypy tarball SHA-256
`d6ffe6fc173ac6d6e5b00f5cb9db01990cab1bdf7cc03bdeffce3013bc9ec63a`;
the actual declaration uses `GET_URLS` and builds an extracted `DIR/src`
([`podofo.src.pb:16–33,58–73`](/podofo.src.pb)). The checksum in that header is
not a claim that this playbook currently verifies it.

Current selection crosses two distinct layers:

- Ansible passes `GIT_VERSION` unchanged as `deploy --branch …`, defaulting to
  `HEAD`, alongside `--update`; successful JSON notices are accumulated for
  the play-end handler
  ([`repo_jj_archive.tasks:67–96`](/tasks/compfuzor/repo_jj_archive.tasks)).
- New workspace selection splits a final `@remote` only when that remote is
  declared, then requires a matching **remote bookmark**. `HEAD` means `main`,
  then `master`, not arbitrary upstream default-branch discovery
  ([`deploy.ts:181–207`](/archive/src/repository/deploy.ts)). The workspace is
  added using the textual `branch@remote`, then passed to `refreshArchive`
  ([`deploy.ts:229–261`](/archive/src/repository/deploy.ts)).
- `refs()` lists only `jj bookmark list --all-remotes`; `revision()` queries
  an arbitrary revset and returns its commit, empty/parent/conflict state
  ([`jj.ts:156–209`](/archive/src/repository/jj.ts)).
- Refresh independently repeats the remote split, clones explicit versions
  with `jj git clone --branch`, and reconciles a selected local branch
  ([`refresh.ts:81–109,207–312`](/archive/src/repository/refresh.ts)). Its normal
  all-scope fetch already requests `--branch '*' --tag '*'`, but its subsequent
  selection and change accounting inspect bookmarks only
  ([`refresh.ts:170–219`](/archive/src/repository/refresh.ts)). Merely relaxing
  the new-workspace check would therefore not implement tag updates.

Keep the existing deployment safety model: a separate jj/Git workspace,
occupied-path refusal, checked archive-alias replacement, and no cleanup of
partial creation. Those are implemented in
[`deploy.ts:87–158,210–259`](/archive/src/repository/deploy.ts) and explained in
[`archive/README.md:399–431`](/archive/README.md). Creation may snapshot archive
main once; subsequent deployment refresh must not use its working copy.

The [inquiry index](/design/repo-jj-archive/index.md) connects this wave to the
older toolkit design. Treat the latter as historical: its Gunshi-era reason
for replacing `--version` with `--branch` is recorded at
[`draft1.gpt6sol.md:34–41`](/design/repo-jj-archive/draft1.gpt6sol.md), whereas
today's deploy command imports Effect CLI and maps `input.branch` to the library
`version` field
([`cli/commands/deploy.ts:2–4,21–26,43–54`](/archive/src/cli/commands/deploy.ts)).
Do not revive the older main-worktree premise or add publication, pruning,
general revision expressions, or a custody/migration mechanism to this slice.

## Empirical findings: installed jj 0.45.1

All repositories were disposable and under `.test-agent/tagpins/`; no real
archive was touched. Versions were
`jj 0.45.1-33d3a595429b7e3b54a8ea769560247913bc8a1b` and Git 2.55.0.
The [local transcript](/.test-agent/tagpins/run-6jstkhuf/transcript.txt):2–11
records those versions. The ignored [script](/.test-agent/tagpins/experiment.py)
and [README](/.test-agent/tagpins/README.md) explain reproduction. The following
extracts preserve the important evidence in this tracked document; scratch
links are local evidence, not files promised in another checkout.

Two commits were created: release **A** =
`2e2a11b09faaff1f827b61540596883faebe0692`, branch tip **B** =
`a99a2e41075c5b213707901a7e6e2ffec902f8e2`. A lightweight tag `1.1.2` and
annotated tag `annotated` pointed to A; a deliberately colliding **branch**
`1.1.2` pointed to B. After `jj git clone --colocate --remote origin …`:

```text
$ jj bookmark list --all-remotes
1.1.2@origin: vsykvzqw a99a2e41 branch tip
main: vsykvzqw a99a2e41 branch tip
  @git: vsykvzqw a99a2e41 branch tip
  @origin: vsykvzqw a99a2e41 branch tip

$ jj tag list --all-remotes
1.1.2: vqtzsmsu 2e2a11b0 release one
  @git: vqtzsmsu 2e2a11b0 release one
  @origin: vqtzsmsu 2e2a11b0 release one
annotated: vqtzsmsu 2e2a11b0 release one
  @git: vqtzsmsu 2e2a11b0 release one
  @origin: vqtzsmsu 2e2a11b0 release one
```

These are **first-class remote tags**, not tag-shaped bookmarks. A tag-only
clone had **zero bookmark rows**, despite listing `annotated@origin` as a tag
(transcript:799–835). Using the same four-column template as `refs()` on
`jj tag list --all-remotes` worked, including pinned queries with
`--ignore-working-copy --at-op=@` (transcript:141–149):

```text
name       remote   normal_target.commit_id()                 tracked
1.1.2      -        2e2a11b09faaff1f827b61540596883faebe0692   false
1.1.2      git      2e2a11b09faaff1f827b61540596883faebe0692   true
1.1.2      origin   2e2a11b09faaff1f827b61540596883faebe0692   true
annotated  origin   2e2a11b09faaff1f827b61540596883faebe0692   true
```

Plain `git for-each-ref` exposed both ordinary tags and jj's remote-tag refs
(transcript:152–165). The annotated object was retained, not flattened in Git:

```text
refs/jj/remote-tags/origin/1.1.2 commit 2e2a11b09faaff1f827b61540596883faebe0692
refs/jj/remote-tags/origin/annotated tag bd425568d2547047d50a1fe74020575ea40d002b
  peeled commit: 2e2a11b09faaff1f827b61540596883faebe0692
refs/tags/1.1.2 commit 2e2a11b09faaff1f827b61540596883faebe0692
refs/tags/annotated tag bd425568d2547047d50a1fe74020575ea40d002b
```

Additional measurements determine the design, rather than merely its syntax:

| Measurement | Observed result and evidence |
|---|---|
| Ambiguous `1.1.2@origin` | Resolves to tag A, **not** bookmark B. `remote_tags(exact:"1.1.2", exact:"origin")` yields A; `remote_bookmarks(exact:"1.1.2", exact:"origin")` yields B (transcript:168–183). Never infer kind by passing a bare symbol to `revision()`. |
| Separate remotes | Fetching peer's same-named tag at B leaves origin's remote tag at A, but moves the auto-tracked **local tag** to B (transcript:463–560). Select `(tag name, selected remote)`, never the local tag or `@git`. |
| Workspace creation | `jj workspace add --colocate --name tag-pin --revision A …` creates an **empty child** of A, with Git reporting detached `HEAD`; it creates no deployment branch (transcript:261–280). |
| Selected fetch | `jj git fetch --remote origin --branch main` does not import a newly pushed tag. `--remote exact:origin --tag exact:later` does (transcript:283–443). |
| Force movement | `jj git fetch --tag '*'` accepts a force-moved lightweight tag and changes its remote-tag target. The existing empty deployment child remains on A (transcript:568–686). Native fetch is not an immutable deployment-pin policy. |
| Annotated movement | A reannotation at the **same commit** changes Git's remote-tag object OID without changing jj's normal commit target or reporting a tag update (transcript:574–679). Repointing the annotation to **another commit** does change jj's remote target ([supplement](/.test-agent/tagpins/run-6jstkhuf/supplement.txt):20–60). |
| Remote deletion | After deleting `1.1.2`, exact tag fetch exits **0**, says `Nothing changed`, and retains `1.1.2@origin` (transcript:689–787). A cached remote tag is not evidence of present upstream existence. |
| Live missing check | `git ls-remote --exit-code --tags URL refs/tags/1.1.2 'refs/tags/1.1.2^{}'` exits **2** with empty stdout for that deleted tag; annotated tags return object and peeled target rows (supplement:2–12). |
| Initial clone | `jj git clone --branch annotated` exits 0 with `No matching branches found`, importing nothing. `--tag exact:annotated` works, including a tested `--depth 1` clone (transcript:791–845; supplement:63–73). |

**Conclusion:** use jj's native tag inventory and exact commit IDs. Git is
needed only for a live advertisement check, not as an alternative tag checkout
engine or a reason to manipulate jj's internal `refs/jj/remote-tags/` layout.
The experiment did not establish signed-tag verification, arbitrary non-commit
tag support, or guarantees for future jj versions.

## Options considered

| Option | Payoff | Cost / reason not selected |
|---|---|---|
| Bookmark first, then tag fallback for bare `1.1.2` | Most Git-like convenience; no new spelling for an unambiguous release. | A future branch can silently change the meaning of a previously working release declaration; a branch removed later can silently become a tag. Already unsafe to let jj choose symbol precedence. |
| Explicit `refs/tags/1.1.2` | Familiar Git spelling; suitable for Ansible Git's `version`. | Reserves a spelling that could itself be an existing branch name; archive still needs typed parsing and remote scoping. Useful Git-lane normalized output, not the public selector here. |
| **Explicit `tag:1.1.2`** | Clear pin intent; `:` is not valid in Git branch/tag names, so it does not steal an ordinary existing bookmark name. Easy to reject empty/invalid tag names. | Non-archive lane needs a small normalization for the same public spelling. Bare release-looking strings remain branches. **Selected.** |
| Treat `GIT_VERSION` as an arbitrary jj revset | Powerful and apparently small. | Loses remote/kind certainty, changes the declaration's trust boundary, and introduces expression/multiple-target ambiguity. Not needed for release tags. |
| Convert a tag into a shared local branch and reuse branch refresh | Reuses more existing reconciliation. | Turns an immutable release selection into a mutable/ahead/merge policy; same-tag deployments can interfere through that shared branch. |
| Follow changed tags on `--update true`, with a warning | Closest to “update means follow the remote”; no retained binding needed. | A rerender can replace a release's bytes without changing its declaration or deployment `INSTANCE`. Rejected for dependency releases. |

## Recommended contract

### Syntax and compatibility

```yaml
REPO: https://github.com/podofo/podofo
INSTANCE: "1.1.2"
GIT_VERSION: "tag:1.1.2"
# GIT_VERSION: "tag:1.1.2@release"  # when release is declared in GIT_REMOTES
```

Keep `--branch` as the CLI flag; extend its help to describe a **selector**, not
rename it or add `--ref`/`--version` aliases in this change. Keep library
`version` and Ansible `GIT_VERSION`. Keep the current final-`@` split: split
only if its suffix is a declared remote; otherwise `@` remains part of the tag
or branch name. Then recognize `tag:` and validate the remaining name as an
exact Git tag ref. `GIT_REMOTE` remains the default selected remote. An unknown
explicit `--remote` still fails. Tags whose names end in `@<declared-remote>`
have the same representational limitation as today's branch shorthand; do not
introduce an escape grammar in this slice.

Bare names, including `1.1.2`, remain **bookmark-only**; missing bookmarks may
offer a “use tag:…” hint, never fallback. `HEAD` remains the existing
main-then-master rule. Thus Hex's `dev`, Mole's `linux` plus `INSTANCE: linux`,
and zx's `store-pnpm@rektide` retain their intended meanings
([`hex.src.pb:25–28`](/hex.src.pb),
[`mole.src.pb:39–43`](/mole.src.pb),
[`zx.src.pb:4–11`](/zx.src.pb)). No change to upstream-default discovery.

**Compatibility qualification:** existing bookmark-only fixtures and JSON should
remain byte-identical. There is one real correctness exception: a same-named
tag currently hijacks the textual `branch@remote` passed after the bookmark
check. The empirical collision above disproves absolute byte identity for
that case. Use the already-validated bookmark's exact commit at deployment
creation, and explicit bookmark revsets wherever branch refresh still passes a
base name (`refresh.ts:347,355`). This is an intentional collision fix, not a
switch to tag fallback. Do not silently claim both absolute compatibility and
unambiguous kind selection.

### Retained binding and workspace state

Create an untracked local bookmark at the **resolved release commit**, never
at mutable `@`, named:

```text
compfuzor/pin/<sha256(canonical-workspace-path)>/<sha256(remote + NUL + tag-name)>
```

Use full digests; readable tag text belongs in notices, not a lossy `safeLabel`
identity. The bookmark is a retained first-use binding and reachability root,
not a branch to advance, publish, or track. It is workspace-specific so two
deployments can independently bind a release. `INSTANCE` is deployment naming,
not pin identity. No automatically pruned refs, new state files, or global
tag-to-branch mapping are needed. Existing bookmark creation and recovery names
already have distinct ownership
([`harvest.ts:23–36,75–77`](/archive/src/recovery/harvest.ts)); keep pins outside
both recovery namespaces.

The pin is immutable **by toolkit policy**, not tamper-proof: an operator can
inspect/change a local bookmark. A conflicting pin, or tracking of this reserved
pin name on a real remote (not jj's colocated `@git` mirror), is an error, not
permission to overwrite.
Changing selector creates another retained binding; it does not erase the old
one. Moving a workspace to a different canonical path creates a different pin
identity; path relocation/rebinding is deliberate, outside automatic migration.

For creation, resolve a tag to one concrete commit and use
`jj workspace add --colocate --revision <full-commit-id>` with the existing
workspace-name/admission machinery. Then create the binding from the deployment
workspace, not by operating on archive main. No `jj edit`, checkout of the tag
object, or tag tracking mutation is needed. On an already admitted workspace,
use `jj new <full-commit-id>` only when selection legitimately changes.
These full-ID command examples are shorthand: at a jj revset boundary, use
`commit_id("<full-commit-id>")` to force commit identity even if an unusual tag
itself has that hexadecimal name. Do the same for `revision()` queries.

A successful tag deployment must have an **empty, conflict-free `@` with exactly
one parent equal to the pin**. Reject dirty `@`, merge parents, or commits with
local work rather than merging them into a release or discarding them. Snapshot
first so unsaved edits become inspectable jj work; leave them intact on refusal.
Clean empty workspaces may switch to another explicitly declared tag with
updates enabled. Return an actionable local-work error for other states; the
operator decides how to preserve/rehome that work. This intentionally differs
from branch refresh's harvest/merge policy
([`refresh.ts:142–148,314–365`](/archive/src/repository/refresh.ts)). A pin names
the release **base**, not a promise of clean ignored build artifacts.

### Update and fetch policy

Tag mode is a deliberately narrow deployment path:

- Its effective fetch scope defaults to **selected** and fetches only
  `--remote exact:<remote> --tag exact:<tag>`, with
  `git.abandon-unreachable-commits=false`. Reject explicit `fetch-scope=all`
  and `untrack!=none` for tag mode in this first slice; do not silently ignore
  them. Broad archive/bookmark maintenance remains a separate branch refresh.
  Branch mode retains its current all/none defaults and reconciliation.
- Do **not** pass `tag:…` to clone's `--branch`. A missing archive is bootstrapped
  with `jj git clone --colocate --remote <remote> --tag exact:<tag>` and optional
  depth, without branch reconciliation or pinning archive main. This can begin
  as a release-only archive; later archive maintenance can fetch its branches.
- Initial deployment needs live resolution even with `--update false` because
  there is no deployed source yet. An existing workspace with `--update false`
  performs no network operation, does not switch selectors or advance `@`, and
  uses its retained pin. Require that binding and the clean-child invariant;
  an unbound existing workspace requires one deliberate update-enabled run.
  Remote management/snapshot are not promised to be a dry run, consistent with
  the current early-return boundary
  ([`refresh.ts:118–139`](/archive/src/repository/refresh.ts)).
- With `--update true`, check the selected remote's **live** exact tag using
  `git ls-remote --exit-code --tags -- URL refs/tags/<tag> refs/tags/<tag>^{}`.
  Distinguish exit 2/no exact ref from transport failure. A stale jj cache or
  local tag must not satisfy missing upstream existence. Use the declared URL
  after the existing remote-URL admission/reconciliation decision.
- Compare its advertised peeled commit to the retained binding **before fetch**.
  A moved target refuses deployment; even an ancestor/fast-forward tag movement
  is still a changed release. If unchanged or unbound, fetch, query native jj
  remote tags, and check live advertisement again. Require the before/after
  advertisement tuples to agree and jj's single commit target to match. A
  racing change fails for retry; these observations are not a server lock.
- Reject non-commit tags, missing/conflicted native remote tags, incomplete
  fetches, and malformed/ambiguous advertisements. For annotated tags the
  deployment comparison is the **peeled commit**, not the tag-object OID.
  Reannotation at the same commit is permitted and does not move the deployment;
  annotation/signature identity is explicitly outside this content-pin tier.

After a successful first binding, `--update true` is therefore normally a
validated no-op. A force-moved tag is not an invitation to run `jj new`:
retain old pin and workspace, fail loudly, and name old/new full commit IDs.
For deliberate acceptance the operator first preserves the old tip under a
chosen recovery bookmark, then explicitly sets the named pin to the reviewed
new commit and reruns. The diagnostic must explain this and prefer a new
version/`INSTANCE` when appropriate. No automatic accept-movement flag in this
first implementation. Fetch/ref updates completed before a racing failure can
remain; never advertise repository-wide transactional rollback.

### Notices, failures, and integrity tier

Keep the successful JSON envelope `{changed, notices}` and ensure every new
notice has `message`. Current `Notice` is a loose string-kind object
([`harvest.ts:12`](/archive/src/recovery/harvest.ts)); the handler's generic
fallback already prints message-bearing kinds
([`handlers/main.yml:4–12`](/roles/compfuzor_repo_notices/handlers/main.yml)).

| Kind | Proposed meaning / fields |
|---|---|
| `tag-pin` | Newly established/activated binding: `name` = tag, `target` = full peeled commit, plus `message` containing selected remote, workspace and pin bookmark. Emit only for binding creation or real selector activation, not on every no-op. |
| `tag-pin-moved` | Refused update: `name`, `target` = newly advertised commit, and `message` with previous commit and retained pin. |
| `tag-pin-missing` | Refused selection: `name` and `message` naming remote, workspace and whether an old pin/cache exists. Do not substitute another remote/local tag. |
| `tag-pin-local-work` | Refusal to materialize a release over nonempty/conflicted/merge work, with current revision and remediation. |

The last three are **error diagnostics**, not successful results. Attach the
notice-shaped data to a typed library error and format its kind/message on
stderr. Preserve nonzero exit and empty stdout; do not return `changed:false`
as though a refused deployment succeeded. The current failure boundary requires
that behavior
([`cli/failure.ts:30–56`](/archive/src/cli/failure.ts)); Ansible only parses a
successful result and cannot accumulate failure notices in its later collector
([`repo_jj_archive.tasks:83–96`](/tasks/compfuzor/repo_jj_archive.tasks)). If
structured failure JSON is later desired, it needs a separate output-contract
change, not mixed partial JSON here.

Unchanged success returns the existing exact no-op result with no notices.
This also avoids making every rerender look changed merely because the notice
collector currently uses `changed_when: true`
([`repo_jj_archive.tasks:89–96`](/tasks/compfuzor/repo_jj_archive.tasks)). Pin
creation and actual workspace selection count as changes; checking a live tag
does not. Count native selected-tag ref/target changes made by this run even
when deployment content stays fixed; do not claim to account for tag annotation
metadata-only changes in this first content tier.

**Hash verification is deferred, explicitly.** A first-use tag binding detects
later commit drift, not a compromised first fetch or a replacement pin bookmark.
An optional future `GIT_VERSION_HASH` should mean a full **peeled Git commit
OID**, verified on initial and subsequent resolution, not the bypy tarball
SHA-256. Annotation-object identity, signed-tag trust, archive-byte checksums,
and a source-tree SHA-256 are different contracts. Do not copy PoDoFo's tarball
digest into a commit-ID option or describe this tier as equivalent verification.

## Implementation sketch

Keep selection policy in the library and shell execution argv-only. The sketch
below is a coherent destination, not instructions to modify files in this wave.

1. **Typed selection helper** in a small new `repository/selection.ts`:
   `parseSelection(version, remote, declaredRemotes)` returns either
   `{kind:"bookmark", name:"HEAD"|string, remote, explicitRemote}` or
   `{kind:"tag", name, remote}`. Preserve today's declared-suffix rule exactly;
   validate `tag:` before side effects, including nonempty/legal Git ref name.
   Use `git check-ref-format refs/tags/<name>` as an argv-only local validator,
   not ad hoc semver validation: tags need not resemble version numbers.
   Use exact patterns and properly quoted jj string literals, never splice a
   tag name into a revset expression. No generic revset input.

2. **`repository/jj.ts`:** add `tagRefs(dest, queryOptions?, execution?)`, using
   `jj tag list --all-remotes -T REF_TEMPLATE`, a separate `TagRef` map keyed
   by `refKey(name,remote)`, and the same strict row checks as `refs()`. Keep
   `refs()` bookmark-only so existing recovery/custody users do not see tags as
   branches. Select a normal target by exact key; reject absent/conflicted
   targets; then query the full commit ID with `revision()`. Add an optional
   query-options argument without breaking existing callers if pinned revision
   queries are needed: current `revision()` always invokes mutating-load mode
   ([`jj.ts:190–200`](/archive/src/repository/jj.ts)). Never use raw
   `tag@remote` resolution. Use explicit `bookmarks(exact:…)`/resolved commit
   targets for the narrow branch/tag collision fix described above.

3. **`repository/tag-pin.ts` and the existing Git boundary:** implement
   `advertisedTag`, `prepareTagPin`, `applyTagPin`. The prepared value carries
   typed selection, validated commit, expected pin name/old target, and notices
   within one invocation; it is not a replayable authorization artifact.
   `advertisedTag` parses exact ref/peeled rows, checks OID shape, and verifies
   commit type after fetching through jj. Run live Git through the existing
   normal `git()` adapter with `Effect.runPromise(...,{signal})`, not `gitRead`:
   `gitRead` suppresses global configuration and lazy network behavior, and the
   normal adapter deliberately strips inherited `GIT_*`
   ([`git.ts:77–104,133–155`](/archive/src/repository/git.ts)). Explicitly forward
   only approved transport/auth keys such as `GIT_SSH_COMMAND`, `GIT_SSH`,
   `GIT_ASKPASS`, `GIT_TERMINAL_PROMPT`; never restore routing/config-injection
   keys wholesale. Keep ordinary HOME-based credentials, abort handling,
   redaction and actionable transport errors. Use a deliberate cwd and the
   admitted URL, not an unvalidated remote abbreviation. Do not manipulate the
   internal Git refs observed in the experiment.

4. **`repository/deploy.ts`:** keep all common destination, nesting, archive
   identity, remote mismatch and alias checks. Parse early; branch requests
   follow the existing path. Tag requests take this sequence:
   **admit paths/options/remotes → snapshot/check an existing deployment's
   local work → live/cached tag preparation → bootstrap archive if necessary
   → finish native resolution → add workspace at exact commit if absent
   → bind/apply in deployment workspace → return merged result**.
   For bootstrap, perform the first live existence/pin check before clone and
   finish fetch/post-check after clone. Do not call branch `refreshArchive` on
   the new archive with the tag selector. Check the existing pin before fetch
   even if another workspace already refreshed jj's shared tag cache. Complete
   tag validation before unlinking an admitted archive alias; retain the
   existing identity recheck and restoration behavior. Create pin bookmarks
   only from the deployment workspace after creation, avoiding extra archive
   main snapshotting. Do not fetch twice by preparing independently in both
   `deployWorkspace` and its final refresh handoff.

5. **`repository/refresh.ts`:** validate the common options, parse selector,
   and dispatch tag mode before branch clone/base logic. Compose the same
   prepare/apply helpers for an explicitly invoked tag `refresh --dest`; in
   that case the caller explicitly owns selection of that checkout, unlike
   deploy's backing archive. `applyTagPin` snapshots/rechecks clean single-parent
   state immediately before any `jj new`, compares pin to the prepared commit,
   creates a missing pin without overwriting, and verifies the final invariant.
   Keep existing branch harvest, ahead-base preservation, tracking and merge
   ordering intact. Never pass a tag into `ancestor()` to decide whether its
   movement is acceptable. For update-disabled existing deployments use only
   the binding, with no fetch, live check, or selector switch. Preserve partial
   state and errors; no automatic deletion or restore of fetched refs.

6. **CLI deploy/refresh definitions:** retain `--branch`; add selector help and
   make `fetch-scope` optional at the CLI boundary rather than eagerly defaulting
   it to `all`. Let the library select all for bookmarks, selected for tags;
   reject explicit all for tags. Today both commands impose all before calling
   the library
   ([`cli/commands/deploy.ts:22–27,51–54`](/archive/src/cli/commands/deploy.ts),
   [`cli/commands/refresh.ts:26–39,73–76`](/archive/src/cli/commands/refresh.ts)).
   Preserve success/error output; render the new error kinds through their
   messages. Export intentional public helpers/types only if they really need
   to be library API, rather than publishing every internal pin primitive.

7. **Ansible and guide:** `repo_jj_archive.tasks` continues passing `--branch`
   and `--update` exactly as now; add comments/examples for `tag:` and let the
   existing optional `JJ_FETCH_SCOPE` pass-through trigger the tag-specific
   validation. Its bookmark-conflict preflight is currently broad
   ([`repo_jj_archive.tasks:13–34`](/tasks/compfuzor/repo_jj_archive.tasks));
   skip that bookmark-only check for explicit tag mode so an unrelated branch
   conflict cannot block a valid release pin. Do not skip archive health or
   selected-tag/pin checks in the runner. In `archive/README.md`, add a release
   tag subsection near Compfuzor integration, amend command/help examples,
   explain live versus update-disabled cached checks, retained pin names,
   explicit movement acceptance, rejected scope controls, and the content-only
   integrity tier. Add an explained link from the inquiry index when the
   operator commissions the next writing/implementation stage; this wave does
   not edit that existing file.

### Parity and PoDoFo migration

Routing is not based on whether `GIT_VERSION` resembles a release. A truthy
primary `REPO` plus truthy `ARCHIVE_DOWNLOAD` enters the archive task; with
archive download false the primary enters `repo_git`, while auxiliary `REPOS`
can enter Git alongside the primary archive lane
([`compfuzor.includes:171–174`](/tasks/compfuzor.includes),
[`repo_git.tasks:34–38,65–79`](/tasks/compfuzor/repo_git.tasks)). The Git task
passes normalized `item.version` straight to Ansible's Git module
([`repo_git.tasks:130–142`](/tasks/compfuzor/repo_git.tasks)); its ordinary Git
tag selection is already available. It does not traverse the jj bookmark check.

For public selector parity, commission a small companion Git-task change:
after building each `git_repos` record, normalize **only explicit `tag:` values**
to `refs/tags/<name>`, applying the declared-remote suffix rule for those new
tag selectors and selecting that remote's URL. Cover primary, mapping/list
auxiliaries, and per-item version overrides; reject malformed tag selectors.
Leave ordinary Git versions and their existing normalization untouched. Current
primary remote splitting is at
[`repo_git.tasks:43–63`](/tasks/compfuzor/repo_git.tasks); supplemental forms are
assembled separately at lines 65–79. Do not accidentally add `tag:` support
only to one shape. This supplies **selection syntax parity**, not a claim that
Ansible's Git module implements the jj lane's retained-binding/refusal policy.

Once the feature and its tests land, **offer PoDoFo migration, do not include it
automatically**. Keep `INSTANCE: "1.1.2"`; replace GET_URLS with `REPO` plus
`GIT_VERSION: "tag:1.1.2"`, point CMake at the deployment `REPO_DIR`, and remove
the extraction-only build steps. Its present header/extraction contract is at
[`podofo.src.pb:16–33,58–73`](/podofo.src.pb). First verify source-tree/build
equivalence to the bypy artifact and decide how to replace its independent
tarball integrity reference. Retain the tarball lane if that artifact contract
is itself desired; tag support removes a blocker, not an obligation to migrate.

## Verification plan for the commissioned implementation

The existing fixture creates bare sources and seed clones, exposes `toolkit()`
for source CLI calls, uses `.test-agent` temporary repositories, and can
intercept selected jj invocations
([`repo_jj_archive.test.py:14–76`](/tests/integration/repo_jj_archive.test.py)).
Extend that harness rather than use real archives. Test both source and built
bundle where the current workspace tests already distinguish them
([`repo_jj_archive.test.py:184–204,582–619`](/tests/integration/repo_jj_archive.test.py)).

Required cases:

1. Lightweight and annotated release targets older than branch tip; missing
   archive, existing archive, tag-only archive, depth 1, and initial update=false.
   Assert exact `@-` OID, empty/conflict-free single-parent `@`, colocation,
   retained pin, and no release-named deployment branch.
2. Repeated update=true validates live source and returns exact no-op JSON;
   advancing a branch does not change deployed release content. Non-default
   declared remotes and `tag:name@remote` select the right origin/fork target.
3. Bare branch and tag with the same name but different commits: bare selects
   branch, explicit tag selects tag; no implicit fallback. Include names with
   punctuation/`@`, malformed tags, exact matching rather than wildcard or
   revset injection, unknown remotes, and unchanged HEAD main/master cases.
4. Force-moved lightweight and annotated tags: refuse with old/new IDs, retain
   pin/checkout, no stdout JSON. Detect movement even when another workspace
   fetched it earlier. Same-commit reannotation is allowed without content
   movement. Conflicting/local/peer tag state cannot substitute for origin.
5. Deleted remote tag with deliberately stale cached native tag: missing error
   despite successful no-op jj fetch. Distinguish authentication/network failure
   from absent ref. Intercept live/fetch boundary to simulate racing movement;
   fail without switching or silently accepting a different target.
6. Existing update=false does no network and keeps its pin even after remote
   movement/deletion; unbound existing state or a changed selector is refused.
   Explicit new tag with updates enabled can select a clean workspace; old pin
   remains. Explicit all-scope/untrack override gets an early, clear error.
7. Dirty edits, nonempty local commits, multiple parents, conflicting pin, and
   attempted pin tracking: retain exact work, do not merge a release, do not
   overwrite pin. Failures after pin creation leave inspectable retry state.
8. Reuse archive-alias/occupied-path/nesting/failure-injection fixtures, including
   missing/moved tag preflight leaving an admitted symlink intact. Assert archive
   main content/parents remain intact and later refreshes do not snapshot it;
   preserve the existing one-time workspace-creation snapshot allowance
   ([`repo_jj_archive.test.py:207–303,439–467,643–666`](/tests/integration/repo_jj_archive.test.py)).
9. Ansible tag notice collection prints a message at play end on binding; repeat
   is not changed merely by active-pin reporting. A tag path is not blocked by
   unrelated bookmark conflict. Error output remains actionable rather than a
   JSON parse failure. Existing handler/failure harness precedents are at
   [`repo_jj_archive.test.py:880–915,1039–1057`](/tests/integration/repo_jj_archive.test.py).
10. Full includes exercise tag syntax through both lanes and all auxiliary Git
    record shapes. Preserve the current branch-only fixtures without updating
    expected output just to accommodate a refactor; full-lane routing precedents
    are at [`repo_jj_archive.test.py:918–1002`](/tests/integration/repo_jj_archive.test.py).
    Add unit tests for selection parsing, pin identity, advertisement decoding,
    error kinds, cancellation, and sanitized auth-environment forwarding.

Run the repository's source tests/checks and integration tests, then rebuild
and commit the distribution with implementation, as the development guide
requires ([`archive/README.md:485–498`](/archive/README.md)). This design wave
ran only the described scratch experiments and Markdown verification; it makes
no implementation-test pass claim.

## Operator decisions still open

1. **Sharpest choice:** accept fail-closed release immutability with a retained
   first-use binding, or intentionally follow force-moved tags? This design
   recommends refusal, with explicit operator rebinding after preserving the
   old tip. The choice changes what rerendering a dependency is allowed to do.
2. Is a first-use content pin sufficient, or must production dependency releases
   require an independently reviewed commit OID from day one? If the latter,
   commission the expected-commit knob with this feature rather than presenting
   tarball SHA-256 as transferable trust.
3. Is the narrow selected-tag-only fetch policy acceptable for the first slice,
   with all-scope/untrack overrides refused? Broad bookmark maintenance can be
   added only with the existing displaced-tip safety policy deliberately carried
   over; it should not arise accidentally from a release selection.
4. Approve the narrow branch/tag collision correctness exception to byte-identical
   compatibility, and decide separately whether PoDoFo should actually migrate
   from its artifact-based build after source equivalence is verified.
