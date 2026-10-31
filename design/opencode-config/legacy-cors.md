---
type: Evidence
title: Retired application-config CORS generator
description: Preserve the relevant behavior of the removed OpenCode CORS helper and explain its retirement.
resource: /design/opencode-config/legacy-cors.md
status: historical
generated: {by: 'model:openai/gpt-6-astra', at: 2026-10-31}
sources:
  - resource: opencode://ses_e6f388578ffemMmH20EsZweC2I
    title: Read the old config-cors.sh, verify the foreground launch boundary, and retire its declaration and source
  - resource: file:///home/rektide/src/opencode-working/packages/cli/src/server-process.ts
    title: ServiceConfig is read only in service mode; foreground CORS comes from launch options
  - resource: /opencode.src.pb
    title: Current configuration producer and explicit retirement
---

# Retired application-config CORS generator

The removed `files/opencode/config-cors.sh` derived origins from `hostname -s`
and `hostname -A`, deduplicated them, and wrote an object with a `cors` array to
the deployment's `etc/etc_d/cors.json`. It then called
`bin/config-assemble.sh opencode`; `--restart` additionally restarted the unit.

Its assumption was that foreground `opencode serve` consumed this application
config property. The inspected `server-process.ts` instead reads ServiceConfig
only when `options.mode === "service"`, using `{}` in foreground mode, and
passes `options.cors ?? config.cors` to the server. That `config` is not the
application configuration. The native application schema also has no `cors` key.

The new producer retires the helper and excludes `etc_d/` from assembly. Existing
installed helpers and host origin lists remain explicit cleanup inventory; they
are not automatically removed. A future foreground-launch CORS change should
use the supported launch interface and verify the running server separately.

See the [cleanup map](/design/opencode-config/cleanup0.gpt61sol.md#cors-and-mdns-are-launch-plane-issues-not-retained-server-facets)
for the inspected deployment and the separate lifecycle decision.
