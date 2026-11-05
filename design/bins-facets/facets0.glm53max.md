---
type: Design
title: Facet drop-ins — action .d directories over multi-call facet files
description: High-level design capturing the bin/ restructure idea — generic action trampolines (build.sh, install.sh) iterating ordered drop-in directories (build.d/, install.d/), whose entries are symlinks into facet.d/, one multi-call file per concern dispatched by invocation name. Maps the idea onto the existing compositor/disarm/audience machinery, names the payoffs and the open tensions, and deliberately defers implementation planning.
resource: /design/bins-facets/facets0.glm53max.md
tags: [compfuzor, bins, drop-ins, facets, argv0, compositors, layout]
status: draft
generated: { by: "model:zai-coding-plan/glm-5.3#max", at: 2026-11-04 }
sources:
  - resource: opencode://ses_e51ec450dffebrDA6ZWuzchJ3E
    title: kind-forest — add navigation to the subsequent standalone runtime proposal; original facet argument retained
  - resource: opencode://ses_e5727811dffehjyqvsNHRABLak
    title: sunny-wolf — commissioned capture of the facet-drop-in bin layout idea (assess and record the shape for future refinement)
  - resource: /vars/common.yaml
    title: SUBSYSTEM contrib registry — go (L282), nodejs (L312), bun (L385), rust (L439) lanes; install-rust-user.sh workspace discovery (L528-551); status contrib (L822)
  - resource: /library/filter_plugins/bin_composers.py
    title: BIN_ACTIONS, phase lanes, the filename grammar (_ACTION_RE), scope/subsystem compositor synthesis
  - resource: /library/filter_plugins/bin_disarm.py
    title: basename-parsed automatic disarm (build-rust.sh → RUST, RUST:BUILD)
  - resource: /library/filter_plugins/action_audiences.py
    title: audience-qualified node action families; actionEntry(argv, argv[1]) root entries; the -user/-system inference
  - resource: /files/_bin
    title: bin renderer — deployment-rooted prologue, per-file helper embedding, run_all forwarding, basedir semantics
  - resource: /files/_bin.node
    title: node-runtime bin wrapper
  - resource: /tasks/compfuzor/gen_bins.tasks
    title: compositor synthesis and the fold back into BINS
  - resource: /tasks/compfuzor/bins.tasks
    title: bin materialization (template/copy/raw paths, tombstones)
  - resource: /doc/subsys.md
    title: the action-runner contract, guard namespaces, compositor tiers
  - resource: /doc/term-preserver/README.md
    title: a minimal rust deployment's bin/ surface as documented for operation
  - resource: /design/build-lanes/modularization0.glm53max.md
    title: the complementary contrib-data-model proposal (build rows, fold precedence, identity pinning)
  - resource: /design/action-regularity/recommendation0.glm53m.md
    title: action-set regularity — uninstall lane, status reporters, the data-driven action set
  - resource: /design/compfuzor-runtime/apply-flow0.glm53.md
    title: apply-side composition and the runtime catalog thread
  - resource: file:///opt/term-preserver-git/bin
    title: live minimal deployment — 7 bins, every one embedding the env/setopts/loud helper stack
  - resource: file:///opt/opencode-git/bin
    title: live maximal deployment — 91 entries including config/, internal/, links/, processors/ subdirs and links.mjs → compfuzor-runtime.mjs argv0 dispatch
verified: { by: unverified }
---

# Facet drop-ins — action `.d/` directories over multi-call facet files

## Result

Compfuzor's `bin/` is a flat namespace whose filenames encode a cross product —
action × concern × scope — that the machinery then has to *parse back out*
(`build-rust.sh`, `install-timer-opencode-cleanup-tmp-user.sh`; 91 entries at
`/opt/opencode-git`). This design captures the commissioned idea for inverting
that: make the two real axes **filesystem structure** instead of filename
grammar.

