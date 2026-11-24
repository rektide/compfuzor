---
type: Evidence
title: Pithings wland isolated mise calibration
description: Fresh provisioning and command-scoped selection of the compositor's exact build tools.
resource: /design/pithings-wland/mise-calibration0.gpt61t.md
status: draft
authors:
  - model: openai/gpt-6.1-terra
date: 2026-11-24
sources:
  - resource: "opencode://ses_df2f89281ffeXn1jXgxAsp6lhk"
    title: Isolated generated build-mise calibration and interpretation
  - resource: /pithings-wland.src.pb
    title: Compositor pin and build contract at 553dcdf8
  - resource: /tasks/compfuzor/gen_tool_versions.tasks
    title: Generated build-mise behavior
  - resource: /tests/integration/build_mise.test.py
    title: Generator fixture used for this calibration
  - resource: /doc/subsys.md
    title: Documented build-time version manager contract
---

# Isolated mise calibration

At parent revision `553dcdf8`, the compositor's build requires Zig 0.16.0,
Node 26.6.0 and pnpm 12.16.1 on PATH. On Linux x64, system mise
`2026.9.18` **freshly downloaded and installed all three** into an initially
empty scratch XDG data store via the actual generated `build-mise.sh`. A
separate `mise exec` with auto-install disabled then resolved and executed all
three from that store, including after `cd` into the scratch repository. This
is not merely a version check against previously seeded tools. It is not a
compositor build or a test of full-playbook integration.

## Reproduction and observed results

From the checkout, `R="$PWD"`; use a fresh directory `S` under
`$R/.test-agent/pithings-mise/` and `mkdir -p "$S"/{home,config,cache,data,state,tmp}`.
The scratch fixture was generated using the existing test helper (which invokes
Ansible with the repository's `ansible.cfg` and templates the real bin):

```sh
S="$R/.test-agent/pithings-mise/calibration.XqLb6ZNA"
python3 -c 'import importlib.util,pathlib,sys; r=pathlib.Path(sys.argv[1]); s=importlib.util.spec_from_file_location("fixture",r/"tests/integration/build_mise.test.py"); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); print(m.render(pathlib.Path(sys.argv[2]),version_vars="MISE_VERSIONS: {zig: \"0.16.0\", node: \"26.6.0\", pnpm: \"12.16.1\"}",link_bypass=True)[0])' "$R" "$S"
```

The generated bin writes `deployment/mise.toml` with those three `[tools]`
entries, then runs `mise install` from deployment. The fixture bypasses the
repository link deliberately. Define the following isolated command environment
for the actual runs (no exported changes to the user's shell):

```sh
isolated() {
  env -i HOME="$S/home" XDG_CONFIG_HOME="$S/config" \
    XDG_CACHE_HOME="$S/cache" XDG_DATA_HOME="$S/data" \
    XDG_STATE_HOME="$S/state" TMPDIR="$S/tmp" \
    MISE_CEILING_PATHS="$R" MISE_SYSTEM_DEPS=ignore \
    PATH=/usr/bin:/bin "$@"
}
isolated mise ls --installed
isolated "$S/deployment/bin/build-mise.sh"
isolated env MISE_AUTO_INSTALL=0 MISE_EXEC_AUTO_INSTALL=0 \
  mise -C "$S/deployment" ls --installed
isolated env MISE_AUTO_INSTALL=0 MISE_EXEC_AUTO_INSTALL=0 \
  mise -C "$S/deployment" exec -- bash -c \
  'cd "$1"; for t in zig node pnpm; do command -v "$t"; done; zig version; node --version; pnpm --version' \
  _ "$S/repo"
```

Before provisioning, `ls --installed` printed no entries. The generated bin
downloaded and installed all three, exit 0; the later listing showed the exact
versions sourced from `deployment/mise.toml`. The final command exited 0,
printed executable paths under `data/mise/installs/{zig/0.16.0,node/26.6.0,pnpm/12.16.1}`,
then `0.16.0`, `v26.6.0`, `12.16.1`. `MISE_SYSTEM_DEPS=ignore` prevents
system-package provisioning; no sudo, service, global install, or profile
mutation was used. Trusted tool downloads were permitted in scratch.

Two calibration details: without `MISE_CEILING_PATHS`, mise walked up to the
real `/home/rektide` and attempted to read its configuration despite fresh HOME
and XDG paths, failing its trust check. With the checkout ceiling, the store
was empty and the run proceeded without touching that configuration. An initial
attempt used invalid `MISE_SYSTEM_DEPS=never`; it exited before installation,
but had already emitted the pin. After checking that partial result, the
successful retry used `ignore`. Thus the *tool stores* were fresh, although the
pin file was already present for the successful retry.

## Integration recommendation

For the serial reviewer: this is a viable **explicit optional** provision-and-
execute lane, not a reason to replace the current PATH/version checks. Keep
automatic bin execution disabled as in the compositor playbook, and explicitly
run the generated provisioner only when the operator opts in. To consume its
deployment pin without relying on repo-root pin ownership, invoke `mise -C
"$DIR" exec -- "$DIR/bin/build.sh"` after provisioning; the subprocess gets
the selected PATH even if it subsequently changes directory. This invocation
is inferred from the tested equivalent, not yet tested with the real build bin.
Mise must already be available; configuration discovery and trust, existing
repo pins, network/download policy, store choice, and actual playbook/compositor
interaction still need review. The ordinary generator may modify a checkout's
local Git exclude and create a pin link unless link bypass is set; it preserves
occupied repo pins rather than guaranteeing their selection. No production
files or smoke tests were changed in this slice.
