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

## Stage 2 — mise-pnpm.etc.pb (investigated; fixes proposed, not yet applied)

### Observed ground (2026-11-06, live probes, no deployment changes)

- Live zimenv order: `10-mise2-config` → `20-zim-mise` (activation) →
  `25-user-bin`. The playbook's phase 12 lands **before** activation,
  contradicting both its comment and `files/mise-pnpm/mise-pnpm.zsh`'s
  ("post-mise-activation").
- Interactive activation (`mise-activate.zsh` cache) captures
  `__MISE_ORIG_PATH` at phase 20 and re-exports PATH through
  `_mise_hook` on every precmd/chpwd. A PTY probe appending a probe dir
  **after** activation showed it survives both `_mise_hook` and a
  chpwd-style recompute even though `__MISE_ORIG_PATH` never contains it
  (mise preserves live entries it does not manage). Non-interactive shells
  only prepend the shims dir and never rewrite PATH. Conclusion: appends
  survive at either phase; placement is about ordering and honest comments,
  not survival.
- Live `[tools]`: `node = "latest"`, `"npm:pnpm" = "12.7.0"`,
  `rust = "latest"`, `yarn = "1.22.19"`. Fixture probes:
  `mise use -g pnpm` **fails outright** on this host (registry resolves a
  win32 asset) and writes nothing; `mise use -g nodejs@26` **rewrites**
  `node = "latest"` → `node = "26"`. The current `install-pnpm.sh` is
  therefore broken here (bare `pnpm`) and would silently change the node
  pin if it ran.
  Deliberate backend-preserving declaration confirmed: with `"npm:pnpm"`
  removed from a fixture, `mise use -g npm:pnpm@12.7.0` writes exactly the
  operator's `"npm:pnpm" = "12.7.0"` form and `mise which pnpm` resolves
  to the existing shared install (no re-download).
- Guard signal: `mise which pnpm` exits 1 with a loud error when the tool
  is not resolvable and 0 when resolvable (verified under `env -i` bare
  non-login environments with `MISE_CONFIG_DIR` pointed at an empty dir);
  the wrapper's existing fail-loud idiom is sound.
- `/usr/local/bin/{pnpm,npm,npx}` do **not** exist yet (inventory clean);
  `/usr/local/bin` is root:staff mode 775, so the global bin lane symlinks
  without sudo. Wrappers will be symlinks into the deployment's bin dir.

### Proposed fixes (awaiting checkpoint go-ahead)

1. Phase 12 → **26** (after activation 20 and user-bin 25), with corrected
   comments in `mise-pnpm.etc.pb` and `files/mise-pnpm/mise-pnpm.zsh`:
   appended (never prepended) so pnpm global cmd-shims shadow nothing;
   placed after activation so the comment is true and the dirs sit after
   user-bin's `~/.local/bin` prepend; survives both shell modes via the
   zimenv channel (sourced from `.zshenv` in interactive and
   non-interactive shells alike).
2. `install-pnpm.sh` becomes guarded and deliberate: no args → skip with a
   report when `mise which pnpm` resolves (never touches an existing
   backend or pin); install `npm:pnpm` (the operator's backend) only when
   missing. Explicit args (`pnpm@…`, `npm:pnpm@…`, `nodejs@…`) pass
   through to `mise use -g` verbatim for deliberate declarations. The node
   pin is never rewritten implicitly — bare `nodejs@26` demonstrably
   changes `node = "latest"`.
3. Wrappers unchanged in behavior (hardcoded mise2 root with caller
   override, `basedir: False` cwd preservation, loud 127 on missing tool,
   recursion guard already correct); they are new files, nothing
   overwritten.

### Planned validation (fixture-first, then deployment)

Disposable project fixture: wrapper resolves and execs the
mise-selected binary with cwd preserved (`npm prefix` style check);
bare non-login `env -i` execution; missing-tool fixture
(`MISE_CONFIG_DIR` → empty dir) exits 127 loudly without recursion
(timeout-guarded); caller `MISE_CONFIG_DIR`/`PNPM_HOME` overrides
respected. Then deploy, import at phase 26, and verify `PNPM_HOME` and
`PNPM_HOME/bin` presence without duplicates in fresh interactive (PTY),
non-interactive, and nested shells; initial prompt and chpwd recompute;
selected tools and catalog statuses unchanged before/after.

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
- Why double init is harmful: `add-zsh-hook` would append the hooks a
  second time (double history recording per command) and
  `ZSH_AUTOSUGGEST_STRATEGY` would gain a second `"atuin"` entry (two
  search subprocesses per keystroke).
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
