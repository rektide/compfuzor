---
type: Design
title: "Go subsystem v2 — revised proposal after Terra review"
description: "Revision of draft0 incorporating review0.terra: render-time structured build manifest (GO_BUILD_OUTPUTS) separated from explicit install selection, quoting-correct GO_ENV/GO_FLAGS, corrected survey claims."
resource: design/go-subsystem/draft1.glm53m.md
status: draft
author: rektide
model: zai-coding-plan/glm-5.3#max
date: 2026-11-05
sources:
  - resource: opencode://ses_e57272b47ffekH5ExMIkQZsNBW
    title: "mole.src.pb deployment + subsystem survey (playful-circuit)"
  - resource: /design/go-subsystem/draft0.glm53m.md
    title: "Original pitch under review"
  - resource: /design/go-subsystem/review0.terra.md
    title: "Terra review — adopt with changes"
---

# Go subsystem v2 — revised after review

Verdict from [review0.terra.md](/design/go-subsystem/review0.terra.md):
**adopt with changes**. This revision accepts every finding; the
deltas are traced in [Disposition](#disposition-of-review0) below. The
rust/nodejs study and consumer survey in
[draft0](/design/go-subsystem/draft0.glm53m.md) carry over except
where corrected here.

## Corrections to the draft0 record

- **Cue is Tier 1, not mixed-usage evidence.** Its custom `build.sh`
  is bodyless; the stock `build-go.sh` with `GO_TARGET: ./cmd/cue` is
  its real build. Only its install aliases `cue-cli` → `cue`
  ([cue.src.pb](/cue.src.pb), review finding 5). Arc remains the
  mixed-usage case (`GO: True` for the pin, `make build` hand-rolled).
- **"Each blocked by a different missing knob" overstated.** Dolt
  (basedir) and mole (multi-output build, env/flags) are blocked by
  missing knobs. Beads, helm, signoz, and arc run legitimate bespoke
  orchestration (Go + uv sync; Make) that the subsystem should not
  absorb — for them the deliverable is a *documented toolchain-only
  door*, not a migration path. Tier 3 is anticipated, not surveyed.
- **"Parity" framing dropped.** The claim is bounded capability
  additions, not rust/nodejs equivalence: rust's build-time version
  re-apply and install-side copy/user-scope remain Go gaps, recorded
  below as deferred.

## Revised proposal

All knobs opt-in; all-unset must render **byte-identical** generated
scripts *and* unchanged ENV artifacts and action plans (a requirement
to be demonstrated, per review — see Verification).

### 1. `GO_BUILD_OUTPUTS` — render-time build manifest (mapping only)

`{output_path: package_path}` mapping; v1 drops the list/pattern form
entirely. One literal `go build` line per entry, rendered at Ansible
template time:

```yaml
GO_BUILD_OUTPUTS:
  bin/trash-go: ./cmd/trash
  bin/status-go: ./cmd/status
  bin/analyze-go: ./cmd/analyze
```

- **Build-only by design.** No implicit installation of outputs, ever;
  a shared `bin/` may hold unrelated or stale files, and mole's
  helpers must not reach PATH (review finding 1). Install selection is
  a separate, explicit knob (below).
- **Not routed through ENV.** A mapping cannot survive the env lane
  losslessly (node's list→comma join is a deliberate encoding, not a
  serialization — review finding 2). Unlike scalar `GO_BIN`/
  `GO_TARGET`, this knob trades runtime overridability for structure;
  that trade is stated, not accidental.
- Validation: each value must resolve to a main package; non-main
  targets with file `-o` produce archives, and output-name collisions
  are render-time assertion failures, not runtime surprises.

### 2. `GO_INSTALL_BINS` — explicit install selection

Optional list of built output paths to link into `GLOBAL_BINS_DIR`.
Absent (the default) ⇒ no mapping-mode install; the legacy single-
binary install lane (`GO_BIN`/`INSTALL_BIN`) is untouched. Nothing
globs a directory.

### 3. `GO_ENV` — structured, render-time

YAML mapping rendered as literal assignment-prefix words at template
time, each `KEY=VALUE` shell-quoted:

```yaml
GO_ENV: {CGO_ENABLED: "0", GOTOOLCHAIN: local}
```

No runtime `${GO_ENV}` expansion — an expanded string is not re-parsed
as shell assignment words (review finding 2). Scalar-string form is
rejected rather than quasi-parsed.

### 4. `GO_FLAGS` — structured argv, render-time

YAML list of arguments, each rendered shell-quoted and placed before
package arguments (`-C`, if ever used, must come first — documented):

```yaml
GO_FLAGS: ["-trimpath", "-ldflags", "-s -w"]
```

This is the corrected version of draft0's quoted-string sketch, which
parameter expansion would have split wrongly. Raw-string form is
rejected for the same reason `GO_ENV`'s is.

### 5. `GO_BASEDIR` — module location, both scripts

Default `repo`; applied to the stock **build and install** bins alike
(dolt's install target is `repo/go/dolt`, review finding 2). Dolt's
full adoption: `GO: True, GO_BASEDIR: repo/go, GO_BIN: dolt,
GO_TARGET: ./cmd/dolt`.

### 6. `GO_BINS: False` — documented toolchain-only door

Suppression via the generic `merge_subsys` mechanism suppresses **both
stock build and install** (boolean `False` only; the string `"false"`
is not equivalent — review finding 3). It keeps the pin and ENV
contribs. Consequence, stated plainly: with suppression active the new
build knobs do nothing — **mole keeps its explicit `build-mole.sh` and
`mo` link bin regardless**; its subsystem adoption would be pin-only,
which today equals its hand-declared `TOOL_VERSIONS`. Naming keeps the
generic `GO_BINS` (renaming would diverge from the `BUN_BINS`
precedent) while the multi-output knob is `GO_BUILD_OUTPUTS` — the
`GO_BIN`/`GO_BINS` singular-plural trap is called out in
doc/subsys.md rather than papered over.

## Preserved semantics (byte-compat obligations)

- Go's run gate stays `BINS_RUN_BYPASS`-only in this change; node's
  extra `BUILD_RUN_BYPASS` check is a deliberate possible follow-up,
  not smuggled in (review finding 4).
- `bypass: ["BUILD", "GO"]` / `["LINK", "GO"]` guards and leaf
  naming/phase conventions unchanged; new leaves add to automatic
  disarm scopes.
- `build-mise.sh` must precede Go leaves in **both** the ordinary
  compositor and the `ACTION_AUDIENCES` path (same composer, different
  task wiring).

## Deferred (recorded, not forgotten)

- List/pattern build form + any manifest-derived install policy —
  until an exact output-manifest design exists.
- Install-side parity with rust: `GO_COPY` (daemon traversal) and
  user-scope install.
- Rust-style version-link re-apply on direct `build-go.sh` runs; a
  direct build currently trusts the earlier lane's pin. Also:
  `GOTOOLCHAIN=local` prevents auto-download but does not itself
  verify the selected go version.
- Per-output flags (no surveyed consumer).

## Verification plan

- Render-diff before/after with identical inputs, comparing generated
  script bytes **and** env artifacts/action plans for: `tg` (bare),
  `yq` (`GO_BIN`), `qq` (`GO_BIN`+`GO_TARGET`), `holos` (cmd target),
  `cue` (cmd target + alias install), and a suppression case.
- Both composition paths exercised; `build-mise.sh` ordering asserted.
- New-knob scratch renders (mapping mode, env/flags quoting, basedir,
  empty/malformed entries, conflicting singular+mapping declarations)
  plus at least one real `go build` run per form.
- Render-time and runtime (`COMPFUZOR_*`) bypass guards checked
  independently.

## Disposition of review0

| Finding | Disposition |
|---|---|
| 1. Separate build outputs from installed executables | Accepted — build-only manifest + explicit `GO_INSTALL_BINS`; list form and dir-globbing cut |
| 2. Shell/ENV semantics (quoting, serialization, both basedirs) | Accepted — structured render-time `GO_ENV`/`GO_FLAGS`; `GO_BUILD_OUTPUTS` bypasses ENV; basedir on both scripts |
| 3. Suppression kills build *and* install; naming | Accepted — consequence stated; rename to `GO_BUILD_OUTPUTS`; `GO_BINS` stays generic, trap documented |
| 4. Action behavior, both compositor paths, run-gate drift | Accepted — semantics frozen; ordering and guards in verification plan |
| 5. Survey overstatements (Cue, "blocked", Tier 3, "parity") | Accepted — record corrected above; framing changed to bounded additions |
| Cuts (dir install, GO_ALL, copy/user-scope, Makefile) | Accepted — first three cut/deferred as listed; Makefile stays out of scope |

`GO_ALL` was already excluded in draft0; the review concurs on the
surveyed evidence.
