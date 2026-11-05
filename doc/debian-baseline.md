---
type: Reference
title: Debian shell and runtime package baseline
description: Narrow apt declaration and safe inspection for the mise2 and zim2 stack.
resource: /doc/debian-baseline.md
status: draft
generated: {at: '2026-11-05', by: 'model:openai/gpt-6.1-terra#high'}
sources:
  - resource: opencode://ses_e61f4a277ffedFDNqffaqdzpDe
    title: Repair Node-selection guidance to the generalized misebin home
  - resource: opencode://ses_e53a9a82bffe0MuLfaxfOapIU2
    title: Deploy the baseline to nanomachine without installing packages, document operator commands and environment/permissions prerequisites
  - resource: opencode://ses_e52aaf27cffew97XQpzFbKHeqi
    title: Baseline selection, native lane inspection and read-only nanomachine simulation
  - resource: /debian-baseline.opt.pb
    title: Declared package baseline and non-package gates
  - resource: /tasks/compfuzor/pkgs.tasks
    title: Render-time package lane
  - resource: /vars/common.yaml
    title: Generated apt install and status lanes
  - resource: /doc/misebin.md
    title: Native TypeScript capability and interpreter selection across sudo
---

# Debian shell and runtime package baseline

[`debian-baseline.opt.pb`](/debian-baseline.opt.pb) is deliberately smaller
than `BASE` and `WORKSTATION`: Bash and Zsh run shell pieces; Git, curl and
CA certificates support fetches; jq supports the optional mise systemd-env
helper; Node is an available runtime candidate; bat, eza, fzf and zoxide
are the zim2 host tools; ripgrep is a common shell tool. This is not a
complete workstation or an inventory of every optional Zim integration.

Package names and binaries are not interchangeable: Debian's `bat` package
often exposes `batcat` rather than `bat`; eza availability and tool versions
vary by suite. Verify aliases and candidates on the target; this playbook does
not create binary aliases or configure repositories. `nodejs` does not ensure
a sufficiently capable executable is first on PATH.

## Separate prerequisites

- Provisioning requires an Ansible controller and target Python, plus network
  access for fetched artifacts and modules. These are not installed here.
- `mise` itself must already be deployed and reachable. `zim2` fetches its
  manager and modules separately; their presence is not implied by apt.
- Config installation needs the separately deployed `block-in-file`
  standalone command. Building it from `block-in-file.src.pb` also needs its
  source, pnpm and the build toolchain; the installed `.mjs` is not that build.
- Generated shell environments optionally use `envdefault` from
  [`envdefault.src.pb`](/envdefault.src.pb) to preserve caller-provided values.
  Without it, their fallback directly sources `env.export`, which can overwrite
  overrides. It is present on nanomachine; account for it when provisioning a
  fresh host or testing override behavior.
- Some deployed Compfuzor bins run `.ts` directly: use a Node >=24.11 with
  native TypeScript support, and verify the actual executable selected in each
  execution context. A version alone is insufficient: nanomachine's Debian
  `/usr/bin/node` 24.21 reported `process.features.typescript === false`.
  See [tool selection across sudo](/doc/misebin.md). For example:

  ```sh
  command -v node
  node -p 'JSON.stringify({path:process.execPath,version:process.version,typescript:process.features.typescript})'
  command -v mise
  command -v block-in-file
  ```

  Repeat with the actual privileged execution environment when needed; do not
  assume sudo retains a user's PATH. Capability alone does not prove the full
  application works. Provisioning a capable runtime is a separate decision.

## Inspect before applying

Run from the checkout **on the target** with Ansible available. This renders
only into the chosen scratch paths, bypasses render-time apt and execution of
generated bins, and avoids global links. Ansible still runs its normal fact and
local temporary-file machinery. Use a fresh, writable scratch directory; never
point these variables at an existing deployment.

```sh
scratch=/tmp/opencode/debian-baseline-inspect
ansible-playbook -i 'localhost,' -c local debian-baseline.opt.pb \
  -e "DIR=$scratch/debian-baseline-main" -e "OPTS_DIR=$scratch" \
  -e "ETCS_DIR=$scratch/etc" -e PKGS_BYPASS=True -e APT_BYPASS=True \
  -e SYSTEMD_THUNK_BYPASS=True -e GLOBAL_BINS_BYPASS=True \
  -e BINS_RUN_BYPASS=True
grep -nE '_pkgs=|apt-get install' "$scratch/debian-baseline-main/bin/install-apt.sh"
bash "$scratch/debian-baseline-main/bin/status-apt.sh"
```

The native status lane reports package presence and exits nonzero for missing
packages; it is not a dependency solver. Inspect the generated install lane,
**do not execute it for a dry run**: it performs a real install. Simulate the
same declared list and `present` (`--no-upgrade`) disposition against the
target's current apt indexes and installed state:

```sh
apt-get -s install --no-upgrade bash zsh git curl ca-certificates jq nodejs bat eza fzf zoxide ripgrep
```

Compare the list against the rendered `_pkgs` if the declaration changes.
Review all `Inst`, `Remv`, and `Conf` lines and the summary; apt may propose
dependency changes even with `--no-upgrade`, and stale indexes, suite, pins,
architecture or later state changes can change the outcome. Simulation takes
no package lock and is not a promise of what a later real operation will do.
It does not refresh indexes. The playbook's normal render-time package lane
and generated `bin/install.sh` are **real operations**, not dry runs;
`APT_INSTALL=latest` changes the latter's upgrade disposition.

## Observed check

On 2026-11-05, the bounded local scratch render completed and both generated
apt scripts contained the same twelve packages; local status reported all
present. A read-only simulation on nanomachine with its then-current unstable
indexes proposed four new packages (`bat`, `eza`, `fzf`, `zoxide`), zero
upgrades and zero removals. Its autoremove suggestion was not run. This is a
point-in-time observation, not an assertion about other Debian suites or a
later invocation.

## Deployed on nanomachine: operator installation

On 2026-11-05 this playbook was rendered to `/opt/debian-baseline-main` using:

```sh
ansible-playbook -i 'nanomachine,' debian-baseline.opt.pb \
  -e PKGS_BYPASS=True -e APT_BYPASS=True -e BINS_RUN_BYPASS=True
```

Package installation and generated-script execution were bypassed. The live
generated package list matches the twelve declared packages. Status reports
bat/eza/fzf/zoxide missing. To perform the actual installation **on nanomachine**:

```sh
/opt/debian-baseline-main/bin/install-apt.sh
/opt/debian-baseline-main/bin/status-apt.sh
```

The installer invokes sudo; nanomachine requires an interactive password.
The [Debian group-permissions helper](/doc/debian-permissions.md) is also deployed
for separate inspection/application.

## Alternative: install packages during provisioning

From this checkout, target nanomachine through SSH:

```sh
ansible-playbook -i 'nanomachine,' debian-baseline.opt.pb -e BINS_RUN_BYPASS=True
```

Or from a checkout on the target itself:

```sh
ansible-playbook -i 'localhost,' -c local debian-baseline.opt.pb -e BINS_RUN_BYPASS=True
```

These run the real render-time `PKGS` install and generate the deployment;
`BINS_RUN_BYPASS` avoids additionally executing generated bins. Privileged
package installation needs working sudo; add `--ask-become-pass` if required.
Then run `/opt/debian-baseline-main/bin/status-apt.sh`.

This is the remaining package step for the [gen2 shell adoption](/doc/config/gen2-cutover.md).
