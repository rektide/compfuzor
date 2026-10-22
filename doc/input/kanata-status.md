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
  - resource: /skill/systemd.md
    title: Existing SYSTEMD_DROPINS declarations and authored-only drop-in sections
  - resource: /tasks/compfuzor/vars_systemd_unit.tasks
    title: Drop-in materialization and separate install-dropin.sh generation
  - resource: /files/systemd/install-dropin.sh
    title: Drop-in linking and manager reload, without automatic service restart
  - resource: /design/kanata-devices/reentry0.gpt61s.md
    title: Initial live inventory and independent configuration/activation boundaries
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

The response contains `{"CurrentLayerName":{"name":"base"}}` (or the actual
layer name). This is the **current active layer**, including a held overlay.
It is not necessarily the default layer selected by `layer-switch`. For the
unchanged live pedal, `base` is ordinary pages and `pedal-meta` is the held-left
overlay. The three-layer fixture is not installed by enabling status.

# Materialization, installation, and removal

Preserve the current keymap when refreshing the BlueTurn declaration:

```sh
ansible-playbook -i 'localhost,' -c local kanata-blueturn.srv.pb \
  -e KANATA_CONFIG_PRESERVE=True -e KANATA_BLUETURN_STATUS_ENABLED=True \
  -e BINS_RUN_BYPASS=True -e SYSTEMD_THUNK_BYPASS=True \
  -e PKGS_BYPASS=True -e APT_BYPASS=True -e GLOBAL_BINS_BYPASS=True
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
the installed binary and this endpoint. A writable `/run` path under a systemd
`RuntimeDirectory` is preferable to granting the daemon writes into `/home`.
Even a correctly written snapshot needs PID/lifetime/staleness semantics; a
file left after daemon death is not proof of a live mode. See the
[Kanata re-entry assessment](/design/kanata-devices/reentry0.gpt61s.md) for the
separate Surface Dial saved-mode limitation and overall adoption decisions.
