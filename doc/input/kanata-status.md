---
type: Guide
title: Query Kanata layers through an optional private endpoint
description: BlueTurn status/control drop-ins, privileged namespace-local queries, reversible installation and the boundary between active layer and saved mode.
resource: /doc/input/kanata-status.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-10-22}
sources:
  - resource: opencode://ses_e9af7a661ffeaagXzuUaJeP4IM
    title: Operator approves private BlueTurn status, requests an easily replaceable namespace drop-in, disables stale udevmon and commissions an isolated layer-report source variant
  - resource: /kanata-blueturn.srv.pb
    title: Separate namespace and optional endpoint drop-ins without changing the pedal keymap
  - resource: /vars/kanata-blueturn-status.yaml
    title: Scalar-only staging profile preserves keymap and suppresses execution/activation
  - resource: /skill/systemd.md
    title: Existing SYSTEMD_DROPINS declarations and authored-only drop-in sections
  - resource: /tasks/compfuzor/vars_systemd_unit.tasks
    title: Drop-in materialization and separate install-dropin.sh generation
  - resource: /files/systemd/install-dropin.sh
    title: Drop-in linking and manager reload, without automatic service restart
  - resource: /design/kanata-devices/reentry0.gpt61s.md
    title: Initial live inventory and independent configuration/activation boundaries
  - resource: opencode://ses_e9af75db6ffeGTiupmiWC7KRPK
    title: G implements current-layer and known-layer queries on a shared bounded TypeScript TCP client
  - resource: opencode://ses_e8143bb40ffe5McYYbfXWEmruE
    title: Deploys the three-layer pedal keymap behind the existing endpoint and updates live layer expectations (direction ses_e9af7a661ffeaagXzuUaJeP4IM)
---

# Two independent drop-ins

Compfuzor already supports `SYSTEMD_DROPIN` / `SYSTEMD_DROPINS`; this work does
not introduce a second systemd installer framework. BlueTurn uses that existing
support:

| File under `kanata-blueturn.service.d/` | Responsibility |
|---|---|
| `10-private-network.conf` | `PrivateNetwork=True`, moved out of the base unit |
| `50-layer-status.conf` | Optional loopback TCP endpoint and the socket-family/IP permissions it requires |

`KANATA_BLUETURN_STATUS_ENABLED` defaults false. Setting it true generates the
second drop-in; `KANATA_BLUETURN_STATUS_PORT` defaults to `16666`.
`KANATA_BIN` selects the executable (default `/usr/local/bin/kanata`). The status
drop-in clears the inherited `ExecStart` and deny-all address-family list before
setting their replacements. The existing `IPAddressDeny=any` remains; only
localhost is allowed. Other device, identity, filesystem and syscall hardening
is unchanged.

The namespace is independent, not inseparable from the endpoint. Removing its
**installed link** and restarting deliberately would place the loopback endpoint
in the host namespace. Do not do that casually: the TCP protocol permits
**control commands as well as status queries**, with no per-client
authentication. The status client sends only a query, but cannot make the
server itself read-only.

The base unit without either drop-in still denies network access through its
original address-family and IP filters. Removing the namespace drop-in is
therefore not by itself a request to open networking on a default, non-status
deployment.

# Verified local deployment

Activated on 2026-10-22 at **17:14:57 EDT**, after the isolated default/optional
drop-in tests and the broader source-service regression suite passed. Only
`kanata-blueturn.service` was restarted; main remained PID 1157 from Oct 19.
The pedal instance re-registered `iRig BlueTurn Keyboard` successfully.

Observed using the TypeScript query client:

```json
{"available":true,"layer":"base"}
```

Known-layer query:

```json
{"available":true,"layers":["base","pedal-meta"]}
```

Both succeeded **inside the private namespace**. A query of host loopback at
the same address was refused (exit 2), as intended. Effective manager properties
showed `PrivateNetwork=yes`, `RestrictAddressFamilies=AF_INET AF_UNIX`, deny-any
IP policy with localhost allowed, and both installed drop-ins.

The main and pedal keymap SHA-256 values remained respectively
`05c94c31910399bb815f776009478c23e47b45afac65f065a03b31d154ae4698` and
`0052c3a7a3267849ce2ea946d1a446a79b2d0331e85b3172d3cc3793b3ae53c9`.
**Pages/Alt/Win fixtures were not installed.** This status deployment verifies
queries and isolation, not physical chord timing or the future file controller.

