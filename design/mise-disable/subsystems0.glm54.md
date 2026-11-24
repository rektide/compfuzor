---
type: Primer
title: mise-disable — the constituent subsystems behind one playbook
description: What carries mise-disable.etc.pb, in compfuzor's own terms — the mise model it drives, the static frame, the bin template and its run lane, the one static subsystem it triggers, the sibling idiom, the invocation contract, the authoring hazards, and the verification substrate — each with where it lives, its role here, and what was verified about it on this machine. Opens with what actually broke (an NFS export, not mise) and records the one-carrier guidance on the env channel. A primer for a recommendation on how to arrive ready to write. Records the live apply of 2026-11-24 with its evidence, and a second misdiagnosis corrected — a reshim's shim set follows installs, not the directory it runs from.
resource: /design/mise-disable/subsystems0.glm54.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.4', at: 2026-11-23}
updated: {by: 'model:zai-coding-plan/glm-5.4', at: 2026-11-24}
tags: [compfuzor, mise, playbook, subsystems, primer, mise-disable]
sources:
  - resource: opencode://ses_df5c7fe5affeZ8X0VjWAYQ1Tnu
    title: compfuzor mise-disable session — built mise-disable.etc.pb, probed mise 2026.9.18 in isolation, rendered and exercised the bin, traced the outage to an NFS export, applied the playbook to the live machine, corrected its reshim model, wrote and revised this primer
  - resource: /mise-disable.etc.pb
    title: The playbook being explained
  - resource: /mise-languages.etc.pb
    title: Sibling idiom — data-driven claim, declared.json record, FORCE knob, inventory discipline
  - resource: /mise-pnpm.etc.pb
    title: Sibling idiom — fail-closed inventory, operator pins never rewritten, bypass
  - resource: /mise.opt.pb
    title: The mise deployment whose config root and activation this playbook rides on
  - resource: /tasks/compfuzor.includes
    title: The frame's stage list
  - resource: /files/_bin
    title: Bin template — helpers, prologue, basedir cd, disarm guards, execution order
  - resource: /files/_helpers/setopts
    title: The strict-shell helper every generated bin inherits
  - resource: /doc/subsys.md
    title: Subsystem architecture, BINS conventions, phase lanes, the two bypass namespaces
  - resource: /vars/common.yaml
    title: NAME derivation and the static SUBSYSTEM definitions (readme, status)
  - resource: /vars/types/etc.yaml
    title: DIR for an .etc.pb
  - resource: /tasks/compfuzor/bins_run.tasks
    title: The run lane — zsh shell, run/args selection, BINS_RUN_BYPASS gating
  - resource: /tasks/compfuzor/fs_hierarchy.tasks
    title: The "dir and link" task that gives the deployment its etc link
  - resource: /tasks/compfuzor/fs_env.tasks
    title: How ENV and ENV_LIST become the env and env.export files
  - resource: /tasks/compfuzor/gen_zim.tasks
    title: How ZIM_ENV promotes a named env var into a shell fragment
  - resource: /AGENTS.md
    title: Local invocation contract, bypass flags, Jinja-in-shell authoring hazards
  - resource: /.test-agent/mise-disable/try.sh
    title: Isolated harness for a rendered bin — 55 checks on the bin's own behavior; it says nothing about what a reshim does to real tools
  - resource: /.test-agent/mise-disable/assert.sh
    title: Render-time guards and the list shapes try.sh cannot reach — 18 checks
  - resource: /.test-agent/mise-disable/active-tasks.awk
    title: Receipt filter — the frame stages that executed
  - resource: /.test-agent/mise-disable/apply-with-open-shells.sh
    title: The live apply, run 2026-11-24 — shells opened before it kept alive, and the shims listed before and after
  - resource: /.test-agent/mise-disable/predict-reshim.sh
    title: Three replica layouts that tried to predict the live run and each mislisted real tools — why no replica is trusted
  - resource: file:///home/rektide/archive/jdx/mise/src/shims.rs
    title: mise source, local checkout 2026.8.3 — get_shim_diffs and get_desired_shims; the shim set is built from every installed tool
