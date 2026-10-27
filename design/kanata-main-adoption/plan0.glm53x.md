---
type: Runbook
title: Staged adoption of the kanata main receiver on workhorse
description: Validated staging procedure under .test-agent roots, the resolved device-policy prerequisite (frame v2 devcfg roster), explicit live handoff and rollback steps for replacing the inline main keymap with the CONFIG receiver aggregate.
resource: /design/kanata-main-adoption/plan0.glm53x.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-10-27}
sources:
  - resource: opencode://ses_e9af7a661ffeaagXzuUaJeP4IM
    title: Operator direction — live-host cruft removal and staged-adoption preparation; device-policy (frame v2 + devcfg roster) and adoption-extent (stage and execute) rulings 2026-10-27
  - resource: opencode://ses_e86afc323ffefem1AW5rVv1iJ1
    title: Scope A removals, staged render/registration/check execution and evidence, runbook authorship
  - resource: opencode://ses_e844b05e1ffeG3WXvgqXvD1Bzd
    title: Frame v2 implementation, roster contributor, devcfg coverage, and staged-then-live adoption per the extent ruling
  - resource: opencode://ses_e840c6e87ffe5NFc3M3CzUDYUK
    title: DIRMODE incident root cause (path-aware family PROP fix), kanata-caps ETC_PROP, regression fences
  - resource: /doc/input/kanata.md
    title: Adopting-an-existing-main migration section, receiver and contributor mechanics, preservation fences
  - resource: /design/kanata-devices/reentry0.gpt61s.md
    title: October 22 live inventory, inert-content boundaries, device-policy blocker and re-entry sequence
  - resource: /kanata.srv.pb
    title: The receiver playbook — frozen frame v2, CONFIG definition, validate hook, links
  - resource: /kanata-caps.etc.pb
    title: The Caps contributor — donor stanza and explicit install-kanata.sh registration
  - resource: /vars/kanata-deck.yaml
    title: Staging bypass precedent (materialization-only render profile)
  - resource: /doc/input/kanata-deck.md
    title: Deck staging and handoff precedent; block-in-file v1.0.2 standalone sha
  - resource: /design/kanata-layer-control/index.md
    title: Boundary reference only — a different native-source effort, not this adoption
---

# Situation

