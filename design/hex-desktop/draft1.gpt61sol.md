---
type: ImplementationNote
title: Hex keybinding sets and assembled settings facets
description: Verified Umbriel toggle and dormant hold declarations, canonical CONFIGS assembly with CLI application, updater disarming, and the Linux subtitle-export limitation.
resource: /design/hex-desktop/draft1.gpt61sol.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-10}
sources:
  - resource: opencode://ses_e386ec4b7ffeAgkfd00hpbuCn6
    title: Implement, probe and deploy Hex keybindings, settings facets and service updater disarming
  - resource: /hex.src.pb
    title: Producer declarations, settings assembly and apply lane
  - resource: /tasks/compfuzor/gen_keybindings.tasks
    title: Named-resource artifact synthesis
  - resource: /library/filter_plugins/keybindings_compile.py
    title: Producer manifest, advertised selection and scoped installer generation
  - resource: /media-keys.etc.pb
    title: Declarative action and binding precedent
  - resource: /vicinae.src.pb
    title: Durable producer identity and per-target override precedent
  - resource: /umbriel.etc.pb
    title: Root include-chain adoption and membership-driven consumer host
  - resource: /opencode.src.pb
    title: Per-topic CONFIGS json-deep-merge precedent
  - resource: /doc/config/consumer-toolkit.md
    title: Canonical assembly and receiver context distinction
  - resource: /library/filter_plugins/config_context_compile.py
    title: Canonical context and separate install-owner behavior
  - resource: file:///usr/local/src/hex-git/repo/docs/features/dictation.md
    title: Desktop start/stop/toggle actions and typed-text restrictions
  - resource: file:///usr/local/src/hex-git/repo/src/dictation/modes.rs
    title: Application and website matching, global replacements and selected profiles
  - resource: file:///usr/local/src/hex-git/repo/src/control/settings.rs
    title: JSON parsing, Global name normalization and platform refusal
  - resource: file:///usr/local/src/hex-git/repo/src/labs.rs
    title: SubtitleExport and MovableMeetingCapsules are macOS-only
  - resource: file:///usr/local/src/hex-git/repo/src/updater.rs
    title: HEX_DISABLE_UPDATES=1 disables the updater with Unavailable status
  - resource: file:///usr/local/src/hex-git/repo/src/app_settings/capture.rs
    title: Null media_days and bundle_days mean retain forever
  - resource: file:///usr/local/src/umbriel-git/repo/src/config/fields_keybinds.cpp
    title: Binding options expose repeat, not a release action
  - resource: file:///usr/local/src/umbriel-git/repo/src/input/keyboard.cpp
    title: Release events stop repeat and maintain consumed-key bookkeeping
---

# Hex keybindings and settings facets

This extends the [desktop/login slice](draft0.gpt61sol.md), without changing
its ownership rules. The implementation is in [hex.src.pb](/hex.src.pb).
No unrelated playbooks or upstream code were edited.

## Two separate binding sets

The durable producer id is **hex**, independent of deployment name `hex-git`.
Only the Umbriel receiver is selected. Five argv actions ship under
`/etc/opt/hex-git/action/`: dictation start, stop, toggle, paste-last, and
annotate toggle. CLI help confirmed these exact commands.

- **Hold set:** `hex-dictation-hold-press` starts and
  `hex-dictation-hold-release` stops. Both ship with `keys: []`. Umbriel's
  keybind option registry has no release-action surface; its keyboard release
  branch cancels repeat and maintains consumed-key state, not configurable
  command dispatch. A live press-only start would lock recording on with no
  matching release, so this set is deliberately **not active**. Titles preserve
  that limitation in the installed YAML, where playbook comments do not survive.
- **Toggle set:** `hex-dictation-toggle` binds **Ctrl+Alt+D**, with
  `umbriel.options.repeat: false`. This is independent of Hex's internal
  **Alt+Space** hold shortcut, which is unchanged. Disabling repeat prevents a
  held toggle key from repeatedly starting/stopping recording.
