---
type: Report
title: Clean seedctl A-to-B and same-machine OVMF qualification
description: Guest and offline selector evidence for derivatives of clean-build run NJWsWp.
resource: /tests/integration/seedctl-clean-qualification.gpt62sol.md
status: active
generated: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-22}
sources:
  - resource: 'opencode://ses_df9473b47ffeBpmjQRK58D1fUk'
    title: Cold-bound v2 rehearsal on a toolkit-only derivative of the clean desktop
  - resource: 'opencode://ses_dfa710edbffeVfs38NZ9hMvn3v'
    title: Clean-build handoff, guest proof runs and offline update evidence
  - resource: /tests/integration/seedctl-guest-proof.md
    title: Saved-plan and independent boot harness and its artifact format
  - resource: /doc/mkosi/seedctl-update.md
    title: One-command cold-copy rehearsal and proof-backed selector policy
---

# Clean seedctl guest qualification

This downstream run uses the clean-build handoff
`.test-agent/seed-clean-build/run.NJWsWp/handoff.json`. Its build source is
`fbcbeca07e12ac78f93ae370c2728e23e288c4a8`; the declared 32 GiB golden A SHA-256
is `b0ff0cb947d6512c083598e5150f7bda14a02fb4bef8a81b3815dd531677456d`.
The update input is the handoff's G2 RO sender with its G1 RO sibling as
incremental parent, and the handoff's unmodified G2 ESP bundle. The A/B VMs
use different stable NVMe serials (`CLEAN-NJWSWP-A`, `CLEAN-NJWSWP-B`), new
OVMF variables per boot, no NIC, and the normal ESP pin. This host has no
`/dev/kvm`; all VMs used QEMU TCG. No older fixture is evidence for this run.

Private artifacts are in `.test-agent/seedctl-guest-proof/clean.NJWsWp.g0nmK0/`
in the checkout. `handoff-copy.json` is the build handoff; `offline.sh` and
`downstream.sh` are the run-local replay commands. The golden A was reflinked
before testing. A blank sparse B, and only derivatives of these images, were
writable. The updater consumes both original RO sender roots without writing
them. The harness keeps logs in private directories; do not publish images,
machine identifiers, or raw guest logs.

## Original clean run: install and first boot passed; update refused

`golden-A-check.log` verifies SHA-256 for both the build's golden A and the
read-only input reflink. `install-clean.stdout` names
`clean-build-install-1l_fbmim/`. The `a-install` guest identified A's actual
root ID 257 and EFI-selected G1 kernel, laid out B from a blank disk, and saved
live plan
`install-v1-aee2d4067c060fbeafe229ab393021a42b62ec523dc75779d5bf082190d2b63d`
for target GPT `d7e36023-b47b-4f77-bc11-dd7abccabfe0`. Its send UUID
`3cfdaf28-50b2-8e45-8c2c-4bff1a912bdc` is the original G1 sender from the
build handoff; the plan selects `root/desktop/amd64/20261122-qualification-g1`
and `debian-7.3.4+deb14-amd64.conf`. That plan alone is not boot evidence.

The A guest then sent **7,136,162,879 bytes** (plain Btrfs protocol 2).
`a-install-received.json`, `a-install-ready.json` and
`a-install-selected.json` agree on the plan and attempt
`c511689b-4ce5-4318-ae48-e3fd2368525b`, and each reports mount teardown.
The guest emitted its run-specific PASS and QMP recorded a guest poweroff.
The host checker initially refused at the **post-A, pre-B** comparison:
`current.entry` is the `loader/entries/...` path, while firmware reports
the basename, which is represented by `current.pin`. The checker now
validates both fields separately. Verified the retained A receipts with
the corrected comparison, then used `probe` on the exact provisioned B
instead of replaying the 7.1 GB receive. The A VM took about 35 minutes
under TCG. `install-tcg-deadline.log` records a bounded safety extension of
the host wait while the transfer was in flight; QEMU actually shut down
within the original 40-minute limit.

