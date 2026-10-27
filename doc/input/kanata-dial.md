---
type: ImplementationGuide
title: Optional TCP-controlled Kanata dial precision
description: Separate media contribution, keyboard-to-dial signal, explicit installation/toggle audiences, and deployment gates.
resource: /doc/input/kanata-dial.md
status: draft
generated: { by: model:gpt-6.1-sol, at: 2026-10-07 }
modified: { by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-10-27 }
stale_after: 2026-11-07
sources:
  - resource: opencode://ses_e9af7a661ffeaagXzuUaJeP4IM
    title: Operator direction — re-entry audit, device-policy/adoption rulings, and the 2026-10-27 dial deployment commission (deploy the modernized stack, Phase A modernize before live action)
  - resource: opencode://ses_e8168d2dcffe73Y9cNgklC6ZPz
    title: Roster extension for the dial devices, system-runtime include fix, guide correction, and live system-side deployment (user enhancement left unapplied)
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

The raw dial virtual keyboard is captured separately by the scoped dial
instance; main must exclude it and the dial bridge's normalized output
device. **Resolved 2026-10-27 (frame v2, adopted):** main runs the CONFIG
receiver whose device policy is the registered devcfg roster stanza —
`10-device-roster.devcfg.kbd`, maintained through kanata-blueturn's
installer — and that ONE roster lists the pedal plus the dial's
`Surface Dial Virtual Keyboard/Mouse` (raw) and `kanata-surface-dial`
(normalized output). There is deliberately no dial-owned devcfg stanza: a
second stanza setting `linux-dev-names-exclude` collides in kanata's
duplicate-defcfg check and rolls back (see
[Device-policy roster](/doc/input/kanata.md#device-policy-roster-frame-v2)).
TCP control uses two private loopback endpoints, with a stable network
namespace anchor rather than a host-exposed listener. See the
[re-entry assessment](/design/kanata-devices/reentry0.gpt61s.md#re-entry-sequence)
for the history of the blocker.

# Interfaces and boundaries

- `install-user.mjs`: producer registration through the existing receiver-selection mechanism, no service start.
- `install-kanata.sh HOST_DEPLOYMENT_DIR`: explicit registration with main's `kanata` CONFIG. Registers the native include stanza (`kanata/includes`) before Shift key/action pairs (`kanata/basemap`); the complete precision layer stays donor-owned. The include targets the system-runtime forms copy, so `install-system.mjs` must run first — the receiver's include fence fails registration while that copy is missing. Each registration validates/reassembles independently; this is not an atomic group install and does not restart services. Run with receiver write permission (normally `sudo` for a system deployment); it does not elevate itself.
- `install-system.mjs`: explicit system runtime/unit copying and daemon reload, no automatic enable/start.
- `apply-user.mjs on|off`: ordered enhancement control with explicit receiver profiles and an application/readiness hook.
- `KANATA_DIAL_PRECISION_STEP`: defaults to `0.003`, configurable at render time.
- Main's `KANATA_DIAL_ENABLED`: defaults off; selects publisher/network policy, **not key mappings or device exclusions**. Main owns assembly, account, and service; this playbook owns the keyboard fragments; main's device exclusions ride the shared devcfg roster stanza above. The old `KANATA_DEV_NAMES_EXCLUDE` selection is not an interface to the current frozen frame. The current authored/live Kinesis distinction remains real.

Rendering alone packages inert material. **Deployed 2026-10-27** (system side): the sequence below was executed — extended roster, dial registration, installed system artifacts (units left static), anchor started, main restarted once with the publisher policy; evidence and rollback under `.test-agent/kanata-dial-deploy-20261027/`. The user-session enhancement (`apply-user.mjs on`) is **not yet applied**: no authored `--umbriel-profile` receiver profile or `--apply-command` readiness hook exists on this host, and the dial/relay stay stopped until one does (running the relay against unbound compositor slots would emit precision keys nothing consumes). Precision therefore activates only after that explicit ON, not merely on dial reconnect.

# Deploying against the adopted receiver

Main already runs the v2 receiver (`/etc/kanata/config.kbd` →
`/etc/opt/kanata-main/kanata.kbd`): seeded frame, registered Caps basemap,
and the devcfg roster. Full deployment, in order:

1. Render [`kanata-dial.etc.pb`](/kanata-dial.etc.pb) to real roots with the
   standard bypass set and `-e DIRMODE=0755` (material stays inert; no
   enable/start).
2. `sudo ~/.local/share/compfuzor/etc/kanata-dial-main/bin/install-system.mjs`:
   copies the five runtime assets (the dial forms file included) to
   `/etc/opt/kanata-dial-main` and the four unit files to the system manager,
   daemon-reload, **no enable/start**.
3. Refresh the roster donor and re-register it: render `kanata-blueturn.srv.pb`
   with `-e KANATA_CONFIG_PRESERVE=True` + standard bypasses + `DIRMODE=0755`
   (its own unit/config bytes stay authoritative), then
   `sudo /srv/kanata-blueturn/bin/install-kanata.sh /srv/kanata-main` — the
   extended roster (pedal + both dial devices) replaces the pedal-only list;
   the registration is validated before publication.
4. `sudo ~/.local/share/compfuzor/etc/kanata-dial-main/bin/install-kanata.sh
   /srv/kanata-main`: registers `kanata/includes` before `kanata/basemap`
   (two separate validated CONFIG transactions). The registered include
   targets the **system-runtime forms copy** (`/etc/opt/kanata-dial-main/
   20-dial-layer.kbd`), never the HOME-tree donor — main's daemon runs with
   `ProtectHome=true` and kanata silently skips invisible includes, which
   would leave the basemap's `dial-precision` reference undefined; the
   receiver's include fence fails registration while the copy is missing,
   so step 2 must precede this one. The published manifest then carries the
   extended roster + Caps + dial includes + dial Shift mappings; verify with
   `sudo /usr/local/bin/kanata --check --cfg /etc/kanata/config.kbd`.
5. Start the network anchor `kanata-dial-network.service` deliberately: main's
   enabled unit Requires/BindsTo/JoinsNamespaceOf it, and dial/relay/reset
   join the same namespace.
6. Render main with `-e KANATA_DIAL_ENABLED=true -e KANATA_CONFIG_PRESERVE=True`
   + standard bypasses + `DIRMODE=0755` (unit/network policy only), then
   `systemctl daemon-reload` and ONE deliberate
   `sudo systemctl restart kanata.service`.
7. Preserve before-state copies and verify: unit `ExecStart` gains
   `--port 127.0.0.1:5828`; journal shows a valid config and no dial-device
   registration by main; `kanata-blueturn.service` PID/keymap hash unchanged;
   anchor active; no dual capture.

The Caps contributor needs no re-registration; dial registration does not
install or touch Caps.

**Hardware reality (2026-10-27):** the Surface Dial hardware was disconnected
at deployment time; `surface-dial.service` keeps its virtual devices alive.
Deployment is still fully correct without the hardware: main's exclusions
apply regardless, the dial instance's `linux-continue-if-no-devs-found yes`
keeps it running, and the relay reconnects whenever it is started. Until the
documented ON runs the relay, legacy Shift+Volume fallback is the behavior;
physical dial feel remains a manual acceptance check either way.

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
