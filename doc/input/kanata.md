---
type: DeploymentGuide
title: Source-built Kanata and its input services
description: Independent service and native keymap contributors, CONFIG assembly, persistent identity and uinput access, and explicit deployment boundaries.
resource: /doc/input/kanata.md
status: stable
generated: { by: model:gpt-6.1-sol, at: 2026-10-07 }
modified: { by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-10-21}
stale_after: 2026-11-07
sources:
  - resource: opencode://ses_ea4fa0969ffeKV9pvmlpfIuuns
    title: Separate service and keymaps, integrate g verification, and stage the strict-symlink deck handoff without activation
  - resource: opencode://ses_ea4d9504effeU0P0FEgX7pk2uz
    title: g verification with real generated installers, native parser, isolated service/dial renders, and publication/preservation regression tests
  - resource: opencode://ses_ea0792116ffeaBnIFpxVm15CSC
    title: g read-only assessment rejecting native include in favor of concat assembly, with parser evidence and binary probes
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
- [`kanata-blueturn.srv.pb`](/kanata-blueturn.srv.pb) and [`kinata.srv.pb`](/kinata.srv.pb) consume the source binary and shared identity. They do not install Debian Kanata or declare the account again.
- The account is a normal persistent system account, not `DynamicUser=`. Sysusers preserves existing IDs; fresh machines allocate ordinary system IDs rather than pinning this host's numbers.

# Existing deployment (before CONFIG adoption)

The [2026-10-07 cutover](/design/kanata-source/cutover0.glm53.md) replaced Debian `1.9.0+ds-1` with source `1.12.1-prerelease-1` from upstream `2f84d17`. Main and BlueTurn run `/usr/local/bin/kanata`; their existing keymap bytes and `/etc/kanata` link targets were preserved. Kinata remains undeployed.

The main config's authored Kinesis exclusion is not yet the live topology. Do not adopt that exclusion by accident while merely updating the source binary or service artifacts.

On 2026-10-20, local main and BlueTurn were active without TCP listeners; Kinesis and dial services were absent. The initial read-only inspection through `~/.ansible/deck` found SteamOS 3.9.3, no Kanata binary/account/service, and working persistent `/usr/local`, `/etc/opt`, and `/srv` mounts. Passwordless sudo failed. Bash and jq were available, but `node` was absent from the noninteractive Ansible shell's PATH. Subsequent [deck staging](/doc/input/kanata-deck.md) found the real mise-installed Node binary, staged a compatible Kanata binary and Caps keymap, and prepared manual root activation. Neither the local live configuration nor deck service activation was changed by that staging.

# Composable native keymaps

Main assembles a single `kanata.kbd` using the existing CONFIG `concat` processor:

```text
kanata/header.kbd       defcfg, empty defsrc, opening deflayermap (base)
kanata/base.d/*.kbd     input-key/action pairs, in filename order
kanata/base-end.kbd     closing parenthesis
kanata/forms.d/*.kbd    complete aliases, variables, extra layers, etc.
```

These are Kanata fragments, **not executable shell scripts**. Main supplies one
shared base layer because independently concatenating complete `defsrc`/`deflayer`
configurations would not merge their mappings. Contributors need not coordinate
positional columns. Do not contribute another `defcfg`, `defsrc`, or base layer;
duplicate mappings and invalid forms must pass Kanata's own parser before publication.
Contributors should end their fragments with a newline (the generated ETC files do).

For example, Caps contributes only:

```lisp
caps (tap-hold 100 100 esc lctl)
```

**Why concat rather than kanata's native `(include ...)`** (assessed 2026-10-21
against upstream `2f84d17` and the deployed `1.12.1-prerelease-1` binary;
include is single-file, top-level-only, no nesting, no glob —
`parser/src/cfg/mod.rs` `expand_includes`):

- Includes splice only *between* top-level forms, and `deflayermap`/`deflayer`
  reject duplicate layer names — so `base.d` key/action pairs cannot be
  contributed by include in any architecture; they stay concat-bound regardless.
- A **missing** include target is silently ignored (`--check` passes, live
  reload reports success). Under concat, `--check` runs on the fully assembled
  candidate, so parse-success ⟺ all registered content present and failures
  roll back byte-identical. Includes would convert that hard fence into silent
  degradation — including via a relative-path trap: kanata resolves relative
  includes against the *config file's own directory* without canonicalizing the
  config path first, so through the `/etc/kanata/config.kbd` symlink a relative
  include resolves under `/etc/kanata/` and vanishes. Include lines would need
  absolute paths even to be testable.
- An include that exists but is unreadable is a hard parse error — a new
  daemon-exit/restart-loop failure class against a unit whose `Restart=on-failure`
  exists precisely to bound that class.
- No compensating win: with no glob support, registration must rewrite the
  include-line manifest anyway — identical write/atomicity story to concat.

