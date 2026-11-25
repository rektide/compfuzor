---
type: Log
title: Seedctl validation log
description: Dated record of the seedctl validation effort, one entry per step, newest first; what was tried, what happened, what was learned and what stays open.
resource: /design/seedctl/validation-log.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.4', at: 2026-11-25}
sources:
  - resource: 'opencode://ses_dec2d2142ffeBOruLx3LTVF33X'
    title: Parent session; ground research, operator decisions, and the 2026-11-25 entry
  - resource: /design/seedctl/validation0.glm54.md
    title: The plan this log records
---

# Seedctl validation log

Newest first. One entry per step, naming what was tried, what happened, what was learned and what stays open. The plan is [validation0](/design/seedctl/validation0.glm54.md).

## 2026-11-25 — Ground, decisions and first cleanup

**Tried.** Read the seedctl source, design waves and maintained docs; inspected the 64G stick read-only; searched session and shell records for writes to it; audited scratch against the committed tree; measured scratch usage.

**Happened.**

- The stick was last written 2026-11-18 23:50:03 by the pre-seedctl pipeline plus a targeted sudo repair. No inode is newer by mtime or ctime. It holds generation `20261118` and only the legacy `.boot-pair.json` receipt.
- The VM and qcow2 work is committed. One harness extension is not: 20 lines in a scratch copy of `desktop-proof.sh`.
- `bindDisk` refuses the stick because its two LUNs share one model and serial, which blocks `layout plan`.
- The host's mkosi install predates seedctl; there is no installed `bin/seedctl`.
- Deleted `A.raw` and the two receiver images of the 2026-11-22 clean-build run, as approved. 3.63 GiB freed. `handoff.json`, `README.md` and all 40 evidence and log files remain.

**Learned.**

- `du` sums are upper bounds on this filesystem. `.test-agent` is 1.46 TiB by `du` but only 18.3 GiB is exclusive and at most 64.4 GiB is reclaimable; the rest is reflinked copies counted once each. The parent first reported the `du` figure as reclaimable and corrected it after reading `cmds/filesystem-du.c`.
- `btrfs filesystem du` reports Exclusive as extents referenced once on the whole filesystem and Set shared as the unique physical bytes of shared extents the set references.
- A read-only mount in this kernel rejects `nologreplay` under the new mount API; check `log_root` with `btrfs inspect-internal dump-super` instead.

**Decided by the operator.** Complete the disk identity with the LUN instance. A mkosi `builds/` directory for build scratch. Refresh every build input. Track here and in bead `compfuzor-mkosi-seedctl-validate`.

**Open.** Everything from step 0 of the plan onward. The disk-usage tool is a separate lane under disk-cleanup.
