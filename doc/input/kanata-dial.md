---
type: ImplementationGuide
title: Optional TCP-controlled Kanata dial precision
description: Separate media contribution, keyboard-to-dial signal, explicit installation/toggle audiences, and deployment gates.
resource: /doc/input/kanata-dial.md
status: draft
generated: { by: model:gpt-6.1-sol, at: 2026-10-07 }
modified: { by: 'model:openai/gpt-6.1-sol#high', at: 2026-10-22 }
stale_after: 2026-11-07
sources:
  - resource: opencode://ses_e9af7a661ffeaagXzuUaJeP4IM
    title: Re-entry audit corrects stale contributor names and flags the missing main device-policy exclusion after the frozen-frame revision
  - resource: /design/kanata-devices/reentry0.gpt61s.md
    title: Live topology, device-policy adoption blocker, Surface Dial controls and separate status facilities
  - resource: opencode://ses_ea4fa0969ffeKV9pvmlpfIuuns
    title: Move keyboard mappings into explicit CONFIG contributions while retaining independent dial service activation
  - resource: /kanata-dial.etc.pb
    title: Producer and private service artifact declarations
  - resource: /kanata.srv.pb
    title: Optional keyboard publisher
  - resource: /design/kanata-dial/review0.gpt61s.md
    title: Parent offline integration review
---

# What it does

[`kanata-dial.etc.pb`](/kanata-dial.etc.pb) packages a separately selectable producer group, `kanata-dial`, and private system service artifacts. It leaves Surface Dial and base media actions unchanged.

```text
keyboard Shift → main's transparent dial-precision layer
              → private TCP relay
              → dial's precision-hold virtual key
              → F23/F24 → optional 0.003 volume actions

relay OFF → dial base → legacy Shift+Volume → existing 0.01 media actions
```

The proposed raw dial virtual keyboard is captured separately. Main must
exclude it and the normalized output, **but the current frozen main frame has
no exclusions and the integration flag no longer adds them**. Device-policy
ownership must be resolved before activating the scoped dial capture; otherwise
main can compete for the same device. TCP control uses two private loopback
endpoints, with a stable network namespace anchor rather than a host-exposed
listener. See the [re-entry assessment](/design/kanata-devices/reentry0.gpt61s.md#re-entry-sequence).

# Interfaces and boundaries

- `install-user.mjs`: producer registration through the existing receiver-selection mechanism, no service start.
- `install-kanata.sh HOST_DEPLOYMENT_DIR`: explicit registration with main's `kanata` CONFIG. Registers the native include stanza (`kanata/includes`) before Shift key/action pairs (`kanata/basemap`); the complete precision layer stays donor-owned. Each registration validates/reassembles independently; this is not an atomic group install and does not restart services. Run with receiver write permission (normally `sudo` for a system deployment); it does not elevate itself.
- `install-system.mjs`: explicit system runtime/unit copying and daemon reload, no automatic enable/start.
- `apply-user.mjs on|off`: ordered enhancement control with explicit receiver profiles and an application/readiness hook.
- `KANATA_DIAL_PRECISION_STEP`: defaults to `0.003`, configurable at render time.
- Main's `KANATA_DIAL_ENABLED`: defaults off; selects publisher/network policy, **not key mappings or device exclusions**. Main owns assembly, account, and service; this playbook owns the keyboard fragments. The old `KANATA_DEV_NAMES_EXCLUDE` selection is not an interface to the current frozen frame. The current authored/live Kinesis distinction remains real.

The implementation is **not deployed**. Rendering packages inert material. Do not substitute a normal main render for a reviewed live handoff or blindly preserve a stale config while expecting the new publisher to be active.

# After deployment approval

First resolve the device-policy blocker above. Then install the separate system
artifacts, register keyboard fragments with
`bin/install-kanata.sh /srv/kanata-main`, and deliberately install/restart the
main publisher with a verified non-overlapping device policy. Preserve/register
the Caps contributor too if desired; dial registration does not install Caps.
Then use the generated user apply entry with the intended receivers:

```sh
material="${XDG_DATA_HOME:-$HOME/.local/share}/compfuzor/etc/kanata-dial-main"
"$material/bin/apply-user.mjs" on \
  --umbriel-profile /absolute/path/to/keybinding-umbriel.json \
  --apply-command /absolute/path/to/application-readiness-hook
```

The hook receives on/off and the selected target/profile/context arguments. On ON, it must explicitly apply compositor configuration and confirm the plain and Shift F23/F24 directions are active. Group enablement alone preserves user-disabled slots and edited native placements; command success alone is not a binding-readiness proof. No default automatic reload or invented inventory API is supplied.

For OFF, use the same entry with `off`. It disables/stops the relay, requires observed dial fallback through a namespace-local reset, then disables memberships and invokes the hook. Dial and anchor remain available for legacy volume. If reset fails, it stops dial as fail-safe and retains F bindings; repair before retrying. Do not directly disable membership while a relay can still emit precision keys.

This requires separately approved noninteractive authority for the selected systemctl operations. Membership, service state, and compositor application are not one transaction. Only one toggle/controller may own the precision key. Persistent boot enablement is not inferred from membership.

# Verification

Offline tests passed for mock TCP lifecycle/reset, native Node execution, toggle ordering/failure handling, producer compilation, isolated rendering/copying, parser checks, static unit verification, and preservation of main's default behavior. No live input or service activation was used to claim hardware behavior.

See [implementation evidence](/design/kanata-dial/implementation2.gpt61sm.md), [parent review](/design/kanata-dial/review0.gpt61s.md), [relay code](/files/kanata-dial/relay.ts), and [toggle code](/files/kanata-dial/toggle.ts). Device-ID/history improvement is [parked separately](/design/kanata-devices/index.md).

The [main Kanata guide](/doc/input/kanata.md#composable-native-keymaps) describes
the maintained CONFIG receiver, independent Caps selection, and existing-config
migration boundary.
