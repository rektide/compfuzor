---
type: ImplementationCheckpoint
title: Staged XDG directory migration before activation
description: Rename-only migration from every historical spelling to preferred nested names, explicit collision policy, fixture proofs and a deferred live activation runbook.
resource: /design/xdg-dirs/migrate0.gpt61sol.md
status: draft
tags: [xdg, migration, directories, compatibility, staged]
generated: {by: "model:openai/gpt-6.1-sol#high", at: 2026-11-11}
verified: {by: "model:openai/gpt-6.1-sol#high", at: 2026-11-11}
sources:
  - resource: opencode://ses_e3362eef1ffetrFisRJ6bMsItp
    title: Implemented and fixture-tested migration, deployed staged maps, verified real-home dry run and unchanged live state
  - resource: /xdg-dirs.etc.pb
    title: Partial active declaration, staged artifacts, manual migration bin and install lanes
  - resource: /vars/xdg.yaml
    title: Active DOCUMENTS and PUBLICSHARE declarations, intentionally unchanged
  - resource: /vars/xdg.preferred.yaml
    title: Preferred but unactivated target map
  - resource: /vars/xdg.legacy.yaml
    title: Every historical spelling inspected for each XDG key
  - resource: /files/xdg-dirs/migrate-dirs.py
    title: Rename-only planner and executor with key-level preflight
  - resource: /tests/xdg-dirs/test_migrate.py
    title: Fixture-only migration and nested install-lane verification
  - resource: /hex.src.pb
    title: Consumer resolves XDG DOCUMENTS in its runtime apply lane
---

# Scope and landing

Implemented and deployed **tooling**, not the live migration. The active map
remains `{DOCUMENTS: doc, PUBLICSHARE: public}`. The preferred map adds the
operator-selected `desktop`, `downloads`, `media/music`, `media/pic`,
`media/templates`, `media/video`, `src` (PROJECTS) and `media/book` (BOOKS).
`doc` and `public` remain their preferred spellings.

[The playbook](/xdg-dirs.etc.pb) loads only the active map as vars. Both staged
YAML maps ship visibly in `/etc/opt/xdg-dirs-main/`. A derived
`migrate-dirs.json` combines them for Python's standard library; it is not a
third authoring point. `migrate-dirs.py` ships alongside it, invoked by
`bin/migrate-dirs.sh`. The migration bin has no automatic run flag, become,
or install/apply action membership. It never reads or edits user-dirs.dirs.

# Implemented behavior

All declared legacy spellings are inspected, including multiple names for the
same key. The target is computed directly from the preferred map under HOME,
even while the active XDG values still point at old names. A single populated
real directory wins over empty ones; if all real directories are empty, prefer
an existing real target, otherwise the first historical real directory in map
order. Dotfiles count as content.

| Case | Action |
| --- | --- |
| a. Real legacy, absent target | Create missing real parent directories, rename the source to the target, leave a relative legacy-to-target compatibility link. |
| b. Target symlink points to a declared real legacy root | Remove that validated alias, rename the donor to the target, link the old root back to the target. Restore the original target alias if rename fails. |
| c. Historical symlink already resolves to/inside the real target | Verify and report already migrated; leave it unchanged. |
| d. Target real and empty, legacy populated | Atomically rename over the empty target, retaining the donor inode and contents, then link the old name. No contents merge. |
| e. Two or more populated real directories, including the live target | Fail the whole key before any changes for that key. `--skip-collisions` reports and leaves it untouched. |
| Empty legacy plus populated real target | `rmdir` the empty legacy, then create a compatibility link. Target inode/data stay untouched. |
| Multiple real historical directories | One populated plus empties: promote the populated donor and link every empty spelling. All empty: choose deterministically and link the others. Two populated: collision. |
| f. No legacy exists | Report only; do not create the target. The install lane will mkdir it on activation. |
| Historical alias to a declared real donor, before its rename | Keep the alias unchanged; the new old-root compatibility link preserves its resolution. Verify after migration. |
| Dangling, looping, file-valued or unrelated symlink; symlink-only with no declared real root | Fail that key without repointing the symlink. A live symlink into only a legacy subdirectory is also refused. |

PROJECTS is deliberately **not** an occupied-target collision today: `~/src`
is real and populated, while `~/Projects` is empty. The plan converts only
`Projects` into `Projects -> src`. It never moves `src`, changes `~/s -> src`,
or scans the checkout tree recursively.

## Safety boundaries

- Dry run is the default. `--apply` is the only mutation switch. `--home` and
  `--map` allow fixture/custom trees without environment tricks.
- Exit 1 means a failed key or failed apply. Malformed maps exit 2 before any
  key is applied. `--skip-collisions` accepts those omissions: even all keys
  skipped exits 0 unless another error occurs. Read the report, not only the
  exit code. Default failed keys do not prevent independent valid keys applying.
- Every key is preflighted before mutation; execution is **not transactional**
  across keys or operations. Stop writers and inspect paths after any failure.
  In particular, a symlink flip briefly unlinks its target alias; compat-link
  creation is a separate operation after rename. There is no online/concurrent
  writer guarantee or adversarial race protection.
- No copying, merging, overwriting populated directories, recursive deletion or
  background prune. Empty historical directories alone may be removed with
  `rmdir`; new relative compat symlinks and the validated live alias being flipped
  are the only links changed. Existing historical aliases remain untouched.
- Cross-filesystem source renames are refused, with no copy fallback. Source
  mount points, non-directory entries, symlinked parents, non-relative/escaping
  names and overlapping declared paths are refused. Same-key equality is allowed
  because `doc`/`public` are both historical and preferred names.
