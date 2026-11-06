---
type: DeploymentRecord
title: Contributor playbook trials on nanomachine
description: Staged validation of git.etc.pb, mise-pnpm.etc.pb, and atuin.opt.pb against the live gen2 Zim/Mise host.
resource: /doc/config/contributor-trials.md
status: active
generated: {at: '2026-11-06', by: 'model:zai-coding-plan/glm-5.3#max'}
sources:
  - resource: opencode://ses_e51d24e5bffenVvk1zgVn1WrTD
    title: Git contributor import verification and mise-pnpm/atuin investigation
  - resource: opencode://ses_e53a9a82bffe0MuLfaxfOapIU2
    title: Parent gen2 cutover orchestration and live nanomachine ground
  - resource: /doc/config/gen2-cutover.md
    title: Gen2 adoption record, receipts, and live-state conventions
  - resource: /git.etc.pb
    title: Git contributor playbook under trial
  - resource: /mise-pnpm.etc.pb
    title: Mise-pnpm playbook under trial
  - resource: /atuin.opt.pb
    title: Atuin playbook under trial
---

# Contributor playbook trials on nanomachine

Staged validation of contributor playbooks against the live gen2 host
(`/opt/zim2-main` + `/opt/mise2-main`, phase-10 mise2-config import active).
Each stage renders separately, imports explicitly with
`ZIM_HOST_DIR=/opt/zim2-main` pinned, and compares selected tools and catalog
statuses before/after. Receipts live under
`~/.local/state/compfuzor/contributor-trials/<stage>/` on nanomachine; local
render logs under `.test-agent/contributor-trials/`.

## Stage 1 — git.etc.pb (complete)

### Expected

Render `git.etc.pb` to `/etc/opt/git-main` without auto-running bins; import
its two zimrc fragments (`55-git-env.conf`, `55-git-helpers.conf`) into the
user consumer context; defaults `B=main`/`BOOKMARK=main` land stomp-guarded,
caller overrides survive, `git_branch`/`addTngl`/`pushIt` exist as functions
(never invoked — no repo mutation); repeat import is idempotent; native
`config-inputs.sh` disable/enable round-trips with a deliberate zimfw cache
rebuild; every pre-existing contributor fragment (opencode trio, host roster)
survives; selected tools and both catalog statuses are unchanged.

### Observed (2026-11-06)

- Render over SSH (`ansible-playbook -i nanomachine, git.etc.pb -e
  BINS_RUN_BYPASS=True -e PKGS_BYPASS=True -e APT_BYPASS=True`): ok=99
  changed=10 failed=0. Generated `etc/zim/zimrc/active/{55-git-env,
  55-git-helpers}.conf`, `zim-modules/git-{env,helpers}/init.zsh`,
  `bin/install-zim-user.sh`, `bin/cleanup-old-install.sh` (not run: no `run:`
  flag, and BINS_RUN_BYPASS pinned), provider metadata, and the runtime
  catalog. The env module carries the generated don't-stomp guard; the
  helpers module carries the three function bodies verbatim.
- `ZIM_HOST_DIR=/opt/zim2-main /etc/opt/git-main/bin/install-zim-user.sh` →
  `install-zim-context: imported 2 fragment(s) for context user`, assembly +
  zimfw cache rebuilt (`Done with install`).
- Fresh interactive shells (non-PTY and PTY): `B=main BOOKMARK=main`;
  `whence -w` reports `git_branch`, `addTngl`, `pushIt` as functions.
- Stomp-guard: `B=featx BOOKMARK=by` prefix survives verbatim;
  `COMPFUZOR_ENV_OVERWRITE=B` forces the default back. Noninteractive shells
  do not load the zimrc-channel modules (`B` unset, no functions) — correct,
  the modules are interactive-channel only.