`g1.stdout` names `clean-build-probe-4zxsq8kp/`. Its real B-alone G1
verdict (`verdict.json`) used fresh firmware variables and a different NVMe
serial from A. The actual root ID **257**, root UUID
`97bc0d3f-8772-6645-9e4e-bf23c0ba89a9`, slot
`root/desktop/amd64/20261122-qualification-g1`, kernel
`7.3.4+deb14-amd64`, and actual EFI entry
`debian-7.3.4+deb14-amd64.conf` matched the A selection. A and B had distinct
initialized machine IDs, GPT IDs, filesystem IDs, root slot IDs by UUID,
and ESP partition IDs. B's independent PASS followed a recheck of both
normal selectors and was followed by QMP-confirmed guest shutdown.

The direct `update receive` from the original clean G2/G1 roots refused
before writing the target: the original sender's G1 creation/send
transaction was `1312960`, but the B receive from A retained that G1's
stream UUID with A's local send transaction `15`. Both coordinates are
required to identify a Btrfs incremental parent. Neither changing B's
metadata nor relaxing the transaction check would verify this delta. The
run used a separate derivative of the actual A that installed B as a
relay. It receives the original clean G2 incrementally from the original
G1 on A's matching parent, then sends on to B with that same A-local G1
parent. The first relay-to-B send also refused without sending a stream:
Linux rejected the send ioctl on a read-only loop mount (`EROFS`). The
relay is therefore mounted writable on its disposable backing file, while
both source **subvolumes** remain read-only. No selector changes or
transport acceptance were inferred from either refused B attempt.

The corrected relay passed both native incremental sends. See
`offline-relay.fgcDfq/replayed-g2.json` and
`offline-prepare.X4f69L/received.json`. B accepted **119,564,131 bytes**,
recorded the clean G2 stream UUID `953915d9-5e2f-a34b-91e7-4dbdb9c396be`,
and advanced the independent RO tip to `replication/g2-ro`. Its next
command, `update prepare`, refused during device-policy preflight:

```text
seedctl: same-machine-v1: /etc/wpa_supplicant: network layout not supported
```

Both clean sender roots contain only three `wpasupplicant` package-owned
helper scripts there (`action_wpa.sh`, `functions.sh`, `ifupdown.sh`). All
three match the dpkg-recorded conffile checksums in both roots. The policy
nevertheless refuses any nonempty `/etc/wpa_supplicant`, before creating a
candidate. A separate cold, read-only `after-refusal.json` confirms root
default 257, unchanged G1 ESP pin, a checked matching pair, no pending
switch, no candidates, and the newer independent RO tip. There is no
prepared image for `update rehearse`, no bridge receipt, no G2 selection or
normal G2 boot, and no rollback boot or cross-slot continuity verdict.
The G1 probe confirmed initialized identity; offline evidence lists modes
for existing machine ID, D-Bus alias, hosts, locale, and SSH host keys,
without publishing their values. Neither network policy nor the projected
roots were edited to force a pass.

## Versioned clean derivative: narrower device-policy checks

The host and candidate use the revised policy from `f2dc336e`. It checks the
actual archive payload, not the mutable dpkg conffile database: the clean
build's locked `wpasupplicant` `2:2.11-7` amd64 `.deb` matched SHA-256
`9047c31efebe502440b7f3ed7099efc7a34061aca03ef3f500ad958261d5c5c4`.
The three helper paths, trusted SHA-256 values, and exact modes are pinned.
Each root is checked independently. The code neither executes nor copies
these helpers; it still refuses extra paths, links, changed bytes, metadata
changes, and Wi-Fi configuration.

Two intermediate received derivatives were refused before candidate staging.
V1 exposed only an empty `root:root` `0700` `var/lib/iwd/hotspot` in the
observed no-NIC G1, not a profile. The supported exception checks the private
parent and empty child without copying either. V2 exposed OpenSSH's actual
`ssh_host_mldsa44_ed25519_key` pair; the policy now preserves only this exact
additional pair name under the existing byte, ownership, permissions and
complete-pair checks. The updater still refuses iwd profiles and unknown SSH
host key layouts. The private `vendor-proof-v1/` and `vendor-proof-v2/`
logs preserve those two results.

