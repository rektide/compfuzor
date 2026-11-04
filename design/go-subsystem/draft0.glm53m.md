---
type: Design
title: "Go subsystem v2 — parity with rust/nodejs build shapes"
description: "Pitch: extend the go subsystem (vars/common.yaml) from single-binary to the knob set rust and nodejs already established, grounded in a survey of all Go deployments."
resource: design/go-subsystem/draft0.glm53m.md
status: draft
author: rektide
model: zai-coding-plan/glm-5.3#max
date: 2026-11-05
sources:
  - resource: opencode://ses_e57272b47ffekH5ExMIkQZsNBW
    title: "mole.src.pb deployment + go/rust/nodejs subsystem survey (playful-circuit)"
---

# Go subsystem v2 — parity with rust/nodejs build shapes

## Situation

Deploying `mole.src.pb` (tw93/Mole, linux branch) hit the go subsystem's
single-binary ceiling: mole needs three Go helpers built to three fixed
names (`bin/{trash,status,analyze}-go`) with build env/flags
(`CGO_ENABLED=0 GOTOOLCHAIN=local`, `-trimpath -ldflags "-s -w"`), and a
bash entrypoint to link — not a Go binary. The deployment fell back to the
dolt.src.pb escape hatch: explicit BINS + hand-declared
`TOOL_VERSIONS: go: True`. This doc surveys how `rust` and `nodejs` already
solve each of those shapes, and proposes the minimal knob set to bring the
go subsystem to parity. Nothing here changes behavior for existing
deployments; every knob is opt-in with today's output as the default.

## Consumer survey (all Go-building playbooks)

Three tiers emerged:

**Tier 1 — fits today's subsystem** (`GO: True`, ~19 playbooks):
single binary from repo root or `./cmd/<name>`, via `GO_BIN`/`GO_TARGET`.
Examples: `tg` (bare defaults), `yq` (`GO_BIN: yq.go`), `qq`
(`GO_BIN: bin/qq`, `GO_TARGET: ./`), `holos` (`GO_TARGET: ./cmd/holos`),
`cue` (`GO_TARGET: ./cmd/cue`, `GO_BIN: cue-cli`).

**Tier 2 — escape hatch: hand `TOOL_VERSIONS: go` + explicit BINS**
(6 playbooks), each blocked by a different missing knob:

| Playbook | Blocked by | Hand-rolled shape |
|---|---|---|
| `dolt` | module in subdir `repo/go` (basedir is fixed `repo`) | `go build -o dolt ./cmd/dolt` from module root |
| `mole` | 3 binaries to fixed `bin/*-go` names + env/flags + bash entrypoint | loop `CGO_ENABLED=0 GOTOOLCHAIN=local go build -trimpath -ldflags "-s -w" -o bin/<t>-go ./cmd/<t>` |
| `beads` | build + non-Go sibling tooling in one flow | `go build -o bd ./cmd/bd` + `uv sync` in integrations/ |
| `helm` | Makefile-driven build | `make build` |
| `signoz` | Makefile + multi-toolchain | `make go-build-community` + `make js-build` |
| `arc` | Makefile-driven; `GO: True` retained just for the pin | `make build` |

Notably `arc` and `cue` already run `GO: True` *and* hand-roll their real
build/install — today's subsystem pins the toolchain while its stock bins
either duplicate or type-check nothing useful.

**Tier 3 — would adopt once unblocked:** the next multi-binary or
static-CGO Go repo (both extremely common upstream shapes) currently
starts at the escape hatch.

## How rust does it

`vars/common.yaml` rust subsystem — inventory of what makes it flexible:

- **Build flags as named knobs**: `RUST_PROFILE`/`RELEASE`, `RUST_PKG`
  (`-p` workspace member), `RUST_FEATURES`, `RUST_LOCKED`, and
  **`RUST_CARGO_ARGS` — a raw escape valve appended verbatim**. Any
  cargo invocation we didn't anticipate stays in-declaration.
- **Multi-binary with zero config**: `cargo build` builds *all* bin
  targets by default, so only install needed enumeration — `RUST_ALL:
  true` auto-discovers every bin via `cargo metadata` and links each.
- **Install shape knobs**: `RUST_BIN` (single, default TYPE),
  `RUST_COPY` (real files vs symlinks, for daemons that can't traverse
  DIR), plus a separate user-scope `install-rust-user.sh`.
- **Self-healing detail**: build-rust.sh re-applies the version-manager
  link slice via `links.mjs` before building — the pin is guaranteed
  active, not just written earlier in the lane.

## How nodejs does it

`vars/common.yaml` nodejs subsystem — a different philosophy, equally
instructive:

- **Standard flow + parameterized steps**: the fixed part is
  `pnpm i --frozen-lockfile`; the variable parts are named knobs —
  `NODEJS_BUILD_SCRIPTS` (package.json scripts to run, existence-checked
  with jq so missing scripts don't fail), `NODEJS_BUILD_COMMANDS` (raw
  commands escape valve), `NODEJS_LINK_DIR` (which subdirs get
  `pnpm add -g .`), `NODEJS_PRUNE*` (same scripts/commands/flag triple).
- **Bootstrap handling in-subsystem**: the corepack/pnpm chicken-and-egg
  guard means a fresh host doesn't need pre-knowledge.