- Repeat import: still exactly one link pair, no duplicates.
- Native disable (`/opt/zim2-main/bin/config-inputs.sh --context user disable
  zimrc/zimrc 55-git-env.conf`) renamed the link to `.disabled` and rebuilt
  the assembly only. The startup loader then warned
  `zimrc changed since init.zsh was built; run /opt/zim2-main/bin/install.sh
  to rebuild (sourcing stale init.zsh)` and kept serving `B=main` from the
  stale cache — degradation is loud and graceful, but the cache rebuild is a
  separate deliberate step. Rebuild via the buildChannel-equivalent
  (`zsh -dfc` sourcing `/opt/zim2-main/src/zimfw.zsh` install with
  `ZIM_HOME=~/.cache/zim2 ZIM_CONFIG_FILE=~/.config/zsh/zim2/zimrc`) made
  `B`/`BOOKMARK` unset while the helper functions remained. Re-enable +
  rebuild restored `B=main BOOKMARK=main`.
- After-state: `mise current` identical before/after (node 26.13.0,
  npm:pnpm 12.7.0, rust 1.99.1, yarn 1.22.19); mise flow status 0; zim
  status 0; `zimrc.d` diff shows exactly the two new git links and nothing
  removed.

### Remaining

- The native disable/enable path rebuilds the config assembly but not the
  zimfw cache; the loader's warning names the aggregate `install.sh` as the
  remedy. A lighter deliberate cache-rebuild command (buildChannel
  equivalent) works and is recorded in the receipt script; consider whether
  the warning should name it. Not blocking.
- `cleanup-old-install.sh` (legacy `~/.config/zsh/git-main` removal) was
  rendered but deliberately not executed; no legacy dir was present to
  clean.

## Stage 2 — mise-pnpm.etc.pb (complete)

Fixes applied and deployed 2026-11-06: phase 12 → **26** with corrected
comments in the playbook and `files/mise-pnpm/mise-pnpm.zsh`; guarded
preserve-existing installer (no positional pass-through — generated
composers forward shared flags to children); wrappers render the config
default from `{{mise2_config_dir}}` and refuse both the global symlink
name and the resolved physical wrapper path.

### Observed ground (2026-11-06, live probes during investigation)

- Live zimenv order: `10-mise2-config` → `20-zim-mise` (activation) →
  `25-user-bin`. The old phase 12 landed **before** activation,
  contradicting its own comment.
- Interactive activation captures `__MISE_ORIG_PATH` at phase 20 and
  re-exports PATH through `_mise_hook` on every precmd/chpwd. A PTY probe
  appending a probe dir **after** activation showed it survives both
  recomputes even though `__MISE_ORIG_PATH` never contains it (mise
  preserves live entries it does not manage). Non-interactive shells only
  prepend the shims dir and never rewrite PATH. Appends survive at either
  phase; 26 was chosen for honest ordering and to sit after user-bin.
- Fixture probes against the then-live installer: `mise use -g pnpm`
  **fails** on this host class (registry resolves a win32 asset) and
  writes nothing; `mise use -g nodejs@26` **rewrites**
  `node = "latest"` → `node = "26"`. Deliberate backend-preserving
  declaration: `mise use -g npm:pnpm@12.7.0` writes exactly the
  operator's form.
- `mise which` does **not** PATH-fall-back for undeclared tools (probed
  with a symlinked fake on PATH: loud error, exit 1) — the historical
  exec-loop came from `mise exec`-style fallback, not `mise which`. The
  wrappers refuse the resolved self path anyway (future-proof belt).
- `/usr/local/bin/{pnpm,npm,npx}` did not exist (clean inventory);
  `/usr/local/bin` is root:staff 775, so global symlinks need no sudo.
- `MISE_CONFIG_DIR` isolates fully: under an empty fixture dir the
  wrappers never fell back to the operator's ordinary
  `~/.config/mise/config.toml` (audited; it exists and was not consulted).

### Deployed shape