V3 is **not an unmodified clean build**: it was rendered as
`g2-vendor-helpers-v3-ro` before prepare, on a private A relay derived from the
clean G2 receive. The only changed regular file was
`opt/compfuzor-toolkit/seedctl/same-machine.ts`, SHA-256
`23729aab86cea5faf923839b8fcbf8631c4255f4bf020fc20433a7e8d782d4f1`
→ `ab430f0a5e14c8ee9fd5ab7ac6ccdf69ea708496658c6036f27a1751908c07b3`;
its containing directory timestamp changed. `vendor-proof-v3/sender-delta.log`
is a read-only `rsync -aHAXnic` comparison. The original G2 ESP bundle,
kernel/initrds, clean sender snapshots, and G1 boot evidence were unchanged.
The V3 receive bound the real clean relay G1 parent; `prepare` accepted it
as candidate `d2d472b4-cfa0-436e-995d-8d38868927dc` without changing selectors.
The stock one-command rehearsal refused at the guest `probe` stage. A
second diagnostic trial only routed the same volatile probe's stderr to a
private serial log; it booted the expected candidate root and confirmed the
specific refusal was `bridge boot-sensitive root inputs drifted`. No proof
was taken from either trial. The clean desktop starts services that write
under `/etc`: Samba's `smbd` pre-start regenerates the AppArmor share
snippet, and TuneD writes its selected-profile and modprobe files. V4 is a
separately rendered test profile that masks `smbd.service`, `tuned.service`
and `tuned-ppd.service` before snapshot/receive/prepare. Nothing was excluded
from the projection to make those changes pass; the masks are in the
projection. The V4 result does not exercise these services, and does not
qualify the full unmodified desktop profile. `vendor-proof-v4/sender-delta.log`
records only those three symlinks to `/dev/null`, the same toolkit file
change, and the two parent directory timestamps.

The unchanged one-command `seedctl update rehearse` then **passed** on the
V4 private cold prepared copy. `vendor-proof-v4/rehearsal/bridge-9IZbgR/`
contains the real `bridge.json` and `selectors.json` for candidate
`cea506a1-fd2c-4d96-b683-b76281983f7e`. The clone booted root ID **259**
(UUID `58f3efeb-8e81-794b-a78a-8519a9f1eae1`) with the actual G1 kernel
`7.3.4+deb14-amd64` and EFI entry `debian-7.3.4+deb14-amd64.conf`. The
guest reported `deviceConfig: matched`; QMP confirmed guest shutdown.
Before and after the rehearsal, the private input still had G1 root default
257 and the same G1 pin. The clone was set to root 259 with a byte-identical
ESP before boot. No diagnostic wrapper or injected test policy was used for
the passing bridge receipt.

`update select` used that receipt with `--policy ovmf-rehearsed-v1` on the
untouched prepared B derivative. `offline-select.3CIZL7/forward.json`
records `selected`/`forward`; the subsequent B-alone boot used fresh OVMF
vars and the normal pin. Rollback used a reflink of the exact image that
had just booted G2, not the preboot image. Both independent guest proofs
checked the EFI-selected entry, root ID/UUID, kernel, the selected pair's
closure, and privately compared both slots' device profile:

| Independent B boot | Slot | Root ID | Kernel | Actual EFI entry | Private comparison |
| --- | --- | ---: | --- | --- | --- |
| `clean-derivative-probe-hedattij` (G2) | `root/desktop/amd64/20261123-vendor-helpers-v4` | 259 | `6.12.107+deb13-amd64` | `debian-6.12.107+deb13-amd64.conf` | `next` matched `old` |
| `clean-derivative-probe-fdqtvc8u` (rolled-back G1) | `root/desktop/amd64/20261122-qualification-g1` | 257 | `7.3.4+deb14-amd64` | `debian-7.3.4+deb14-amd64.conf` | `old` matched `next` |

Both probes matched the original B's machine identity, GPT, root
filesystem and EFI partition. The comparison checked supported device
configuration, aliases, host keys, modes and absence without publishing
their values. In the rollback guest it loaded the tested policy from the
read-only view of the received G2 slot; G1's own toolkit was not changed.
`offline-rollback.qdiOia/after.json` shows the G1 selectors checked and
committed, no pending switch, and the newer independent RO tip still at
`replication/g2-vendor-helpers-v4-ro`. Both guests powered off cleanly.

For consumption, rebuild from the pinned inputs with the fix or render a
fresh, separately identified candidate before `prepare`, as this test did.
A host-only upgrade is insufficient: the candidate's installed guest kit
runs `bridge-probe`. Do not edit a prepared projection or reuse its old
proof after changing the candidate.