---

# mise-disable — the constituent subsystems

A primer, not a report. It names the pieces that were in play while building
[`mise-disable.etc.pb`](/mise-disable.etc.pb), so a recommendation about *how
to arrive ready to write it* can start from what the pieces are instead of
rediscovering them. Each piece: what it is, where it lives, its role here, and
what was verified about it on this machine (mise 2026.9.18, ansible-core
2.22.0b2, Debian).

## What actually happened

The session began with a broken `jj` and a diagnosis that turned out to be
wrong. The true story, established late, is short:

1. The operator's `jj` is their own build. `/usr/local/bin/jj` is a chain of
   symlinks onto an NFS export, `/mnt/bitblaster` (served by
   `nanomachine.lan`).
2. The export started answering *Permission denied* to everyone, root
   included; the kernel log repeated
   `NFS: state manager: check lease failed on NFSv4 server nanomachine.lan with error 13`.
   The binary became unreachable.
3. `mise use -g jj@system` asks mise to use a *system* `jj`. Finding none,
   mise printed `No executable found for configured tool: jj` — together with
   its standing deprecation note for `@system`. The note read as the cause.
4. Nothing in mise was broken. When the export was recovered the next morning,
   the same `@system` pin ran `jj 0.47.1` again.

So the playbook below is not the remedy for the outage. It is the
forward-compatible replacement for `@system`, which mise itself deprecates.

One claim made during the session was wrong and is corrected here: that the
jujutsu source tree "no longer existed". It existed; the test used `[ -e ]`,
which reports false on a permission error.

