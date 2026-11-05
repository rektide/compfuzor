---
type: Reference
title: Node execution across sudo
description: Opt-in shared shell helper and target-side render-time executable pinning for native TypeScript tools.
resource: /doc/nodebin.md
status: active
modified: {at: '2026-11-05', by: 'model:openai/gpt-6.1-sol#high'}
sources:
  - resource: opencode://ses_e61f4a277ffedFDNqffaqdzpDe
    title: Replace per-leaf sudo Node guesses with shared capability checking and target-side real-executable pinning
  - resource: /files/_helpers/nodebin
    title: Resolver shared by generated scripts and render-time discovery
  - resource: /tasks/compfuzor/gen_nodebin.tasks
    title: Target-side discovery and deployment ENV contribution
---

# Node execution across sudo

`sudo` normally changes PATH and HOME. `/usr/bin/env node` may then select a
different build, and a mise shim may consult root's configuration instead of
the invoking user's. Nano demonstrates why version checks alone are not
enough: `/usr/bin/node` reports v24.21.0 but
`process.features.typescript === false`; its mise Node supports native TS.

## Opt in

```yaml
NODE_BIN_PIN: true
BINS:
  - name: install-example.sh
    helpers: [nodebin]
    content: |
      _cf_node "$DIR/bin/example.ts" "$@"
```

[`gen_nodebin.tasks`](/tasks/compfuzor/gen_nodebin.tasks) runs discovery on
the **managed target**, without become, and contributes the real absolute
executable to `NODE_BIN` in deployment ENV. It never pins the controller's
Node into a remote deployment. This is opt-in; unrelated playbooks do not run
discovery or acquire a Node dependency.

[`nodebin`](/files/_helpers/nodebin) exposes:

- `_cf_node_resolve`: print a capable absolute executable path.
- `_cf_node_select`: set and export `NODE_BIN` for subsequent commands.
- `_cf_node SCRIPT ARGS...`: select and invoke Node, preserving arguments.

Selection is:

1. Explicit/deployment-pinned `NODE_BIN`, authoritative. Invalid pins fail
   with an override/re-render instruction rather than silently changing Node.
2. PATH's `node`, if it supports native TS. The probe returns
   `process.execPath`, eliminating the shim/HOME dependency.
3. The invoking user's mise installations (passwd home via `getent`, using
   `SUDO_USER` when present), version-sorted and capability-checked. This is
   a fallback, not a claim to reproduce mise's active project selection.

No hard-coded `/home/<user>` assumption; no lexical Node-9-over-Node-26
selection. Rendering from an activated mise environment or supplying an exact
`NODE_BIN` is preferable to fallback discovery. Nonstandard mise storage
locations can use the explicit pin. Removed pinned installs require re-rendering.

Before a sudo re-exec, resolve **first**, then pass just the selected path:

```sh
_cf_node_select
sudo -n env NODE_BIN="$NODE_BIN" bash "$DIR/bin/install-example.sh"
```

The compress leaves use this pattern; generated `status.sh` also honors a
pinned Node for raw `.ts` reporters. Ordinary `.mjs` programs need not request
this TS-capable helper. Already root? The deployment pin still selects the
same real binary, without consulting root's mise configuration.

## Trust boundary and alternatives

This solves interpreter selection, **not** privilege authorization. It does
not provide NOPASSWD sudo or bypass a password prompt. Running a user-managed
Node as root trusts that executable and its installation, just as running
user-owned deployment scripts as root already does. For a separate security
boundary, provision a root-managed capable runtime at a stable absolute path
and pin that instead. Do not solve this by broadly preserving user PATH,
`NODE_OPTIONS`, or all of the environment with `sudo -E`.

Current adopter: [compression policy](/doc/compress/README.md). Tests:
[resolver behavior](/tests/integration/nodebin.test.py),
[generated helpers](/tests/integration/bin_helpers.test.py), and
[full compression rendering](/tests/integration/compress.test.py).