## Cold-bound v2 derivative, without service masks

The follow-up uses private run directory
`.test-agent/seedctl-guest-proof/cold-v2.NJWsWp.Zb9ZCY/`. A was a reflink of
the verified clean relay; B was a fresh reflink of the original B-alone G1
probe, not of V3 or V4. A read-only `rsync -aHAXnic --delete` comparison
(`render.path` → `sender-delta.log`, from rendered to original) found only
the required toolkit updates: `cli.ts`, `pair.ts`, `same-machine.ts`,
`update.ts`, and the host-rehearsal module and guest script added to the kit.
Neither Samba nor TuneD was masked or reconfigured. The original clean
G2 kernel, initrds, ESP bundle and package payloads were reused. No physical
device or prior artifact was mounted writable.

The rendered kit used the implementation checkpoint `db15c025`; the later
`5d3bba01` annotations satisfy isolated TypeScript declarations and do not
change the executed checks or the on-disk schema.

`prepare.path` points to the receive and ready records. The real incremental
receive transferred **119,688,498 bytes** from the matching relay G1 parent
to `replication/g2-cold-v2-ro`. V2 prepared candidate
`82d07452-a783-43aa-bb3f-3eb652c6905d` at root ID **259** and generation
**83**, while leaving both original G1 selectors unchanged.

The unmodified one-command rehearsal passed in **478.986 s** under TCG.
`rehearse.json` points to `rehearsal/bridge-7f0b55e4-28ac-44e7-a6a9-0e108f50a95d/`'s
`bridge.json` and `selectors.json`. Before the guest started, the host
rechecked the prepared evidence and closure, put root ID 259 on the cold
copy, and read back the same whole-ESP bytes. The original stayed at ID 257
with the G1 pin through both reads. The v2 guest verdict matched the host's
run and ready fingerprint, reached `multi-user.target`, and reported the
actual entry `debian-7.3.4+deb14-amd64.conf`, kernel `7.3.4+deb14-amd64`,
root ID 259 / UUID `d390e34c-eb3a-cf49-9d22-209e59434f50`, and the EFI
ESP partition and Btrfs filesystem IDs from the ready target. Supported
identity and device configuration matched privately; QMP confirmed guest
shutdown. The rehearsal did not change the guest's stock service policy.

`update select --policy ovmf-rehearsed-v2` consumed the real receipt on the
same untouched `B-prepared.raw` supplied to rehearsal (**5.163 s**, including
offline mounts and status readbacks). `select.path` → `forward.json` records
`selected`/`forward`, ID 259 and the new entry. On a separate reflink of
that image's *preselection* state, `refusals.log` records four proof
refusals (wrong kernel, wrong EFI entry, wrong root ID, and the guest JSON
without cold evidence). The focused framed-channel tests also reject each
wrong observation independently. With the unedited real proof, writing a
new ordinary `/var/lib/cold-candidate-edit` in the candidate and flushing
made select refuse as modified after preparation. Each case read back the
same default root, pin, entry bytes and committed journal and no pending
intent. The refusal test did not alter the original used for selection.
On that changed derivative even a new `rehearse` refused at the cold
slot/generation check, before guest startup; it emitted no receipt and
left its private work directory empty (`rehearse-refusal.stderr`).

G2 then booted alone via the normal pin and fresh OVMF variables
(**283.817 s**). `clean-derivative-probe-o02q87kp/verdict.json` records
actual kernel `6.12.107+deb13-amd64`, EFI entry
`debian-6.12.107+deb13-amd64.conf`, root ID 259 / UUID
`d390e34c-eb3a-cf49-9d22-209e59434f50`, matching disk/ESP/Btrfs IDs,
private continuity (next matched old) and QMP guest poweroff. The run-local
volatile probe only observed services and file metadata, without starting,
masking, overriding or reconfiguring services. On G2, `smbd`, `tuned` and
`tuned-ppd` were loaded and `active/running`, each with `Result=success`
and `ExecMainStatus=0`. The generated Samba AppArmor share snippet was
absent cold and 194 bytes after boot; TuneD's `active_profile` and
`profile_mode` went from zero to 9 and 7 bytes respectively, and
`/etc/modprobe.d/tuned.conf` was rewritten from 674 to zero bytes.
See `cold-generated.log` and the `qualification-*` marks in the private
G2 serial log. The G2-only boot is not a valid bridge: the actual guest
bridge probe refused that new-kernel/new-entry tuple and emitted no verdict.

