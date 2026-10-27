---
type: Assessment
title: Re-enter Kanata — live ownership, inert experiments, and BlueTurn layers
description: Read-only host inventory, a simulator-checked device-only pedal layer proposal, and activation boundaries before adopting CONFIG assembly.
resource: /design/kanata-devices/reentry0.gpt61s.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-10-22}
sources:
  - resource: opencode://ses_e9af7a661ffeaagXzuUaJeP4IM
    title: Operator requests Kanata re-entry, clarifies Page Up/Down-only pedal inputs, and commissions reusable TypeScript tests/status; host inspection, layering proposal, and activation audit
  - resource: opencode://ses_e9af75db6ffeGTiupmiWC7KRPK
    title: G investigates Surface Dial README, installed daemon, mode controls and status limitations, then implements reusable TypeScript tooling
  - resource: opencode://ses_e9af75db4ffeI41kpN5xg5t19B
    title: G audits CONFIG generation, bypass boundaries and inert-input admission before any live adoption
  - resource: /doc/input/kanata.md
    title: Current maintained CONFIG architecture and deliberate migration boundaries
  - resource: /design/kanata-devices/init0.glm53.md
    title: Why Linux device-conditioned rules are not independent device state
  - resource: /kinesis/kanata/tcp-control/README.md
    title: Alternative TCP-controlled keyboard/pedal stack, not the active services
  - resource: /design/blueturn/blueturn-linux-research.general.md
    title: Recorded hardware mode table and earlier connectivity investigation
  - resource: /doc/config/definitions.md
    title: Named definitions and remote input publication boundaries
  - resource: /kanata.srv.pb
    title: Frozen frame, automatic assembly and device policy limitation
  - resource: /vars/kanata-deck.yaml
    title: Existing staged-but-unactivated profile without deleting installer generation
  - resource: /library/filter_plugins/config_definitions.py
    title: Per-definition build bins currently unconditionally request render-time execution
  - resource: file:///home/rektide/src/surface-dial-layered/README.md
    title: Local daemon README operating modes and notification-based long-press menu
  - resource: file:///home/rektide/src/surface-dial-layered/src/controller/mod.rs
    title: Exact menu release/confirm sequence and notification lifetime
  - resource: file:///home/rektide/src/surface-dial-layered/src/config.rs
    title: Last-confirmed mode persistence rather than live IPC
  - resource: https://github.com/jtroo/kanata/blob/2f84d17/docs/config.adoc
    title: Local archive read for native chords, layer switching, base-layer conditions, and simulator format
  - resource: https://github.com/jtroo/kanata/blob/2f84d17/src/tcp_server.rs
    title: Current-layer queries report active layer, including a held overlay
  - resource: opencode://ses_e8143bb40ffe5McYYbfXWEmruE
    title: Deploys the proposed both-pedal chord mapping as the live blueturn keymap pending physical test (direction ses_e9af7a661ffeaagXzuUaJeP4IM)
---

# Decision boundary

The request mixes assessment, interaction design, and cleanup preparation. The
initial inspection changed **no live input configuration, service, Bluetooth
state, or CONFIG registration**. The operator subsequently approved disabling
the stale vendor udevmon unit and a private BlueTurn status endpoint, without a
keymap change; see the follow-through below. Two authorized G investigations cover Surface Dial and
the generation/assembly mechanisms. The BlueTurn candidate is a test fixture,
with no installer or service reference. During the Dial investigation, a G
mistook the old executable for a conventional CLI and launched a second daemon
with `--help`; the probe exited on its tool timeout and the original service
remained running. Do not repeat that probe: this binary does not parse arguments.

# What this host is actually running

Inspected 2026-10-22, beginning approximately 15:14 EDT. These are observations, not
the desired topology declared by newer playbooks:

| Owner | Runtime and boot state | Config |
|---|---|---|
| `kanata.service` | enabled, running as `_kanata`, PID 1157 since Oct 19 13:09:43 | `/etc/kanata/config.kbd` → `/etc/opt/kanata-main/kanata.kbd` |
| `kanata-blueturn.service` | enabled, running as `_kanata`, PID 1156 since the same boot | `/etc/kanata/blueturn.kbd` → `/etc/opt/kanata-blueturn/kanata.kbd` |
| `surface-dial.service` | enabled, running in the user's systemd manager | separate Dial daemon, not a Kanata precision bridge |

Both Kanata processes execute `/usr/local/bin/kanata`, version
`1.12.1-prerelease-1`. Reading `/proc/PID/exe` as root established that both
running executables match the current installed binary:

```text
sha256 9c9b9f1f1730689725b9872c41661856f5652e70409392e42042d742584e23b6
```

Startup logs explicitly say this build never allows `cmd`. Its help includes
`--port`, but neither running unit supplies it. Both have private networking.
At this initial observation there was no Kanata TCP mode/status endpoint to
query; the later approved endpoint is tracked separately below.

## Main

The actual config is the old inline layout, **not the new include manifest**:

- Caps tap → Escape; hold → left Ctrl, with 100/100 ms timeouts.
- `process-unmapped-keys yes`.
- Only `iRig BlueTurn Keyboard` is excluded.
- The comment claiming Kinesis moved to Kinata is stale: no Kinata unit is
  installed, Kinesis is not excluded, and main's open input descriptors and
  journal show it owns the Kinesis keyboard.
- Main also captures the Surface Dial's virtual keyboard/mouse, ydotool and
  other virtual keyboards. This is the existing broad-capture topology, not
  evidence that the optional precision integration is deployed.

Native `--check` succeeds on the current disk config. The main config's mtime
predates the current process; startup logs show successful parsing. With no
status endpoint we cannot independently serialize the process's in-memory
layout; do not confuse on-disk validation with such an inspection.

## BlueTurn

Its own config exactly includes `iRig BlueTurn Keyboard` and waits for reconnect
when no matching device is present. Hardware mode 2 supplies Page Up/Page Down.
Current mappings:

```text
left tap       Page Up
right          Page Down
left hold      momentary pedal-meta layer (180 ms)
right in that layer  Play/Pause
```

Native `--check` succeeds. At inspection PID 1156 held `/dev/input/event26` and
main did not; the journal identifies that event as the BlueTurn. Today's logs
show numerous removals and successful re-registrations, including around
15:06–15:10. The daemon survives them. This is a separate connectivity concern;
we have not diagnosed its cause, changed power policy, or re-paired the pedal.
The installed BlueTurn unit still has `Restart=no`.

## Installed residue versus active residue

Only the two canonical Kanata units are installed in system scope; no
`kinata`, `kanata-a-*`, or Kanata Dial bridge unit was found. User scope has
Surface Dial, not another Kanata. No keyd, kmonad or input-remapper process was
found by the targeted process-name scan (not an exhaustive audit of all input
software).

There **is** old generated material and one enabled predecessor:

- **`udevmon.service` remains enabled** through
  `/etc/systemd/system/multi-user.target.wants/udevmon.service` → the packaged
  `/usr/lib/systemd/system/udevmon.service`. It attempted to start at this boot,
  failed repeatedly because `/etc/interception/udevmon.yaml` is absent, and is
  now `failed` / `start-limit-hit` with no PID. `/etc/interception/udevmon.d` is
  empty. No `udevmon`, `intercept`, `caps2esc` or `uinput` pipeline process was
  found. This is **not** the already-retired custom
  `interception-tools-main.service`. Disable the named vendor unit deliberately
  before calling the old pipeline safely retired; absence of its config is not
  a durable deactivation mechanism.

- `/etc/opt/kanata-main/kanata-main.service` invokes `/usr/bin/kanata` and declares
  `Alias=kanata.service`. It is not linked into the manager. The active link
  instead targets `/etc/opt/kanata-main/kanata.service` and the source binary.
- Both `/srv/kanata-main/bin` and `/srv/kanata-blueturn/bin` still contain
  `install-apt.sh` and `status-apt.sh` from the retired packaged deployment.