Common thread across both: **one raw escape valve** (RUST_CARGO_ARGS /
NODEJS_BUILD_COMMANDS), **named knobs for the recurring cases**, and
**multi-output support at install time** rather than per-output build
declarations.

## Go's reality today

```sh
go build -o ${GO_BIN:-$TYPE} ${GO_TARGET:-./...}
```

- `-o` names a *file*; with `GO_TARGET` matching multiple main packages
  (the `./...` default on any multi-cmd repo) go errors: "cannot write
  multiple packages to non-directory". The default silently assumes
  single-main repos.
- No env control (CGO_ENABLED / GOTOOLCHAIN are the two most common Go
  build env vars), no flags (-trimpath / -ldflags), no basedir control,
  no suppression short of not activating the subsystem.
- Unused escape hatches that already exist: `GO_BINS: False` suppresses
  the stock BINS contrib via the generic `merge_subsys`
  `<SUBSYSTEM>_<CONTRIB>: false` mechanism (BUN_BINS precedent in
  bun-inspector-protocol.src.pb) — but it's undocumented for go.

**Technical unlock** (verified `go help build`, go 1.26): when `-o` is a
directory (or ends in `/`), *all* resulting executables from a
multi-package invocation are written into it. `go build -o bin/ ./cmd/...`
is therefore a one-line multi-binary build needing no enumeration — the
moral equivalent of cargo's build-all-bins, lazily available.

## Proposal

Five knobs, all optional, all defaulting to byte-identical current
rendering:

### 1. `GO_TARGETS` — multi-binary builds

- Mapping form `{output: package}`: renders one `go build -o <output>
  <package>` line per entry. Mole becomes:
  `GO_TARGETS: {bin/trash-go: ./cmd/trash, bin/status-go: ./cmd/status,
  bin/analyze-go: ./cmd/analyze}`.
- List form (package list): each `./cmd/foo` builds to `bin/foo` —
  the `-o bin/` directory rule handles it without enumeration.
- When set, `GO_BIN`/`GO_TARGET` single-binary mode is not rendered.
- Install script links every produced output into `GLOBAL_BINS_DIR`
  (mapping keys / dir contents), mirroring RUST_ALL's install side.

### 2. `GO_ENV` — build environment prefix

String (`CGO_ENABLED=0 GOTOOLCHAIN=local`) or mapping, rendered as the
command prefix. Static binaries and toolchain pinning are the two most
common Go build needs; upstream Mole's own installer sets exactly this
pair.

### 3. `GO_FLAGS` — raw flags escape valve

Appended verbatim to each `go build` line (RUST_CARGO_ARGS analog):
`GO_FLAGS: '-trimpath -ldflags "-s -w"'`.

### 4. `GO_BASEDIR` — module location

Default `repo`; flows into the synthesized bins' `basedir`. Dolt's
`repo/go` module becomes fully subsystem-able:
`GO: True, GO_BASEDIR: repo/go, GO_BIN: dolt, GO_TARGET: ./cmd/dolt`.

### 5. `GO_BINS: False` — documented toolchain-only mode

Not new machinery — the generic merge_subsys suppression, BUN_BINS
precedent — but named in doc/subsys.md so Makefile-driven (helm, signoz,
arc) and entrypoint-non-Go (mole, beads) deployments activate the
subsystem for the mise pin + knobs while keeping hand-rolled BINS.
Mole's honest shape is this tier, not GO_TARGETS: its link target is a
bash script, and its Go helpers must *not* land on PATH.

### Explicitly not proposed

- **`GO_ALL` auto-discovery** — `GO_TARGETS` list form plus the `-o
  dir/` rule makes it a one-liner for anyone who wants everything; no
  surveyed consumer needs unknown-set enumeration. YAGNI.
- **Install parity with rust** (`GO_COPY` copy-vs-symlink, user-scope
  install) — real gaps, but separable; noted as follow-up.
- **Makefile integration** — belongs to deployments, not the subsystem;
  `GO_BINS: False` is the interface.

### Compatibility + verification plan

- Hard requirement: zero rendering change for existing `GO: True`
  deployments (all knobs default to unset ⇒ today's script bytes).
- Render-diff before/after on: `tg` (bare), `yq` (GO_BIN), `qq`
  (GO_BIN+GO_TARGET), `holos` (cmd target).
- Mole/dolt scratch renders against the new knobs (SRCS_DIR redirected,
  bypassed) comparing generated build scripts to their hand-rolled
  predecessors.
- Optional adoption (no urgency, each its own commit): dolt → GO_BASEDIR;
  mole → `GO: True` + `GO_BINS: False` replacing hand TOOL_VERSIONS;
  arc/helm/signoz → same toolchain-only shape.

## Ask

Review against: (a) does the knob set cover the surveyed tiers without
overfitting to mole; (b) naming — GO_TARGETS vs GO_BINS collision risk
(singular GO_BIN stays the single-binary knob; plural names the
multi-binary knob; GO_BINS:False names the contrib suppression — is that
too subtle?); (c) interaction with bin_composers lanes, bypass guard
conventions (`bypass: [BUILD, GO]`), and the ACTION_AUDIENCES path;
(d) anything rust/nodejs already learned that this design ignores.