Rollback used a reflink of **that booted G2 disk**, with its ordinary
generated-file writes present, not the preboot selected image. It passed
in **5.360 s** (offline mounts and status included). `rollback.path` →
`rollback.json` and `after.json` record an old pair selected, both entry
closures kept, no pending switch and the independent RO tip unrewound.
The cold RW generation was **83**; status before rollback read **100**.
Two more private copies of this booted G2 also passed interrupted-rollback
`recover restore` after the old pin flush and `recover finish` after the
old root flush (`fault.path` → `postboot-restore.*`, `postboot-finish.*`).

The rolled-back image then booted B alone under fresh OVMF variables in
**356.540 s**. `clean-derivative-probe-r478rxic/verdict.json` records the
actual G1 kernel `7.3.4+deb14-amd64`, EFI entry
`debian-7.3.4+deb14-amd64.conf`, and root ID 257 / UUID
`97bc0d3f-8772-6645-9e4e-bf23c0ba89a9`, with the same disk, ESP, root
filesystem and machine identity as the initial B-alone boot. The declared
device comparison matched in the opposite direction (old matched next) and
QMP confirmed guest poweroff. The volatile verifier read the v2 journal
with the checked G2 toolkit through a read-only view; the old G1 kit was
not replaced. The real bridge probe also refused this normal G1 boot: the
old kernel and EFI entry were right for the bridge, but the actual root
was the old slot. It emitted no bridge verdict.

Separately the v2 maintenance kit could read and roll back a private
reflink of the historical V4 booted G2 image with a v1 committed receipt
(`legacy.path` → `rollback.json`, `after.json`). This is journal
compatibility evidence, not additional stock-service boot evidence. A
private V4 ready copy refused new rehearsal before guest startup
(`rehearse-legacy-refusal.stderr`). The
native first-install/selector-fault suite passed (`native.log`), and the
four privileged device-policy tests passed including the locked `.deb`.

All twelve native update fault/refusal cases passed on separate cold copies
of the prepared and selected v2 image, using the real one-command proof
(`native-fault.path` → `faults.log`). Missing ESP boot bytes, stale cold
candidate and a full ESP refused without selector changes. Renaming the
old kernel's module directory **in G2**, while preserving both endpoints'
own boot inputs, specifically refused rollback. Forward and rollback
SIGKILLs covered their selector prefixes, finish and restore, terminal
decision refusal and a third pin state. These are process-failure tests,
not power-cut simulations.

## Observed preflight boundaries

- The first clean run never started a VM: QEMU could not open a copy of a
  mode-0400 input read-write. The harness now makes only its destination copy
  mode 0600. `install.stdout` names this failed run.
- The next clean run booted A through EFI, reached the volatile root probe,
  and cleanly powered off after a false inventory rejection. The guest's
  swap used `/dev/zram0`, which `lsblk` reports as type `disk`. The harness
  now ignores only kernel zram devices, not undeclared non-zram disks or
  loops. `install-retry.stdout` names this failed run; the channel is
  `FAIL disk-inventory`, not a boot qualification.
- Unprivileged libguestfs preflight failed with the host's active 7.1 kernel:
  its module metadata was not readable by the unprivileged account. The
  available 6.17 Liquorix kernel's compressed modules also failed to load
  in supermin's minimal initrd. A private copy of the 6.17 modules, decompressed
  and indexed with `depmod -b`, passed a separate blank-disk
  `guestfish` read/write/shutdown with `SUPERMIN_KERNEL`,
  `SUPERMIN_KERNEL_VERSION`, and `SUPERMIN_MODULES` pointing to it. See
  `appliance-check/plain.stdout`. This only qualifies the appliance setup,
  not the update bridge. No host packages or module files were changed.

## Scope

This is an amd64 OVMF disk-pair proof, not a physical boot, Secure Boot,
desktop workload, storage power-cut or bit-reproducibility test.
