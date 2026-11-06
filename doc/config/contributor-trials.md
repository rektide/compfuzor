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

## Stage 2 — mise-pnpm.etc.pb (investigation, changes proposed not applied)

Findings and proposal below; see "Proposed fixes" before any deployment.

## Stage 3 — atuin.opt.pb (investigation, changes proposed not applied)

Findings and proposal below; see "Proposed fixes" before any deployment.