Workhorse's live main is still the **old inline config**: `/etc/kanata/config.kbd`
→ `/etc/opt/kanata-main/kanata.kbd` (sha256 `05c94c31…ae4698`), Caps tap/hold
inline, excluding only `iRig BlueTurn Keyboard`, owning the Kinesis. The
[CONFIG receiver](/doc/input/kanata.md#composable-native-keymaps) in
`kanata.srv.pb` is deployed in the repo but **not adopted on this host** — the
live `/srv/kanata-main/bin` predates the CONFIG tooling. The retired-pipeline
cruft around it (alias-bearing `kanata-main.service`, apt-lane installer leaves)
was removed 2026-10-26/27 with before-copies under
`.test-agent/kanata-cruft-20261026/`.

This runbook prepared, then (after the rulings below) executed the adoption:

- Staging under fresh `.test-agent` roots was **executed and validated** on
  2026-10-27 (pass-through + Caps; evidence below). Nothing live was touched
  by that pass.
- The live handoff was **blocked on PREREQUISITE P1** until the 2026-10-27
  rulings; it is now commissioned — see P1 and the Handoff section.

## Rulings (2026-10-27, operator)

Recorded from operator direction in `opencode://ses_e9af7a661ffeaagXzuUaJeP4IM`
by `opencode://ses_e844b05e1ffeG3WXvgqXvD1Bzd`:

1. **Device policy — FRAME V2.** The frozen receiver frame gains an insertion
   sentinel inside its single `defcfg` (`;; compfuzor kanata defcfg-end`), and
   the device-exclusion roster becomes a **registered stanza** in a new
   `kanata/devcfg.d/` namespace — NOT content baked into the frame. The frame
   remains a frozen constant; kanata-blueturn contributes the roster stanza.
2. **Adoption extent — STAGE AND EXECUTE.** After staged verification passes,
   execute the live handoff per this runbook, including one deliberate
   restart of `kanata.service`.

# Prerequisites

## P1 — device policy: the frame v2 defcfg slot decision (RESOLVED 2026-10-27)

**RESOLVED by the rulings above.** The frozen receiver frame carries **no
device exclusions** — deliberately. The v2 frame's single `defcfg` gained the
`;; compfuzor kanata defcfg-end` insertion sentinel (column 0, like the base
sentinel: the anchored `--before` regexes match the whole line), and
`kanata-blueturn.srv.pb` now contributes the roster stanza
(`10-device-roster.devcfg.kbd`: `linux-dev-names-exclude ("iRig BlueTurn
Keyboard")`) through the new `kanata/devcfg` namespace. ONE-STANZA ROSTER
CONVENTION: one stanza lists all excluded devices; a second stanza setting
the same defcfg key collides in kanata's duplicate-defcfg check and rolls
back (the designed conflict signal). Disabling/removing the roster removes
main's exclusion — dual-capture risk returns deliberately. Frame shape,
convention, and the v1-seed migration note are owned by
[doc/input/kanata.md](/doc/input/kanata.md#device-policy-roster-frame-v2).

History: a second `defcfg` cannot arrive as an include, and this kanata
build (`1.12.1-prerelease-1`) has **no CLI device-filter option** — the
design option recorded in the [re-entry
sequence](/design/kanata-devices/reentry0.gpt61s.md#re-entry-sequence)
is the shape the ruling selected.

## P2 — block-in-file ≥ 1.0.2 on the target (already satisfied; verify by content, not label)

The receiver's processor needs `block-in-file` ≥ 1.0.2: 1.0.0/1.0.1 silently
no-op `--remove` for `;;` comment prefixes, breaking namespace reassembly.
Workhorse's `/usr/local/bin/block-in-file` is byte-identical to the fixed
v1.0.2 standalone (sha256 `d74801eb…3fd22`, the same bytes the
[deck guide](/doc/input/kanata-deck.md) records; source fix `28ecb58` *"Fix
block removal for custom comment prefixes"*). Two verification cautions:

- Its `--version` banner **still prints `1.0.0`** — the label is stale, the
  content is fixed. Verify by sha256 or by observing a stanza re-registration
  report `Removed: 1 files` (the staged run below did).
- An interactive user PATH resolves `~/.local/share/pnpm/block-in-file` (an
  `npx tsx` shim) first; it runs the same fixed source tree. For determinism,
  export `CONFIG_BLOCK_IN_FILE=/usr/local/bin/block-in-file` before
  registration/assembly commands.

## P3 — assembly-host tooling (already satisfied)

`node`, `bash`, `jq`, and `KANATA_BIN` (`/usr/local/bin/kanata`, sha256
`9c9b9f1f…e23b6`) must be reachable; the validate hook invokes `KANATA_BIN
--check`. All were exercised by the staged run.

## P4 — baseline record

Before any handoff, record the live baseline (hashes, link targets, service
states) — see step H1.

# Staging procedure (executed and validated 2026-10-27)

Fresh staged roots under the repo's gitignored scratch; parity with the
[deck staging profile](/vars/kanata-deck.yaml): materialization-only — nothing
is invoked against live paths, `BINS_RUN_BYPASS` fences the automatic CONFIG
assembly, and generated installers link/enable nothing unless called.

```sh
cd ~/src/compfuzor
STAGE=$PWD/.test-agent/kanata-main-adoption/staged
export CONFIG_BLOCK_IN_FILE=/usr/local/bin/block-in-file

# 1. receiver materialization (frame seeds via ETC_FILES once:true; 0644)
ansible-playbook -i 'localhost,' -c local kanata.srv.pb \
  -e SRVS_DIR=$STAGE/srv -e ETCS_DIR=$STAGE/etc \
  -e PKGS_BYPASS=True -e APT_BYPASS=True -e BINS_RUN_BYPASS=True \
  -e GLOBAL_BINS_BYPASS=True -e SYSTEMD_THUNK_BYPASS=True

# 2. Caps contributor materialization (etc-typed: bin/ lands under ETC too)
ansible-playbook -i 'localhost,' -c local kanata-caps.etc.pb \
  -e SRVS_DIR=$STAGE/srv -e ETCS_DIR=$STAGE/etc \
  -e PKGS_BYPASS=True -e APT_BYPASS=True -e BINS_RUN_BYPASS=True \
  -e GLOBAL_BINS_BYPASS=True -e SYSTEMD_THUNK_BYPASS=True

# 2b. BlueTurn roster contributor materialization (srv-typed; own config/
#     unit stay inert under materialization bypasses)
ansible-playbook -i 'localhost,' -c local kanata-blueturn.srv.pb \
  -e SRVS_DIR=$STAGE/srv -e ETCS_DIR=$STAGE/etc \
  -e PKGS_BYPASS=True -e APT_BYPASS=True -e BINS_RUN_BYPASS=True \
  -e GLOBAL_BINS_BYPASS=True -e SYSTEMD_THUNK_BYPASS=True

# 3. register Caps into the STAGED receiver (user-owned roots: no sudo).
#    The installer's donor path is baked at render time to the staged ETC tree.
$STAGE/etc/kanata-caps-main/bin/install-kanata.sh $STAGE/srv/kanata-main

# 3b. register the device roster (frame v2 devcfg namespace) the same way.
$STAGE/srv/kanata-blueturn/bin/install-kanata.sh $STAGE/srv/kanata-main

# 4. independent native validation of the published aggregate
/usr/local/bin/kanata --check --cfg $STAGE/etc/kanata-main/kanata.kbd
```

## Observed results (2026-10-27 pass — v1 frame, pass-through + Caps)

The evidence below is the original v1-frame staging pass. The v2 aggregate
(frame v2 + Caps + roster) was re-staged from scratch after the ruling before
any live action; its evidence is recorded in the execution record below.

- Both renders: `failed=0` (main `ok=112 changed=13`; caps `ok=93 changed=8`).
- Registration: `put: kanata/basemap/10-caps.base.kbd` → include fence passed,
  `kanata v1.12.1-prerelease-1 … config file is valid`, published to
  `$STAGE/etc/kanata-main/kanata.kbd`. The re-registration remove path reported
  `Removed: 1 files` — the ≥1.0.2 fix behaving (see P2).
- Step 4 again: `config file is valid`.
- Published manifest (self-contained — a Caps-only basemap registration emits
  no `(include` lines):

```text
(defcfg
  process-unmapped-keys yes
)

(defsrc)

(deflayermap (base)
;; main/basemap.d/0/10-caps.base.kbd start
;; source: …/staged/etc/kanata-main/kanata/basemap.d/10-caps.base.kbd
;; kanata-caps-main: Caps tap Escape / hold left Control
caps (tap-hold 100 100 esc lctl)

;; main/basemap.d/0/10-caps.base.kbd end
;; compfuzor kanata base-end
)
```

- The receiver keeps its registration record at
  `$STAGE/srv/kanata-main/etc/kanata/basemap.d/10-caps.base.kbd` (disable/enable
  bookkeeping target).
- **Live host untouched, verified after staging**: `/etc/kanata/config.kbd` →
  `/etc/opt/kanata-main/kanata.kbd` and `blueturn.kbd` →
  `/etc/opt/kanata-blueturn/kanata.kbd` unchanged; hashes still
  `05c94c31…ae4698` / `0052c3a7…ae53c9`; `kanata.service` and
  `kanata-blueturn.service` still `active` (PIDs 1157 / 971889).

## Re-staging for the v2 aggregate

P1 is resolved: after the frame v2 + roster contributor changes land, **repeat
the procedure above from scratch** (delete/rename the staged roots) — the
frame is `once: true`, so a v2 seed requires fresh roots. Verify the
aggregate carries the BlueTurn exclusion **inside defcfg** (a devcfg block
before the `;; compfuzor kanata defcfg-end` sentinel, not baked frame
content), that the Caps stanza sits inside the base form, that no other
content is present, and re-run step 4. Only a green v2 re-stage unblocks the
Handoff section. The v1-seed migration note (an already-seeded receiver keeps
working until a devcfg stanza is registered against it, then fails loudly)
lives with [the roster
convention](/doc/input/kanata.md#device-policy-roster-frame-v2).

# Handoff (commissioned by the 2026-10-27 extent ruling)

Explicit steps for the operator/parent session. Each registration below
**immediately replaces the on-disk aggregate** — it is not a deferred
enrollment ([migration guide](/doc/input/kanata.md#refresh-service-material-without-replacing-keymaps)).

- **H1 — Baseline and backup.** Record `sha256sum /etc/kanata/config.kbd
  /etc/kanata/blueturn.kbd`, `readlink` of both, and `systemctl show
  kanata.service kanata-blueturn.service -p ActiveState -p MainPID`. Copy the
  live main aggregate **and its link target** — `/etc/opt/kanata-main/kanata.kbd`
  (reached via `/etc/kanata/config.kbd`) — plus `/etc/opt/kanata-main/kanata.service`
  into `.test-agent/kanata-main-adoption/handoff-before/` with a provenance
  README (session ID, date). BlueTurn's `/etc/opt/kanata-blueturn/kanata.kbd`
  is never written by this runbook; hashing it is enough.
- **H2 — Materialize the live receiver.** Render with the documented
  preservation recipe (see [refresh without replacing
  keymaps](/doc/input/kanata.md#refresh-service-material-without-replacing-keymaps)):
  `KANATA_CONFIG_PRESERVE=True -e BINS_RUN_BYPASS=True -e
  SYSTEMD_THUNK_BYPASS=True -e PKGS_BYPASS=True -e APT_BYPASS=True -e
  GLOBAL_BINS_BYPASS=True` against live roots (no `SRVS_DIR`/`ETCS_DIR`
  override). **`-e DIRMODE=0755` is belt-and-suspenders now**: the framework
  default 0770 blocks the `_kanata` daemon from traversing
  `/etc/opt/kanata-main` (the 2026-10-27 execution hit exactly this — see
  the execution record; the seam is since fixed, so the playbook's
  declarative `ETC_PROP: mode 0755` governs the ETC tree on its own — the
  flag remains a harmless extra guard for any prop-less tree on a fresh
  host). This generates the CONFIG helpers in
  `/srv/kanata-main/bin`; `once: true` leaves the existing inline
  `kanata.kbd` untouched.
- **H3 — Swap the aggregate.** The old inline file has no `;; compfuzor kanata
  base-end` sentinel, so block assembly cannot adopt it in place (the area
  check fails and rolls back — the fence works in our favor). Swap
  deliberately:
  1. `sudo mv /etc/opt/kanata-main/kanata.kbd
     /etc/opt/kanata-main/kanata.kbd.pre-adoption` (H1 already copied it);
  2. re-render H2 — with the path now absent, `once: true` seeds the frozen
     **v2** frame (defcfg slot included) at mode 0644;
  3. render `kanata-caps.etc.pb` against live roots (same bypass flags);
  3b. render `kanata-blueturn.srv.pb` against live roots with the same
     bypass flags **plus `KANATA_CONFIG_PRESERVE=True`** (its own unit/config
     stay authoritative; the render only materializes the roster donor
     `10-device-roster.devcfg.kbd` and its installer — verify the unit and
     config hashes are unchanged after);
  4. register Caps: `sudo /etc/opt/kanata-caps-main/bin/install-kanata.sh
     /srv/kanata-main` — fence + `--check` validation runs **before**
     publication; on failure the prior aggregate stays and the step rolls back;
  4b. register the roster: `sudo /srv/kanata-blueturn/bin/install-kanata.sh
     /srv/kanata-main`. Each registration publishes a validated candidate, so
     after 4b the live aggregate is the staged-and-validated content (same
     blocks; `;; source:` lines point at the live receiver). The staged
     manifest is the pre-flight proof; these registrations are the swap.
  5. re-verify before restart: `sudo /usr/local/bin/kanata --check --cfg
     /etc/kanata/config.kbd`.
- **H4 — Link check.** `/etc/kanata/config.kbd` must already target
  `/etc/opt/kanata-main/kanata.kbd` (it does today). If anything ever left it
  stale, `sudo /srv/kanata-main/bin/install-links.sh` re-applies the plan
  (`policy: replace`) — otherwise do not invoke it.
- **H5 — Restart main.** `sudo systemctl restart kanata.service`. Registration
  is configuration-only; device-policy changes require the restart.
- **H6 — Verify.**
  - Manifest content: the live aggregate carries the Caps stanza inside the
    base form and the roster block (BlueTurn exclusion) inside defcfg, and
    nothing else.
  - Physical: Caps tap → Escape, hold → left Ctrl on a real keyboard (parser
    success does not establish feel).
  - BlueTurn exclusion: inspect main's post-restart journal —
    `journalctl -u kanata.service --since <restart time> | grep -iE 'regist|device|event'`
    — main's device-registration lines must **not** name the iRig BlueTurn or
    its event node; `journalctl -u kanata-blueturn.service --since …` must
    still show that unit registering it.
  - No dual capture: the BlueTurn's event device appears in **exactly one**
    unit's registration lines across the two journals (or in main's open fds
    via `sudo ls -l /proc/$(systemctl show -p MainPID --value kanata.service)/fd`);
    Kinesis appears only under main (unchanged ownership).
  - Record: new `sha256sum /etc/kanata/config.kbd`; `/etc/kanata/blueturn.kbd`
    hash must still be `0052c3a7…ae53c9`; both services `active`.

# Execution record (2026-10-27, ses_e844b05e1ffeG3WXvgqXvD1Bzd)

Executed per the extent ruling, hours after the v2 changes landed.

**Re-stage (fresh roots):** all three renders `failed=0` (main `ok=112
changed=13`, caps `ok=93 changed=8`, blueturn `ok=111 changed=15`); the v1
staging evidence moved to `staged-v1/`. Roster then Caps registered through
the real installers — each `config file is valid` before publication — and
the independent `--check` passed. The staged manifest: roster block inside
defcfg (exclusion + device), Caps stanza inside the base form, nothing else.

**H1:** before-copies under `.test-agent/kanata-main-adoption/before-live/`
(inline aggregate + main unit + blueturn config/unit/drop-ins + baseline
hashes/states). Baseline: main `05c94c31…ae4698` PID 1157; blueturn
`0052c3a7…ae53c9` PID 971889.

**H2–H3:** live renders with preservation left the inline aggregate
untouched; CONFIG tooling materialized under `/srv/kanata-main/bin` and
`/etc/opt/kanata-main/{config,kanata,config.spec.json}`. The inline file
moved to `kanata.kbd.pre-adoption`; the re-render seeded the v2 frame
(0644, parses); caps + blueturn rendered live (blueturn's own unit, config,
and drop-ins byte-identical after — hashes verified); Caps then the roster
registered with `sudo` (`CONFIG_BLOCK_IN_FILE` pinned), each publishing a
validated candidate. Pre-restart `--check --cfg /etc/kanata/config.kbd`
passed. Live aggregate: `52eefa2e…53fc6c48`, identical to the staged proof
modulo `;; source:` paths.

**H5 — one deliberate restart, with an incident.** The first start
crash-looped: **the live render had applied the framework's default DIRMODE
0770 to `/etc/opt/kanata-main`** (group `rektide`), so `_kanata` could not
traverse to its config — "Could not find the config file", `Restart=on-failure`
retrying every 5s. The deck profile's `DIRMODE: 0755` exists for exactly
this ("daemon traversal"); workhorse's 755 predated the render. Repair:
`sudo chmod 0755 /etc/opt/kanata-main` (plus the same for
`/etc/opt/kanata-blueturn` and `/etc/opt/kanata-caps-main`, which the day's
renders had also left at 0770) — main came up green on the next retry, total
outage ≈2.5 minutes of missing main remap (keyboard input itself never
stopped; blueturn untouched throughout). **Follow-up owed:** live renders
must not regress ETC traversal (pass `-e DIRMODE=0755` or fix the framework
default for daemons reading ETC) — `ETC_PROP.mode 0755` on the playbook did
not preserve it.

**Follow-up resolved (2026-10-27, ses_e840c6e87ffe5NFc3M3CzUDYUK).** The
seam is identified and fixed; `ETC_PROP` now governs. Root cause (reproduced
in scratch against the exact live-shape render — pre-existing 0755 ETC root,
default DIRMODE, preservation recipe; the ETC root came out 0770 before the
fix, 0755 after): directory creation resolved mode from the *creating*
family instead of the *owning* family. The CONFIG subsystem contributes the
config output's parent directory — the ETC root itself — plus its remote
input dirs as absolute `DIRS` entries, and the DIR-rooted "Create ROOT
subdirs" task applied per-item > ROOT-family prop > DIRMODE, so bare DIRMODE
0770 re-moded the existing `/etc/opt/kanata-main` while its `ETC_PROP.mode`
sat invisible. `/etc/opt/kanata-caps-main` (etc-typed: DIR *is* the ETC
root) took 0770 from the unconditional fs_base/link_plan DIR creation the
same way. The once/parent stat-guard machinery was already correct — it was
not the writer. Fix: a path-aware `prop_for` resolver
(library/filter_plugins/family_prop.py) makes fs_hierarchy's subdir and
artifact-parent creation plus fs_base and link_plan resolve
mode/owner/group as per-item > owning-family PROP > creating-family prop >
DIRMODE/OWNER/GROUP — prop-less deployments keep the exact prior DIRMODE
behavior (verified: the /srv tree still lands 0770, and a caps render
without the prop still lands 0770). `kanata-caps.etc.pb` now declares
`ETC_PROP: mode "0755"` like every other kanata receiver. Regression fences:
tests/integration/fs_hierarchy_prop_mode.test.py (minimal cross-family
shape, fs_base/link_plan shape, and this playbook's live-shape render —
verified failing on the pre-fix code at the incident assertion) and
tests/filter_plugins/family_prop.test.py; kanata_config,
kanata_source_services, fs_hierarchy_once_guard, container_profile, links,
and action_placement suites all green after the change.

**H6 verification:**
- `config file is valid`; service `active` (new PID after restart;
  blueturn PID 971889 unchanged — never restarted).
- Main's registration list names Kinesis (event3/4), Keychron, etc. — **no
  iRig BlueTurn**; its 11 open input fds include no pedal node.
- The pedal itself was BLE-idle (its `/dev/input/event26` node absent, as
  its config predicts); blueturn's journal shows it ignoring every non-pedal
  device during the restart churn and it owned the pedal at event26 when
  last connected — single capture by filter on reconnect.
- `/etc/kanata/blueturn.kbd` still `0052c3a7…ae53c9`; both `/etc/kanata`
  symlinks intact; caps stanza at manifest line 24; roster block inside
  defcfg; receiver bookkeeping links (`basemap.d/10-caps.base.kbd`,
  `devcfg.d/10-device-roster.devcfg.kbd`) match the published manifest.
- Private status endpoint answers through blueturn's namespace:
  `current active layer: base`.
- `systemctl daemon-reload` run once after the restart so the loaded unit
  matches the re-rendered on-disk unit (diff: two `RequiresMountsFor=` lines
  added since Oct 13 — no-ops on workhorse).
- **Manual checks outstanding:** physical Caps tap→Escape / hold→Ctrl feel;
  pedal keypresses after it wakes.

**Rollback readiness:** `before-live/` copies + `.pre-adoption` twin remain;
restore `before-live/kanata.kbd` to `/etc/opt/kanata-main/kanata.kbd`
(0644), restart main, optionally disable both receiver inputs (below).

# Rollback

1. Restore the pre-adoption bytes: `sudo cp
   .test-agent/kanata-main-adoption/handoff-before/kanata.kbd
   /etc/opt/kanata-main/kanata.kbd && sudo chmod 0644 …` (H1's backup; H3's
   `.pre-adoption` twin may also still sit beside it).
2. The restored inline file is sentinel-less: any future automatic or explicit
   block assembly fails its area check and rolls back **without touching it** —
   rollback is self-fencing. Optionally also withdraw the receiver bookkeeping
   so state matches bytes: `sudo /srv/kanata-main/bin/config-remote.mjs disable
   kanata/basemap 10-caps.base.kbd` and `sudo /srv/kanata-main/bin/config-remote.mjs
   disable kanata/devcfg 10-device-roster.devcfg.kbd` (disable, not remove —
   reinstallation retains disabled state; see the [ordering rules](/kanata.srv.pb)).
3. `sudo systemctl restart kanata.service`; verify inline Caps behavior, the
   BlueTurn exclusion (the old config carries it), and hashes against
   `handoff-before/`.
4. BlueTurn's instance was never written by this runbook; nothing to roll back
   there. Receiver material remaining under `/srv/kanata-main` and
   `/etc/opt/kanata-caps-main` is inert while unregistered/disabled.

# Boundaries

- [design/kanata-layer-control](/design/kanata-layer-control/index.md) is a
  **different effort** — an external file-driven layer-overlay engine on a
  native-source kanata variant. It is neither a prerequisite nor a consumer of
  this adoption; do not conflate its source variant with the deployed
  `/usr/local/bin/kanata`.
- Kinesis ownership is unchanged: today's main captures it; the receiver frame
  does not exclude it. Only the BlueTurn exclusion is policy-relevant here.
- Dial stays off (`KANATA_DIAL_ENABLED=false` default); the BlueTurn
  three-layer fixture remains staged and inert; `interception-tools.srv.pb` is
  retired from the repo (this host's apt-lane leaves removed 2026-10-26;
  packages remain installed pending a separate operator decision).
