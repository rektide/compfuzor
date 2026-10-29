---
type: Design
title: Regular action lanes after rust-small
description: Recommend an uninstall compositor lane, a convergent seed-backed toggle facility in the fixed config-inputs interface, and a status-config lane reporter, each building on starts that already exist.
resource: /design/action-regularity/recommendation0.glm53m.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-10-29}
tags: [compfuzor, bins, uninstall, config, toggles, status]
sources:
  - resource: opencode://ses_e76df39e9ffe6nVLwcdVeTdvqY
    title: crisp-engine — explore post-rust-small regularity and recommend uninstall/toggle/status moves
  - resource: /rust-small.opt.pb
    title: Deployed seed-plus-toggle deployment that motivated the asks
  - resource: /library/filter_plugins/bin_composers.py
    title: Data-driven action set, phase lanes, explicit action metadata
  - resource: /library/filter_plugins/config_context_compile.py
    title: Fixed command emission and the automatic config-status STATUSES record
  - resource: /library/filter_plugins/config_compile.py
    title: Glob input compilation (where input seed would be declared)
  - resource: /files/config/inputs.ts
    title: enable/disable/remove mutation semantics and failure modes
  - resource: /files/config/cli.ts
    title: Fixed-command and alias action inference (invokedAs is the original basename)
  - resource: /files/status/status.sh
    title: Aggregate reporter loop over baked STATUSES records
  - resource: /tasks/compfuzor/gen_links.tasks
    title: status-links.sh wrapper precedent and uncomposed remove-link-records bins
  - resource: /tasks/compfuzor/gen_status.tasks
    title: Status subsystem contrib assembly
  - resource: /doc/config/consumer-toolkit.md
    title: Six fixed commands, canonical-context restrictions, status exit contract
  - resource: /doc/config/simplification.md
    title: Deletion posture and the earlier removal of toggle wrappers
  - resource: /doc/subsys.md
    title: bin_composers contract, phase lanes, action-runner guards
  - resource: /tasks/compfuzor/vars_systemd_unit.tasks
    title: Unit publication as LINKS records where remove uninstalls
  - resource: /tasks/compfuzor/bins_link_global.tasks
    title: Render-time global bin links with no runtime removal lane
verified: {by: unverified}
---

# Regular action lanes after rust-small

## Situation

`rust-small.opt.pb` landed with two bespoke bins (`on.sh`/`off.sh`) over the
CONFIG transaction runner, a render-owned seed file, and hand-argued
convergence lanes. Three asks follow, all one theme — make the regular
facility exist so deployments stop hand-rolling:

1. an `uninstall.sh` that parallels `install.sh`, built on the combinator
   system (`bin_composers`);
2. a homogeneous toggle facility instead of per-deployment on/off;
3. a `status-config.sh` under the existing `status.sh` tooling rather than
   the config-side `config-status.sh` feeling bespoke.

## Findings: the starts already exist

**Toggles were bespoke once before and were deliberately deleted.**
`doc/config/simplification.md` §2 records that legacy per-recipe and toggle
wrappers stopped being emitted in favor of the fixed
`config-inputs.sh enable|disable` interface. The live `/opt/zim-main`
deployment still carries stale `enable-zimrc.sh`/`disable-zimrc.sh` wrappers
and an internal `config/toggle.sh` from that era — migration residue, not
current generation. `rust-small` re-invented the same wrapper because the
fixed interface has three gaps, all verified in `files/config/inputs.ts`:

- `enable`/`disable` are rename-based and fail on a missing `from` spelling
  (nothing installed yet) and on active/disabled twins (`inputMutation`,
  lines 259–272);
- nothing can install a fragment from deployment-declared content — the
  seed trick (`{{ETC}}/dev-profile.toml.seed`) is per-deployment
- `put` unconditionally rejects canonical contexts
  (`assertInputBindingSeparated` in `putInput`), which is why a
  canonical-only deployment could not use it.

`remove` is already convergent (no-op when absent, removes either spelling,
auto-rebuilds) — it is the one mutation that got the right shape.

**Status aggregation is already automatic; only the name is irregular.**
`config_context_compile.py` line 297 contributes
`{"name": "config-status.sh", "exit2": "error"}` to STATUSES;
`gen_config.tasks` merges it; the deployed
`~/.local/opt/rust-small-main/bin/status.sh` runs `config-status.sh` as its
reporter today. Every other status-lane reporter follows the
`status-<domain>.sh` convention (`status-apt.sh`, `status-arch.sh`,
`status-links.sh`, `status-zim.sh`, `status-sysusers.sh`, `status-dirs.sh`,
the `STATUS_PROC` reporters). CONFIG is the only domain whose aggregate
section header names an action command instead of the domain.