- Paste-last and Annotate actions/binding identities ship **unbound** at the
  compositor: Hex already owns internal **Ctrl+Alt+V** and **F9** respectively.
  There is no competing desktop registration for either key. `capture.hotkey`
  explicitly remains `f9`.
- No typed-text binding: its lab is off, and its Ctrl+A/Ctrl+C whole-field
  operation is explicitly unsuitable for terminals. Enabling that feature was
  not commissioned.

The common producer compiler stages ten YAML resources, a manifest and an
advertised offer installer. The existing Umbriel consumer was already adopted
and advertised. Running the producer leaf was sufficient:

```sh
bash /usr/local/src/hex-git/bin/install-keybindings.sh
node ~/.local/share/compfuzor/etc/umbriel/bin/assemble.mjs --check
```

It reported `receiver umbriel: active`, registered a durable enabled `hex`
membership group with ten resources, created five native fragments under
`~/.config/umbriel/keybindings/`, and inserted their includes in the managed
area of `config.toml`. The toggle fragment contains:

```toml
[keybinds]
"Ctrl+Alt+D" = { action = "spawn:'hex' 'dictation' 'toggle'", "repeat" = false }
```

The other four fragments have no chords. Repeat installation was clean. A new
machine must first adopt the intended consumer with
`~/.local/share/compfuzor/etc/umbriel/bin/install.mjs`, then run this producer
leaf. Do **not** use Hex's broader `install-user.sh` merely for keybindings: it
also cargo-installs a PATH-shadowing binary. No compositor reload or physical
key injection was performed; native assembly validation and installed wiring
are verified, not a physical dictation journey.

## CONFIGS fits the donor, not the live receiver

The shared CONFIGS assembler fits when its output is the deployment-owned
**desired settings map**, not a replacement for Hex's whole settings file.
`settings-facets/*.json` assembles in lexical order through `json-deep-merge`
to `/etc/opt/hex-git/settings.json`. There are no live CONFIG_CONTEXTS receivers;
`CONFIG_INSTALL_OWNER: hex` keeps application under the authored apply lane.
The app's live `~/.local/share/hex/settings.json` is never copied, linked or
directly merged by this playbook.

Installed topic files are `10-capture.json`, `20-meetings.json`,
`30-dictation.json`, `40-output.json`, and `50-term.json`. Each maps dotted CLI
keys to typed values; complete modes are objects/arrays, not strings. A later
local `*.json` can override the declared topics; redeploy only replaces declared
files and does not prune operator additions. Arrays such as `modes` are owned
whole, so an override must carry the complete desired array.

One operator path assembles and applies supported values, then converges the
existing vocabulary lane:

```sh
bash /usr/local/src/hex-git/bin/apply.sh
```

The settings leaf explicitly selects CONFIGS' `canonical` context, validates
registered/writable/available keys before writes, skips already-equal values,
sends strings unquoted and JSON objects/arrays serialized as single argv values,
and translates optional null to `none`. Final CLI readback checks every
non-deferred value. Unexpected refusal or mismatch fails the lane rather than
being silently ignored. This is sequential convergence, not an all-settings
transaction or an automatic rollback promise.

Capture media and bundles explicitly retain forever (`null`/`null`). The
installed `settings-facets/90-capture-retention-30d.json.example` contains
`capture.media_days: 30`; copy/rename it without `.example` and run `apply.sh`
to expire media after 30 days while retaining bundles. The example is excluded
from the active glob. `xdg-user-dir DOCUMENTS` returned
`/home/rektide/Documents`; captures use `/home/rektide/Documents/hex`, meeting
Markdown uses its `/meetings` child.

### Modes probe and selection

The first safe object probe changed only Global's name, but Hex normalizes that
name back to `Global`, returning `changed: false`. A second probe appended a
temporary replacement to the captured original object. `settings set ... --json`
returned `changed: true`, and `settings get ... --json` matched the probe object.
The original was immediately restored, returning `changed: true`, and readback
matched the captured original exactly. A shell EXIT trap covered failure paths.
No probe data remains. No stop/direct-file-merge fallback was necessary.

