---
type: Inquiry
title: Concrete non-Zim CONFIG registry adopters
description: Ranked existing producer-to-receiver workflows and the evidence required before generalizing MCP rendezvous.
resource: /design/config-registry/adopters0.gpt61t.md
status: draft
generated: {by: 'model:openai/gpt-6.1-terra#high', at: 2026-11-06}
sources:
  - resource: opencode://ses_e5102f053ffeNRZNyZ6fYyEMCe
    title: hidden-squid — inspect real non-Zim CONFIG receiver and producer workflows
  - resource: /design/config-registry/implementation0.gpt61sol.md
    title: Landed MCP registry scope and transaction boundaries
  - resource: /doc/mcp/registry.md
    title: Exact advertisements and guarded direct delivery
  - resource: /doc/config/definitions.md
    title: Independent CONFIG definitions and deployment-local remote delivery
  - resource: /doc/config/consumer-toolkit.md
    title: Native CONFIG input, assembly and publication operations
  - resource: /vars/tmux-plugins.yaml
    title: Shared named tmux receiver contract
  - resource: /doc/tmux/README.md
    title: Two manager receivers and independently authored persistence fragments
  - resource: /tests/integration/tmux_plugins.test.py
    title: Isolated real receiver and producer delivery evidence
  - resource: /doc/tmux/deployment.md
    title: Historical live Ahiru and persistence deployment evidence
  - resource: /doc/grub/README.md
    title: GRUB receiver, compression producer, and explicit staging boundary
  - resource: /tests/integration/grub.test.py
    title: Scratch GRUB and compression producer integration
---

# Finding

**Pilot tmux plugin declarations, but require explicit manager selection.** It
has two real independent producers and two real receiver implementations of the
same named CONFIG contract. This is stronger than a generic “configuration”
example, although the normal workflow selects **one** manager, not broadcast to
both. The only other concrete path worth retaining here is GRUB/compression as a
conditional, boot-sensitive follow-up; it does not yet demonstrate multi-receiver
discovery value. No live changes or new tests were made in this inquiry. The
parent commission is `opencode://ses_e523f8142ffesRnzEuwxjJAtPa`.

## 1. Tmux plugins: best second-domain pilot

[`tmux-resurrect.etc.pb`](/tmux-resurrect.etc.pb) emits
`80-resurrect.conf`, including `set -g @plugin 'tmux-plugins/tmux-resurrect'`
and save/restore settings. [`tmux-continuum.etc.pb`](/tmux-continuum.etc.pb)
emits `99-continuum.conf`, its plugin declaration, load-order setting and
auto-save policy. Each generated `install-tmux.sh` currently takes a **host
deployment path** and calls that host's `config-remote.mjs put tmux/plugins`
with its own file.

Both [`tpm-ahiru.src.pb`](/tpm-ahiru.src.pb) and
[`tmux-tpm.src.pb`](/tmux-tpm.src.pb) import
[`vars/tmux-plugins.yaml`](/vars/tmux-plugins.yaml): definition `tmux`, recipe
`plugins`, remote input `plugins`, concatenating `tmux-plugins.d/*.conf` in
filename order. Each has a user context and independently owned deployment. This
is an actual shared TPM-compatible declaration contract, not an inference from
`.conf`. The [integration fixture](/tests/integration/tmux_plugins.test.py)
renders both managers and both producers, selects each host explicitly, and
checks reverse arrival, ordered assembly, isolated other definitions, symlinked
publication and disabled-state retention. Its assertion of a 15-minute interval
currently differs from Continuum's authored 120 minutes: treat that detail as
stale evidence, not a current verified test result. The
[deployment record](/doc/tmux/deployment.md) reports a historical live Ahiru
installation, not current state or proof of TPM live adoption.

**Discovery value and limit:** an explicitly selected advertised manager can
replace the caller's `/usr/local/src/tpm-ahiru-git` or alternative TPM path;
producers need not know which manager implementation or deployment name owns the
contract. Multiple installed alternatives are real, but the
[manager guide](/doc/tmux/README.md) says choose one for a user's tmux root:
silently fanning out to both risks duplicate declarations and activation. An
advertisement is participation, not proof of active manager selection. A pilot
should require an explicit receiver ID when more than one eligible manager is
visible, or an explicit operator-maintained selection; do not infer activity or
invent exclusive leases. Producer-first ordering remains unsolved by current
direct MCP-style delivery: publish-only and later explicit producer retry work,
but a later receiver does not automatically collect existing offers.

**Smallest pilot and acceptance:** opt in the two real manager bindings and
the two existing producer files with a narrowly named TPM-compatible fragment
contract. In isolated roots, discover and explicitly select each real manager,
deliver both original files and assert the receiver's canonical aggregate orders
`80` before `99`; no matching manager should permit publish-only with an honest
zero-delivery result. With two visible, require an explicit choice rather than
touching both. Verify selection cannot escape the producer's target policy,
disabled membership survives refresh, foreign slots fail, malformed descriptors
and a failing native assembly restore that receiver, and unrelated definitions
stay untouched. Test producer-first publication and explicit retry after receiver
registration without claiming automatic reconciliation. Keep manager install,
plugin download, tmux reload, and activation explicit. A pre-existing published
symlink sees canonical updates immediately even without a reload.

**Cost/risk:** fragments contain executable tmux configuration, not safe data;
consenting to the domain admits trusted producer code. Ordering is substantive:
Continuum depends on Resurrect, must be late, and changes plugin parallelism.
Opaque fragments do not establish dependency satisfaction or native syntax
validation. Registry masks/disabled state must not be mistaken for undoing code
already loaded in a running server. This pilot solves target selection and
path coupling, not a plugin dependency solver or live health.

