---
type: Guide
title: Qualify a seedctl install and boot on private OVMF disks
description: Run a saved-plan install from a cold seed image and verify the normal boot of an independently attached destination.
resource: /tests/integration/seedctl-guest-proof.md
status: active
generated: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-22}
sources:
  - resource: 'opencode://ses_de9002d93ffefmdhxT82C27yBj'
    title: Seedctl validation lane, step 0; promoted the twenty-line stock-service read-out and wrong-bridge probe from scratch into the committed harness
  - resource: 'opencode://ses_dfa710edbffeVfs38NZ9hMvn3v'
    title: Reusable volatile OVMF guest proof and clean-build integration
  - resource: /doc/mkosi/toolkit.md
    title: Managed saved-plan installation and exact stop semantics
  - resource: /doc/mkosi/seedctl-update.md
    title: Prepared updates and proof-backed pair switching
---

# OVMF guest proof

Run on amd64 Linux as an ordinary user with Python 3, QEMU, GNU coreutils,
`losetup`, and Debian-style OVMF (use `--ovmf-dir` if needed). The guest needs
the installed seedctl kit, systemd SMBIOS credentials and debug generator,
`multi-user.target`, `efi.mount` and a usable `virtio_console` driver. Use
trusted, cold raw **files**, detached from all VMs and host loops. There is
no host mount or physical device in the harness. It checks host loop
association and copy stability but cannot exclude an uncooperative writer.
Both inputs are opened read-only and copied into an owned mode-0700 run.

```sh
umask 077
work=$(mktemp -d "$PWD/.test-agent/seed-proof.XXXXXX")
truncate -s 32G "$work/blank.raw"
proof=tests/integration/seedctl-guest-proof.py
install=$(python3 "$proof" install --evidence clean-build --work-dir "$work" \
  --a /absolute/cold-golden-A.raw --a-serial SEED-PROOF-A \
  --b "$work/blank.raw" --b-serial SEED-PROOF-B \
  --generation 20261122 --tag proof-g1 --timeout 7200)
jq . "$install/verdict.json"
```

`--evidence` is the operator's provenance declaration, not build attestation.
Use `--evidence fixture` for pre-existing fixtures and `clean-derivative`
for a separately versioned change to clean build inputs. Blank B is laid out in A;
use `--prelaid` to skip layout for an already formatted *empty* seed GPT.
Any existing B is protected by the copy. Update the resulting
`$install/B.raw`, not the blank input; the output B includes its actual first
boot and initialized machine identity. A uses one reviewed plan and one
attempt through `received → ready → selected`, with managed mounts released at
each boundary. Use a longer explicit timeout for large full sends under TCG;
the same per-VM limit covers the initial boot and all install boundaries. Allow local disk space
for sparse copies and guest writes; reflinks are used when available.

For [update and rollback](/doc/mkosi/seedctl-update.md), use `probe` against
each cold selected disk. The G2 tuple comes from the reviewed prepare record,
not from a boot inferred to have succeeded; the unchanged identity fields
come from the first B boot. After G2, if qualifying rollback on the exact
image that booted, run rollback on `$g2/B.raw` rather than on the cold forward
input (the probe booted a copy). Detach all owned loops before invoking a probe.

```sh
jq --slurpfile ready ready.json '.observed | .selection = "next" |
  ($ready[0].binding.next) as $n | .rootId = $n.slot.id | .rootUuid = $n.slot.uuid |
  .slot = $n.slotPath | .kernel = $n.boot.kernel | .entry = $n.boot.id' \
  "$install/verdict.json" > "$work/g2.json"
g2=$(python3 "$proof" probe --evidence clean-build --work-dir "$work" \
  --b /absolute/cold-forward-B.raw --b-serial SEED-PROOF-B --label b-g2 --expect "$work/g2.json")
# Roll back $g2/B.raw offline; detach it before this probe.
jq '.observed | .selection = "old"' "$install/verdict.json" > "$work/rollback.json"
g1=$(python3 "$proof" probe --evidence clean-build --work-dir "$work" \
  --b "$g2/B.raw" --b-serial SEED-PROOF-B --label b-g1-rollback --expect "$work/rollback.json")
```

An expectation contains `diskGpt`, `rootId`, `rootUuid`, `slot` (without an
initial slash), `kernel`, `entry` and `selection` (`first` install, `next`
update, `old` rollback). `machineIdSha256`, `fsUuid`, `espPartUuid` and
`serial` are optional additional expectations. Update probes also compare
both slots according to `same-machine-v1`, privately checking bytes, modes,
supported aliases and absence. No key or credential bytes or digests are
serialized. Keep even the machine-ID hash and metadata private.

Each VM gets a new OVMF vars file, no NIC, and the ESP's normal pin. The
one-shot script and units come from volatile SMBIOS credentials, not an
embedded fixture probe or any patch to the projected root. The guest reads
the EFI-selected entry and ESP PartUUID, live Btrfs slot and kernel, then
rechecks the committed pair using separate read-only Btrfs ID-5 and ESP views.
It then reads out the stock services `smbd`, `tuned` and `tuned-ppd` and the
files they generate (stage `desktop-services`), and, when a v2 candidate kit is
present, requires `update bridge-probe` to refuse a guest that did not boot the
bridge, with no verdict written (stage `wrong-bridge-runtime`). Those twenty
lines ran only in a scratch copy of the harness until 2026-11-26 and have not
been exercised by a committed run since.
B boots with just its declared NVMe serial. Success requires a run- and
phase-specific verdict over virtio serial and a QMP guest shutdown. Exit
zero, an offline pair readback, or a serial console boot banner alone do not
pass. This is not physical firmware, Secure Boot, or workload qualification.

The command prints its private output directory (one stdout line). It keeps
`inputs.json`, the copied images, and each phase's `*-qemu.argv.json`,
`*-vars.fd`, `*-serial.log`, `*-qmp.jsonl` and `*-channel.log`; the latter
contains the framed verdict and JSON records. Parsed guest artifacts are
named `<phase>-<record>.json`: `live`, the A layout/inspect/show/boundaries,
and the B `status` and (for update probes) `continuity`. Host comparison
writes `expected.json` and a `seedctl-guest-proof-v1` `verdict.json` only
after every gate. If it refuses, see `failure.json` and the phase logs. An
interrupted install is not resumable from the host: review the failure and
use fresh copies for another qualification run.