- `/srv/kanata-main/bin` has no current CONFIG receiver helpers yet. Merely
  having the new receiver in the repository did not adopt it on this host.

Leaving these files on disk is inert **only while no service link, installer
composition, or operator invocation reaches them**. The old alias-bearing unit
and installer leaves merit explicit quarantine/removal planning, not a broad
directory deletion or blindly invoking an old `install.sh`.

# BlueTurn interaction proposal

Keep the hardware in mode 2. Do not power-cycle hardware modes to change desktop
behavior; change Kanata's default layer inside the pedal's existing instance.

| Default layer | Left | Right |
|---|---|---|
| `pages` (startup) | Page Up | Page Down |
| `alt-hl` | Alt+h | Alt+l |
| `win-hl` | Win+h | Win+l |

Preferred candidate: both pedals pressed within 100 ms, then released, cycle
`pages → alt-hl → win-hl → pages`. Hold the same chord for 700 ms to reset to
Pages without cycling again on release. Mode changes emit no application key.
Each single pedal retains ordinary press/release behavior after chord
recognition, so held modifier+letter mappings do not leave a latched modifier.

This is a tradeoff, not a free gesture:

- A held single pedal waits up to 100 ms to rule out the chord. Quick taps can
  resolve on release. The current 180 ms left tap-hold also delays its decision.
- Feet must actually press within the recognition window; a missed chord emits
  the ordinary two actions. Hardware simultaneous-key reporting is unverified.
- This candidate **replaces** left-hold Play/Pause. Keeping that gesture is a
  separate choice and needs its own combined simulation/hardware checks.
- Right/left double-tap switching instead adds ambiguity to repeated
  navigation. Single-pedal long-hold switching competes with holding navigation
  and tends to delay ordinary taps. Neither is obviously less disruptive.
- A select menu (hold one pedal, use the other to select) is another viable
  option if simultaneous pressing is physically uncomfortable.

The candidate uses `defchordsv2`, `concurrent-tap-hold yes`,
`chords-v2-min-idle 5`, a `switch` on `base-layer`, native `layer-switch`, and
`A-h`/`A-l` versus `M-h`/`M-l`. No TCP, external helper, desktop-specific command,
or `cmd` build is needed for **device-only switching**.

> **Deployed 2026-10-27** (session `opencode://ses_e8143bb40ffe5McYYbfXWEmruE`,
> direction `opencode://ses_e9af7a661ffeaagXzuUaJeP4IM`): this proposal is now
> the live `kanata-blueturn` keymap — both fixture `defcfg` stanzas merged,
> chord window and reset hold parameterized as `KANATA_BLUETURN_CHORD_TIMEOUT`
> (100) and `KANATA_BLUETURN_RESET_HOLD` (700) in `kanata-blueturn.srv.pb`,
> live hash `55728f97…a3e05`, endpoint answers `pages`/`alt-hl`/`win-hl`.
> Status: deployed pending the operator's physical chord test. The old
> left-hold media overlay is deliberately removed. The simulator cases remain
> the regression fence; rollback evidence lives under
> `.test-agent/kanata-pedal-layers-20261027/`.

## Verification, deliberately without activation

The input vocabulary is **only `pgup pgdn`**. Alt/Win combinations are generated
outputs, not additional physical inputs, and no third button is assumed.

Maintained fixture: `/kanata/fixtures/blueturn-layers.kbd`, with event cases in
`/kanata/fixtures/blueturn-layers.cases.json`. The installed native parser accepts
the candidate. The existing
upstream simulator at
`/usr/local/src/kanata-git/repo/target/debug/kanata_simulated_input` passes five
asserted event traces:

1. All three layers cycle; both chord press orders work; no chord keys leak.
2. Holding the chord resets from Alt, with no extra cycle on release.
3. Holding the chord resets from Win, with no extra cycle on release.
4. A long single pedal remains navigation, not a mode switch.
5. Presses outside the chord window remain independent page keys.