- **Action drop-in directories** — `bin/build.d/`, `bin/install.d/`,
  `bin/uninstall.d/`, … each an ordered drop-in set behind a generic
  trampoline (`bin/build.sh`) that iterates its directory.
- **Facet files** — `bin/facet.d/<concern>` holds *all* of one concern's
  behavior (rust's build *and* install *and* uninstall *and* status); the
  entries in the action directories are symlinks into `facet.d/`, and a facet
  decides what to do from **its invocation name** — which symlink was called.
  `install.d/rust → facet.d/rust` installs; `build.d/rust → facet.d/rust`
  builds.

The dispatch trick is not new to the house: `compfuzor-runtime.mjs` already
selects behavior by invoked basename (`config-install.sh` aliases,
`links/links.mjs`, `config/command.mjs` symlinks), and busybox/toybox, git's
dashed builtins, and systemd's `*.d/` drop-ins are the Unix lineage. The idea
is to promote invocation-name dispatch and drop-in directories from scattered
precedents to *the* layout mechanism for bins.

This document records the shape, its payoffs, and its open tensions for future
refinement. Implementation planning is explicitly out of scope (see
[What this deliberately does not decide](#what-this-deliberately-does-not-decide)).

## The commissioned idea

Captured as stated, before elaboration:

> In BINS we generate a build-rust, install-rust, etc. — build-\*, install-\*.
> There end up being a lot of bins in bin/. Structure this more flexibly:
> `bin/build.sh` (or `build.ts`) at the top, but then `bin/install.d/` that
> contributes to install. Lean into drop-ins — an ideal, beautiful start to
> breaking things up. Then `facet.d/` that has, e.g., `rust.ts`, with
> `install.d/rust.ts` and `build.d/rust.ts` linking to `facet.d/rust.ts`. Files
> know their behavior based on their invocation name — and maybe, if we need
> to, based on what symlink specifically was called.

Three commitments live in that sketch:

1. **The action entry point stays canonical** (`bin/build.sh`, `bin/install.sh`)
   — operators and systemd units keep one obvious door per action.
2. **Contribution is drop-in** — a concern joins an action by appearing in
   that action's `.d/`; nothing existing is edited.
3. **The file is the concern, not the action** — one `facet.d/rust.ts` per
   concern, multiply linked, self-dispatching.

## Ground: what `bin/` is today

### The flat namespace and its grammar

Bins materialize as flat files whose names follow
`<action>[-<qualifier>][.user|-user].sh`, parsed by `_ACTION_RE` in
[`bin_composers.py`](/library/filter_plugins/bin_composers.py). The machinery
synthesizes a two-tier compositor hierarchy over that grammar:

- **Scope compositors** — `build.sh`, `install.sh`, `install-user.sh` —
  generated `run_all` trampolines.
- **Subsystem compositors** — `install-systemd.sh` over `install-unit.sh`,
  `install-timer-*.sh`, `install-service-*.sh` leaves.
- **Leaves** — `build-rust.sh`, `install-apt.sh`,
  `install-timer-opencode-cleanup-tmp-user.sh`.

All three tiers flatten into one directory. Fleet survey (live deployments,
Nov 2026): `opencode-git` 91 entries, `mcp-cli-git` 40, `amp-main` 37,
`zim-main` 35, `apt-cacher-rs` 29, `atuin-git` 28; a *minimal* rust
deployment (`term-preserver`) carries 7. The opencode `install-*` run alone
is 17 files, and the name
`install-timer-opencode-cleanup-tmp-user.sh` is a compressed sentence —
action + subsystem + unit + unit + scope, all mashed into a filename.

### What each file carries

Every non-nuclear bin embeds its own copy of the helper stack — the
deployment-rooted `DIR` prologue, the `env`/`envdefault` sourcing, `setopts`,
`loud` — seven copies in seven files at term-preserver (verified). Leaf
siblings must also stay in *behavioral* agreement with each other:
`build-rust.sh` derives `--profile` from `RUST_PROFILE`/`RELEASE`, and
`install-rust.sh` independently re-derives `target/<profile>` from the same
knobs ([`vars/common.yaml`](/vars/common.yaml) L446-527). The invariant
"install looks where build put it" lives in two places that can drift — the
same latent-bug family the [build-lanes assessment](/design/build-lanes/modularization0.glm53max.md)
documents from the dolt incident.

### Ordering is invisible until you ask

Phase lanes (`packages/identity/main/units/records`) order leaves at render
time into generated `run_all` lists. `build.sh -h` will tell you the order,
but `ls bin/` cannot — the order lives inside generated file bodies, not in
anything inspectable or editable as data.

### The precedents already inside the system

- **argv0 dispatch**: `compfuzor-runtime.mjs` infers its command from the
  invoked basename (`config-install.sh` → install; fixed-command and alias
  inference in `files/config/cli.ts`), and symlinked names select whole
  command families (`bin/links/links.mjs → compfuzor-runtime.mjs`,
  `bin/config/command.mjs → compfuzor-runtime.mjs`).
- **Non-shell bins**: `adopt-config.ts`, `status-sysctl.ts`, the
  [`ACTION_AUDIENCES`](/library/filter_plugins/action_audiences.py) node
  families (`build-system.mjs`, `install-system.mjs`) whose roots are
  `actionEntry(process.argv.slice(2), process.argv[1], import.meta.url)`.
- **Subdirectories in bin/**: `bin/config/`, `bin/internal/`, `bin/links/`,
  `bin/processors/` at opencode — hand-carved by subsystems, not a
  system-wide layout.
- **Drop-in mental model elsewhere in compfuzor**: systemd unit drop-ins
  (`install-dropin.sh`), `etc/` fragment files, `/etc/modules-load.d`,
  `sysctl.d` — the house idiom the idea leans into.
- **Aggregate-by-loop precedents**: `status.sh` is not a `bin_composers`
  compositor at all (status is outside `BIN_ACTIONS`) — it is the status
  subsystem's own reporter looping over a baked `STATUSES` record list
  ([action-regularity](/design/action-regularity/recommendation0.glm53m.md)).
  A second, parallel aggregation mechanism that also wants to be a drop-in
  set.

## The proposed shape

```text
bin/
  build.sh                generic trampoline: run build.d/* in lexical order
  install.sh              generic trampoline: run install.d/*
  install-user.sh         scope variant (encoding open — see tensions)
  build.d/
    10-mise   -> ../facet.d/mise
    20-rust   -> ../facet.d/rust
  install.d/
    40-apt    -> ../facet.d/apt
    60-rust   -> ../facet.d/rust
  uninstall.d/
    rust      -> ../facet.d/rust
  status.d/
    apt       -> ../facet.d/apt
  facet.d/
    mise                    any language: sh, ts, mjs
    rust
    apt
```

### Element 1 — action directories are drop-in sets

Each `<action>.d/` is an ordered set of contributions to that action.
Contribution, removal, and reordering are each one directory entry — a
symlink — and `ls build.d/` *is* the build schedule, visible without opening
any generated file. Ordering follows the run-parts/systemd-drop-in
convention: lexical sort, traditionally with numeric prefixes
(`10-mise`, `60-rust`). The phase-lane knowledge that today bakes into
`run_all` lists would instead bake into those prefixes at render time
(packages before identity before main before units before records).

### Element 2 — the trampoline is generic and boring

`bin/build.sh` iterates its directory and invokes each entry; it needs no
per-deployment content beyond the action name (arguably becoming a single
fleet-wide static file). Two operator affordances fall out structurally:

- **Selective invocation**: `bin/build.sh rust` runs only rust's entry
  (`bin/build.d/*rust*`); `bin/install.sh apt,rust` runs two. Today the
  trampoline broadcasts the same `"$@"` to every child, and running "just the
  rust build" means knowing the flat leaf name.
- **Direct invocation**: `bin/build.d/20-rust` still works, exactly as
  `bin/build-rust.sh` does today.

### Element 3 — facets are multi-call files

`facet.d/rust` contains the concern's *entire* behavior. When invoked, both
names are recoverable and both matter:

- the **invoked path** (`$0` in shell, `process.argv[1]` in node — *before*
  realpath resolution) carries the action context: which `.d/`, which slot,
  which entry name;
- the **realpath** (`readlink -f "$0"`) carries facet identity — `facet.d/rust`.

So the facet dispatches: invoked as `build.d/20-rust` → run the build entry;
as `install.d/60-rust` → the install entry; as `uninstall.d/rust` → teardown.
The profile→target-dir invariant lives once, in one file, instead of being
duplicated across siblings that must agree. Facets that lack an entry for an
action simply have no symlink in that action's directory — `apt` needs no
`build.d/` presence at all.

If a facet is invoked *directly* (`bin/facet.d/rust`), no action context
exists; the busybox answer is an explicit first argument
(`bin/facet.d/rust build`), with canonical-name invocation refusing or
defaulting — to settle during refinement.

### Element 4 — language-agnostic by construction

Invocation-name dispatch works identically in every runtime the fleet already
uses: shell reads `$0`, node reads `argv[1]` (both patterns already in
production via `compfuzor-runtime.mjs`). A facet is `rust.ts` or `rust.sh` or
`rust.mjs` at its author's choice; the action directories neither know nor
care. Extensions (`.ts`, `.sh`, `.mjs`) ride along on the symlink names, and
the dispatcher can require executable-bitness rather than extension
(run-parts semantics).

### Element 5 — one wrapper instead of seven

The prologue duties every bin currently embeds — deployment-rooted `DIR`
derivation, `env.export` sourcing, strict-mode save/restore, the loud gate —
are per-file duplication of one job. In this layout the **trampoline owns the
wrapper once** (source env, resolve `DIR`, set options), and facets receive a
prepared context (the same shape `COMPFUZOR_ACTION_PREPARE_ENV` /
`action_body` bridging already sketches in [`files/_bin`](/files/_bin)).
Per-facet runtime guards stay facet-local; whether the dispatcher may
pre-check `COMPFUZOR_<SCOPE>_BYPASS` env guards before exec'ing is an open
refinement — it would make bypass uniform across languages.

### Element 6 — scope/audience as a third axis, honestly

User vs system (`install-user.sh`, `install-zim-user.sh`, the audience
families) is a real axis squeezed into name suffixes today — two spellings
(`-user.sh`, `.user.sh`) coexist. Candidate encodings, unresolved here:
sibling directories (`install-user.d/`), entry qualifiers
(`install.d/rust@user`), or facet-internal splitting. Whichever is chosen,
the axis finally gets a *structural* home instead of a suffix convention.

## What this unlocks

1. **Namespace collapse.** The action × concern cross product becomes two
   short lists plus one file per concern. Opencode's 91 entries are largely
   `install-*`/`build-*`/`status-*` families over a handful of concerns
   (opencode, systemd, links, zim, config, apt) — the cross product is
   visible in the names themselves.
2. **Concern cohesion kills a latent-bug class.** One file owns build+install
   agreement for a concern. The rust profile/target-dir duplication is the
   standing example; nesbox's `install-rust.sh` tombstone (killing a contrib
   install that would link too generic a name) is the cross-file disagreement
   *policy* workaround today.
3. **Compositors stop being generated content.** A generic iterator plus
   lexical directory order replaces per-deployment `run_all` synthesis; the
   render's remaining job (deciding *which* entries exist and their order
   prefixes) is pure data, diffable with `ls`.
4. **Selective invocation** for operators and systemd units — `bin/install.sh
   rust` — with direct entry invocation preserved.
5. **New actions are new directories, not new grammar.** `status.d/`,
   `verify.d/`, `clean.d/` join without a filename-prefix rule or a regex
   change (`BIN_ACTIONS` is already data; the layout side would finally
   match). The status subsystem's private reporter loop could join the same
   convention instead of remaining a parallel mechanism.
6. **Drop-in contribution, end to end.** A subsystem contributes a facet file
   plus symlinks; a playbook drops `bin/build.d/95-post-build-check` in as a
   single file and the trampoline finds it. Nothing existing is rewritten —
   the property that makes `.d/` conventions durable across the Unix
   landscape.
7. **The house dispatch pattern, promoted.** `invokedAs` inference graduates
   from a runtime-internal trick to the primary bin mechanism — one idea
   instead of two-and-a-half.

## Mapping onto current machinery

| Today | Under facet drop-ins |
|---|---|
| `_ACTION_RE` filename grammar; explicit `action:` metadata override | Directory membership *is* the action; `action:` metadata survives as the declarative form the render consumes |
| Generated scope/subsystem compositor `run_all` bodies | Generic static trampoline; order from lexical entry names |
| Phase lanes (`packages…records`) baked into `run_all` order | Baked into numeric prefixes (`10-`, `40-`, `60-`); reverse lanes (uninstall) get reversed or complementary prefixes |
| `resolve_bin_disarm` parses flat basenames (`build-rust.sh` → `RUST`, `RUST:BUILD`) | Dir+name derivation — action from the `.d/`, scope/unit from the entry; ordering prefixes need a stripping rule (open) |
| Per-file helper embedding (7 copies at term-preserver) | Trampoline owns the wrapper once; facets get prepared context |
| `bins.tasks` templates flat files | Materializes directories + symlinks (the `LINKS` machinery and `state: link` already exist repo-wide; see tensions on symlink idempotence) |
| `ACTION_AUDIENCES` `.mjs` root families (`build-system.mjs`) | The audience axis becomes element 6's structural encoding; the node roots already argv-dispatch and would fold in naturally |
| `status.sh` private reporter loop over baked `STATUSES` | Joins as `status.d/` under the same convention |
| `bins_link_global` (`global:` field) | Links trampolines or selected entries into `GLOBAL_BINS_DIR`; facet names are shorter and more link-friendly (`term-preserver-build`?) — open |
| Tombstones (`state: absent`), `<SUBSYS>_BINS: False` | Drop-in removal *is* the tombstone (delete the symlink); artifact switches unchanged |

## Tensions and open questions

1. **Facet granularity.** Per lane (`rust`), per subsystem (`systemd` — whose
   unit/timer/service/dropin pile is dozens of leaves), or per unit? The
   middle compositor tier exists because leaves are fine-grained. Coarse
   facets concentrate the payoff but risk junk-drawer files; fine facets make
   `facet.d/` a renamed flat namespace. The spectrum admits unit-qualified
   entries within one facet (`install.d/70-cleanup-tmp → facet.d/opencode-cleanup`)
   — busybox-within-busybox — but each hop deepens indirection. Needs a
   ruled stance before implementation.
2. **Ordering encoding.** Numeric prefixes are visible and run-parts-native,
   but pollute disarm derivation and churn on phase shifts; an `order`
   manifest keeps names clean but reintroduces an invisible artifact;
   generated trampolines are the status quo shape. Lean: prefixes plus a
   derivation rule that strips them — visibility is the point of the
   exercise.
3. **Scope/audience encoding** (element 6): sibling dirs multiply
   directories; qualifiers overload names again; facet-internal splitting
   splits files. The coexisting `-user.sh`/`.user.sh` spellings show the axis
   is already uncomfortable.
4. **argv semantics: select vs forward.** Today `"$@"` broadcasts to all
   children. Selective invocation needs a rule separating selectors from
   forwarded args (`bin/build.sh rust` vs `bin/build.sh -- --locked`), and a
   stance on whether children still all receive the same argv.
5. **Direct facet invocation and canonical-name dispatch** (element 3) —
   refuse, demand an explicit action argument, or default?
6. **Symlink materialization is an actively managed path.** The zim refusal
   (`ansible refusing to convert from file to symlink` at `bin/links/links.mjs`,
   per the compfuzor-runtime assessment) is the caution: file→symlink
   idempotence across re-renders must be designed, not assumed, when *most*
   of bin/ becomes links.
7. **`bin/config` collision.** `config` is both an action family
   (`config-*.sh`, already invokedAs-dispatched with canonical-context
   restrictions) and an existing hand-carved directory. Folding the fixed
   CONFIG commands into `config.d/` would inherit dispatch for free — and
   must not break the fixed-command interface.
8. **What remains generated.** Facet bodies obviously; trampolines maybe
   static fleet-wide; dir membership (the symlinks) is the render's data
   output. A static trampoline becomes a versioned shared artifact — decide
   its distribution story.
9. **Migration stance.** Below 1.0, house posture is future-forward — build
   the destination shape, skip shims. But hundreds of deployed `bin/` trees
   are invoked by operators, systemd units, harnesses, and docs
   (`doc/input/kanata.md`, `doc/watcher-ops.md` reference flat names). The
   [build-lanes](/design/build-lanes/modularization0.glm53max.md) precedent
   chose phased fleet-diff gating despite the below-1.0 posture. Options —
   new-layout-only for new deployments, dual render, hard flip — are a real
   obligation to rule on later, not now.
10. **Relation to build-lanes modularization.** Complementary, not dependent:
    that proposal reshapes the *contrib data model* (how playbooks declare
    builds — rows, fold precedence, identity pinning); this reshapes the
    *deployed surface* (what lands in `bin/`). Facets give build rows a
    natural landing place — a row and its install exposure coexist in one
    facet — so anneal together eventually, but neither gates the other.
11. **Does the middle tier survive?** If facets absorb subsystem compositors,
    `install-systemd.sh` disappears and its ordering dissolves into
    `install.d/` prefixes; if per-unit leaves stay leaves, compositors may
    remain for genuinely nested groups. Tied to tension 1.

## What this deliberately does not decide

- Which tasks, filters, or templates change; how materialization, tombstoning,
  or migration are implemented — **out of scope by commission**. This wave
  exists so the shape, the payoffs, and the tension list are durable before
  planning starts.
- Trampoline language (`.sh` vs `.ts`): the duties are small; either runtime
  carries them; the choice can follow other tooling decisions.
- Whether/when the fleet migrates.

## Cross-references

- [Runtime direction after operational use](/design/runtime-direction/direction0.gpt6a.md) —
  subsequent standalone proposal integrating this layout with shared execution,
  audience binding and exact generated membership publication. Its retained
  generations and separate local layer are additional recommendations, not
  acceptance or implementation of this sketch.
- [Build-lane modularization](/design/build-lanes/modularization0.glm53max.md) —
  the contrib-data-model counterpart (rows, fold precedence, deployment
  identity); its lane-maturity table is the facet content's natural menu.
- [Regular action lanes](/design/action-regularity/recommendation0.glm53m.md) —
  uninstall/status regularity; this design's `uninstall.d/`/`status.d/` give
  those lanes a uniform home.
- [Action audiences](/design/action-audiences/index.md) — the audience
  qualification thread whose axis element 6 structurizes.
- [compfuzor-runtime apply-flow](/design/compfuzor-runtime/apply-flow0.glm53.md) —
  the runtime catalog/flow thread; argv0 dispatch is its existing currency.
- [Subsystem doc](/doc/subsys.md) — the action-runner, guard, and compositor
  contracts this layout restructures.
- [term-preserver deployment](/doc/term-preserver/README.md) — the minimal
  rust deployment whose seven-bin surface (and seven embedded helper stacks)
  is the small end of the problem.
