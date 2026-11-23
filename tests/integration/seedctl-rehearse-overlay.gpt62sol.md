---
type: Evidence
title: Pinned qcow2 scratch and offline loop-disk rehearsal
description: Qualification of the seedctl rehearsal storage change on a clean prepared v2 disk, with block admission, write isolation, and creation measurements.
resource: /tests/integration/seedctl-rehearse-overlay.gpt62sol.md
status: active
generated: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-23}
sources:
  - resource: 'opencode://ses_df91d0651ffeU73r0ALcwkT9HG'
    title: Implementation, QEMU and guestfish syscall traces, and disposable-loop tests
  - resource: /tests/integration/seedctl-clean-qualification.gpt62sol.md
    title: Prior stock-desktop boot qualification and original prepared v2 fixture
  - resource: /doc/mkosi/seedctl-update.md
    title: Operator procedure and environmental requirements
---

# Pinned qcow2 rehearsal qualification

Implementation checkpoint `4c95fb3f`. Used the unmodified pre-selection
`forward-fixture.raw` and `ready-g2.json` retained in the private
`.test-agent/seedctl-update/v2-native.Uvfa8x/` from the
[cold-bound v2 derivative](/tests/integration/seedctl-clean-qualification.gpt62sol.md#cold-bound-v2-derivative-without-service-masks).
This is candidate `82d07452-a783-43aa-bb3f-3eb652c6905d`, not the subsequently
selected or booted derivative. Its prepared root ID was 259, generation 83;
its old root ID was 257. The source was 32 GiB. The block test used a disposable
reflink presented as a read-only, partition-scanned loop behind a stable
`/dev` symlink. No physical USB or other physical block device was used or
changed. Neither mode mounted the disk on the host. The unprivileged host used
QEMU 11.0.1/OVMF under TCG and guestfish 1.60.1 with the prior separate readable
6.17 supermin kernel/modules. Only loop and ACL setup/teardown used sudo.

## Read-only storage chain

Tracing the initial implementation found `guestfish --ro` resolving its disk
argument via `realpath` before building a protective overlay. When handed the
procfd directly, the resulting appliance really did reopen `/dev/loopN` by
name. That run was not accepted as storage-chain evidence. Instead the command
now passes a private qcow2 *inspection view* to both original-source scans.
Its header binds the live procfd as **raw**, and read-only guestfish adds its
transient write protection to the private view, not to the original node. The
default writable scratch is a separate qcow2 file over the same raw pin. The
standalone boot VM explicitly connects a read-only `raw` node (over `file` or
`host_device`) to the `qcow2` node it presents as NVMe. The original and its
partitions are not additional guest disks.

The corrected loop trace (`loop-final.RGirhU/opens.trace`) shows the CLI take
`O_RDONLY|O_EXCL|O_NONBLOCK|O_NOFOLLOW` on the canonical loop. Appliance QEMU
opens the raw backing via `O_RDONLY` on the procfd, and its selector writer
uses `format=qcow2` and opens only the scratch disk read-write. Standalone
QEMU's graph uses `host_device` → `raw` → `qcow2`: its backing open is
`O_RDONLY` on the same procfd and its `clone.qcow2` open is `O_RDWR`. The block
enumeration tools may open nodes for kernel metadata; neither guestfish's
QEMU nor the boot QEMU opens the original loop by name.

To reproduce the block lane, start with an expendable whole-file copy of the
verified prepared fixture and its ready JSON. Attach the copy with
`sudo losetup --find --show --read-only --partscan "$disposable"`, wait for
udev, and grant the executing non-root UID `r--` on **that loop node only**.
Use that node (or a root-created alias to it under `/dev`) in the operator
command. Use `--image` on the detached fixture for the two file lanes, adding
`--scratch-format raw` only for the regression lane. Run one at a time if
resource-constrained. For syscall evidence run each command under
`strace -f -qq -s 512 -e trace=open,openat,openat2,execve` with a private log
file. Compare source readbacks and the remaining files in each run directory.
After detaching the loop and revoking the ACL, `cmp` the disposable copy and
the detached fixture to verify byte-for-byte source isolation.

## End-to-end v2 receipts

All three final traced lanes produced real v2 OVMF receipts: normal G1 pin
`debian-7.3.4+deb14-amd64.conf`, kernel `7.3.4+deb14-amd64`, prepared root ID
259 / UUID `d390e34c-eb3a-cf49-9d22-209e59434f50`, matching device config,
`multi-user.target` and QMP-confirmed guest shutdown. The run IDs and ready
digests matched, the original root stayed at 257 with the same pin, and the
scratch preboot ESP matched the original. After success each work directory
contained only the two receipt files, and the detached block-source copy
compared byte-for-byte equal to the fixture. The traces confirmed source
opens through the pin in all four appliances for each qcow2 lane and both
original-readback appliances for the raw lane, with no read-write backing
open. The raw boot VM opened only the independent raw scratch disk.

| Lane | Private artifact directory | Total TCG wall time | Scratch creation | Initial → postboot `st_blocks × 512` |
| --- | --- | ---: | ---: | ---: |
| Default qcow2, raw file | `final.BmYOzh/image` | 810.023 s | 77 ms | 200,704 → 57,085,952 bytes |
| Explicit raw clone, raw file | `final.BmYOzh/raw` | 869.743 s | 34,631 ms | 34,357,661,696 → 34,357,661,696 bytes (includes shared extents) |
| Default qcow2, whole loop disk | `loop-final.RGirhU` | 714.517 s | 444 ms | 200,704 → 54,595,584 bytes |

Paths are relative to private `.test-agent/seed-rehearse-overlay/`; each
`result.json` points to its `bridge.json` and `selectors.json`. These timings
include syscall tracing and concurrent host work; they are not a throughput
comparison or a prediction of the boot timeout needed on other hosts.

## Admission and cleanup checks

[`seedctl-rehearse-loop.sh`](/tests/integration/seedctl-rehearse-loop.sh)
passed seven disposable-loop checks: no UID grant, wrong GPT confirmation,
partition argument, raw source file still attached to a loop, a separate
exclusive partition claim, a second attached GPT alias, and a changed symlink
after admission (the pin still referred to the original). The negative cases
printed no receipt and left the work directory empty. The focused Node suite
passed 14 cases, including replaced image pathname vs. still-pinned inode,
source/format gating, invalid v2 observations, and QMP shutdown checks.
The complete unprivileged seedctl Node suite had 35 passes, no failures,
and four privilege-dependent skips. `node_modules/.bin/tsgo --noEmit` passed.
During the traced loop rehearsal, a separate `O_RDONLY|O_EXCL` opener
of the same whole loop got `EBUSY`, confirming the claim outlived admission.

With the real v2 image and an actual newly created `clone.qcow2`, an injected
`qemu-img info` failure and a SIGTERM during creation both left no receipt and
empty work directories (`cleanup.BCIy4j` in the private evidence root below).
In a separate 16 MiB read-only loop test, `qemu-io` wrote a 4 KiB pattern to
disposable scratch and read it back there. A raw read through the pinned loop
still returned zeros, and a full SHA-256 check of its backing file matched
(`isolation.PXlc90/isolation.log`).

## Creation cost on this Btrfs host

One sample per method using the same 32 GiB fixture, the same Btrfs workspace,
and a pinned read-only descriptor. Creation wall time (not a boot benchmark):

| Method | Time | Logical file bytes | `st_blocks × 512` |
| --- | ---: | ---: | ---: |
| `qemu-img create -f qcow2 -F raw -b /proc/…/fd/…` | 0.031 s | 197,120 | 200,704 |
| `cp --reflink=always` | 25.763 s | 34,359,738,368 | 34,357,661,696 (shared extents) |
| `dd bs=4M iflag=fullblock conv=sparse,fsync` (actual copy) | 121.697 s | 34,359,738,368 | 4,747,952,128 |

`st_blocks` is the per-file extent accounting, **not** uniquely consumed pool
space for a reflink. The actual copy read all source bytes, skipped all-zero
chunks and flushed; this is not a prediction for a different filesystem,
image, compression setting or concurrent load. Timing also includes ordinary
host contention. The overlay still reads from the original; cold checks, TCG
and userspace service startup dominate wall time. Raw timings and `stat` output
are under private `.test-agent/seed-rehearse-overlay/storage.pLDcBM/`.