- `install-pnpm.sh`: probes the selected global config from a controlled
  cwd (`cd {{DIR}}`; `mise which` is project-aware, a caller's project pin
  must not fake health — bounded assumption: the standard deployment DIR
  has no mise config at or above it, but an arbitrarily overridden DIR is
  not universally guaranteed free of ancestor configs); three-state gate
  (see "Declared-unavailable gate" below); when pnpm is truly undeclared,
  bootstraps `npm:pnpm` (the operator's backend — never bare `pnpm`);
  refuses loudly when npm is not resolvable instead of silently pinning
  node. No opt-in pin surface was added (not needed).
- Wrappers: rendered default config path, `basedir: False` cwd
  preservation kept, PNPM_HOME/bin + PNPM_HOME appended (never
  prepended), loud 127 with self/literal recursion refusals.

### Verification (2026-11-06, receipts `~/.local/state/compfuzor/contributor-trials/misepnpm-stage/`)

- Render over SSH (render-only): ok=102 changed=11 failed=0; global
  symlinks `/usr/local/bin/{pnpm,npm,npx}` → deployment bin created at
  render time.
- Installer live run (deliberate): preserve-skip path — reported
  "declaration preserved", live config md5-identical.
- Installer fixture I1 (pnpm+npm absent): exit 1, loud
  "install/select node first", fixture config untouched.
- Installer fixture I2 (pnpm absent, node present): declared
  `"npm:pnpm" = "latest"` in the **fixture** config only; mise resolved
  latest to the already-installed 12.7.0 and reused it (installs dir diff
  empty — no download, no shared-state change); live config untouched.
- Wrappers: disposable project (`pnpm --version` 12.7.0, `npm prefix`
  printed the project dir — cwd preserved, `npx --version`); bare
  non-login `env -i` execution for all three; missing-tool fixture
  (neutral cwd, ancestor configs audited): all three exited 127 loudly
  under `timeout` (no recursion); caller `MISE_CONFIG_DIR` and
  `PNPM_HOME` overrides respected.
- Import: `26-mise-pnpm.conf` into zimenv; assembled order 10 → 20 → 25 →
  26; cache rebuilt by the import.
- Shell modes: non-interactive, interactive PTY (initial prompt and after
  `cd`), and nested interactive shells each show `PNPM_HOME` set and both
  `PNPM_HOME/bin` and `PNPM_HOME` on PATH exactly once (single-index
  probes; duplicate matches would break the arithmetic), appended after
  `/usr/local/bin`; caller `PNPM_HOME` override survives.
- After-state: selected tools identical (node 26.13.0, npm:pnpm 12.7.0,
  rust 1.99.1, yarn 1.22.19); mise flow status 0; zim status 0; live
  config still carries the operator's exact declarations.

## Stage 3 — atuin.opt.pb (complete)

Fixes applied and deployed 2026-11-06: self-protecting contributor module
(coherent shell-local guard) and a conservative preserve-existing
installer. The host roster is unchanged: `shihanng/zim-atuin` (55) remains
the init owner wherever it is enabled; the phase-90 contributor is a
deliberate no-op in those shells.

### Observed ground (2026-11-06)

- Host roster already enables `shihanng/zim-atuin` and
  `rektide/zim-atuin-session` at phase 55 (zimrc); no `atuin` binary was
  on PATH, so both were no-ops.
- `zim-atuin` caches `atuin init zsh` (zcompiled, stale-checked against
  the command) and sources it, plus completion regeneration.
  `zim-atuin-session` exports `ATUIN_SESSION` (tmux-aware, else
  `atuin uuid`) and config helpers. It runs a second `atuin uuid` per
  interactive shell after init already set a session — pre-existing host
  behavior, recorded here, not modified (not blocking).
- Double-init faults, enumerated by actually sourcing the deployed
  atuin 18.24.5's `atuin init zsh` twice in one fixture shell
  (receipt `atuin-fx-test.zsh`): the **only** observed fault is
  `ZSH_AUTOSUGGEST_STRATEGY` duplicating (`atuin atuin`; the init
  prepends without dedup). Hook arrays stay deduplicated — zsh's
  `add-zsh-hook` refuses duplicate function names (verified on nanomachine
  zsh 5.9: three appends leave one entry; an earlier draft of this doc
  wrongly claimed double history recording). `ATUIN_SESSION` is stable
  across re-init in the same shell (init's own `ATUIN_SHLVL` guard).
- `ATUIN_SESSION` is the wrong guard input regardless: it inherits into
  nested fresh shells (which need init) and other modules set it without
  initializing.

### Deployed shape

- `files/atuin/atuin.zsh`: skip only on **coherent** shell-local evidence
  that init ran to completion in THIS shell — the hook function defined
  AND its precmd hook registered (`_atuin_preexec` +
  `precmd_functions` membership; the function is defined early in init,
  the hook appended near its end). Widgets are deliberately not
  corroboration: they are registered before hooks and can survive an
  interrupted init — a synthetic function+widget-without-hook state
  (receipt `atuin-module-test.zsh`) showed that variant would skip on a
  broken shell. A `:-0` default keeps the arithmetic legal when
  `precmd_functions` is unset — without it the guard's math errored in
  bare shells and failed CLOSED (init skipped); the shipped form fails
  OPEN (any error or a future marker rename degrades to today's plain
  re-init, never a silent skip). Heuristic pinned to atuin 18.x marker
  names; limitation documented in the module header.
- `install-atuin.sh`: probes the selected global config from the
  deployment dir (controlled cwd; `mise which` is project-aware), skips
  when atuin already resolves, else `mise use -g atuin`. No positional
  passthrough (composers forward shared flags to children).

### Verification (2026-11-06, receipts `~/.local/state/compfuzor/contributor-trials/atuin-stage/`)

- Deployed version: atuin **18.24.5** (installer ran the genuine install;
  config diff added only `atuin = "latest"`; all other declarations
  intact). Marker names verified on 18.24.5 (same as the locally
  inspected 18.23.0).
- Disposable-history mechanism: `ATUIN_HOME` (native atuin override,
  present in the binary's env surface) redirects db/config/key wholesale.
  An earlier plan to override `XDG_DATA_HOME` was abandoned with cause:
  under it the **mise shim** path hangs (mise reports every tool
  "(missing)" and enters recovery; `MISE_DATA_DIR` pinning does not
  repair it), while the real atuin binary is fine. Shims stay usable with
  `ATUIN_HOME`, so no PATH surgery was needed.
- Module matrix (receipt `atuin-module-test.zsh`, bare `zsh -df`):
  contributor alone initializes (function+widget+strategy present);
  repeat contribution is a no-op (strategy stays single); a lone stub
  `_atuin_preexec` without the registered hook does not satisfy the guard
  (init retries and completes).
- Live PTY (fresh interactive shells): host module initialized (coherent
  markers); the contributor's own guard condition explicitly evaluated
  true (`guard_would_skip=1` probe — the no-op is by evidence, not by
  evaluation error); `ZSH_AUTOSUGGEST_STRATEGY` count exactly 1; `^R` →
  `atuin-search-viins` and up-arrow → `atuin-up-search-viins`; exactly
  one `_atuin_precmd`/`_atuin_preexec` hook entry each. Nested
  interactive shell (inherited `ATUIN_SESSION`): fresh init ran, session
  rotated (init's SHLVL guard), still single entries.
- History integration: a prompt-driven command in the PTY shell was
  recorded through the real preexec/precmd hooks into the fixture db
  (`atuin search` found it; `atuin stats` showed exactly the 2 driven
  commands). The operator's real `~/.local/share/atuin` and
  `~/.config/atuin` did not exist before and were never created by the
  tests; no history was cleared, migrated, registered, or uploaded.
  (Genuine operator shells now record history into their real dirs —
  that is the commissioned trial, not a test artifact.)
- Installer idempotence: rerun reported "declaration preserved" and
  changed nothing.
- After-state: tools gained exactly `atuin 18.24.5` (node 26.13.0,
  npm:pnpm 12.7.0, rust 1.99.1, yarn 1.22.19 unchanged); mise flow
  status 0; zim status 0.

### Surfaced decisions and follow-ups

- **Declared-unavailable gate (2026-11-06 correction, commits recorded
  below).** Review found the conservative installers' skip condition too
  narrow: `mise which` fails identically for an UNDECLARED tool and a
  DECLARED-but-not-installed one (inspected on the current CLI:
  `mise ls --current <key> --json` is `[]` in the first case and carries
  `installed: false` with the declared version in the second), so an
  existing pin whose binary was missing could fall through to
  `mise use -g …` and reset pin/backend to latest. Both installers now
  consult the read-only listing before touching anything:
  declared-but-unavailable → exit 1 with the actionable remedy
  (`mise install <declared name>` installs the existing selection
  without rewriting config); only a truly undeclared tool reaches the
  bootstrap default. Fail-loud was chosen over auto-`mise install` per
  checkpoint preference. A second review pass closed an observation
  hole in the gate itself: the inventory is captured in a variable with
  an explicit error path (a failed or empty `mise ls` exits nonzero as a
  FAILED OBSERVATION — distinct from a missing declaration — with mise
  stderr retained), and the match runs against the captured output via
  a here-string so no producer pipe exists (under the bin template's
  `pipefail`, a `grep -q` early exit could SIGPIPE `mise ls` and reject
  a legitimate match on large inventories). The key match is a
  name-shape heuristic qualified to the inspected inventory — it covers
  the commissioned key forms (`pnpm`, `npm:pnpm`, bare `atuin`) and
  `backend:tool` keys of the same inspected shape, and is not a
  semantic alias resolver; bare-name filtered queries are known-lossy
  (`mise ls --current pnpm --json` returns `[]` despite a configured
  `npm:pnpm`) and are not used.
  Fixtures (receipts `~/.local/state/compfuzor/contributor-trials/
  declgate/`, recorded-mock `mise` with genuine `ls` passthrough):
  pnpm `npm:pnpm=12.6.0` unavailable and atuin `atuin=18.20.0`
  unavailable both exited 1 with config bytes UNCHANGED and mise call
  logs of exactly `which` + `ls --current --json` — no `use`, no
  `install`, no download; undeclared fixtures still selected
  `use -g npm:pnpm` / `use -g atuin` (recorded, not executed); the
  simulated-inventory-failure fixtures exited 1 with the failure's
  stderr visible, "refusing to guess", config bytes UNCHANGED, and no
  `use`/`install` calls; live healthy paths preserve-skip; statuses and
  shared installs unchanged (no fixture version was ever installed).
- Hook order: with the host module at 55, init runs before
  syntax-highlighting/autosuggestions (85), so zsh-syntax-highlighting
  wraps atuin's widgets. The guard makes this coexistence safe and the
  live probes show working bindings; if the wrapped order is ever
  undesirable, moving the host module later in `zim2.opt.pb` or disabling
  it where the contributor exists are host-roster decisions kept outside
  this trial (roster ownership unchanged, per checkpoint). The
  function+hook guard pair is a heuristic for the tested atuin 18.24.5
  init ordering, not a universal proof against partial errors — stated
  as such in the module header.
- Domain rebuild gap (from Stage 1, now with the explicit procedure):
  native `config-inputs.sh disable|enable` rebuilds the config assembly
  only; the zimfw cache rebuild is a separate deliberate step —
  `zsh -dfc 'ZIM_HOME=$1; ZIM_CONFIG_FILE=$2; controller=$3; shift 3;
  source "$controller" "$@"' zimrc-zimrc ~/.cache/zim2
  ~/.config/zsh/zim2/zimrc /opt/zim2-main/src/zimfw.zsh install` (the
  loader's stale-cache warning keeps shells loud meanwhile). Wiring
  config-input mutations to a domain-aware rebuild is a follow-up; no
  generic CONFIG→Zim toggle callback was built, per checkpoint.
