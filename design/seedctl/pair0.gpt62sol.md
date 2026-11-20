---
type: Report
title: Seedctl E — choose the first boot pair on purpose
description: First-install selector ownership, deliberate stops, recovery boundaries and disposable rehearsal for the later updater.
resource: /design/seedctl/pair0.gpt62sol.md
status: active
generated: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-20}
sources:
  - resource: 'opencode://ses_e04e5e096ffebvxZCZN2WfrSeK'
    title: Implementation, disposable faults, and OVMF rehearsal
  - resource: /design/seedctl/pair-qualification0.gpt62ast.md
    title: Milestone 3 acceptance, and update and rollback gates
  - resource: /design/seedctl/planning0.gpt62sol.md
    title: Saved plans, access, and historical v1 source fixture
  - resource: /doc/mkosi/toolkit.md
    title: Operator commands and boundaries
  - resource: /tests/integration/seedctl-pair-faults.sh
    title: Native paired selector interruption matrix
---

# Seedctl E handoff

`provision` (managed saved, explicit saved, or explicit unsaved) and standalone
`activate --candidate READY-ID --disk DEVICE --top TOP --esp ESP --confirm GPT`
all use [`writePair`](/files/seedctl/pair.ts). `recover finish|restore` uses the
same writer; provide the target's offline RW ID-5/ESP mounts and confirm its
GPT UUID. It needs neither the sender nor the initiating host store.

**The on-media pair owner is `TOP/.seedctl/pair/current.json`.** The first-pair
schema binds GPT and partition identities, architecture, predecessor ID 5/no
pin, exact slot/RO parent and hashes, and stage attempt. It deliberately omits
mount IDs and transport/hardware model from the on-media epoch: moving a disk
to a different controller doesn't change its selected pair. Saved plan and
within-command attachment/mount checks are stricter. Historical
`.seedctl-first-install/` remains a read-only v1 decoder and a competitor gate,
not a migration target. No second current pointer. To prepare the next update,
extend this owner/writer and its observation/recovery contract. E neither
replaces a populated pair nor implements v1 adoption. The pair's boot parent
and live discovery should not become authority for a later independent RO tip.

**The write sequence** is durable pending, default root, BLS entry publication,
ESP pin publication, both-selector and full closure readback, durable current,
pending clearance. Each change uses rebind and readback/flush. Recovery admits
only a checked prefix (neither, root only, root and entry but no pin, both).
Finish pre-commit checks the prepared config and first-boot marker but never
arms identity again. Restore is inverse publication and returns only to ID 5
and no entry/pin, keeping the staged files, receive and candidate. After a
terminal current/restored record exists, only finalizing that direction is
allowed. Missing pending, unknown selector or bytes, or conflicting records do
not authorize recovery. `status --disk … --top … --esp …` shows the actual
selectors separately from pending/current and readback. A current receipt is
not a live boot verdict.

**Deliberate stops** use the same saved plan with `--until received|ready|selected`
(selected is default). `TOP/.seedctl/install/checkpoint.json` plus a matching
digest acknowledgment in the initiating host store (`plans/ATTEMPT-PHASE.stop.json`)
bind a deliberate stop. Managed access writes the acknowledgment after verified
mount release; explicit access writes it after releasing the lock (mounts still
belong to the caller). A `working` checkpoint consumes permission before the next
effect. No acknowledgment or in-flight record means no automatic retry; a reviewed
source and target are rebound and owned phases revalidated even on continuation.
`install/` is not an authoritative selector pointer. No phase stop exists inside
the paired writes.

**Short-road source resolution** uses the actual EFI selected entry/ESP, running
root and kernel, the on-media current or historical v1 receipt, and the rechecked
closure and unique sendable RO parent on that disk. It never traverses a recorded
grandparent path. A standalone local RO parent is enough to activate, not
necessarily to use as a sendable short-road seed.

## Rehearsal evidence

- Native matrix: `.test-agent/seedctl-primitives/native.4ywERr/pair-faults/`.
  A fresh scratch C-ready clone per forward fault; SIGKILL before/after each
  logical write and after its flush. Tests classify all four known prefixes,
  recover explicitly, refuse finalize after no pending, refuse restore after
  commit, interrupt and resume a restore, and refuse both directions on a third
  root, third pin, and corrupt boot bytes. `verdict.txt` records the matrix pass.
  `native-committed.log` under `.test-agent/seedctl-pair/` records the complete
  native suite exit 0; the same run also proved explicit remount/rebind,
  managed teardown, and refusal on a missing fresh acknowledgment, in-flight
  checkpoint, substituted receive and changed staged initrd.
- Guest scratch and reproduction: `.test-agent/seedctl-pair/ovmf.oVJRfm/`;
  `render.log`, `setup.sh`, `guest.sh`, `run.sh`, and `*-qemu.argv`. A is a new
  scratch first install created from a RO snapshot of a clone of the D fixture
  with the freshly rendered guest wrapper and current toolkit. `D-legacy-status.json`
  verifies the old receipt independently. B began as a clone of the blank native
  seed layout. No previously recorded fixture was written.
- `A-serial.log` records `SEED_E_A_PROVISION_PASS`: one saved plan and one
  attempt crossed `received → ready → selected`, releasing and reacquiring
  mounts at each stop, using the guest-visible NVMe by-id target. The full
  stream was 437,057,283 bytes. The unmodified B first boot (`B-serial.log`)
  attached no A and used fresh OVMF vars and the normal pin, with kernel
  `7.3.4+deb14-amd64`, slot `root/superbfowle/amd64/20261120-milestone-e`
  (ID 257), and entry `debian-7.3.4+deb14-amd64.conf`. Live root and entry
  comparisons both matched. Its extra offline probe incorrectly used the
  stacked `/efi` automount and exited without a named pass. The pinned boot
  itself, kernel, live assessment and independent identity are in that log.
- `B-final-serial.log` records `SEED_E_B_ALONE_NORMAL_PIN_PASS` and guest
  exit 0 with a fresh vars file and only B attached. This second verdict used
  a scratch clone of the first B and only changed the probe and toolkit in
  the writable slot, not the ESP or selections. The offline probe uses an
  exact RO bind view of the ESP instead of stacked `/efi`; the boot stays
  on the normal pin. It verifies the pair from disk and also resolves B's
  retained parent for another live deployment. Host `B-after.json` checks
  the same pair/closure in separate read-only mounts. A and B have distinct
  GPT, filesystem, RW-slot and machine identities; their RO retains share
  stream UUID `e17e80c5-4492-6c42-b5c1-a2580523103a`. Both actual B runs report
  the same machine identity digest and actual selected pair. Cross-checked
  results, including the exact plan and independent IDs, are in `verdict.json`.
- `pnpm check:type`, 20 seedctl Node tests, shell syntax and OKF checks passed.
  The broader Python pass reported 112 passes and one fresh-render mismatch
  because source edits raced the render; the failed packaging test passed on
  its own after the code commit (`pytest-render-final.log`).

These checks use trusted quiescent devices, process death and real Btrfs/vfat;
SIGKILL is not a physical power cut or controller-cache test. Scope is first
install only; no physical stick, Secure Boot, forward update/rollback bridge,
cleanup/GC, or concurrent external writer qualification.