Global Output now replaces **cooper netties → kubernetes**. The `term` example
selects kitty, alacritty, foot, wezterm, gnome-terminal or konsole, with the same
replacement example and no remote rewrite enabled. Linux matching takes a
case-insensitive application substring; the first matching application mode wins,
but a matching website mode has priority. Global replacements always run first;
the selected mode then supplies its corrections, rewriting and transformations.
Modes are not all deep-merged or all run. No real speech recognition or focused
terminal insertion was tested.

### Honest Linux feature boundary

Both 3.3.0 and the deployed 3.4.0 reject `labs.subtitle_export=true` as
`unsupported`: the feature is macOS-only in `Feature::on_this_os`, even though
the settings registry says `available: true`. Its requested true remains in the
assembled map, but `HEX_SETTINGS_DEFERRED_KEYS` explicitly excludes this one key
from Linux application and emits **DEFERRED** on every apply. Its actual live
value remains false. Thus **17 of 18** desired settings converge; subtitle export
is shipped intent, **not enabled functionality**. Remove the deferral only after
upstream Linux support exists; do not work around a feature gate by racing the
live settings writer.

`labs.movable_meeting_capsules=false` is also macOS-only and rejects even a no-op
write. Its existing value is already false; the equality skip keeps its explicit
declaration and verifies it without issuing an unsupported command.

Retention scope matters: `labs.keep_recordings=true` retains dictation audio
**within History's own retention**, currently `week`; it does not make History
infinite. Likewise `labs.expire_meeting_audio=false` disables separate audio
expiry but does not override whole-meeting retention. The uncommissioned
`meetings.retention` remains null (Hex describes that as new meetings lasting
24 hours). If the operator intends **all** meetings/history forever, choose
`meetings.retention=forever` and `history_retention=forever` deliberately; this
slice did not infer those additional changes.

## Service and receiver verification

The sole service-definition change is
`Environment=HEX_DISABLE_UPDATES=1`. Upstream's updater maps this to a Disabled
state with the external status **unavailable**, not a string named disabled.

- `ansible-playbook hex.src.pb --syntax-check`: passed.
- `ansible-playbook -i 'localhost,' -c local hex.src.pb`: final deploy
  `ok=124 changed=2 unreachable=0 failed=0 skipped=176 rescued=0 ignored=0`.
  The initial run hit the harness's 120-second command timeout; a full rerun
  with a sufficient command budget completed. No source rollback was attempted.
- Normal deployment tracked upstream **dev** and rebuilt the binary, advancing
  from initial running **3.3.0** to **3.4.0**, checkout Git `d10c1938`
  (`fix(settings): publish saved settings at launch (#1649) (#1659)`). This
  version movement came from the existing unpinned deployment lane, not Hex's
  auto-updater. Restarting activated the rebuilt binary.
- Ran `systemctl --user daemon-reload`, then exactly one explicit
  `systemctl --user restart hex.service`; no quit/start probing loops.
  `systemctl --user show ...` reports `ActiveState=active`, MainPID **1123758**,
  `Environment=HEX_DISABLE_UPDATES=1`. `hex status --json` reports listener
  running, model installed, permissions ready, capture/meeting idle, and
  `update: unavailable`.
- `bash /usr/local/src/hex-git/bin/apply.sh`: successful settings+vocabulary
  convergence; a repeat after restart reports all 17 supported values already
  matching, and vocabulary already contains rektide with both sounds-like forms.
  The subtitle-export deferral remains visible.
- Read-only scratch `.test-agent/hex-extension/verify.py` passed: assembled
  output equals the five active topic files, example is installed/excluded,
  all 17 supported live values equal intent, subtitle-export divergence is
  explicit, mode shapes/replacements match, all five Umbriel fragments and
  enabled membership exist, unit env is loaded, listener/model healthy.
- `assemble.mjs --check` for the existing Umbriel consumer passed; repeating
  the producer installer made no changes. `bash -n` of the generated settings
  leaf passed. `~/.cargo/bin/hex` remains absent.

The remaining operator choices are release-binding support upstream, actual
Linux subtitle export upstream, optional wider retention, and physical shortcut
and transcription validation. Normal apply and keybinding installation are
already performed on this receiver.