The verdict changes only if upstream lands glob/directory includes, required
(error-on-missing) includes, or a layer-merge facility. If a hybrid is ever
wanted for `forms.d` alone, it is mechanically viable with absolute include
lines plus a CONFIG-side pre-publication existence check — a fence kanata
itself does not provide.

Main alone is a pass-through configuration. For Caps, render both playbooks and
explicitly register the contributor on the managed machine:

```sh
sudo /etc/opt/kanata-caps-main/bin/install-kanata.sh /srv/kanata-main
```

The Caps playbook has no binary build, account, uinput rule, daemon, or dial
dependency. Its timeouts are `KANATA_CAPS_TAP_TIMEOUT` and
`KANATA_CAPS_HOLD_TIMEOUT`, both defaulting to 100 ms. Other playbooks can follow
the same small installer pattern, without editing the main service:

```sh
sudo "$host/bin/config-remote.mjs" put kanata/base /producer/etc/30-other.kbd
sudo "$host/bin/config-remote.mjs" put kanata/forms /producer/etc/30-extra-layer.kbd
```

Install referenced aliases/layers before their base mappings. Each `put` is its
own transaction; multi-file registration is not atomic. Disable dependent base
mappings before disabling their supporting forms. CONFIG validates the
whole candidate with `KANATA_BIN --check --cfg "$CONFIG_CANDIDATE"` and retains
the prior aggregate and input link if validation fails. The receiver is explicit,
not machine-wide discovery. Reinstalling a contributor retains its disabled state:

```sh
host=/srv/kanata-main
sudo "$host/bin/config-remote.mjs" disable kanata/base 10-caps.kbd
sudo "$host/bin/config-remote.mjs" enable kanata/base 10-caps.kbd
sudo "$host/bin/config-assemble.sh" --definition kanata --context canonical main
sudo "$host/bin/config-status.sh" --definition kanata --context canonical main
```

These operations need write access to the receiver and its aggregate: system
deployments normally need the shown `sudo`; user-owned scratch deployments do
not. Contributor installers do not elevate themselves. Their source paths are
bound/quoted at rendering, not read from an undeclared runtime `$ETC` variable.

Registration updates the on-disk configuration; these installers do not request
a live reload or restart. Choose an explicit Kanata reload or service restart
when ready (device-policy changes require restart). Parser success does not
verify physical tap-hold feel. The `_kanata`
daemon reads the aggregate, not the producer tree: the initial output is seeded
once with mode 0644, which subsequent CONFIG publication preserves.

## Minimal deck selection

The concrete [strict-symlink deck handoff](/doc/input/kanata-deck.md) now records
the host wrapper, staged artifacts, expanded wheel directories, root command,
and the explicitly unverified reboot boundary. The following is the generic
selection boundary, not a replacement for that host profile.

Use `ansible-playbook -i ~/.ansible/deck …`, **not** the local connector, for this
remote target. Select a binary supporting `deflayermap` and prerequisites (the CONFIG runtime
uses Node, Bash, and jq), render main with `KANATA_DIAL_ENABLED=false` and
`KANATA_DEV_NAMES_EXCLUDE=[]`, then render/register only `kanata-caps.etc.pb`.
Inspect and explicitly apply the generated identity/link/unit installers, reload
udev rules/trigger the uinput node as needed, and enable/start main. No BlueTurn,
Kinesis, dial, relay, or compositor producer is required. Privileged installation
needs operator-provided sudo access. This is a deployment selection, not a claim
that deck has been deployed.

Pass the exclusion list as structured extra vars, for example
`-e '{"KANATA_DIAL_ENABLED": false, "KANATA_DEV_NAMES_EXCLUDE": []}'`, not as
the string-valued `-e KANATA_DEV_NAMES_EXCLUDE=[]`.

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

**Adopting an existing main:** first preserve its live config while rendering the
receiver and inspect its intended device exclusions. **Each contributor registration
immediately replaces the on-disk aggregate**, even with the preservation flag;
it is not a deferred enrollment step. Stage a multi-contribution migration under
separate `SRVS_DIR`/`ETCS_DIR` roots, register and validate the complete selection,
then deliberately hand off the service/config path. For a Caps-only replacement,
the first Caps registration supplies that behavior; match the existing device
policy explicitly before registering. A default
main render without registered Caps is intentionally pass-through, **not** a
byte-preserving refresh of the old inline Caps configuration. Input links remain
across rerenders; undeclared contributions are not automatically removed.

# TCP and dial policy

`--port` is compiled in, but the current services have no port argument and retain their network sandbox. Starting a state publisher/listener requires a deliberate endpoint and access-policy change; it no longer requires replacing the Debian build.

`KANATA_DIAL_ENABLED=true` selects only main's optional publisher/network/device
policy. It does not supply Shift mappings anymore. Register the dial playbook's
keyboard contribution with `bin/install-kanata.sh /srv/kanata-main` separately;
it installs the precision layer before the Shift mappings. Neither registration
nor the service option alone activates the entire enhancement.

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