The fixture now includes the separate `blueturn-outputs.kbd` definitions and
optional `blueturn-gesture.kbd` controller. Running outputs alone passes four
additional cases: ordinary pages, external selection of Alt/Win, and both-pedal
input remaining ordinary navigation instead of a mode gesture. This proves
config-level optionality without duplicating output definitions; it does not
claim live file-controlled toggling is implemented. Relative includes are
fixture-local, not receiver-installable stanzas.

The operator rejected ad-hoc Python as the maintained test interface and asked
for reusable TypeScript tools. The initial scratch Python proof is superseded
by the `kanata/` tools and shared JSON fixture contract. This is pure simulation,
not proof of Bluetooth timing, repeat behavior under a real desktop, or
simultaneous reporting by the physical pedal. The fixture remains **inert test
data**, not authorization to install that gesture as the live mapping.

# Content present, but deliberately inert

The useful distinction is **materialization → enrollment → assembly → consumer
activation**, not a single generic "disable" switch.

| Need | Existing mechanism | Boundary |
|---|---|---|
| Donor files and installer on disk, not enrolled | Render the contributor; do not invoke `install-kanata.sh` | No receiver references, no service started by the contributor |
| Enrolled input excluded from subsequent assembly | `config-remote.mjs disable …` moves its slot to `.kbd.disabled` | Bytes remain; reinstalls preserve the disabled slot |
| Preserve aggregate during ordinary render | `KANATA_CONFIG_PRESERVE=True` → recipe `apply: false` | **Not a lock:** named assembly and input registration still rebuild |
| Generate all tools without executing any `run:` bins | `BINS_RUN_BYPASS=True` | Broader than CONFIG; artifacts still generated |
| Generate units without render-time start/restart | `SYSTEMD_THUNK_BYPASS=True` | Does not stop an already-running service |
| Generated service installer must not enable/start | `SYSTEMD_ENABLE: false`, `SYSTEMD_START: false` | Installer invocation can still link a unit |
| Omit link-plan generation entirely | `LINKS_BYPASS=True` | Also omits plan/applier; not a deferred ready-to-install plan |

There is no currently consulted Ansible `CONFIG_BYPASS`. `gen_config` compiles
the declared definitions, and the definition compiler contributes
`config/build-ID.sh` with `run: True`. A narrowly named
`CONFIG_ASSEMBLE_BYPASS` could fence only automatic assembly while retaining
material and tools; this is a **possible extension**, not implemented here.
It would not by itself deactivate an existing config, stop explicit operations,
or unlink old contributions. Do not overload one flag with all those meanings.

For initially inert experiments, donor-only is already safe. Do not recommend
"register, then disable" against the live receiver: the first operation
publishes enabled content before the second removes it. Initial disabled
enrollment is a separate API question, not established by disabled-state
retention tests. The audit confirms remote `put` has no disabled-first flag;
the consumer-context `put --disabled` interface is not admitted in this
receiver's canonical context. A small remote `put --disabled` extension would
close that gap while preserving normal rebuild/validation. Until then use
donor-only staging, rather than transiently enabled live registration.
A disabled includes stanza also must not leave an already
published unmanaged include pointing to the same donor. Block-in-file preserves
unmanaged authored content; a clean list of registered slots is not an audit of
every live byte.

The deck profile is useful precedent for separating staging from activation,
but do not blindly apply it to this desktop. It has deck-specific PATH and
permissions. `LINKS_BYPASS` is not needed merely to leave its link installer
uninvoked. Named recipes, link plans, and services need independent status.

# Surface Dial: actual controls and status

