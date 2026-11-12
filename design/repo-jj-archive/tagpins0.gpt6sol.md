---
type: Design
title: Explicit release-tag pins for jj archive deployments
description: Measured jj 0.45.1 behavior and the operator-selected GIT_TAG deployment contract, following moved releases with retained recovery tips.
resource: /design/repo-jj-archive/tagpins0.gpt6sol.md
status: draft
generated: { by: model:gpt6sol, at: 2026-11-12 }
updated: { by: model:gpt6sol, at: 2026-11-12 }
sources:
  - resource: opencode://ses_e2e7a0f5affey2JwnudAU7v203
    title: Tag experiments, original design, commissioned implementation and local PoDoFo rollout
  - resource: opencode://ses_e2e9cc31bffenS73dI1VANB4TT
    title: Operator decisions on GIT_TAG syntax, follow-with-recovery policy, primary Git parity, and PoDoFo migration, conveyed through the parent
  - resource: /archive/src/repository/tag-pin.ts
    title: Live advertisements, native resolution, working-copy admission and pin/recovery application
  - resource: /archive/src/repository/selection.ts
    title: Independent GIT_TAG selection and early option validation
  - resource: /archive/test/repository/tag-pin.test.ts
    title: Selection, advertisement, environment and cancellation unit checks
  - resource: /.test-agent/tagpins/podofo-render.log
    title: Local PoDoFo render/build completion and tag-pin notice
  - resource: /.test-agent/tagpins/podofo-artifacts.log
    title: Source comparison, static libraries, OPT resolution and clean workspace evidence
  - resource: /.test-agent/tagpins/verify-podofo.py
    title: Read-only source and artifact verification, excluding Gitlink recursion
  - resource: /.test-agent/tagpins/integration-final.log
    title: Final complete archive integration rerun, 96 passing tests
  - resource: /.test-agent/tagpins/podofo-smoke.sh
    title: Installed static-library consumer link and one-page PDF smoke command
  - resource: /.test-agent/tagpins/podofo-smoke.cpp
    title: Public API smoke consumer for the installed PoDoFo release
  - resource: /doc/archive-toolkit/custody.md
    title: Custody verification and non-guarantees, distinct from deployment release pins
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

**Operator-selected contract:** opt in with `GIT_TAG: "1.1.2"`, resolve the
selected **remote tag** through jj's native tag inventory, and materialize an
empty deployment working-copy commit on its exact peeled commit ID. Retain a
workspace-specific bookmark recording the current release. Updating validates
the live tag and **follows moved tags with an old→new notice and a retained
recovery bookmark**, never silently abandoning the old target. The original
wave recommended refusal and a `tag:` prefix; those alternatives were not
accepted. Empirical findings below remain the original wave's evidence.

### Operator decisions (2026-11-12)

The operator decided in session `ses_e2e9cc31bffenS73dI1VANB4TT`, conveyed through
the parent, and commissioned implementation in this session:

1. **Separate `GIT_TAG`, not `tag:`.** `GIT_VERSION` retains its existing branch
   grammar, `HEAD` default and declared `@remote` split. A tag uses `GIT_REMOTE`
   (default origin), without splitting its literal name. A non-default branch
   plus tag is an actionable hard error. Deploy and refresh gain `--tag`.
2. **Follow moved releases with notice and recovery.** Update-enabled runs
   advance clean empty workspaces and the pin to the live peeled commit;
   `tag-pin-moved` carries old/new full IDs. Preserve the old target under a
   dated recovery bookmark before moving the pin. Local work is still refused.
3. **Include the collision fix and light primary Git parity.** Explicit bookmark
   identity fixes same-name branch/tag collisions. Only the primary non-archive
   `REPO` receives `GIT_TAG` as Ansible Git's version; auxiliary `REPOS` shapes
   are unchanged. Both-set validation applies on both primary lanes.
4. **Migrate PoDoFo as the first tag consumer after tests pass.** Keep
   `INSTANCE: "1.1.2"` and static/lib-only/PIC CMake flags; use the repository
   checkout and an out-of-tree `DIR/build` so artifacts do not enter snapshots.
   Retire GET_URLS/extraction, retain the bypy checksum as provenance, and
   preserve `/opt/podofo-1.1.2` plus calibre's environment paths. A later switch
   to `GIT_VERSION: master` would drop `GIT_TAG`; it is not part of this rollout.

