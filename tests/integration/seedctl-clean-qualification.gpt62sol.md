---
type: Report
title: Clean seedctl A-to-B and same-machine OVMF qualification
description: Guest and offline selector evidence for derivatives of clean-build run NJWsWp.
resource: /tests/integration/seedctl-clean-qualification.gpt62sol.md
status: draft
generated: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-22}
sources:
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

## Clean run checkpoints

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