**Inverse operations partially exist with no lane to join.** The LINKS
manager already has `remove` with safety semantics, and `gen_links.tasks`
emits `remove-link-records[-user].sh` — but with `compose: False`, so they
sit outside every compositor. Systemd units are LINKS records where
"remove uninstalls" (`vars_systemd_unit.tasks`). `bin_composers.py`'s
action set is data — its own header comment notes that extending the
recognized actions is a one-line change — and explicit `action:` metadata
already decouples composition from filename (`config-install.sh` joins bare
`install.sh` that way). Phase lanes exist precisely so ordering constraints
live on bin records.

## Recommendation 1: an `uninstall` compositor lane

Add `uninstall` as a fifth action alongside `build`/`install`/`apply`/
`config`, with the phase schedule reversed for that action.

1. **`BIN_ACTIONS += "uninstall"`** in `bin_composers.py`. The filename
   grammar, explicit-`action:` validation, and reserved-name checks extend
   automatically; `uninstall-user*.sh` scope inference should mirror the
   existing install-user inference. Guards need nothing new:
   `resolve_bin_disarm` already derives `<SCOPE>` and `<SCOPE>:UNINSTALL`
   from the name, so `COMPFUZOR_<SCOPE>_BYPASS` and
   `COMPFUZOR_<SCOPE>_UNINSTALL_BYPASS` appear for free.
2. **Reverse lane order for the uninstall action only**: records → units →
   main → identity → packages. The install invariant is
   packages → identity → artifacts → enable/start → records; uninstall runs
   it backwards. The existing `compose: false` boundary already isolates the
   one real ordering hazard: unit publication records never join the
   generic records lane, so the generic links leaf cannot strip a unit file
   out from under a later `disable --now`.
3. **Give existing inverses a home**: reclassify `remove-link-records*.sh`
   as `uninstall-link-records[-user].sh` (rename for lane legibility,
   matching `install-link-records.sh`; the old names are young and
   documented in one place) with `phase: records`. They finally compose.
4. **Seed new leaves incrementally**, each its own slice:
   - `uninstall-systemd[-user].sh` (phase `units`): `disable --now` the
     declared units, `daemon-reload`, then `links.mjs remove --id` each
     unit's publication record — mirroring `install-unit.sh`'s apply-own-
     record symmetry.
   - `uninstall-bins.sh` (phase `records`): remove `GLOBAL_BINS_DIR`
     symlinks that resolve into `$DIR/bin`, from the render-baked list of
     global bins (they are render-time Ansible links, not LINKS records).
   - CONFIG teardown (phase `main`), last and design-heavy: remove consumer
     deliveries (published copies/links) and strip managed blocks from
     canonical outputs through the existing transaction runner. Deleting
     whole canonical outputs stays out of scope — an output like
     `~/.cargo/config.toml` is not deployment-owned outside its block.
5. **Catalog**: extend `runtime_catalog.py`'s `_ACTION`/`_ROOT` regexes and
   flows with `uninstall` and its reversed stage mapping, so
   `compfuzor-catalog.sh` inventories the lane read-only as it does today.
6. **Policy boundaries, stated in the docs**: no package removal, no
   account/group deletion, no data/repo deletion by default. Deployments
   that want destructive cleanup author opt-in leaves (`k3s-clean.pb` is
   the bespoke precedent). Deployment-root removal is not automatic:
   `uninstall.sh` leaves `$DIR` renderable; a deployment wanting purge
   authors an epilogue on the `uninstall.sh` record (`late:` runs after
   `run_all` children) — the keyed-merge authored-body mechanism already
   supports exactly this without new machinery.

## Recommendation 2: finish the fixed toggle interface (convergent + seeds)

Do not add a seventh fixed command and do not revive generated on/off
wrappers. Extend the existing input mutations until bespoke bins are
unnecessary — this is the completion of the simplification §2 move, not a
new framework.

**Compile time** (`config_compile.py`): glob inputs accept a `seed:` path,
resolved against the input's base dir like `dir:`, recorded as
`{file, name}` with `name` derived by stripping one trailing `.seed`.
Validate that the derived name matches the input pattern, does not end with
the disabled suffix, and does **not** itself match the input glob (a seed
that the glob would assemble is a declaration error — this is the guard
against the re-render twin problem rust-small solved by convention).

```yaml
inputs:
  - glob: rust-small.d/*.toml
    dir: "{{ETC}}"
    name: profile
    seed: dev-profile.toml.seed
```

**Runtime** (`files/config/inputs.ts`), making all three mutations
convergent:

- `enable INPUT [NAME]` — NAME may be omitted when the input declares
  exactly one seed (the seed supplies it). Twins resolve seed-authoritatively
  when a seed exists (remove both spellings, install the seed as active —
  also adopting seed changes, exactly the verified `on.sh` semantics);
  twins without a seed remain an error. Absent + seed: install as active.
  Absent without seed: keep today's error — `enable` flips representation,
  it does not invent content.
