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
  must not fake health); skips with a report when pnpm already resolves;
  when missing, bootstraps `npm:pnpm` (the operator's backend — never
  bare `pnpm`); refuses loudly when npm is not resolvable instead of
  silently pinning node. No opt-in pin surface was added (not needed).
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

## Stage 3 — atuin.opt.pb (investigated; fixes proposed, not yet applied)

### Observed ground (2026-11-06)

- Host roster already enables `shihanng/zim-atuin` and
  `rektide/zim-atuin-session` at phase 55 (zimrc). No `atuin` binary on
  PATH yet, so both are currently no-ops (`command -v atuin` guards).
- `zim-atuin` caches `atuin init zsh` into `atuin--zsh.zsh` (zcompiled,
  stale-checked against the `atuin` command) and sources it; it also
  regenerates completions. `zim-atuin-session` exports `ATUIN_SESSION`
  (tmux-aware, else `atuin uuid`) and config helpers — note it runs a
  second `atuin uuid` per interactive shell after init already set a
  session (pre-existing host behavior, surfaced for the checkpoint).
- Full `atuin init zsh` output inspected (local atuin 18.23.0; mise
  registry would provide 18.24.x, same generation). Shell-local markers a
  successful init leaves: `_atuin_preexec`/`_atuin_precmd`/
  `_atuin_zshaddhistory` functions added via `add-zsh-hook`,
  `atuin-search*`/`atuin-up-search*` ZLE widgets, and `ATUIN_SESSION`/
  `ATUIN_SHLVL` exports (env only — inherited across nesting).
- Why double init is a real concern, with observed vs hypothesized faults
  kept distinct: `atuin init zsh` prepends `"atuin"` to
  `ZSH_AUTOSUGGEST_STRATEGY` without deduplication — repeated init
  provably duplicates the strategy entry (the duplicate array itself is
  the evidence; per-keystroke subprocess claims were **not** observed and
  are not made). Re-initialization also re-evaluates the init script
  (widgets, bindkeys, a background `prepare-search-index`) — mostly
  idempotent redefinition. The earlier claim that `add-zsh-hook` would
  duplicate hook entries (double history recording) was **wrong**: zsh's
  `add-zsh-hook` deduplicates the function name before appending
  (verified on nanomachine, zsh 5.9: three `add-zsh-hook precmd f` calls
  leave exactly one entry). The fixture double-init test below enumerates
  what actually faults on the deployed version.
- Why `ATUIN_SESSION` is the wrong guard: it is inherited by nested fresh
  shells (which do need init) and `zim-atuin-session` sets it even when
  init never ran. Functions, hook-array membership, and widgets are
  shell-local and none of them inherit — the correct marker class.

### Proposed fix (awaiting checkpoint go-ahead)

`files/atuin/atuin.zsh` gains a self-protection guard recognizing
initialization **in this shell** — skip when any of the `_atuin_preexec`
function, the `_atuin_precmd` precmd hook, or the `atuin-search` widget
already exists; otherwise `eval "$(atuin init zsh)"` as today
(`command -v atuin` outer guard retained). With the host module active at
55, the phase-90 contributor module becomes a deliberate no-op; where the
host module is absent or disabled, it initializes after
syntax-highlighting/autosuggestions (85) so atuin's widgets wrap theirs.
`install-atuin.sh` gets the same guarded shape as the pnpm installer:
skip when `mise which atuin` already resolves; explicit `TOOL@VERSION`
args pass through for deliberate pins.

### Checkpoint decision to surface

Hook order: keeping the host `zim-atuin` at 55 means init runs **before**
syntax-highlighting/autosuggestions (85), so zsh-syntax-highlighting wraps
atuin's widgets (the ordering our phase 90 was designed to avoid). The
guard makes coexistence safe; if the wrapped order is ever undesirable the
alternatives are moving the host module later in `zim2.opt.pb` or
disabling it where the contributor module exists — both host-roster
changes outside this trial's scope.

### Planned validation (after go-ahead)

Install atuin into the selected mise config (guarded, other tools
preserved, tools/catalog compared before/after). Interactive PTY: Ctrl-R
and up-arrow bind to atuin widgets; exactly one `_atuin_precmd` in
`precmd_functions` and one `"atuin"` in `ZSH_AUTOSUGGEST_STRATEGY`;
nested fresh shell (inherited `ATUIN_SESSION` present, markers absent)
initializes exactly once; contributor module provably skips when the host
module already initialized. Disposable history/config: run the test shell
with `XDG_DATA_HOME` pointed at a scratch dir (atuin keeps its db under
the XDG data dir) while pinning `MISE_DATA_DIR` back so mise resolution is
unaffected — the user's real history, login, and sync settings are never
read, cleared, or migrated in the process.