On 2026-10-27 the staged three-layer pedal mapping was deployed as the live
keymap (session `opencode://ses_e8143bb40ffe5McYYbfXWEmruE`, direction
`opencode://ses_e9af7a661ffeaagXzuUaJeP4IM`): the pedal keymap SHA-256 became
`55728f977d0b9d973f07d1a267ff933a62e550c0468b730b098ddf1d487a3e05`, the
namespace-local queries above now answer `pages`/`alt-hl`/`win-hl` with
current layer `pages`, and the old left-hold `pedal-meta` Play/Pause overlay
is deliberately gone. The unit, drop-ins, device roster, and main were
untouched by that deployment; physical chord timing remained untested at
deployment time. The 2026-10-22 observations above describe the
pre-deployment keymap.

# Querying from the host

Run from the Compfuzor checkout, using the directly executable TypeScript client:

```sh
pid=$(systemctl show --value --property=MainPID kanata-blueturn.service)
sudo -n nsenter --target "$pid" --net -- \
  "$(node -p process.execPath)" "$PWD/kanata/tools/status.ts" \
  --address 127.0.0.1:16666
```

This enters only the daemon's network namespace for a short-lived client. It
does not join its mount/user namespaces, start another input daemon, or switch
its layer. Resolve the PID each invocation; a saved PID can become stale after
a restart. A service with PID zero or no enabled endpoint must report failure,
not guess its layer from config text.

The wire request is one newline-terminated JSON object:

```json
{"RequestCurrentLayerName":{}}
```

The response contains `{"CurrentLayerName":{"name":"pages"}}` (or the actual
layer name). This is the **current active layer**, including a held overlay.
It is not necessarily the default layer selected by `layer-switch`. Since the
2026-10-27 pedal keymap deployment (below) the live layers are
`pages`/`alt-hl`/`win-hl`; before that they were `base` and the held-left
`pedal-meta` overlay. Enabling status installs no keymap either way.

To list all layer names in the daemon's current parsed configuration, append
`--list` to the same namespace-local command (and `--json` for machine-readable
output). This sends `{"RequestLayerNames":{}}` and waits for
`{"LayerNames":{"names":["pages","alt-hl","win-hl"]}}` (the 2026-10-27
deployed keymap; the pre-deployment answer was `["base","pedal-meta"]`),
rather than inferring
names from a single active-layer announcement. Known layers are **definitions**,
not a list of enabled external overlays or an assembly inventory.

# Materialization, installation, and removal

Preserve the current keymap when refreshing the BlueTurn declaration:

```sh
ansible-playbook -i 'localhost,' -c local kanata-blueturn.srv.pb \
  -e @vars/kanata-blueturn-status.yaml
```

This is a **targeted materialization command**, not a side-effect-free general
dry run. Use separate `SRVS_DIR`/`ETCS_DIR` for isolated preflight rendering.
Inspect the rendered base unit, both drop-ins, and config hash. Install the base
unit and the two selected drop-ins, reload the manager, then deliberately
restart **only BlueTurn**, with all pedals released. `install-dropin.sh` installs
the declared drop-ins and reloads the manager; it does not restart the service.
Do not invoke the older broad `install.sh` just to enable status.

Important boundaries:

- After the namespace moves out of the base, it must be installed as well as
  the base unit. A unit-only installer does not install its drop-ins for you.
- Changing the render flag back to false does not unlink a previously installed
  `50-layer-status.conf`: old artifacts are not automatically pruned. Remove
  that exact installed link, reload, and restart to disable the endpoint.
- Disabling status does **not** mean disabling the namespace. Keep
  `10-private-network.conf` installed unless deliberately changing policy.
- Removing an installed link is sufficient for dormancy; the donor `.conf`
  can remain on disk for inspection and later installation.
- The stock drop-in installer falls back to installing all declared drop-ins
  when a supplied name filter matches none. Inspect names first; a typo is not
  a safe no-op. Prefer invoking it without a filter only when the complete
  declared selection is intended.

# Future file-based reporting

The operator commissioned a separate **`layer-report` Kanata source variant**
to explore atomic status-file updates on layer changes. It is independent of
the installed binary and this endpoint. Its [built prototype and review](/design/kanata-layer-report/index.md)
remain separate from live adoption. A writable `/run` path under a systemd
`RuntimeDirectory` is preferable to granting the daemon writes into `/home`.
Even a correctly written snapshot needs PID/lifetime/staleness semantics; a
file left after daemon death is not proof of a live mode. See the
[Kanata re-entry assessment](/design/kanata-devices/reentry0.gpt61s.md) for the
separate Surface Dial saved-mode limitation and overall adoption decisions.

Watched runtime **input** files are a separate
[modular layer-control effort](/design/kanata-layer-control/index.md): physical-
first default dispatch, optional ordered-list versus per-layer authorities,
retain-on-loss by default, and explicit alternate policies. The parent selected
an isolated engine-first implementation checkpoint; no file-input capability
is implied by this already-working TCP status endpoint.