## 2. GRUB compression: real path coupling, not yet a discovery win

[`compress-etc-fstab.etc.pb`](/compress-etc-fstab.etc.pb) generates
`etc/grub-contribution.json` with `rootflags.remove: [ro, subvolid]` and
`rootflags.set` for `rw`, chosen compression, and root subvolume. When the
bootloader is explicitly `grub`, its
[`install-grub-contribution.sh`](/files/compress/install-grub-contribution.sh)
requires `GRUB_RECEIVER_DIR` (default `/etc/opt/grub-main`) and calls `put
contributions ... 50-<NAME>.json`. [`grub.etc.pb`](/grub.etc.pb) exposes
recipe `grub`, remote input `contributions`, and runs a GRUB-specific processor
over the JSON to produce `grub-defaults.cfg`; registration only rebuilds staged
canonical bytes. Receiver-owned install and apply separately publish a native
defaults drop-in and regenerate/check the menu.

The [scratch integration](/tests/integration/grub.test.py) exercises the actual
playbooks, link registration, invalid-input rollback, and explicit publication
using fake GRUB commands. This is evidence of CONFIG/direct delivery, not of
registry utility or live boot. Both currently named compression host policies
select systemd-boot, and compression is the documented first GRUB producer.
There is one configured receiver path, not evidence of independently installed
compatible receivers. Registry lookup could remove that hardcoded path for a
renamed or relocated receiver, but is not automatically better than the existing
override. Its larger consequences also conflict with choosing a low-risk pilot.

**Only if an operator actually needs relocation or multiple explicitly distinct
staging receivers:** opt in one `grub-defaults` contract and the existing JSON
offer, require exact receiver selection and system audience policy, and repeat
the scratch integration with a non-default receiver directory. Verify discovery
and staged bytes, rejected malformed rootflags with rollback, and absence of
native defaults/menu writes. Do not broadcast across machines or boot roots,
assume current hosts use GRUB, publish native defaults, invoke apply or reboot.
Validate the GRUB schema and semantic conflicts with the receiver's existing
processor; `.json` alone is no compatibility claim. This is a conditional next
candidate, not a recommendation to build it now.

## Inspected, but not receiver-registry candidates yet

- [`sidepkg.opt.pb`](/sidepkg.opt.pb) has a real remote `packages` input, with
  exact package asks concatenated into `packages.txt`; its no-argument
  `assemble-sysext` consumes that list. Its own `SIDEPKG_PACKAGES` seeds it and
  [its integration test](/tests/integration/sidepkg.test.py) adds a fixture
  fragment, but this search found no independent playbook producing a package
  ask file or competing receivers. The font names in
  [`ghostty.etc.pb`](/ghostty.etc.pb) are a font catalog selection, not an
  emitted sidepkg input. Do not manufacture a producer to justify discovery.
- Ghostty's `10-fonts.conf` and `20-window.conf` are locally emitted and assembled
  by its own CONFIG; native and Flatpak installs link the **same** aggregate.
  These are output destinations, not independent compatible CONFIG receivers.
  Its input is not declared remote. [`filelight.etc.pb`](/filelight.etc.pb)
  likewise owns its local INI fragments; [`rust-small.opt.pb`](/rust-small.opt.pb)
  owns a single fixed TOML file. Neither presents a real external producer.
- [`opencode-bus-proxy.src.pb`](/opencode-bus-proxy.src.pb) genuinely uses
  `ENV_CONFIG` with separate service/client projections and concrete
  `BUS_PROXY_UPSTREAM`, `BUS_PROXY_LISTEN`, and `OPENCODE_PROXY_URL` values, but
  its contributions and projection are owned by the same deployment; exact-file
  projection and sequencing are deliberate. No independent advertised ENV
  receiver/producer pair was established. This is CONFIG reuse, not a registry
  rendezvous case.
- [`kanata.srv.pb`](/kanata.srv.pb) has actual separate caps, dial and device
  configuration contributors and remote channels, but those are device/keymap
  adapters for a particular input-service frame, not a generic configuration
  example. Its referenced layers, parser ordering, singleton device roster and
  input-service impact make it an unsuitable automatic next pilot; a shared
  filename extension does not establish substitutability.

## Reuse and extraction boundary

Shared registry owner references, layered policy, enable/disable/mask and
registration guards already apply across domains. The existing CONFIG input
batch preflight, `withInputBatch`, native runner and remote slot operations are
also reusable. [`runtime/configs/mcp/invocation.ts`](/runtime/configs/mcp/invocation.ts)
however binds MCP offer decoding, record IDs, portable record compatibility,
receiver capabilities, collection policy and guards into its admission and
execution flow; [`registry.ts`](/runtime/configs/mcp/registry.ts) hardcodes the
MCP contract and collections. It is not a generic plug-in API today.

Let a concrete tmux pilot expose the common exact definition/recipe/input/context
binding, fixed pre-effects observations, per-receiver input batching and guarded
native invocation. Extract only the duplication that both domains actually need,
without lifting MCP transports, env references, placement or record parsing into
a universal abstraction. Tmux still needs explicit fragment trust, ordering,
manager selection and activation policy; GRUB would need its own rootflags
semantics and much stricter publication boundary. Neither can borrow MCP's
semantic admission merely because CONFIG can concatenate or process its bytes.
