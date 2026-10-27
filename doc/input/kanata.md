---
type: DeploymentGuide
title: Source-built Kanata and its input services
description: Independent service and native keymap contributors, CONFIG assembly, persistent identity and uinput access, and explicit deployment boundaries.
resource: /doc/input/kanata.md
status: stable
generated: { by: model:gpt-6.1-sol, at: 2026-10-07 }
modified: { by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-10-27}
stale_after: 2026-11-07
sources:
  - resource: opencode://ses_e844b05e1ffeG3WXvgqXvD1Bzd
    title: Frame v2 implementation and staged-then-live main adoption — defcfg slot, devcfg roster namespace, blueturn roster contributor, both operator rulings recorded
  - resource: opencode://ses_e9af7a661ffeaagXzuUaJeP4IM
    title: Operator direction — re-entry inspection, device-policy and adoption-extent rulings 2026-10-27 (registered devcfg roster, stage-and-execute)
  - resource: opencode://ses_e8168d2dcffe73Y9cNgklC6ZPz
    title: Dial deployment modernization — roster extension to the dial devices, system-runtime include target, guide updates
  - resource: /design/kanata-devices/reentry0.gpt61s.md
    title: October 22 live inventory, inert-content boundaries, BlueTurn layer tests and separate Dial status
  - resource: opencode://ses_ea4fa0969ffeKV9pvmlpfIuuns
    title: Separate service and keymaps, integrate g verification, and stage the strict-symlink deck handoff without activation
  - resource: opencode://ses_ea4d9504effeU0P0FEgX7pk2uz
    title: g verification with real generated installers, native parser, isolated service/dial renders, and publication/preservation regression tests
  - resource: opencode://ses_ea0792116ffeaBnIFpxVm15CSC
    title: g read-only assessment of native include semantics, later superseded by the operator's include-manifest decision
  - resource: opencode://ses_ea012aa39ffeKv5L8Cl5yuVJii
    title: g implementation of the block-in-file include manifest, upstream comment-prefix fix, and deck migration
  - resource: opencode://ses_e9f527b62ffei5dtZHXC2DMSoq
    title: g freeze of the receiver frame to a static constant, dropping excludes and migration machinery
  - resource: /kanata-caps.etc.pb
    title: Independent Caps tap Escape and hold Control contributor
  - resource: /doc/config/definitions.md
    title: Named CONFIG receiver and explicit remote input operations
  - resource: /tmux-resurrect.etc.pb
    title: Existing explicit producer-to-receiver installation precedent
  - resource: https://github.com/jtroo/kanata/blob/main/docs/config.adoc#deflayermap
    title: Native input-action layer mappings, read in the archived Kanata checkout
  - resource: /kanata.src.pb
    title: Source binary build and copy installation
  - resource: /kanata.srv.pb
    title: Main service, shared identity, and uinput rule
  - resource: /kanata-blueturn.srv.pb
    title: Pedal service
  - resource: /kinata.srv.pb
    title: Declared Kinesis-specific service
  - resource: /design/kanata-source/cutover0.glm53.md
    title: Executed source handoff and verification evidence
---

# Ownership