A second wrong claim, about mise itself, surfaced only while the live run was
being prepared: that a reshim's shim set depends on the directory it runs
from. It does not. That one had hardened into a design constraint and a
"measured" comment; it is recorded where it belongs, in
[P9](#p9--authoring-hazards).

## Situation and present ask

The operator's ask, verbatim:

> so mise @system is dead we need a mise etc that corlcaimse MISE_DISABLE_TOOLS
> aggregator with in this case our desired `jj` in it. mise use -g jj@system
> was my desire.

Read as: a compfuzor `.etc.pb` that is the one place claiming mise's
`disable_tools` list (env name `MISE_DISABLE_TOOLS`), first entry `jj`,
replacing `mise use -g jj@system`.

Where it stands: **applied to the live machine on 2026-11-24**, at the
operator's word ("oh we haven't deployed? deploy"). Before that it was
written, rendered to `/etc/opt/mise-disable-main`, and exercised in isolation
— 55 + 18 checks, which still pass. The apply changed one config line and one
shim, and already-open shells stopped warning without a restart; see
[P11](#p11--the-machine-as-found-and-as-left).

The sentence this primer primes is the one said just before writing:

> Let me check the bin authoring conventions, then write the playbook.

Everything below is what had to be true for that to be the right next
sentence.

## The pieces

Eleven pieces, in the order they were met. P1 is the subject; P2–P7 are
compfuzor; P8–P10 are how the work was done; P11 is where it lands.

### P1 — mise's ownership model (the subject the playbook drives)

**What.** mise owns tools through one global config file and a shim directory.
`[tools]` holds version pins; `[settings]` holds settings; every installed
tool's executables appear as shims that come first on `PATH`.

**Where.** `$MISE_CONFIG_DIR/config.toml` (default
`~/.config/mise/config.toml`); shims under
`${MISE_DATA_DIR:-~/.local/share/mise}/shims`. In compfuzor the same root is
the `mise_config_dir` variable of [`mise.opt.pb`](/mise.opt.pb).

**Role here.** The playbook edits two things in that file — `disable_tools`
and the `[tools]` pin of a tool it disables — and removes one thing outside it,
the stale shim.

**Verified** (isolated config, see [P10](#p10--the-verification-substrate)):

| Question | Answer on 2026.9.18 |
| --- | --- |
| Is `@system` dead? | Deprecated, not dead. It runs when a binary is on `PATH`; with none it fails `No executable found for configured tool`. |
| What does `disable_tools` do? | mise's own words: "Tools defined in mise.toml that should be ignored". The tool leaves the inventory, gets no shim, and its `system` pin stops warning. |
| What outranks the file? | An exported `MISE_DISABLE_TOOLS`. It **replaces** the list rather than merging with it. |
| Read a pin? | `mise config get --global tools.<name>` — rc 1 with `Key not found` when absent, `config file not found` when no global file exists yet. Immune to the env override. |
| Remove a pin? | `mise use -g --remove <name>`, an exact key match (`jj` leaves `npm:jjui`). **Not** `mise unset`, which removes env entries. It prints `removed:` on a no-match too. |
| Write the list? | `mise settings set disable_tools 'a,b'` — one edit for the whole array. A JSON-shaped value is comma-split into garbage. `settings add` is idempotent; `settings unset` takes only a key. |
| What about shims? | A shim belongs to an *install*: mise shims every installed tool, declared in a config or not. The shim of an undeclared tool passes through to what is on `PATH` behind it, or errors `not a valid shim` when nothing is. `settings` edits do not reshim. |
| **What does a reshim go by?** | `mise reshim` — and `mise use`, on its own — rebuild the shim set from **every installed tool** and nothing else; the directory it runs in does not matter (mise `src/shims.rs`, `get_desired_shims` → `list_installed_versions`). It drops the shims of a tool it fails to see as installed. A disabled tool gets no shim, however installed. Measured on the live machine: the apply's own reshim changed one shim, `jj`; a further `mise reshim` changed none. |

The last row was got wrong first, and drove a redesign on a false premise; see the reshim row of [P9](#p9--authoring-hazards).

### P2 — The frame

**What.** Every playbook is a `vars:` block plus one line,
`import_tasks: tasks/compfuzor.includes`. That file is the frame: an ordered
list of stages that turn declared data into a deployment directory.

**Where.** [`tasks/compfuzor.includes`](/tasks/compfuzor.includes).

**Role here.** The playbook declares; the frame places, generates, writes, and
runs. Knowing which stages execute tells you what your declarations will
actually cause.

**Verified.** For this playbook the stages that execute are: base and type
vars, the `fs_hierarchy` family, `readme` synthesis, `gen_bins` composition,
`bins` writing, and the directory/env-file creation. Everything else skips.
The receipt is one command, in [Verbatim commands](#verbatim-commands).

### P3 — Placement

**What.** `TYPE` and `INSTANCE` name the deployment; the type file turns the
name into a directory.

**Where.** `NAME: "{{TYPE}}{{'-'+INSTANCE if INSTANCE is defined else ''}}"`
in [`vars/common.yaml`](/vars/common.yaml); `DIR: "{{ETCS_DIR}}/{{NAME}}"`
in [`vars/types/etc.yaml`](/vars/types/etc.yaml).

**Role here.** `TYPE: mise-disable`, `INSTANCE: main` →
`/etc/opt/mise-disable-main`, holding `bin/install-disable.sh`,
`bin/install.sh`, `README.md`, `env`, `env.export`, `compfuzor-runtime/`.

**Verified.** For an `.etc.pb` the deployment's `etc` link resolves to the
deployment root *itself* (`/etc/opt/mise-disable-main/etc ->
/etc/opt/mise-disable-main`; made by the "dir and link" task in
[`fs_hierarchy.tasks`](/tasks/compfuzor/fs_hierarchy.tasks)). So
`{{DIR}}/etc/declared.json` is physically the root's `declared.json`. The
[`mise-languages`](/mise-languages.etc.pb) sibling has the same shape.

### P4 — The bin template and its helpers

**What.** A `BINS:` entry's `content:` is a body, not a script. The template
wraps it in a prologue and epilogue.

**Where.** [`files/_bin`](/files/_bin); helper bodies in `files/_helpers/`
(`env`, `setopts`, `loud` by default, plus `report` and `guard` when the bin
has guards). Conventions: [doc/subsys.md](/doc/subsys.md#generated-script-conventions).

**Role here.** The body is written *for* the prologue, not around it.

**Verified.** What the prologue did to this body:

- `#!/bin/bash`, then `set -euo pipefail` and `shopt -s nullglob`
  ([`_helpers/setopts`](/files/_helpers/setopts)). Every variable is defined
  before use; every failing command is either intended to stop the script or
  wrapped.
- `cd "${DIR}"` before the body (`basedir` defaults to true).
- `$DIR/env.export` is sourced when present.
- A report line: `+ install-disable.sh: install (mise-disable)`.
- Execution order: `early`, `content`/`exec`, `generated`, `run_all`, `late`.

### P5 — The run lane and the two bypass namespaces

**What.** A bin with `run: True` executes during the playbook. Two separate
namespaces control skipping: one gates Ansible tasks, the other gates
rendered scripts.

**Where.** [`tasks/compfuzor/bins_run.tasks`](/tasks/compfuzor/bins_run.tasks);
the naming table in [doc/subsys.md](/doc/subsys.md#bypass-naming-convention);
[automatic bin disarm](/doc/subsys.md#automatic-bin-disarm).

**Role here.** `run: True` makes rendering and applying the same command
unless a bypass is passed.

**Verified.**

- The lane runs bins through `/bin/zsh`, which sources `~/.zshenv`, so mise's
  shims reach the bin. Its `chdir` is the deployment directory.
- Task layer: `-e BINS_RUN_BYPASS=True` generates the bin without running it.
- Script layer, read from the deployed bin: `COMPFUZOR_MISE_DISABLE_BYPASS`,
  `COMPFUZOR_MISE_DISABLE_INSTALL_BYPASS`, and `COMPFUZOR_MISE_BYPASS` (the
  last from the authored `bypass: [MISE]`) skip the body with exit 0.
- `phase: packages` puts the bin in the `packages` lane of
  [phase lanes](/doc/subsys.md#phase-lanes); [gen_bins](/doc/subsys.md#gen_bins-action-composition)
  synthesizes `bin/install.sh` with `run_all: [install-disable.sh]`.

### P6 — Subsystems proper, and why almost none are active

**What.** In compfuzor's technical sense a *subsystem* is a build or runtime
tool — Go, Rust, Node.js, Bun, npm, CMake, Make, Meson, Python, kernel
configuration — defined as data under `SUBSYSTEM:` and merged in by a
`gen_<name>.tasks` file. [doc/subsys.md](/doc/subsys.md#static-definitions-in-varscommonyaml).

**Where.** `SUBSYSTEM:` in [`vars/common.yaml`](/vars/common.yaml);
`tasks/compfuzor/gen_*.tasks`.

**Role here.** Worth stating precisely, because "subsystems" is easy to
over-apply: this playbook requests **no language subsystem**. The only static
subsystem it triggers is `readme`, whose request is `README is defined`.

**Verified.** `synthesize readme subsystem artifacts` is the one subsystem
stage in the receipt. `status` is not requested (no `STATUSES`). Two mise
mechanisms nearby are deliberately unused: `MISE_BIN_PINS` (target-side
executable pins for a deployment's build tools) and `TOOL_VERSIONS` /
`MISE_VERSIONS` (deployment-local build pins through `build-mise.sh`). Those
pin tools *per deployment*; this playbook edits the *machine-global* config.

### P7 — Sibling precedent: the idiom for touching the operator's config

**What.** Three playbooks already say how compfuzor treats the operator's
global mise config.

**Where.** [`mise-languages.etc.pb`](/mise-languages.etc.pb),
[`mise-pnpm.etc.pb`](/mise-pnpm.etc.pb), [`mise.opt.pb`](/mise.opt.pb).

**Role here.** The new playbook borrows rather than invents:

- data, not code: a declared map or list drives one bin;
- `mise_config_dir` with an explicit caller's `MISE_CONFIG_DIR` winning;
- a controlled `cd` so the caller's project config cannot shadow the global;
- inventory discipline: capture once, fail closed on a mise error or an empty
  or malformed read, "no declaration was changed";
- a `declared.json` record of what the playbook itself claimed, so operator
  additions are never withdrawn;
- a `COMPFUZOR_<NAME>_FORCE=1` knob for the one case that would otherwise
  override an operator pin.

### P8 — The invocation contract

**What.** Playbooks are `- hosts: all` and reach `localhost` without an
inventory, so they always need the local connector.

**Where.** [`AGENTS.md`](/AGENTS.md), "Invoking locally" and "Bypass flags".

**Role here.** The commands are fixed text; improvising them (an SSH attempt,
a different flag) produces failures that look like playbook bugs.

**Verified.** Listed verbatim in [Verbatim commands](#verbatim-commands).

### P9 — Authoring hazards

**What.** A `content:` body passes through Jinja, then lands in a strict bash
prologue — and then runs a tool whose behavior depends on where it runs.

**Where.** [`AGENTS.md`](/AGENTS.md), "Authoring: Jinja vs shell in generated
content"; mise's reshim behavior in the [P1](#p1--mises-ownership-model-the-subject-the-playbook-drives)
table.

**Role here.** Each of these cost a real iteration:

| Hazard | What happened | What the playbook does |
| --- | --- | --- |
| Jinja in shell | `${#a[@]}` contains `{#`, a Jinja comment opener. | No `${#…}` and no `${var#…}` forms; a `sed` strips prefixes instead. |
| Strict mode | `set -u` fails on any unset variable. | Newline-joined strings instead of arrays; every variable assigned first. |
| Tidying a value | `tr '\n' ' '` turned `system` into `system␠`, so the live-machine case was refused instead of migrated. Caught by the harness. | `paste -sd,`. |
| List is rendered into bash | A quote in an entry would be script, not data. | A render-time `assert` on the entry grammar. |
| `-e KEY=[…]` | Arrives as a `str`, not a `list`; the assert rejected it for the wrong reason. | JSON form: `-e '{"MISE_DISABLE_TOOLS": ["jj"]}'`. The failure message says so. |
| **What a reshim goes by (a misdiagnosis)** | Claimed, as measured: a reshim rebuilds from the configs above its directory, so one from the deployment directory would prune `~/.tool-versions`-only `clojure`, `deno` and `java`. False — the set follows installs. The claim rested on a harness whose fake shims had no install behind them, and on `mise ls --current` read as shim membership. Found while preparing the live run: three synthetic replicas each dropped a different set of real tools, and the machine's own reshim that morning had dropped nothing. | Code unchanged: pin removal still runs from `$HOME` (`mise use` rebuilds shims and runtime symlinks for the toolset at its working directory), and the one stale symlink is removed by hand. The comments that justified it are corrected. |
| A scratch `HOME` | Giving each harness case its own `HOME` made mise read the live `~/.config/mise/config.toml` as an *untrusted ancestor* config and refuse. | Cases keep the real `HOME`; `MISE_CONFIG_DIR` carries the isolation. |
| A probe on stderr | The harness's `mise` wrapper logged its working directory to stderr, which the bin rightly captures on success. | The wrapper logs to a file the harness reads. |

### P10 — The verification substrate

**What.** A way to try the real thing without touching the operator's mise.

**Where.** `.test-agent/mise-disable/` (gitignored scratch, per
[`AGENTS.md`](/AGENTS.md)); two harness scripts and one receipt filter.

**Role here.** The playbook edits a global config and a shared shim
directory. "I believe this works" is not an acceptable state for it.

**Verified — the recipe.** Point `MISE_CONFIG_DIR` and `MISE_DATA_DIR` at a
scratch directory. `mise config ls` confirms the live global config is never
loaded. The live config's mtime is the tripwire.

- `try.sh` runs the deployed bin against fresh cases — fresh machine,
  idempotent rerun, migration of a dead `system` pin, a stale shim with
  nothing to migrate, operator entries, release, conflict, force, env
  override, provider present, dangling provider, unreadable record. 55
  checks. A `mise` wrapper records where every `mise use` ran, and fake
  shims show whether anything rebuilt the shim set.
- `assert.sh` renders other list shapes into throwaway `INSTANCE`s: each bad
  list at its own assertion, a multi-entry backend-qualified list, and an
  empty list. 18 checks. It removes its throwaway deployments.

**Verified — the limits of that substrate.** Three things it cannot see:

- Its fake shims have no install behind them, so it cannot say what a reshim
  does to real tools — and its first version was read as saying the opposite
  ([P9](#p9--authoring-hazards)). That is measured on the machine instead:
  `apply-with-open-shells.sh` lists the shims before and after the apply.
- It does not use the real run lane (`bins_run.tasks` under zsh). It runs the
  same generated script under a scrubbed environment with the deployment path
  redirected. The real lane has run, twice, at the apply.
- **The observer is inside the observed system.** The probing shell runs
  under mise's shims. `jq` there resolves first to
  `~/.local/share/mise/shims/jq`; the shim starts mise against the *live*
  config, which emitted an `@system is deprecated` warning beside reads whose
  scratch config had no such pin. Results were never affected (stdout was
  clean) but the warning was not about the experiment. Both harnesses set
  `PATH=/usr/bin:/bin` for their own tools.

**A replica is not the machine.** `predict-reshim.sh` tried to predict the
live run from copies of the data dir. Three layouts, three different wrong
answers: each made mise fail to list some real installed tool (one listed 46
where the machine lists 48) and so "predicted" dropping its shims — once a
declared tool the machine's own reshim keeps. Only its `jj` lines were right.
What a tool does to a machine is measured on that machine, with a listing
taken first.

### P11 — The machine as found, and as left

**What.** The state the playbook landed on.

**As found, at the start of 2026-11-24.**

- `~/.config/mise/config.toml` was back to its pre-session state:
  `jj = "system"`, no `disable_tools`.
- `/usr/local/bin/jj` → `/usr/local/src/jujutsu-git/repo` →
  `~/archive/jj-vcs/jj` → `/mnt/bitblaster/archive/jj-vcs/jj`: `jj 0.47.1`,
  the operator's build, on an NFS export.
- `~/.local/share/mise/shims/jj` resolved first and passed through to the
  build above. It was there because mise shims every installed tool — the
  next bullet — not, as first written, a leftover of an earlier pin.
- mise's own `installs/jj/0.46.0/jj`, installed 2026-10-11, was on local
  disk, unused.

**As left, 2026-11-24 14:25 local, by the playbook run through its real lane.**

- `~/.config/mise/config.toml`: `-jj = "system"` under `[tools]`,
  `+disable_tools = ["jj"]` directly under `[settings]`. Nothing else in the
  file moved.
- Shims 255 → 254. Gone: `jj`. Added: none. The reshim that `mise use` ran
  on the way changed nothing else.
- `mise settings get disable_tools` → `["jj"]`, with no warning; `jj` is out
  of `mise ls --current`; the record `/etc/opt/mise-disable-main/etc/declared.json`
  is `["jj"]`.
- `jj` resolves to `/usr/local/bin/jj`, `jj 0.47.1`, in fresh `zsh -c`,
  `zsh -ic` and `bash -c`.
- A second run through the lane: "already declares the list", "jj resolves
  outside mise: /usr/local/bin/jj", and nothing written.
- A live `mise reshim` afterwards: no change, 254 shims. mise does not want a
  `jj` shim while `jj` is disabled, though its own `0.46.0` install is still
  on disk.

**Already-open shells need no restart — measured, not argued.** The apply
script opened two shells *before* running the playbook, an interactive zsh
and a plain one, and had each run `jj` (so `jj` sat in the shell's command
hash as the shim path) and a few mise-shimmed tools. After the apply, in the
same two processes: warning lines 13 → 0 and 5 → 0, and `jj` resolved to
`/usr/local/bin/jj` and printed `0.47.1` in both. The warning is printed by
each fresh `mise` process — a shim, or the prompt hook — as it reads the
file; no shell holds it.

The operator had asked whether a fragment needed sourcing, or all shells
restarted. Neither: the carrier is the file, and the file is read every time.

**What was considered, before the word "deploy".** Staying on `@system`: one
line, works on this mise, at the cost of the warning on every mise-shimmed
command and, when the binary is unreachable, an error ending "Reinstall it
with: `mise install --force jj@system`" — advice that does nothing, and that
the operator followed.

## Guidance given: one carrier, not two

The operator asked for "a deployed fragment that lets me set the disable
tools env from a shell readily", then asked whether to ship both the env and
the config setting. The guidance was **no — one carrier, the config file**:

- the env *replaces* the config list, so with the env in every shell the file
  is ignored exactly there: two sources of truth, one of them dead;
- the house env fragment does not stomp, so a stale inherited value silently
  wins in every child shell;
- a one-off needs no deployment (`MISE_DISABLE_TOOLS=jj mise …`); a
  deployment's job is persistence, and the file persists for every mise
  invocation, zsh or not.

The channels are real and were traced in case that guidance is overruled:
`ENV` / `ENV_LIST` render the `env` and `env.export` files
([`fs_env.tasks`](/tasks/compfuzor/fs_env.tasks)); `ZIM_ENV` promotes a named
key of that same mapping into a shell fragment
([`gen_zim.tasks`](/tasks/compfuzor/gen_zim.tasks)). Both would be a few
lines in the playbook.

## Verbatim commands

Run from the compfuzor checkout. Each was run as written.

Render, without applying (generates the bin; `BINS_RUN_BYPASS` keeps the run
lane from executing it):

```sh
ansible-playbook mise-disable.etc.pb --syntax-check
ansible-playbook -i 'localhost,' -c local mise-disable.etc.pb -e BINS_RUN_BYPASS=True
```

Try the result in isolation (the live mise config is never written; each
script fails if it changes):

```sh
bash .test-agent/mise-disable/try.sh
bash .test-agent/mise-disable/assert.sh
```

Receipt of which frame stages executed:

```sh
awk -f .test-agent/mise-disable/active-tasks.awk .test-agent/mise-disable/render.log
```

The isolation recipe used for every probe of mise itself:

```sh
S=.test-agent/mise-disable/scratch
export MISE_CONFIG_DIR="$S/config" MISE_DATA_DIR="$S/data"
mkdir -p "$MISE_CONFIG_DIR" "$MISE_DATA_DIR"
```

and, inside it, the probes behind the [P1](#p1--mises-ownership-model-the-subject-the-playbook-drives)
table, for example:

```sh
MISE_DISABLE_TOOLS=zzz mise settings get disable_tools
mise config get --global tools.jj
mise use -g --remove jj
mise settings set disable_tools 'jj,npm:prettier'
ln -sf /usr/bin/mise "$MISE_DATA_DIR/shims/jj"; mise reshim
```

Read-only measurements on the live machine that changed the design:

```sh
namei -l /usr/local/bin/jj
comm -23 <(cd ~ && mise ls --current --json | jq -r 'keys[]' | sort) <(cd /etc/opt/mise-disable-main && mise ls --current --json | jq -r 'keys[]' | sort)
sudo -n dmesg | grep -i nfs | tail
```

The live apply, run on 2026-11-24 (a second run was a no-op):

```sh
ansible-playbook -i 'localhost,' -c local mise-disable.etc.pb
bash .test-agent/mise-disable/apply-with-open-shells.sh   # the same, with evidence: open shells, shim listing
```

Attempts to predict it from a replica — each wrong about some real tool; read
only its `jj` lines:

```sh
bash .test-agent/mise-disable/predict-reshim.sh disable
```

## Path digest

What was done, in order, so the recommendation can keep or cut each step on
its merits:

1. Read the live state: the config, the shims, `mise ls`, the deprecation
   warning. Found `jj` failing inside a mise shim.
2. Read the three sibling playbooks and the type/common vars.
3. Built an isolated `MISE_CONFIG_DIR` / `MISE_DATA_DIR` and confirmed by
   mtime that the live config was untouched.
4. Probed mise for each primitive the script would need. Several first
   answers were wrong and were corrected by a later probe (`mise unset`,
   `--remove` as regex, `-J` on `config get`, the anchored form).
5. Checked the bin authoring conventions: `gen_bins.tasks`, the `_bin`
   template, the helpers, the assert precedent, `doc/subsys.md`.
6. Wrote the playbook.
7. Rendered without running. Ran the harness. The live-machine case failed
   on a `tr`. Fixed, re-rendered, re-ran.
8. Extended the harness to the shapes the first one could not reach; found
   the `-e` typing weakness in the test itself; fixed it.
9. Misdiagnosed the system build as deleted (`[ -e ]` on a permission
   error), and left `jj` broken in the operator's shell while documenting
   and verifying. The operator said so.
10. Pinned mise's local `jj 0.46.0` to give the operator a working `jj` —
    which then shadowed their newer build.
11. Traced the real cause with `namei`: an NFS export denying access. The
    operator recovered it; put the config back exactly.
12. Read `mise ls --current` as shim membership and concluded that a reshim
    from the deployment directory would prune three tools. Redesigned the
    shim handling on that basis — harmless, as it turned out — and wrote the
    claim into the playbook as measured.
13. Gave the one-carrier guidance on the env channel.
14. The operator said deploy. Tried to predict the live run with synthetic
    replicas: each dropped a different set of real tools, while the machine's
    own reshim that morning had dropped nothing. Read mise's source: the shim
    set follows installs.
15. Applied with shells opened beforehand kept alive and a shim listing as
    the safety net. One shim changed; existing shells went to zero warnings
    without a restart.
16. Corrected the playbook's comments, the harness's wording and this
    primer.

Steps 1–8, 12 and 15 produced the playbook and its result. Steps 9–11, and
the claim in 12, are what a recommendation should most want to do
differently: establish what a thing *is* before theorizing about the tool in
front of it — a binary with `namei`, a tool's behavior in its source — and
restore the operator's working state before anything else.

## Not verified, and open

- Whether a mise newer than 2026.9.18 removes `@system` outright. Only
  deprecation was observed. mise reports 2026.11.12 as available; nothing
  here was checked against it.
- A rerun through the lane reports `changed=1` although the bin writes
  nothing: the lane's shell task always reports changed.
- When a disabled tool provides several executables, only the shim named
  after the tool is removed; the rest wait for mise's next reshim.
- Why the synthetic replicas mislist real tools
  (`predict-reshim.sh`): not pursued.
- mise's own `jj 0.46.0`, installed 2026-10-11, is still on disk — inert:
  no shim while `jj` is disabled. `mise uninstall jj@0.46.0` would remove
  it. The operator's call.
- Noticed in passing, pre-existing, not changed: the shim of a tool mise has
  installed but no config declares passes through to what is on `PATH`.
  `gh` prints Debian's `2.46.0`, not mise's installed `2.97.0`.
- [`mise-languages.etc.pb`](/mise-languages.etc.pb) reads `.requested` from
  `mise ls --current --json`; on this mise the key is `requested_version`
  and `.requested` is null, so its guard falls back to the resolved version.
  Noticed in passing; not changed.
- The harnesses live in gitignored scratch. Whether to promote them is an
  open house decision.
- The NFS outage itself: why `nanomachine.lan` denied the export, and
  whether it will recur. Out of scope here; it is the actual cause of the
  breakage, and 2,390 symlinks under `~/archive` depend on that mount.

## For the recommendation

The question handed on: **what do you recommend for getting to the point
where "Let me check the bin authoring conventions, then write the playbook."
is the right next sentence?** Which of the path above is essential, which is
incidental, what is missing, and how would someone know they are ready.

And, added with the second misdiagnosis: **how would someone keep a claim
about a tool's behavior from hardening into a design constraint before it
has been measured on the real system or read in the tool's source?** Here it
survived a harness, a README and a commit message that all said "measured".