The following situation/code citations describe the **original design baseline
at commit `380d8905`**, not current post-implementation line offsets. The updated
contract and implementation map below supersede the original recommendations.

PoDoFo is the motivating consumer. Its header records the bookmark-only
limitation and the bypy tarball SHA-256
`d6ffe6fc173ac6d6e5b00f5cb9db01990cab1bdf7cc03bdeffce3013bc9ec63a`;
the actual declaration uses `GET_URLS` and builds an extracted `DIR/src`
([`podofo.src.pb:16–33,58–73`](/podofo.src.pb)). The checksum in that header is
not a claim that this playbook currently verifies it.

At that baseline, selection crossed two distinct layers:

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
| Explicit `tag:1.1.2` | Clear pin intent; `:` is not valid in Git branch/tag names, so it does not steal an ordinary existing bookmark name. Easy to reject empty/invalid tag names. | Initially recommended, **superseded by operator-selected separate `GIT_TAG`**. No prefix parser was implemented. |
| Treat `GIT_VERSION` as an arbitrary jj revset | Powerful and apparently small. | Loses remote/kind certainty, changes the declaration's trust boundary, and introduces expression/multiple-target ambiguity. Not needed for release tags. |
| Convert a tag into a shared local branch and reuse branch refresh | Reuses more existing reconciliation. | Turns an immutable release selection into a mutable/ahead/merge policy; same-tag deployments can interfere through that shared branch. |
| Follow changed tags on `--update true`, with a warning | “Update means follow the remote.” | Initially rejected over unchanged release declarations; **operator selected follow with a retained pin, mandatory displaced-tip recovery and old/new notice**. |
| **Separate `GIT_TAG`** | Leaves branch syntax intact and makes the branch/tag choice explicit. | New var/CLI flag and primary Git-task handling. **Selected by the operator.** |

## Recommended contract

### Syntax and compatibility

```yaml
REPO: https://github.com/podofo/podofo
INSTANCE: "1.1.2"
GIT_TAG: "1.1.2"
# GIT_REMOTE: release  # when release is declared in GIT_REMOTES
```

Keep `--branch`, library `version`, and Ansible `GIT_VERSION` unchanged. Add
`--tag`, library `tag`, and Ansible `GIT_TAG`. Non-default branch plus tag is
refused before side effects (`HEAD` is the permitted default). Only branches
retain the current final-`@` declared-remote split. A tag name is literal,
including any `@`, quotes or revset-looking punctuation; select its remote with
`GIT_REMOTE`/`--remote`. Validate an exact `refs/tags/<name>` with
`git check-ref-format` before mutation. There is no `tag:` prefix, semver-only
restriction or arbitrary revset input. An unknown selected remote still fails.

`GIT_VERSION` names, including `1.1.2`, remain **bookmark-only** in the archive
lane, with no tag fallback. `HEAD` remains the existing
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
identity. The bookmark is the retained current release binding and reachability
root, not a branch to publish or track. Move it only after saving its old target
when following an updated release. It is workspace-specific so two deployments
can independently follow a release. `INSTANCE` is deployment naming,
not pin identity. No automatically pruned refs, new state files, or global
tag-to-branch mapping are needed. Existing bookmark creation and recovery names
already have distinct ownership
([`harvest.ts:23–36,75–77`](/archive/src/recovery/harvest.ts)); keep pins outside
both recovery namespaces.

