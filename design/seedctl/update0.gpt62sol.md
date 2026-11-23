---
type: Report
title: Seedctl milestone 4 — same-machine update and rollback
description: Selector ownership, native fault cases and a disposable OVMF qualification across real kernel releases.
resource: /design/seedctl/update0.gpt62sol.md
status: active
generated: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-20}
sources:
  - resource: 'opencode://ses_df9473b47ffeBpmjQRK58D1fUk'
    title: Mark the milestone's projection and proof path as historical
  - resource: 'opencode://ses_e04d0feeefferFVI3mB26hQcXh'
    title: Implementation, scratch runs and checked qualification evidence
  - resource: /design/seedctl/pair-qualification0.gpt62ast.md
    title: Compatibility bridge, device policy, and retention gates
  - resource: /design/seedctl/pair0.gpt62sol.md
    title: Prior pair writer, recovery and E fixture provenance
  - resource: /tests/integration/seedctl-update-ovmf.sh
    title: Reproducible host actions and native fault cases
  - resource: /doc/mkosi/seedctl-update.md
    title: Operator procedure and boundaries
---

# Seedctl update and rollback qualification

The pair writer still owns `TOP/.seedctl/pair/current.json` and the only `pending.json`. The new receipt schema retains the old and new closures and the checked bridge receipt. Forward order is new root, publish staged entry, then new pin. Rollback is old pin, then old root. A saved terminal decision can only be finalized, not reversed by recovery; restoring an interrupted write is distinct from making a new rollback. Offline status shows the observed selectors independently and distinguishes current closure, previous closure, retained transport tip, and boot evidence. The pin and phase record still span two filesystems; this is a checked, recoverable sequence rather than an atomic commit.

## Reproduction