- Re-running converges without changes once real target roots and verified
  aliases are in place. Rename preserves the donor directory's metadata/inode;
  replacing empty placeholders intentionally discards their empty-dir metadata.

# Verification, 2026-11-11

`python3 -m pytest -q tests/xdg-dirs/test_migrate.py`: **30 passed**. Tests cover
a–f, both relative and absolute flips, nested destinations, dotfile content,
multiple populated/empty legacies, retained aliases and aliases inside targets,
symlink-only and unrelated/dangling/looping failures, idempotent second applies,
invalid/overlapping paths, collision skip exit behavior, independent-key progress,
an injected rename failure restoring the original live alias, and the actual
install shell body creating `media/pic` and `media/book` while preserving
unmanaged PROJECTS. All applies used fixture homes only.

`ansible-playbook xdg-dirs.etc.pb --syntax-check`: passed.

`ansible-playbook -i 'localhost,' -c local xdg-dirs.etc.pb`: passed,
`ok=93 changed=3 unreachable=0 failed=0 skipped=207 rescued=0 ignored=0`.
Only staged/tooling artifacts changed; the migration itself was not run by deploy.
After clarifying the explicit user-install step in the shipped map's comments,
a follow-up deployment also passed: `ok=93 changed=2 failed=0`. Shipped YAML,
Python source and the derived JSON were compared against repository sources.

## Real-home dry run (verbatim)

Command: `/etc/opt/xdg-dirs-main/bin/migrate-dirs.sh` (no `--apply`).

```text
+ migrate-dirs.sh: migrate (xdg-dirs)
DRY RUN (no changes)
KEY | LEGACY FOUND | LIVE | PLAN / NOTES
BOOKS | - | media/book | no legacy exists; target creation waits for activation
DESKTOP | Desktop | desktop | rename Desktop -> desktop; compat Desktop -> desktop
DOCUMENTS | Documents, doc | doc | flip live symlink; rename Documents -> doc; compat Documents -> doc
DOWNLOAD | Downloads | downloads | rename Downloads -> downloads; compat Downloads -> downloads
MUSIC | Music | media/music | rename Music -> media/music; compat Music -> media/music
PICTURES | Pictures | media/pic | rename Pictures -> media/pic; compat Pictures -> media/pic
PROJECTS | Projects | src | empty Projects -> compat src
PUBLICSHARE | Public, public | public | flip live symlink; rename Public -> public; compat Public -> public
TEMPLATES | Templates | media/templates | rename Templates -> media/templates; compat Templates -> media/templates
VIDEOS | Videos | media/video | rename Videos -> media/video; compat Videos -> media/video
```

No collisions reported; exit 0. Before/after byte hashes match:

- `~/.config/user-dirs.dirs`:
  `08894dfa282de7ed85294a7e4c0d2b1d36e9f09680224bc94e2c82e1267fe00d`.
- `/etc/xdg/user-dirs.defaults`:
  `1254dbf1c7e4d08449bd1b8375dfad09784218e90900164ca4e0450a7d8d1376`.

The live file still has `enabled=False`, managed doc/public, stock other keys
and extra PROJECTS=Projects. `xdg-user-dir PICTURES` remains
`/home/rektide/Pictures`. Sampled inode/mode/link-target identities of Documents,
doc, Public, public, Downloads, Pictures, Videos, Desktop, Music, Templates,
Projects, src and s are unchanged; media and books are still absent.
Scratch before-state and deployment log live in ignored `.test-agent/xdg-dirs/`.

# Deferred operator activation runbook

**Not performed in this session.** Keep backups and quiesce applications/writers.
Run migration as the intended home owner, not through sudo.

1. Re-review `/etc/opt/xdg-dirs-main/bin/migrate-dirs.sh` immediately before
   proceeding. Resolve any collisions deliberately; this tool has no merge mode.
2. Explicitly run `/etc/opt/xdg-dirs-main/bin/migrate-dirs.sh --apply`.
   Check every key, not just an exit status after `--skip-collisions`. Do not
   activate paths for skipped/failed keys without resolving them first.
3. Run the default dry run again and inspect real target dirs and compatibility
   symlinks. BOOKS may still report absent: creation is deferred to install.
   During this interval the old XDG values and historical absolute paths keep
   resolving via compatibility links; no config activation is needed to migrate.
4. In this checkout, copy `vars/xdg.preferred.yaml` over `vars/xdg.yaml` and
   checkpoint that explicit activation change. This is the first declaration
   activation, not part of staging/deployment performed above.
5. Redeploy with `ansible-playbook -i 'localhost,' -c local xdg-dirs.etc.pb`.
   This stages the managed user file and installs system defaults. Then run
   `/etc/opt/xdg-dirs-main/bin/install-user.sh` to publish the user's managed
   lines and mkdir every target, including nested `media/book`. Redeploy alone
   does **not** automatically execute this user-scoped lane.
6. Check `xdg-user-dir` for every preferred key, stock/extras preservation and
   `enabled=False`, then rerun consumers' apply lanes. For example,
   [Hex](/hex.src.pb) resolves DOCUMENTS at apply time for capture and meeting
   output; its prior [settings checkpoint](/design/hex-desktop/draft1.gpt61sol.md#configs-fits-the-donor-not-the-live-receiver)
   is the precedent for explicit application rather than playbook-time mutation.

No compatibility-link retirement, automatic cleanup, consumer rewrites or live
migration is commissioned here. Remaining operator choice is **when to authorize
the real apply and later activate the map**; the target names are already chosen.