Do not conflate release selection with custody: the
[custody receipt/vault contract](/doc/archive-toolkit/custody.md#receipt-vault-and-non-guarantees)
checks object closure, manifests, bundle checksum and a fresh restore
(`custody.md:164–182`). A deployment pin plus saved former commits is not that
independent backup/restore proof; it selects source for a checkout.

The pin is maintained by the toolkit, not tamper-proof: an operator can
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
- Do **not** pass a tag to clone's `--branch`. A missing archive is bootstrapped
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
- Load the retained binding **before fetch**; do not infer the old release from
  jj's shared cache, which another workspace may already have refreshed. Fetch,
  query native jj remote tags, and check live advertisement again. Require the
  before/after advertisement tuples to agree and jj's single commit target to
  match. A racing change fails for retry; these observations are not a server
  lock. A changed target, including a fast-forward or rewind, is a release move.
- Reject non-commit tags, missing/conflicted native remote tags, incomplete
  fetches, and malformed/ambiguous advertisements. For annotated tags the
  deployment comparison is the **peeled commit**, not the tag-object OID.
  Reannotation at the same commit is permitted and does not move the deployment;
  annotation/signature identity is explicitly outside this content-pin tier.

After initial binding, unchanged `--update true` is a validated no-op. For a
changed live peeled target, first retain the old pin's exact commit under a
dated `compfuzor/save/tag-<remote>-<name>-…` bookmark. Create a new empty child
at the new commit, move the pin there, and emit `tag-pin-moved` with old→new
full IDs and the recovery name. Recovery is mandatory even with the branch-only
`--no-save-displaced` control. Dirty/nonempty/merge/conflicted work is still
refused; a release is never merged over local work. The earlier fail-closed
policy remains an option considered, not the commissioned behavior. Partial
fetch/ref/recovery state after a failure is retained for investigation; do not
advertise repository-wide transactional rollback or automatically prune it.

### Notices, failures, and integrity tier

Keep the successful JSON envelope `{changed, notices}` and ensure every new
notice has `message`. Current `Notice` is a loose string-kind object
([`harvest.ts:12`](/archive/src/recovery/harvest.ts)); the handler's generic
fallback already prints message-bearing kinds
([`handlers/main.yml:4–12`](/roles/compfuzor_repo_notices/handlers/main.yml)).

| Kind | Proposed meaning / fields |
|---|---|
| `tag-pin` | Newly established/activated binding: `name` = tag, `target` = full peeled commit, plus `message` containing selected remote, workspace and pin bookmark. Emit only for binding creation or real selector activation, not on every no-op. |
| `tag-pin-moved` | Successful followed update: `name`, `target` = new full peeled commit, and `message` with old→new full IDs and the saved recovery bookmark. |
| `tag-pin-missing` | Refused selection: an error notice's `message` names the selected remote/tag and explains that cached tags cannot prove existence. Do not substitute another remote/local tag. |
| `tag-pin-local-work` | Error notice refusing nonempty/conflicted/merge work or an empty child on an unrecognized local base, with an actionable `message`. |

The last two are **error diagnostics**, not successful results. Attach the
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

**Hash verification is deferred, explicitly.** A retained tag binding records
and reports later commit movement; it does not reject it, verify the first
fetch, or authenticate a replacement pin bookmark.
An optional future expected-commit knob (for example `GIT_TAG_COMMIT`) should
mean a full **peeled Git commit OID**, verified on every resolution, not the bypy tarball
SHA-256. Annotation-object identity, signed-tag trust, archive-byte checksums,
and a source-tree SHA-256 are different contracts. Do not copy PoDoFo's tarball
digest into a commit-ID option or describe this tier as equivalent verification.

## Implementation sketch

Keep selection policy in the library and shell execution argv-only. This is the
commissioned implementation map; exact verification results are recorded below.

1. **Typed selection helper** in `repository/selection.ts`: `tagSelection`
   returns undefined for branch-only inputs without parsing or changing them.
   With `tag` present it validates mutual exclusion, selected remote and narrow
   scope options, returning `{kind:"tag", name, remote, url}`. `validateTagName`
   in `tag-pin.ts` runs argv-only `git check-ref-format refs/tags/<name>` before
   mutation. Tag names need not resemble version numbers. Exact jj patterns
   quote string literals; the tag itself is never interpolated as a revset.

2. **`repository/jj.ts`:** add `tagRefs(dest, queryOptions?, execution?)`, using
   `jj tag list --all-remotes` with JSON-encoded name/remote template columns,
   a separate `TagRef` map keyed by `refKey(name,remote)`, and strict row checks.
   JSON identity preserves tags with quotes and expression punctuation. Keep
   `refs()` bookmark-only so existing recovery/custody users do not see tags as
   branches. Select a normal target by exact key; reject absent/conflicted
   targets and require agreement with the live peeled commit. `tagRefs` queries
   are pinned/read-only; `revision()` remains unchanged for explicit working-copy
   observation after snapshot. Never use raw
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
   saves displaced release tips before moving an existing pin (or creates an
   absent pin), and verifies the final invariant.
   Keep existing branch harvest, ahead-base preservation, tracking and merge
   ordering intact. Never pass a tag into `ancestor()` to decide whether its
   movement is acceptable. For update-disabled existing deployments use only
   the binding, with no fetch, live check, or selector switch. Preserve partial
   state and errors; no automatic deletion or restore of fetched refs.

6. **CLI deploy/refresh definitions:** retain `--branch`; add `--tag` and help and
   make `fetch-scope` optional at the CLI boundary rather than eagerly defaulting
   it to `all`. Let the library select all for bookmarks, selected for tags;
   reject explicit all for tags. The former eager CLI default was removed in
   both command definitions; the branch library's default remains all.
   Preserve success/error output; render the new error kinds through their
   messages. Export intentional public helpers/types only if they really need
   to be library API, rather than publishing every internal pin primitive.

7. **Ansible and guide:** `repo_jj_archive.tasks` continues passing `--branch`
   and `--update`; add `--tag` only when `GIT_TAG` is defined and let the
   existing optional `JJ_FETCH_SCOPE` pass-through trigger the tag-specific
   validation. Skip its broad bookmark-only preflight for explicit tag mode so an unrelated branch
   conflict cannot block a valid release pin. Do not skip archive health or
   selected-tag/pin checks in the runner. In `archive/README.md`, add a release
   tag subsection near Compfuzor integration, amend command/help examples,
   explain live versus update-disabled cached checks, retained pin names,
   followed movement and recovery, rejected scope controls, and the content-only
   integrity tier. Add an explained link from the inquiry index when the
   implementation is reviewed; this slice leaves that existing index unchanged.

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

For **primary-REPO-only** parity, `repo_git.tasks` asserts non-default branch/tag
exclusion and validates the tag ref before directory creation. In the primary
normalization block only, `GIT_TAG` becomes `refs/tags/<name>` passed to Ansible
Git's existing `version` field. The selected remote remains `GIT_REMOTE`.
Ordinary Git versions and **all auxiliary `REPOS` forms are unchanged**; do not
generalize their selector machinery. This is selection parity, not a claim that
Ansible Git implements jj's retained-pin and displaced-release recovery policy.

PoDoFo migration **is commissioned** after passing implementation checks.
Keep `INSTANCE: "1.1.2"`; replace GET_URLS with `REPO` plus `GIT_TAG: "1.1.2"`,
use `cmake -S "$REPO_DIR" -B "$DIR/build"`, and retain static/lib-only/PIC
flags and install prefix. The out-of-workspace build prevents compiled outputs
from becoming local source work on the next tag refresh. Preserve the bypy
tarball checksum as provenance, not a Git content-verification claim. Inspect
occupied paths before the local render and deliberately rehome retired tarball
sources/scripts without discarding unfamiliar work. The OPT link and calibre's
PODOFO paths must continue resolving. A later master-branch experiment would
remove GIT_TAG and set GIT_VERSION: master; it is not this tag-first migration.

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
   declared remotes and separate `--tag`/`--remote` select the right fork target.
3. Bare branch and tag with the same name but different commits: bare selects
   branch, explicit tag selects tag; no implicit fallback. Include names with
   punctuation/`@`, malformed tags, exact matching rather than wildcard or
   revset injection, unknown remotes, and unchanged HEAD main/master cases.
4. Force-moved lightweight and annotated tags: follow to a new empty child,
   update the pin, emit old→new IDs, and retain the old target under a recovery
   bookmark. Detect movement even when another workspace fetched it earlier.
   Same-commit reannotation is a no-op. Peer/local tags cannot substitute for
   the selected remote tag.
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
10. Full includes exercise GIT_TAG through both primary lanes, both-set errors,
    and unchanged auxiliary Git behavior. Preserve branch-only fixtures without updating
    expected output just to accommodate a refactor; full-lane routing precedents
    are at [`repo_jj_archive.test.py:918–1002`](/tests/integration/repo_jj_archive.test.py).
    Add unit tests for selection parsing, pin identity, advertisement decoding,
    error kinds, cancellation, and sanitized auth-environment forwarding.

Run the repository's source tests/checks and integration tests, then rebuild
and commit the distribution with implementation, as the development guide
requires ([`archive/README.md:485–498`](/archive/README.md), original baseline
coordinates). The initial design wave ran scratch experiments and Markdown
verification only; commissioned implementation receipts are distinct evidence.

## Remaining boundaries, not reopened decisions

The operator settled syntax, following moved tags, the collision fix, narrow
fetch scope, primary-only Git parity and PoDoFo migration. Do not ask those
questions again as though they were unresolved. Independent expected-commit or
signature verification, broad tag-mode archive maintenance, pin relocation,
auxiliary Git selector support and a later PoDoFo master experiment remain
separate future work. If local occupied-path inspection reveals unfamiliar work
that cannot safely be rehomed, stop that deployment thread for an operator
decision rather than overriding the admission checks.

## Implementation receipts (2026-11-12)

- `c7aab710` — bookmark/tag collision fix and its two focused tests.
- `c74eb112` — GIT_TAG library/CLI/Ansible core, primary Git parity, native tag
  inventory, moved-tip recovery, unit/integration tests, and rebuilt distribution.
  Entry points are `tagSelection`, `prepareTagPin`, `applyTagPin`, `refreshTag`,
  `deployWorkspace`, and `tagRefs` in the files named in the implementation map.
- The release guide is [archive/README.md — Release tags](/archive/README.md#release-tags).

Exact check receipts:

```sh
python3 -m pytest --import-mode=importlib -q tests/integration/repo_jj_archive.test.py \
  -k 'bookmark_wins or merge_uses_bookmark'
# 2 passed, 41 deselected

python3 -m pytest --import-mode=importlib -q \
  tests/integration/repo_jj_archive.test.py \
  tests/integration/archive_library.test.py \
  tests/integration/archive_cli_contract.test.py \
  tests/integration/archive_custody_cli.test.py
# Initial run: 94 passed
# Final complete rerun after the last added cases: 96 passed

# Final added cases / local-stack guard and final rebuilt copied bundle:
python3 -m pytest --import-mode=importlib -q tests/integration/repo_jj_archive.test.py \
  -k 'tag_bundle_creation or conflicted_pin_and_partial or tag_noncommit or tag_refuses_local_work'
# 7 passed, 70 deselected

node --test 'archive/test/**/*.test.ts'
# tests 131; pass 131; fail 0

pnpm exec vp fmt archive/src script/repo-jj-archive.ts --check
# All matched files use the correct format. (58 files)
pnpm exec vp lint archive/src script/repo-jj-archive.ts
# exit 0
pnpm check:type
# tsgo --noEmit; exit 0
pnpm check:fuzings
pnpm check:sidepkg
pnpm check:mcp
# each exit 0
pnpm build
# Build complete; archive/repo-jj-archive.ts regenerated and committed
```

`pnpm check` **does not pass repository-wide**: after its initial formatting and
lint steps pass, `check:registry` stops on formatting in untouched
`runtime/registry/README.md` (`Format issues found in above 1 files`, exit 1).
That unrelated file was not edited. The direct checks above verify the owned
archive source and type surface without pretending the repository-wide gate
is green. An early focused tag run was interrupted after fixture PATH injection
made the installed mise shim recurse; `installed_jj()` now selects the real
binary for interception. The completed suite and final focused checks replace
that incomplete run; it is not counted as a pass.

Markdown/OKF verification uses:

```sh
cargo run --quiet --manifest-path ~/src/rekon/tool/rust/Cargo.toml -- \
  check --okf design/repo-jj-archive/tagpins0.gpt6sol.md archive/README.md
```

### PoDoFo live migration and build

The local tag-first rollout completed after the core checks above. Inspection
found `/usr/local/src/podofo-1.1.2/repo` vacant, so no occupied checkout was
converted or removed. Retired inputs were moved, not deleted, under
`/usr/local/src/podofo-1.1.2/retired-tarball-20261112/`: the old `src/`, tarball,
and generated `bin/build.sh` / `bin/get-urls.sh`. Installed `include/` and `lib/`
remained in place during cutover; CMake then installed the rebuilt libraries
there. The existing `/opt/podofo-1.1.2` symlink was not redirected.

```sh
ansible-playbook podofo.src.pb --syntax-check
# playbook: podofo.src.pb; exit 0

ansible-playbook -i 'localhost,' -c local podofo.src.pb \
  -e PKGS_BYPASS=True -e APT_BYPASS=True -e MODULES_BYPASS=True \
  -e SYSTEMD_THUNK_BYPASS=True \
  -e COMPFUZOR_REPO_JJ_RUNNER=/home/rektide/src/compfuzor/script/repo-jj-archive.ts
# localhost: ok=108 changed=6 unreachable=0 failed=0 skipped=202 rescued=0 ignored=0

node archive/src/repo-jj-archive.ts deploy --json \
  --archive /home/rektide/archive/podofo/podofo \
  --workspace /usr/local/src/podofo-1.1.2/repo \
  --repo https://github.com/podofo/podofo --tag 1.1.2 --label podofo-1.1.2
# {"changed":false,"notices":[]}

python3 .test-agent/tagpins/verify-podofo.py
# Tracked source comparison: identical=813 missing_from_old_archive=0 different=0
# The working copy has no changes.
```

The release's peeled commit is
`e91d8b727763724f3efd96c589c8033f4333c68c`. The workspace's empty child and
retained pin both select it. The comparison checked file bytes and executable
bits against the retired tarball source. Two Gitlinks (`extern/deps` and
`extern/resources`) were explicitly **not recursively compared or initialized**;
this is not a claim of submodule-content equivalence. The original local
tarball's measured SHA-256 matched the bypy value recorded in the playbook.

Build configuration evidence from `build/CMakeCache.txt` and target `flags.make`
files: source is `DIR/repo`, install prefix is `DIR`, lib-only and static are
enabled, and `-fPIC` is present for public/private/third-party static targets.
Artifacts observed after the successful build/install:

| Path | Observed result |
|---|---|
| `/usr/local/src/podofo-1.1.2/build` | Out-of-workspace CMake build directory. |
| `/usr/local/src/podofo-1.1.2/lib/libpodofo.a` | 14,716,122 bytes. |
| `/usr/local/src/podofo-1.1.2/lib/libpodofo_private.a` | 5,063,606 bytes. |
| `/usr/local/src/podofo-1.1.2/lib/libpodofo_3rdparty.a` | 1,156,806 bytes. |
| `/opt/podofo-1.1.2/include/podofo/podofo.h` | Resolves to the installed public header. |
| `/opt/podofo-1.1.2` | Still resolves to `/usr/local/src/podofo-1.1.2`. |

The existing `/usr/local/src/calibre-git/env` still declares
`PODOFO_INC_DIR=/opt/podofo-1.1.2/include/podofo` and
`PODOFO_LIB_DIR=/opt/podofo-1.1.2/lib`; both resolve. Calibre itself was not rebuilt
by this task. No occupied-path or destructive-action question remained blocked.

An installed-library consumer smoke additionally compiled a C++17 program using
`PdfMemDocument`, created an A4 page and saved it through the public API:

```sh
sh .test-agent/tagpins/podofo-smoke.sh
# .test-agent/tagpins/podofo-smoke.pdf: PDF document, version 1.4, 1 page(s)
ldd .test-agent/tagpins/podofo-smoke
# No libpodofo shared object; system crypto/font/image libraries remain shared.
```

The script uses `PKG_CONFIG_PATH=/opt/podofo-1.1.2/lib/pkgconfig` and
`pkg-config --cflags --libs --static libpodofo` to link the installed PoDoFo
archives. This is a static-PoDoFo consumer check, not a fully static executable
or a full calibre build. The migration is committed as `68e3a2ed`; the final
96-test integration receipt and this smoke result complete its verification.