- [`kanata.src.pb`](/kanata.src.pb) builds Kanata with `tcp_server` and copy-installs a real executable at `/usr/local/bin/kanata`. Copying avoids archive/home traversal under the service sandbox.
- [`kanata.srv.pb`](/kanata.srv.pb) owns canonical `kanata.service`, the persistent `_kanata` account declaration, input-group membership, `/etc/udev/rules.d/50-kanata-uinput.rules`, and the `kanata` CONFIG receiver. It does **not** supply Caps or dial mappings. `KANATA_BIN` defaults to `/usr/local/bin/kanata` for both execution and candidate validation.
- [`kanata-caps.etc.pb`](/kanata-caps.etc.pb) supplies Caps tap Escape / hold left Control. Its explicit `install-kanata.sh HOST_DEPLOYMENT_DIR` registers the native fragment with the selected main instance.
- [`kanata-dial.etc.pb`](/kanata-dial.etc.pb) separately supplies keyboard Shift mappings and a precision layer, in addition to its optional dial services/media bindings. Its keyboard registration does not install or start that stack.
- [`kanata-blueturn.srv.pb`](/kanata-blueturn.srv.pb) and [`kinata.srv.pb`](/kinata.srv.pb) consume the source binary and shared identity. They do not install Debian Kanata or declare the account again. BlueTurn additionally hosts main's shared device-exclusion roster stanza — pedal plus the Surface Dial stack's two devices (see [Device-policy roster](#device-policy-roster-frame-v2)) — through its own explicit installer, without touching its own unit, config, or drop-ins.
- The account is a normal persistent system account, not `DynamicUser=`. Sysusers preserves existing IDs; fresh machines allocate ordinary system IDs rather than pinning this host's numbers.

# Existing deployment (before CONFIG adoption)

The [October 22 re-entry inspection](/design/kanata-devices/reentry0.gpt61s.md#what-this-host-is-actually-running)
still found the old inline main/Caps and BlueTurn configs running locally, not
this CONFIG receiver. Main excludes BlueTurn but still owns the Kinesis; the
custom Kinata and optional dial bridge are not installed. The packaged
`udevmon.service` remains boot-enabled but failed, a separate cleanup target.
Do not mistake the newer declarations below for an already-completed live
adoption.

The [2026-10-07 cutover](/design/kanata-source/cutover0.glm53.md) replaced Debian `1.9.0+ds-1` with source `1.12.1-prerelease-1` from upstream `2f84d17`. Main and BlueTurn run `/usr/local/bin/kanata`; their existing keymap bytes and `/etc/kanata` link targets were preserved. Kinata remains undeployed.

Earlier authored main configs also excluded Kinesis for the proposed Kinata
handoff; that was never the live topology. The current frozen receiver frame
has no exclusions at all. Do not accidentally change capture ownership while
merely refreshing the binary or service artifacts.

On 2026-10-20, local main and BlueTurn were active without TCP listeners; Kinesis and dial services were absent. The initial read-only inspection through `~/.ansible/deck` found SteamOS 3.9.3, no Kanata binary/account/service, and working persistent `/usr/local`, `/etc/opt`, and `/srv` mounts. Passwordless sudo failed. Bash and jq were available, but `node` was absent from the noninteractive Ansible shell's PATH. Subsequent [deck staging](/doc/input/kanata-deck.md) found the real mise-installed Node binary, staged a compatible Kanata binary and Caps keymap, and prepared manual root activation. Neither the local live configuration nor deck service activation was changed by that staging.

# Composable native keymaps

Main maintains `kanata.kbd` as a kanata-native **include manifest** through the
existing CONFIG `block-in-file` processor (comment prefix `;;`, so every block
marker is a legal kanata comment):

```text
kanata.kbd (seeded frame v2, write-once)
  (defcfg
    process-unmapped-keys yes
  ;; compfuzor kanata defcfg-end   ← device-policy sentinel (column 0:
  )                                   anchored --before regexes match the line)
  (defsrc)
  (deflayermap (base)
  ;; compfuzor kanata base-end      ← ordering sentinel
  )

kanata/devcfg.d/*.kbd    registered stanzas: banner comment + defcfg
                         device-policy keys, inserted before the defcfg
                         sentinel (inside defcfg; filename order)
kanata/basemap.d/*.kbd   registered stanzas: banner comment + key/action
                         lines, inserted before the base sentinel (filename order)
kanata/includes.d/*.kbd  registered stanzas: banner comment + absolute
                         (include /path) lines, appended top-level
```

**The frame is a frozen constant.** It carries no parameterized content — no
device excludes, no render-time knobs — so no future render can produce
different frame bytes and a deployed manifest never needs reseeding. Device
exclusions still do not live in the frame: they arrive through registered
`kanata/devcfg` stanzas (the roster, below), while each capturing instance's
own config keeps its `linux-dev-names-include`. The auto-build adopts
frame-carrying outputs and refuses frameless ones, so a foreign file is never
silently managed.

## Device-policy roster (frame v2)

Main's `defcfg` has an insertion slot since the [2026-10-27 operator
ruling](/design/kanata-main-adoption/plan0.glm53x.md#prerequisites): device
exclusions are **registered input**, never frame content. The convention is
deliberately one stanza:

- **ONE-STANZA ROSTER.** Exactly one registered `kanata/devcfg` stanza — the
  device roster — may set `linux-dev-names-exclude`, listing **every** device
  main must exclude. [`kanata-blueturn.srv.pb`](/kanata-blueturn.srv.pb)
  hosts it today (`10-device-roster.devcfg.kbd`): the shared list, extended
  by each device-owning playbook's deployment — the pedal by BlueTurn
  itself, the Surface Dial stack's raw virtual keyboard and normalized
  output device by the dial deployment (2026-10-27) — installed with
  `bin/install-kanata.sh /srv/kanata-main`.
- **Conflicts are loud by design.** A second devcfg stanza setting the same
  defcfg key collides in kanata's duplicate-defcfg-key check (`Duplicate
  defcfg option linux-dev-names-exclude`): validation fails and the
  registration rolls back. That collision is the conflict signal — consolidate
  by editing the single roster stanza, never by registering a second one.
- **Removal is a deliberate act.** Disabling or removing the roster stanza
  (`config-remote.mjs disable kanata/devcfg 10-device-roster.devcfg.kbd`)
  removes main's exclusion at the next assembly: every separately capturing
  instance would contend for those devices again (dual capture). Never do it
  as cleanup.
- **v1-seed migration.** A receiver seeded with the v1 frame (no
  `defcfg-end` sentinel) — the deck today — keeps working for basemap and
  includes registrations. Its first devcfg registration fails loudly: the
  block falls outside `defcfg`, kanata rejects the candidate, and nothing
  changes. Reseeding the frame for devcfg support is a separate deliberate
  migration, not performed by this repo's current work.

Contributors own their stanza bytes; forms files (aliases, extra layers) stay
in the donor tree and are referenced by absolute include path. kanata itself
composes at parse time — cross-file alias/layer references are
order-independent. Conflicts are still caught by kanata's own parser
(duplicate key within a layer, duplicate layer names). A published manifest
looks like (the roster block rides the defcfg slot the same way the Caps
block rides the base form):

```lisp
(defcfg
  process-unmapped-keys yes
;; main/devcfg.d/2/10-device-roster.devcfg.kbd start
;; source: /etc/opt/kanata-main/kanata/devcfg.d/10-device-roster.devcfg.kbd
;; main's shared device roster, maintained through the
;; kanata-blueturn installer: …
linux-dev-names-exclude (
  "iRig BlueTurn Keyboard"
  "Surface Dial Virtual Keyboard/Mouse"
  "kanata-surface-dial"
)
;; main/devcfg.d/2/10-device-roster.devcfg.kbd end
;; compfuzor kanata defcfg-end
)

(deflayermap (base)
;; main/basemap.d/0/10-caps.base.kbd start
;; source: /etc/opt/kanata-main/kanata/basemap.d/10-caps.base.kbd
;; kanata-caps-main: Caps tap Escape / hold left Control
caps (tap-hold 100 100 esc lctl)
;; main/basemap.d/0/10-caps.base.kbd end
;; compfuzor kanata base-end
)
```

**Why includes, and what fences their weaknesses** (assessed 2026-10-21
against upstream `2f84d17`; include is single-file, top-level-only, no nesting,
no glob — `parser/src/cfg/mod.rs` `expand_includes`). The operator chose native
includes over byte concatenation so contributor files remain the single source
of behavior bytes and the manifest stays a readable, attributed index. The
known include hazards are fenced as follows:

- A **missing** include target is silently ignored by kanata — so the recipe's
  validate step refuses publication unless every `(include` line targets an
  existing, non-empty, **absolute** path (relative paths are rejected outright:
  kanata resolves them against the config file's own un-canonicalized
  directory, so through the `/etc/kanata/config.kbd` symlink a relative include
  would resolve under `/etc/kanata/` and vanish). Then `KANATA_BIN --check`
  runs on the candidate. A target that vanishes *after* publication degrades
  silently until the next validated assembly — the one residual risk, bounded
  by `Restart=on-failure` for the harder unreadable-target case.
- Base-layer key/action pairs cannot arrive by include (top-level-only
  splicing, duplicate-layer rejection) — that is exactly why basemap stanzas
  are maintained *inside* the seeded frame by block-in-file while forms arrive
  by include. Both insertion points are parser-fenced: a `--before` anchor
  whose sentinel is missing drops blocks to EOF, outside the form, and kanata
  rejects the candidate.
- **Pair ordering is parser-enforced**: register an includes stanza before the
  basemap stanza that references its layer (the reverse fails validation and
  rolls back); disable in the opposite order (basemap first — an unused include
  parses; an include whose forms are still referenced does not).

Main alone is a pass-through frame. For Caps, render both playbooks and
explicitly register the contributor on the managed machine:

```sh
sudo /etc/opt/kanata-caps-main/bin/install-kanata.sh /srv/kanata-main
```

The Caps playbook has no binary build, account, uinput rule, daemon, or dial
dependency. Its timeouts are `KANATA_CAPS_TAP_TIMEOUT` and
`KANATA_CAPS_HOLD_TIMEOUT`, both defaulting to 100 ms. Other playbooks can follow
the same small installer pattern, without editing the main service:

```sh
sudo "$host/bin/config-remote.mjs" put kanata/basemap /producer/etc/30-other.base.kbd
sudo "$host/bin/config-remote.mjs" put kanata/includes /producer/etc/30-extra-layer.includes.kbd
```

Each `put` is its own transaction; multi-file registration is not atomic.
Reinstalling a contributor retains its disabled state:

```sh
host=/srv/kanata-main
sudo "$host/bin/config-remote.mjs" disable kanata/basemap 10-caps.base.kbd
sudo "$host/bin/config-remote.mjs" enable kanata/basemap 10-caps.base.kbd
sudo "$host/bin/config-assemble.sh" --definition kanata --context canonical main
sudo "$host/bin/config-status.sh" --definition kanata --context canonical main
```

**Target prerequisite:** the receiver's processor needs the `block-in-file`
binary on the managed host at registration/assembly time (unlike `concat`,
which needed nothing). Version **≥ 1.0.2 is required**: 1.0.0/1.0.1 silently
no-op `--remove` for non-`#`/`//` comment prefixes (such as `;;`), which breaks
namespace reassembly. The fixed standalone ships to targets like any other
staged binary (deck: `/usr/local/bin/block-in-file`, real file).

These operations need write access to the receiver and its aggregate: system
deployments normally need the shown `sudo`; user-owned scratch deployments do
not. Contributor installers do not elevate themselves. Their source paths are
bound/quoted at rendering, not read from an undeclared runtime `$ETC` variable.

Registration updates the on-disk configuration; these installers do not request
a live reload or restart. Choose an explicit Kanata reload or service restart
when ready (device-policy changes require restart). Parser success does not
verify physical tap-hold feel. The `_kanata`
daemon reads the manifest through `/etc/kanata/config.kbd`; include targets
must stay readable inside the unit's sandbox (avoid `/home` paths —
`ProtectHome=true` hides them and kanata skips such includes silently).

## Minimal deck selection

The concrete [deck handoff](/doc/input/kanata-deck.md) records the slim scalar
profile, staged artifacts, wheel directories, direct install steps, and the
explicitly unverified reboot boundary. The receiver needs no selection
variables on a clean host: dial stays off by default and the frame has no
device-exclusion content. Render main and Caps, register the contributor, then
apply the standard installers and enable the service. The deck's seeded frame
predates the defcfg slot (v1): devcfg registration against it fails loudly
until a deliberate reseed — see the [v1-seed migration
note](#device-policy-roster-frame-v2).

# Rebuild the binary

Use the local connector when rendering:

```sh
ansible-playbook -i 'localhost,' -c local kanata.src.pb \
  -e REPO_BYPASS=True -e BINS_RUN_BYPASS=True -e APT_INSTALL=present
/usr/local/src/kanata-git/bin/build-rust.sh
sudo /usr/local/src/kanata-git/bin/install-rust.sh
```

This regenerates the build/install scripts while retaining the selected checkout, then explicitly builds and installs. Refresh the source revision deliberately rather than removing the repository bypass accidentally. Installing the binary does not itself restart existing processes; choose a deliberate service restart after validating the revision and deployed configs.

# Refresh service material without replacing keymaps

For main, `kanata.kbd` is now always seeded once; CONFIG is its sole subsequent
writer. `KANATA_CONFIG_PRESERVE=True` marks the recipe `apply: false`, suppressing
automatic render-time assembly while service and receiver material regenerates.
An explicitly named assembly or contributor registration still changes it.
BlueTurn/Kinesis retain their existing per-file `once` behavior under this flag.

```sh
ansible-playbook -i 'localhost,' -c local kanata.srv.pb \
  -e KANATA_CONFIG_PRESERVE=True -e BINS_RUN_BYPASS=True \
  -e SYSTEMD_THUNK_BYPASS=True -e PKGS_BYPASS=True \
  -e APT_BYPASS=True -e GLOBAL_BINS_BYPASS=True
ansible-playbook -i 'localhost,' -c local kanata-blueturn.srv.pb \
  -e KANATA_CONFIG_PRESERVE=True -e BINS_RUN_BYPASS=True \
  -e SYSTEMD_THUNK_BYPASS=True -e PKGS_BYPASS=True \
  -e APT_BYPASS=True -e GLOBAL_BINS_BYPASS=True
```

This prepares durable material; it does not install or start new units. Review and invoke the selected generated install lanes deliberately. Do not run kinata's live deployment merely because its declaration exists. Old undeclared leaves are not automatically pruned; current generated installation compositions omit the Debian apt lane.

**Live-render traversal caution:** the framework's default `DIRMODE 0770`
applies to the rendered ETC tree as well, and a sandboxed `_kanata` cannot
traverse a group-`rektide` 0770 `/etc/opt/kanata-*` to reach its config —
the 2026-10-27 main adoption crash-looped on this until `chmod 0755`
restored traversal. Pass `-e DIRMODE=0755` on live renders (the deck profile
carries it for the same reason), and re-check
`stat -c %A /etc/opt/kanata-main` after any live render.

**Adopting an existing main:** first preserve its live config while rendering the
receiver and inspect its intended device exclusions. **Each contributor registration
immediately replaces the on-disk aggregate**, even with the preservation flag;
it is not a deferred enrollment step. Stage a multi-contribution migration under
separate `SRVS_DIR`/`ETCS_DIR` roots, register and validate the complete selection
(behavior stanzas and the device roster), then deliberately hand off the
service/config path. For a Caps-only replacement, the first Caps registration
supplies that behavior; match the existing device policy by registering the
[device roster](#device-policy-roster-frame-v2) stanza in the same migration.
A default main render without registered Caps is intentionally pass-through,
**not** a byte-preserving refresh of the old inline Caps configuration. Input
links remain across rerenders; undeclared contributions are not automatically
removed.

# TCP and dial policy

`--port` is compiled in. Main still has no port argument and retains its
network sandbox. On October 22, the operator approved and activated the separate
[BlueTurn private status endpoint](/doc/input/kanata-status.md): namespace and
endpoint are independent systemd drop-ins, queried through a privileged
namespace-local client. No keymap change or main restart accompanied that
activation. Starting main's optional dial publisher remains a separate
endpoint/access-policy decision; it no longer requires replacing the Debian
build.

`KANATA_DIAL_ENABLED=true` selects only main's optional publisher/network
policy. It does not supply Shift mappings anymore. Register the dial playbook's
keyboard contribution with `bin/install-kanata.sh /srv/kanata-main` separately;
it installs the precision layer before the Shift mappings. Neither registration
nor the service option alone activates the entire enhancement.

The frozen main frame also supplies **no device exclusions** — that policy is
registered input since frame v2. Before combining main with a separately
capturing BlueTurn or dial instance, make sure the [device roster](#device-policy-roster-frame-v2)
stanza is registered and verify disjoint capture. An old inline main's device
exclusion must not disappear as an accidental consequence of adopting the
frame: register the roster in the same migration step (the [adoption
runbook](/design/kanata-main-adoption/plan0.glm53x.md) sequences this).

The [TCP scheme assessment](/design/surface-dial-layers/tcp-scheme0.gpt61s.md) distinguishes built-in layer/virtual-key commands from outbound notifications and the proposed Surface Dial consumer. A port enables the existing protocol; it does not provide an arbitrary variable setter or automatically connect the dial.

Dial action/tier/step policy belongs in [`media-keys.etc.pb`](/media-keys.etc.pb) and/or [`surface-dial.src.pb`](/surface-dial.src.pb), or the dial daemon's own config. Umbriel may consume generated bindings; it is not the authoritative dial configuration or state store. See the [precision-layer inquiry](/design/surface-dial-layers/index.md) for unresolved publisher/provenance and protocol choices.

# Removal and verification cautions

Debian was **removed, not purged**; retained conffile bookkeeping is intentional. A later `apt purge kanata` still runs its account-deletion hook. Do not purge that residue without preserving the source-owned `_kanata` identity.

Startup, parser, executable-path, config-hash, account, and boot-link checks passed at cutover. Physical caps tap-hold feel and pedal reconnect behavior were not exercised by synthetic input; those remain manual checks. The [migration evidence index](/design/kanata-source/index.md) links the build, preparation, preflight, and live result. [Regression coverage](/tests/integration/kanata_source_services.test.py) checks isolated rendering, portable identity, hardening, current installer composition, and the preservation flag without mutating live state.

The 2026-10-20 modularization passed three isolated suites:

- [CONFIG end-to-end](/tests/integration/kanata_config.test.py): actual generated
  contributor installers and native Kanata 1.12.1-prerelease-1 validation;
  independent mappings, forms, ordering, rejected/duplicate input rollback,
  disabled-state retention, actual automatic-build replacement versus the
  preserve fence, explicit registration under preserve, authored-output adoption,
  and readable 0644 outputs.
- [Source service rendering](/tests/integration/kanata_source_services.test.py):
  canonical unit/identity/permissions, restart policy, bootstrap, helper isolation,
  and compiled preservation settings.
- [Dial rendering](/tests/kanata-dial/render.test.py): optional publisher policy,
  isolated copied runtime assets, native parser checks, and static unit verification.

Live deployment and user-registry fences remained unchanged. These checks do not
establish physical key feel or a deployed deck setup.

The CONFIG mechanism follows [independent definitions and remote delivery](/doc/config/definitions.md#remote-input-delivery), with the [tmux producer/receiver pattern](/doc/tmux/README.md) as an existing adoption precedent. The [dial guide](/doc/input/kanata-dial.md) owns the separate enhancement's activation gates; BlueTurn's instance topology is not folded into the main keymap receiver.