This section reproduces the historical v1 milestone at its original revision.
Current `seedctl` does not accept that receipt for forward selection. See the
[v2 operator procedure](/doc/mkosi/seedctl-update.md#rehearse-the-bridge-then-select)
and the [clean desktop follow-up](/tests/integration/seedctl-clean-qualification.gpt62sol.md#cold-bound-v2-derivative-without-service-masks).

From the repository, with loop support, sudo, the E fixture, GNU tar, QEMU/OVMF, and the named alternate host kernel and modules installed:

```bash
umask 077
mkdir -p .test-agent/seedctl-update
w=$(mktemp -d "$PWD/.test-agent/seedctl-update/qual.XXXXXX")
node=$(node -p process.execPath)
h=tests/integration/seedctl-update-ovmf.sh
sudo env NODE_BIN="$node" "$h" setup "$w" "$PWD/.test-agent/seedctl-pair/ovmf.oVJRfm"
for action in g1 prepare bridge-setup bridge select g2 rollback g1-again delta faults; do
  sudo env NODE_BIN="$node" "$h" "$action" "$w" > "$w/$action.log" 2>&1 || exit
done
sudo python3 tests/integration/seedctl-update-verdict.py "$w" > "$w/verdict.json"
```

The harness reflinks A and B-recheck, never mounts or writes the originals, then builds G2 from the sender's RO parent and a distinct real kernel. It repacks the proven generic G1 systemd initrd with the alternate kernel's real module tree, retains the old kernel and module tree in G2, and stages G2 under disjoint paths. The disposable bridge copy changes **only** its Btrfs selector, not the old pin. Normal runs boot only the target NVMe image under fresh OVMF variables, with no direct `-kernel`, serial cmdline override, or NIC. `SEED4_PASS` and guest exit 0, not QEMU return alone, are the boot gate.

## Recorded inputs

Local evidence directory: `.test-agent/seedctl-update/qual.YhHMw4/`. The checked `verdict.json` joins all four guest boots, the bridge receipt, the post-rollback delta, and all 11 native fault cases. `ready-g2.json` binds GPT `08097992-6534-490d-865c-8f4f12b15fdb`, candidate `281a3a74-587d-4a44-a963-4053cc420626` and the endpoint manifests. `received-g2.json` records a verified 121,725,723-byte delta: `replication/e-input-ro` (stream `e17e80c5-4492-6c42-b5c1-a2580523103a`) → `replication/g2-ro` (stream `3bbe067c-3686-2540-80d1-1608d7ac7268`, RO). The staging budget on the 640 MiB ESP used 4,096-byte clusters: 84,127,744 bytes occupied, 151,306,240 bytes of additions, 90,112 bytes of reserve, peak 235,524,096 bytes. The two EFI loaders were reused, not replaced. See `ready-status.json` for the inert candidate and still-selected old pair.

`bridge.json` was extracted from the successful normal-old-pin guest in `bridge-serial.log`, not manufactured from host observations. The initial unanchored console text before the first receipt marker was an OVMF control-sequence prefix; the harness now accepts that prefix. A prior rehearsal before the final projection refused after the guest generated `/etc/.updated` and `ld.so.cache`; the final projection excludes those regenerable files and remains sensitive to module and system configuration drift.

## Guest evidence

| Run | Actual release | Root subvol ID / UUID | EFI selected entry |
| --- | --- | --- | --- |
| G1 | `7.3.4+deb14-amd64` | 257 / `398222a6-b122-074a-955b-378a8ed016a1` | `debian-7.3.4+deb14-amd64.conf` |
| Bridge clone | `7.3.4+deb14-amd64` | 259 / `b6ea1b82-31e5-b046-80e3-d40c3c843f03` | `debian-7.3.4+deb14-amd64.conf` |
| G2 | `7.1.0-debplus.1` | 259 / `b6ea1b82-31e5-b046-80e3-d40c3c843f03` | `generation-two.conf` |
| G1 after rollback | `7.3.4+deb14-amd64` | 257 / `398222a6-b122-074a-955b-378a8ed016a1` | `debian-7.3.4+deb14-amd64.conf` |

Generation labels describe the deployment order, not a kernel version ordering. In G1 the probe established the fixture and setup of the real systemd host credential secret. The bridge, G2 and rolled-back G1 probes matched the initialized machine ID, D-Bus alias, SSH host key and its public half, host credential secret, hostname, hosts, locale and a networkd profile inside the guest. The results report only whether those private comparisons matched; no secret values were emitted. `forward-status.json` independently checks both endpoint closures and the committed selectors.

`rollback-status.json` reads back ID 257 and the original G1 pin, with both entries still published and G2's closure intact. It verifies that the independent `replication/g2-ro` tip retains its original stream UUID and RO bit. After the normal rolled-back G1 boot, `received-g3.json` shows an actual **537-byte** proto-2 delta using precisely that G2 receive as destination parent and `g2-ro` as sender parent. The G3 result `replication/g3-delta-ro` was received RO with stream UUID `0bd18329-c3fc-654f-beb8-213f217d42f3`; `final-status.json` separates this new tip from the unchanged G1 selection and retained G2 boot closure.

## Native refusal and recovery

The fault action reflinks a separate pre-switch image for each of 11 cases. It checks the actual root ID and pin hash unchanged and no pending record after missing old-kernel files or a genuinely full FAT filesystem, in **both** directions. A fresh change under candidate `/usr` also refuses forward before any selector write. The fault action uses both real filesystems, not mocked capacity or selector functions.

Forward SIGKILL cases: after flushed root (status showed the bridge with inert entry; `recover finish`), after the new pin temporary was flushed (bridge with published entry; `recover restore`), and after the committed receipt was flushed (refused restore; finish removed only pending). Rollback SIGKILL cases: after flushed old pin (bridge; restore returned to G2), and after flushed old root (G1 selectable; finish). A separate rollback injection replaces the pin with a third value at the bridge; both recovery directions refuse, leaving the exact observed selectors and pending journal alone. Per-case `pending.json`, refusal logs, and recovered status are retained alongside `faults.log`.

Independent checks: `pnpm check:type`, 22 seedctl Node tests, shell syntax, OKF checks, fresh toolkit render equality, and the pre-existing native seedctl integration and first-pair fault suite (`.test-agent/seedctl-update/qual.VqR6td/native-regression.log`, exit 0). Reproduction used Debian QEMU 11.0.1 TCG, OVMF 4M variable stores and Btrfs-progs 7.1, without KVM.

## Limits

Trusted, quiescent local roots and boot inputs; no new signature trust, production attestation, external publication, physical USB, ARM64, Secure Boot or power-loss/corrupt-FAT qualification. Device comparison happens privately at prepare and in the guest, without publishing identities, key contents or a per-secret fingerprint. The boot projection is not a full mutable-root inventory, and device data outside the documented allowlist is not migrated. No automatically deleting retained data, and no forward reuse of a retained fallback without a new reviewed update.
