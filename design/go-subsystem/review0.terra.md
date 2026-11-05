---
type: Review
title: "Review of Go subsystem v2 pitch"
description: "Review of consumer coverage, Go build semantics, generation machinery, and compatibility risks in the proposed Go subsystem extension."
resource: design/go-subsystem/review0.terra.md
status: review
author: model:openai/gpt-6.1-terra#high
date: 2026-11-05
sources:
  - resource: opencode://ses_e53aa47b6ffeDr6QKJMb3hWI74
    title: "Independent review of the Go subsystem pitch, consumer declarations, machinery, and Go build behavior"
  - resource: /design/go-subsystem/draft0.glm53m.md
    title: "Go subsystem v2 pitch under review"
---

# Review: Go subsystem v2

**Verdict: adopt with changes.** The basedir, build environment and flags address real gaps; documenting contribution suppression is useful. The multi-output concept is plausible, but its build/install contract, serialization and tests need design before implementation. The pitch's default-byte claim is a requirement, not yet a demonstrated result.

## Important findings

### 1. Separate built outputs from installed executables

The pitch says the list form links directory contents and mapping form links all mapping keys ([pitch lines 126–136](/design/go-subsystem/draft0.glm53m.md#proposal)). Neither describes a reliable set of current executables: a shared `bin/` can already contain unrelated scripts, stale builds or artifacts from a previous configuration. Linking them would accidentally publish them; deleting them to make the scheme work would be an unrequested cleanup policy. Package patterns also may match non-main packages or multiple mains, and output names can collide. A mapping to a single non-main package with file `-o` can produce an archive, not an executable. The pitch correctly admits Mole's helpers should *not* be linked ([pitch lines 156–163](/design/go-subsystem/draft0.glm53m.md#proposal)); its actual `bin/` is a mixed Bash/helper tree and `mo` is linked separately ([mole.src.pb:13–29,45–65](/mole.src.pb)).

Specify distinct build outputs and install selection. Prefer explicit, validated output-to-package records with an explicit install choice or separate install list; keep legacy single-output install intact. If retaining a pattern/list mode, derive a trustworthy manifest of *this build's* executables, define duplicate names and no-main behavior, and never glob an arbitrary output directory for installation. Do not make Mole the justification for automatic PATH publication. Per-output independent flags are not established by this survey and can wait.

### 2. Define shell and ENV semantics, not just knob types

`GO_FLAGS: '-trimpath -ldflags "-s -w"'` cannot be faithfully inserted as `${GO_FLAGS}`: shell quote characters produced by parameter expansion are not re-parsed as shell syntax, so `-s -w` splits incorrectly. Similarly a variable expanded into `CGO_ENABLED=0 ... go` is not parsed as shell assignment words. Either render trusted raw shell syntax into the generated body at Ansible template time, with a clear trust/quoting contract, or use a structured argv/environment representation with proper shell escaping; don't use `eval` as a shortcut. State where flags sit: Go documents `-C` must be first, and flags must precede package arguments.

Existing Go ENV exports only scalar `GO_BIN` and `GO_TARGET` ([vars/common.yaml:289–310](/vars/common.yaml)); a list *or mapping* `GO_TARGETS` cannot simply be assumed to survive ENV as a shell data structure. Node's second fact explicitly joins list values into comma-delimited strings ([tasks/compfuzor/gen_nodejs.tasks:11–22](/tasks/compfuzor/gen_nodejs.tasks)); that is precedent for a deliberate encoding, not a lossless solution for arbitrary mappings or commas. Prefer compile-time generation from structured input when runtime overrides are not required; otherwise specify a reversible representation and precedence between authored config, generated env, and operator overrides. Test spaces, quotes, empty lists/maps, conflicting singular settings, and malformed entries. Both build **and install** need the same basedir: existing scripts independently set `basedir: repo` ([vars/common.yaml:292–305](/vars/common.yaml)); Dolt's actual install target is `repo/go/dolt` ([dolt.src.pb:5–16](/dolt.src.pb)).

### 3. Suppression is real, but not a general build-only switch

`merge_subsys` constructs `<ID>_<ARTIFACT>` and suppresses incoming contributions only when the raw value is the actual boolean `False`, preserving existing global artifacts ([merge_subsys.py:259–281](/library/lookup_plugins/merge_subsys.py)). `gen_go.tasks` merges BINS, ENV and TOOL_VERSIONS separately ([gen_go.tasks:2–7](/tasks/compfuzor/gen_go.tasks)), so `GO: True` + YAML `GO_BINS: false` keeps the Go pin and env while suppressing *both* stock build and install, not only install. This matches the Bun precedent ([bun-inspector-protocol.src.pb:10–23](/bun-inspector-protocol.src.pb)). String `"false"` is not equivalent here; test and document it.

`GO_TARGETS` does not mechanically collide with `GO_BINS`, but `GO_BIN` / `GO_BINS` strongly suggest singular/plural output selection when the latter actually disables an entire contribution. Keep the existing generic switch; call the new mapping `GO_BUILD_OUTPUTS` or `GO_BUILD_TARGETS`, and explicitly explain the distinction. Do not promise that Mole can use these build knobs with `GO_BINS: false`: the proposed implementation suppresses the generated builder too, so its explicit BINS remain necessary unless build and install are separately controllable. With suppression its GO knobs do not automatically alter its custom loop.

### 4. Preserve action execution and test both composition paths

`build-mise.sh` is a `packages`-phase build action, prepended to the raw BINS lane ([gen_tool_versions.tasks:2–8,26–31](/tasks/compfuzor/gen_tool_versions.tasks)); default Go builds are main phase. The ordinary compositor stably sorts phase lanes ([bin_composers.py:31–37,154–162,227–233](/library/filter_plugins/bin_composers.py)); `ACTION_AUDIENCES` uses a different task path but delegates scheduling to the same composer ([gen_bins.tasks:13–29](/tasks/compfuzor/gen_bins.tasks), [action_audiences.py:98–103,137–170](/library/filter_plugins/action_audiences.py)). Keep the leaf name and phase/attribution conventions and exercise both paths, verifying `build-mise.sh` precedes Go. Preserve Go build `[BUILD, GO]` and install `[LINK, GO]` guards; generated leaf guards add to automatic disarm scopes, not replace them ([doc/subsys.md:213–234](/doc/subsys.md)). Check both render-time bypass and runtime `COMPFUZOR_*` guards independently.

Don't silently change current run semantics in a byte-compatibility patch: Go currently checks `BINS_RUN_BYPASS`, unlike Node's additional `BUILD_RUN_BYPASS` check ([vars/common.yaml:292–318](/vars/common.yaml)). Separately, Rust reapplies an existing version-link plan on direct build ([vars/common.yaml:442–455](/vars/common.yaml)), while Go doesn't. Packages-phase ordering helps the aggregate path, not necessarily direct execution of `build-go.sh`; an upstream-tracked pin is intentionally not overwritten by build-mise without force ([gen_tool_versions.tasks:45–90](/tasks/compfuzor/gen_tool_versions.tasks)). `GOTOOLCHAIN=local` avoids Go auto-download, but does not prove the selected executable is the intended version. Define direct-build/version guarantees before claiming parity; defer any behavioral change if byte identity is required.

### 5. Survey supports a smaller claim than general parity

Dolt really needs both basedirs changed; Mole really needs three named outputs, env/flags and a separate Bash link ([dolt.src.pb:5–18](/dolt.src.pb), [mole.src.pb:45–68](/mole.src.pb)). Beads combines a Go build and `uv sync` plus separate install ([beads.src.pb:7–28](/beads.src.pb)); suppression keeps its custom flow but does not compose those steps automatically. Helm and SigNoz use Make and explicit pins ([helm.src.pb:5–15](/helm.src.pb), [signoz.src.pb:5–12](/signoz.src.pb)); Arc already sets GO but puts `make build` in `install.sh` ([arc.src.pb:4–10](/arc.src.pb)). Cue's custom `build.sh` has no body; its custom install aliases `cue-cli` to `cue` ([cue.src.pb:5–14](/cue.src.pb)). Thus the pitch's claim that Cue hand-rolls its *real build* is unsupported. Kata already uses a standard Go target alongside an opt-in web build whose Make target rebuilds the binary; its ordering warning is relevant ([kata.src.pb:21–58](/kata.src.pb)). The survey's “each blocked by a different missing knob” overstates it: several legitimately retain bespoke build orchestration, and Tier 3 is anticipated rather than surveyed evidence.

## Go semantics and compatibility evidence

Local `go version` reported `go1.26.5 linux/amd64`. `go help build` says a directory or a trailing slash/backslash writes resulting executables there; without `-o`, multiple packages are compiled and their objects discarded. A disposable module with two mains and one library confirmed `go build -o bin/ ./cmd/...` creates both executables even when `bin/` didn't exist, and `go build -o single ./...` fails `cannot write multiple packages to non-directory single`. A single library with file `-o` succeeded and wrote a file; directory `-o` with only the library failed `no main packages to build`. This confirms the central directory claim, with the important distinction that only resulting executables are written and a multi-package check without `-o` discards results. It does not establish behavior for collisions, cross-compilation, mixed mains/libraries, or every Go version.

The pitch's “all knobs unset ⇒ byte-identical scripts” is plausible if new Jinja branches preserve the literal existing default bodies and whitespace, default basedirs, ENV contribution and action metadata; there is no implementation to compare yet. A default branch that merely produces semantically equivalent commands is not byte identity. Render before/after with identical inputs and compare generated script bytes **and** env artifacts/action plans for tg, yq, qq, holos, Cue and a suppression case; separately test list/map, output/install selection, quoting, basedir, bypasses, both action modes and actual Go builds. Redirect output and use bypasses as the pitch suggests; don't claim this check ran here.

## What to cut or defer

- Cut automatic install of all directory contents, and defer list/pattern form until an exact output manifest and install policy are defined. Start with the explicit mapping if a real consumer needs it.
- Cut “parity” and “each blocked by a different missing knob” as guarantees; describe bounded capabilities and remaining bespoke flows.
- Defer Go copy/user-scope install and Rust-style version-link reapply, while recording the daemon traversal and direct-build limitations. Rust's copy rationale is specifically a daemon unable to traverse the source path ([vars/common.yaml:491–509](/vars/common.yaml)).
- No `GO_ALL` or Makefile integration is needed on the surveyed evidence; keep suppression documented and hand-authored orchestration available.
