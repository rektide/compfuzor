---
type: Reference
title: Tool selection across sudo with misebin
description: Argument-bearing bin helpers and target-side pins for real executables, including optional Node native-TypeScript checks.
resource: /doc/misebin.md
status: active
modified: {at: '2026-11-05', by: 'model:openai/gpt-6.1-sol#high'}
sources:
  - resource: opencode://ses_e61f4a277ffedFDNqffaqdzpDe
    title: Generalize nodebin into argument-configured misebin with target-side pins and repair incoming references
  - resource: /files/misebin/resolve.sh
    title: Shared target and runtime resolver
  - resource: /files/_helpers/misebin
    title: Argument-driven tool bindings in generated shells
  - resource: /tasks/compfuzor/gen_misebin.tasks
    title: Target-side pin discovery and deployment ENV contribution
---

# Tool selection across sudo

`sudo` changes PATH and HOME. A mise shim is a dispatcher, not the underlying
tool, so even passing its absolute path can select root's configuration.
`misebin` resolves and pins the **real executable** instead. This generalizes
the former Node-only helper; tracked adopters now use the general interface.
Previously rendered deployments remain independent copies until re-rendered.

## Helpers can take arguments

Existing helper strings still work. A record supplies template arguments:

```yaml
MISE_BIN_PINS:
  node: {check: node-typescript}
  python: {}
BINS:
  - name: inspect.sh
    helpers:
      - name: misebin
        args:
          tools:
            node: {check: node-typescript}
            python: {}
    content: |
      _cf_misebin node "$DIR/bin/inspect.ts" "$@"
      _cf_misebin python --version
```

`args` is a mapping, passed as `helper_args` to that helper's template. It is
not shell text. Normal helper order and implications remain; later argument
keys override earlier ones, and `tools` merges by tool name. `helpers: false`
still suppresses all helpers. Unknown helper names retain the existing
drop-unknown policy. `misebin` validates its tool names and check declarations.

The helper makes these functions available:

- `_cf_misebin TOOL ARGS...`: run a declared tool, preserving arguments.
- `_cf_misebin_select TOOL`: resolve and export its pin (`NODE_BIN`,
  `PYTHON_BIN`, etc.) for children or deliberate sudo pass-through.
- `_cf_misebin_resolve TOOL CHECK`: underlying resolver shared with generation.

Checks: `executable` (default) or `node-typescript` (Node only). The latter
tests `process.features.typescript`; version numbers alone are insufficient.
It does not require every tool to understand `--version`.

## Pins and discovery

`MISE_BIN_PINS` is opt-in. Generation resolves each requested tool **on the
target, without become**, then writes its absolute path into deployment ENV.
It never exports the controller's tool path into a remote deployment.

Resolution order:

1. An explicit/deployment pin, authoritative. Invalid pins fail with an
   override/re-render instruction rather than silently selecting another tool.
2. `mise which TOOL`, preserving mise's actual selection. When already root
   under sudo, query as `SUDO_USER` via `runuser`, not as root reading foreign
   mise configuration.
3. A capable non-shim executable on PATH.
4. Last-resort version-sorted discovery in the invoking user's standard mise
   installation tree. This is not project selection; explicit pins also work
   with nonstandard layouts. Pass tool-specific capabilities explicitly.

Home comes from passwd, not a hard-coded `/home/USER`. Shim paths are rejected;
symlinks to real installations are resolved. Removed pinned installs require
re-rendering. Pin discovery does not install, upgrade or activate tools.

## Privilege boundary

This solves interpreter selection, not privilege authorization. It does not
grant NOPASSWD sudo. Before a sudo re-exec, select a tool and pass its pin:

```sh
_cf_misebin_select node
sudo -n env NODE_BIN="$NODE_BIN" bash "$DIR/bin/install-example.sh"
```

Running a user-managed executable as root trusts that installation, just as
running user-owned deployment scripts as root does. For a stronger boundary,
provision and pin root-managed tools. Do not broadly preserve PATH or the
whole caller environment with `sudo -E` as an interpreter-selection shortcut.

Aggregate `status.sh` honors a `NODE_BIN` pin for raw TS reporters. Direct raw
bins do not acquire these helpers automatically. Their caller must choose the
runtime explicitly. Current adopters: [compression](/doc/compress/README.md)
and the [standalone GRUB receiver](/doc/grub/README.md).
Tests: [resolver](/tests/integration/misebin.test.py),
[arguments](/tests/filter_plugins/helpers.test.py), and
[actual bin rendering](/tests/integration/bin_helpers.test.py).