- `disable INPUT [NAME]` — ensure-off: rename active→disabled (preserving
  operator content), no-op success when already disabled or absent; twins
  resolve to seed-as-disabled when a seed exists, else error.
- `remove INPUT [NAME]` — unchanged; already convergent.

All three keep the automatic rebuild. `off` then has two homogeneous
spellings — `disable` (visible-off, reversible without the seed) and
`remove` (absent) — and renders never write into operator-owned input
directories, so no lane can create twins.

**Open decision — enable vs. hand edits:** seed-authoritative enable
(install/refresh always, clobbering hand-edited fragments) is what
rust-small verified, but it is a footgun against the documented hand-edit
lane. The alternative preserves a present active fragment and adds
`--refresh` to re-adopt a changed seed (mirroring sync-inputs'
refresh/`--seed` vocabulary). Leaning: preserve by default, `--refresh`
for adoption — hand edits survive routine toggling, and adoption becomes an
explicit act.

**rust-small migration:** drop `on.sh`/`off.sh`, declare the seed on the
input, document `bin/config-inputs.sh enable profile` /
`disable profile` (or `remove profile` for absent-off). The
`{{ETC}}/dev-profile.toml.seed` ETC_FILES entry is unchanged — it becomes
the declared seed instead of a convention a bin happens to know.

## Recommendation 3: a `status-config.sh` lane reporter

The aggregation is done and correct; regularize the name. Keep
`config-status.sh` as the fixed direct command (the `config-<action>.sh`
grammar is the CONFIG surface), and contribute a lane reporter named after
the domain, per the `status-links.sh` precedent in `gen_links.tasks`:

```yaml
{'name': 'status-config.sh',
 'content': 'exec "$DIR/bin/config-status.sh" "$@"',
 'basedir': False, 'compose': False}
```

registered in STATUSES as `{"name": "status-config.sh", "exit2": "error"}`
in place of the current `config-status.sh` record
(`config_context_compile.py` line 297; per-definition deployments get
`status-config-<identity>.sh` the same way they get
`config-<identity>-status.sh` today). A pure symlink alias was considered
and rejected: the runtime passes the *original* invoked basename as
`invokedAs` (`compfuzor-runtime.ts` `selectedDomain`), so a
`status-config.sh → config-status.sh` symlink would still fail alias
parsing in `cli.ts` — teaching `cli.ts` a second alias grammar costs more
than the four-line wrapper the links lane already established. Aggregate
`status.sh` output then reads uniformly: `=== status-config.sh ===`
beside `=== status-links.sh ===` and friends.

While there: the stale `/opt/zim-main` `enable-zimrc.sh`, `disable-zimrc.sh`,
and `config/toggle.sh` are pre-cutover residue of the deleted toggle
wrappers; prune deliberately under simplification §6's procedure once
recommendation 2 covers their use.

## Sequencing

Each recommendation is an independent slice; rough order by payoff:

1. `status-config.sh` reporter (small: one filter change, one wrapper bin,
   doc updates; immediate naming regularity).
2. Convergent enable/disable + input seeds (medium: compiler validation,
   `inputs.ts` semantics, tests; deletes the bespoke-toggle pattern for
   every future deployment, rust-small migration as the proof case).
3. `uninstall` lane core (medium: `bin_composers` action + reversed lanes +
   links-leaf reclassification + tests; gives inverse operations a home).
4. Uninstall leaves for systemd and global bins; catalog projection.
5. CONFIG teardown leaf (needs its own design pass on block stripping
   through the transaction runner).

## Tensions and non-goals

- `doc/config/simplification.md` says the next work should remove layers,
  "not introduce another generalized framework". These moves are framed as
  completions of deletions already made (toggle wrappers) and data-driven
  extensions of existing lanes (actions-as-data, STATUSES records) — but
  the uninstall leaf set must stay minimal or it becomes a second
  framework. Packages/accounts/data stay out of default lanes.
- No automatic prune anywhere: `uninstall` is an explicit operator action,
  not a reconciliation pass; LINKS' guarded remove semantics stay
  authoritative for everything it owns.
- No `on`/`off` vocabulary: homogeneous means `enable`/`disable`/`remove`
  across all CONFIG deployments.

## Cross-references

- [rust-small deployment account](/rust-small.opt.pb) — the verified
  convergent lanes this generalizes.
- [bin compositor contract](/doc/subsys.md#gen_bins-action-composition) and
  [phase lanes](/doc/subsys.md#phase-lanes).
- [consumer toolkit](/doc/config/consumer-toolkit.md) — fixed commands,
  input subaction grammar, status exits.
- [simplification plan](/doc/config/simplification.md) — deletion posture
  both recommendations build within.
- [build-lanes design history](/design/build-lanes/) — the phase-lane
  invariant the uninstall reversal inverts.
