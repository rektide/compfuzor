---
type: Report
title: Seedctl D — saved intent and scoped disk access
description: What D implemented, how it was checked, and the seams and remaining gates for the first-install selector work.
resource: /design/seedctl/planning0.gpt62sol.md
status: active
generated: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-20}
sources:
  - resource: 'opencode://ses_e0511467effecChHYPyVag8ntc'
    title: Implementation, native disposable disks, and scratch-clone guest qualification
  - resource: /design/seedctl/primitives0.gpt62ast.md
    title: D scope and shared primitives
  - resource: /doc/mkosi/toolkit.md
    title: Operator commands and interpretation of offline status
  - resource: /tests/integration/seedctl-native.sh
    title: Mounted deployment rebind, refusal, and receipt checks
  - resource: /tests/integration/seedctl-access-native.sh
    title: Native layout and private mount acquisition fault tests
---

# Seedctl D handoff

**Reviewing an install no longer holds the destination open.** A plain `plan`
observes explicit mounts. `plan --save` and `plan show ID` add a durable review
step; explicit `provision --plan ID --confirm GPT --disk … --top … --esp …
--source … --boot …` accepts new handles to the same reviewed objects. `discover`
is an inventory, not a chooser; managed `inspect --disk DEVICE --from live
[--tag TAG] --save-plan` checks a booted v1 source and an offline destination in
a private namespace. Managed `provision --plan ID --confirm GPT` takes no
handle overrides and releases its RO and RW views before reporting success.
`status --disk DEVICE [--top DIR] [--esp DIR]` distinguishes observed values,
records and checked pairs; `status --live` is unchanged in scope. Neither
status nor install readback proves that B booted.

`layout plan --disk DEVICE --profile seed --save`, `layout show ID` and
`layout apply --plan ID --confirm DEVICE` are separate and destructive. They
share repart's fixed seed format arguments and canonical universal/seed
definitions, with a normalized `systemd-repart` preview. The layout draft is
consumed before the write; the completion record requires a settled GPT map,
filesystem identities, and empty ID-5/vfat readback. It makes no bootable OS.

## Contracts E should build on

- [Plan store](/files/seedctl/plan-store.ts): root-trusted `/var/lib/seedctl/`
  (`--store ROOT` override); exclusive `plans/ID.json` publication. Exact UTF-8
  sorted-key compact JSON plus one LF; ID is SHA-256 without the LF. Closed
  version/policy-revision 1 schemas; `install-v1-…` and `layout-v1-…` are
  different kinds. Layout has a fixed random seed, pre-format table/signature
  fingerprint, definitions and argv digests, and proposed partition map.
- [Install intent](/files/seedctl/install-plan.ts) binds hardware WWN or
  unique model/serial, or single whole-file loop backing device/inode/birth
  time; both disk epochs; source FS/UUID/receive lineage/transids; arch,
  generation, tag; hashed entry, ordered initrds, kernel and loaders; transport,
  exact clone policy and selectors. Mount paths, node numbers, diskseq,
  timestamps and free-space estimates are not canonical. `CheckedInstall`,
  `assertInstall`, `installIntent`, and the composite `InstallGate` are the
  existing typed revalidation seam. The writer still uses the v1 journal
  with `planId` when a saved plan was applied; there is no second current pointer.
- [Access](/files/seedctl/access.ts): `withDiskLock`, `withAccess`,
  `acquireTarget`, and `rebindDisk` are separable from CLI dispatch. RO target
  mount proves `rescue=nologreplay`; before RW, check no pending Btrfs log.
  Inspect uses no stream, and managed apply preflights RO under disk lock before
  RW acquisition and revalidates under the existing top lock before writes.
  Source registry checks [the v1 binding](/files/seedctl/discover.ts) using
  the actual running slot, EFI selected entry and ESP PARTUUID. Only verified
  relative receipt hints are followed; the historical source pathname is ignored.
- [Readback](/files/seedctl/target-status.ts): `blsState`, `storedEvidence`,
  `verifyV1`, and `listVolumes` are observational. Pending/failure are not a
  recovery decision. E must introduce intentional stops and a sole paired
  selector with explicit interruption handling before offering continuation.

## Evidence and limits

- Native mounted fixture: `.test-agent/seedctl-planning/native-final.log`,
  `.test-agent/seedctl-primitives/native.3WFB17/`. Same saved digest after real detach/reattach
  at a different loop number, mount IDs and paths; copied backing file, duplicate
  GPT, digest/permission errors, changed kernel/initrd, busy target, lock and
  dirty destination all refused. Offline readback distinguishes ready/selected
  and a drifted pin. A second actual receive of the same stream UUID blocks
  retained-parent resolution. Fixture boot files are nonbootable.
- Native layout and access: `.test-agent/seedctl-planning/access.KsgK5X/`.
  Fixed argv verified by a shim before native execution; a failed invocation
  consumes the draft without success; a real 16 GiB sparse image ends with four
  checked partitions and no bootable OS. A changed GPT label blocks a draft
  even though the partition UUIDs match. Injected errors after each of the four
  RO/RW mount syscalls and SIGTERM after the second restored the private mount
  table and temporary paths.
- `pnpm check:type`, 20 Node tests, syntax checks for the two playbooks, shell
  syntax, and `rkt check --okf` passed. Native receipts and command traces are
  local scratch, not shipped binaries or fixtures.
- No physical disk was written. Require uniquely identifying hardware, current
  kernel/native tools, trusted quiescent devices, trees and root-owned store.
  This does not arbitrate external privileged writers, another VM writing a
  backing device, or unplugging a drive during native writes. No automatic
  loop attach, MBR conversion, mid-flight resume, pair recovery, updates,
  rollback, Secure Boot policy or B-alone qualification is included.