Read the local [README](file:///home/rektide/src/surface-dial-layered/README.md)
and controller code, rather than inferring controls from Kanata. The running
user service executes `~/.cargo/bin/surface-dial-daemon`; the matching local
source has the old 2021 controller and **no CLI argument parser**. The newer
`~/src/surface-dial-linux` adds notification-timeout parsing but no mode-query
API; merely having that checkout does not mean its binary is installed.

## Operating it

1. Hold the button approximately **750 ms** to enter the meta-menu. It should
   buzz and show a persistent FreeDesktop notification naming the mode.
2. Release the held button; that first release is deliberately swallowed.
3. Rotate to select another mode. The notification updates its name/icon.
4. Click once to confirm; its release saves the selected index, closes the
   notification, and buzzes. This is **not two additional clicks** after
   releasing the initial hold (`src/controller/mod.rs:188–201`).

Modes in index order:

| Index | Mode | Rotate | Click |
|---|---|---|---|
| 0 | Scroll | Mouse wheel | — |
| 1 | Fake Multitouch (experimental) | Smooth scroll | Reset touch |
| 2 | Zoom | Zoom in/out | — |
| 3 | Volume | Volume | Mute |
| 4 | Media | Previous/next track | Play/Pause |
| 5 | Media + Volume | Volume (synthetic Shift+Volume) | Play/Pause; double-click next track |
| 6 | Paddle (experimental) | Left/right arrows | Space |

There is no always-on mode notification and no normal per-action notification.
The menu notification is the intended visual mode feedback. Notification
delivery, suppression, and the user's experience still need a physical menu
test; inspecting the source does not prove the desktop displayed it.

## Status without pretending persistence is IPC

```sh
cat ~/.config/surface-dial-daemon/config.txt
systemctl --user status surface-dial.service
journalctl --user -u surface-dial.service -f
```

At investigation the saved file contained **`5` (Media + Volume)**. This is the
**last-confirmed mode**, read at startup and written on confirmation. It does
not report whether the running daemon is currently in its meta-menu or which
unconfirmed selection is showing. Editing it does not switch the running
daemon. The hardware was disconnected at the agent's observation; a resident
daemon and its surviving virtual devices are not proof of physical connection.

A `status-dial` helper can immediately report that saved mode honestly, labeled
`last-confirmed`, alongside service health. A true current-mode query needs a
small daemon API or a runtime state snapshot owned and updated by the controller
at startup, menu entry/selection/confirmation, and disconnect. Prefer explicit
fields such as `activeMode`, `menuSelection`, and `connected` rather than
calling the saved index "live". No such daemon change was commissioned or
installed in this assessment.

**Never run `surface-dial-daemon --help` or `--status` on this installed binary:**
it starts another daemon instead of answering. Use the service manager and
saved file until a real query interface exists.

# Re-entry sequence

1. Preserve the exact old live configs, unit files and link targets before any
   adoption; retain a deliberately usable restoration path.
2. Inventory old generated installer compositions and active links separately
   from source experiments. Remove/quarantine only named conflicting activation
   routes; do not prune every undeclared file.
3. Stage a complete main receiver plus Caps under separate roots and validate.
   **Resolve the main device policy first:** the frozen new frame has no
   BlueTurn exclusion, so simply adopting it would let main and the existing
   pedal instance contend for the device. A second `defcfg` cannot be supplied
   as an ordinary include. This installed binary has **no CLI device-filter
   option**. Design a composable device-policy owner or explicitly revisit the
   frozen-frame contract; do not silently edit that frame or remove the pedal
   owner to hide the conflict.
   The leading design option is a **deliberate v2 structural frame** with an
   insertion slot inside its one `defcfg`, using the existing block processor.
   Per-key conflicts would remain parser-fenced. This preserves a parameter-free
   frame, but needs explicit migration of old seeds and an owner for merged
   exclusion lists; it is not implemented or accepted here. Baking BlueTurn
   names into the shared frame is smaller but couples it to one device roster.
4. Stage the chosen BlueTurn layers inside the canonical pedal instance, not
   the old alternative TCP stack. Validate the complete candidate before handoff.
5. Add truthful mode visibility independently. Device-only layer switching does
   not require exposing a network control endpoint; status via Kanata TCP would
   require explicit unit/sandbox and local-control policy changes. Its
   `RequestCurrentLayerName` reports the currently active layer, not a separately
   persisted default-mode variable, so future held overlays need care.
6. Only then perform an agreed live handoff, release all keys, and test each
   device, layer, reset gesture, reconnect, and reboot behavior.

# Approved follow-through

- The operator selected a **private** BlueTurn status endpoint, and asked that
  namespace policy be an easily replaceable systemd drop-in. The
  [private status guide](/doc/input/kanata-status.md) records the separate
  namespace and optional endpoint, query command, and explicit removal policy.
  Activation completed at 17:14:57 EDT: only BlueTurn restarted (PID 971889 at
  verification), main remained PID 1157, and both keymap hashes stayed unchanged.
  Namespace-local status returned `base`; known layers were `base` and
  `pedal-meta`. Host-loopback query was refused. The three-layer fixture remains
  staged, with no live enrollment.
- `sudo -n systemctl disable udevmon.service` removed only the packaged unit's
  boot link. Its packages and files remain; its previous failure record was not
  cleared. Selected before-state configs/unit/link files were copied under
  `.test-agent/kanata-status-20261022/before/` before any activation changes.
- The first full drop-in render exposed a framework bug: its generated
  installer retained the task-local `_dropin_rows` template and failed later
  during `gen_status`. A G was commissioned to eagerly materialize that value
  with the existing task-level `template_value` lookup and add a regression.
  The failure occurred before filesystem materialization; it did not replace
  the running config or unit. The fix also removed literal backslash-n row
  joining in the generated multi-drop-in installer. Default/optional full-render
  regressions passed, and the broader source-service suite passed after its
  initial two-minute harness timeout was removed.
- A second G was explicitly commissioned to develop an isolated **layer-report**
  Kanata source variant for atomic status-file snapshots. It is not the Surface
  Dial daemon and must not replace `/usr/local/bin/kanata` as an incidental side
  effect. The [source implementation](/design/kanata-layer-report/implementation0.glm53m.md)
  is built and tested in `~/src/kanata-layer-report`, not installed. The
  [parent review notes](/design/kanata-layer-report/index.md) distinguish this
  checkpoint from a promotion-ready implementation.
- The operator favors the **both-pedal chord**, wants the gesture controller
  independently optional, and asks for external file-based layer control:
  an ordered list file **or** per-layer on/off files, mutually exclusive and
  both able to be off. Reporting stays independent. A source-backed design
  checkpoint is commissioned to establish real ordered-overlay semantics,
  physical held-layer precedence, held-key ownership and validation before
  changing the engine. Known-layer listing uses the existing TCP protocol;
  neither control mode is implemented merely by assembling a different config.
  The later [Astra High design corpus](/design/kanata-layer-control/index.md)
  separates dispatch, file lifecycle and gesture eligibility. Its
  [parent scope review](/design/kanata-layer-control/review0.gpt61s.md) commissions
  Sol XHigh for an atomic coordinate-free external-overlay engine checkpoint
  before filesystem wiring. The human selected physical-first default and
  retain-on-loss, with future alternate launch policies desired. Runtime gesture
  gating and source recreation remain separate retained designs, not capabilities
  promised by the staged fixture or current binary.

# Cross-references

- [Maintained Kanata guide](/doc/input/kanata.md): the intended receiver and
  donor architecture, explicit registration, no automatic reload, and migration
  fences. This assessment distinguishes that architecture from today's host.
- [Linux device-state inquiry](/design/kanata-devices/init0.glm53.md): explains
  why merging pedal and keyboard into one Linux instance is not a harmless way
  to share layers; device selection and independent state are different needs.
- [TCP alternatives](/kinesis/kanata/tcp-control/README.md): useful protocol
  precedent, but unnecessary for self-contained pedal mode switching and not
  authorization to install a competing pedal owner.
- [BlueTurn research](/design/blueturn/blueturn-linux-research.general.md):
  hardware-mode and connectivity background. Some comments in the live config
  abbreviate its power-on sequence incorrectly; consult the actual manual
  before changing hardware modes, especially its distinct bootloader gesture.
