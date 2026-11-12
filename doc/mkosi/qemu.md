---
type: Guide
title: QEMU UEFI rehearsal launcher and run status
description: Rehearse booting a raw disk image or a physical device under OVMF with ephemeral writes, durable per-run state, QMP-backed liveness, and guest probe-verdict reporting; safety model, run-directory contract, states, and limits.
resource: /doc/mkosi/qemu.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-11-12}
sources:
  - resource: "opencode://ses_e32716cfaffe6v8rL74zNWqxKK"
    title: Reviewed process and serial evidence handling, installed the kit tools, and exercised the launcher on the workstation USB
  - resource: "opencode://ses_e32711da0ffe2hI63QAWTtlCZH"
    title: This session — launcher/status implementation on the USB deploy line, plus the test suite
  - resource: /files/mkosi/qemu.sh
    title: Launcher — foreground QEMU, snapshot overlay, run-dir receipt
  - resource: /files/mkosi/status-qemu.sh
    title: Run reporter — states, QMP query, probe verdicts
  - resource: /files/mkosi/qemu-lib.sh
    title: Shared runtime — state-dir rules, quiescence checks, pid identity, QMP client, probe summary
  - resource: /mkosi.src.pb
    title: BINS and README wiring for the kit
  - resource: /tests/integration/test_mkosi_qemu.py
    title: Black-box tests — stub-QMP lifecycle, timeout, refusals, verdict states, real OVMF smoke
  - resource: /design/mkosi-usb/draft0.glm53m.md
    title: QEMU/OVMF rehearsal provenance in the USB deploy plan
---

# QEMU UEFI rehearsal launcher and run status

`qemu.sh` answers one question: *does this disk (image or device) boot under
UEFI, right now, without touching its bytes?* It is a rehearsal instrument
for the mkosi image line — not a general VM framework. `status-qemu.sh`
reports a run on demand. The deployment layer (mounting, slot selection,
probe injection, apt trials) stays with the caller; the launcher never
mounts, unmounts, activates, or injects anything.

## Launching

```sh
# from the compfuzor checkout (explicit --state-dir required there)
files/mkosi/qemu.sh \
  --state-dir .test-agent/usb-boot/qemu-runs \
  --name apt-cycle-20261112 \
  --target /dev/disk/by-id/usb-S-Talent_ST3U64SPS_P604230-SA12-120A07E-0:0 \
  --memory 8G --timeout 900

# installed kit (default state dir <kit>/var/qemu)
bin/qemu.sh --target /path/image.raw
```

The launcher runs QEMU in the **foreground** — background it with your own
tooling so the lifecycle owner is unambiguous. Writes are ephemeral: the
target is presented with `snapshot=on`, so every run's writes die with the
QEMU process and the target's on-disk bytes are never modified. KVM is used
when `/dev/kvm` is writable (`--kvm auto`, the default); otherwise TCG with
a note. Firmware is an auto-discovered OVMF pair (or explicit
`--firmware-code`/`--firmware-vars`); the **vars template is copied privately
per run**, so runs never share boot-menu state. See `qemu.sh --help` for the
full option set (`--memory/--cpu/--smp/--machine/--timeout/--no-network/--extra`).

## Safety model

- A device target (any path: `/dev/sdX`, `/dev/disk/by-id/…`) is refused if
  **it or any descendant partition** is mounted, or is active swap. Direct
  matches are made on device numbers, so by-id/alias paths cannot hide a
  mount behind a different name. Because a btrfs mount's SOURCE names only
  one member, **multi-device btrfs membership is resolved separately** via
  `/sys/fs/btrfs/<fsid>/devices/*/dev`: every member of a *mounted*
  filesystem refuses, even when the mount names a different member.
  Offending mounts/swaps/memberships are listed.
- An image file is refused when it is loop-backed and the loop device (or
  its partitions) is mounted or active swap — **when losetup(8) exists**;
  otherwise the launcher says so and continues (QEMU's own image locking
  still refuses an in-use image at launch). That is the one documented
  verification limit.
- Targeting a single *partition* rehearses exactly that partition (writes
  cannot reach sibling partitions through the overlay); target the whole
  disk when you mean the disk.
- A run directory that exists and is nonempty is refused — pick a new
  `--name` or move it aside yourself. Nothing is ever pruned automatically.

## Run directory contract

`$STATE_DIR/$NAME/`: `run.env` (receipt: target, resolved path, argv,
accel, start time, `pid_starttime`), `pid`, `exit.status` (final `code=`,
`timed_out=yes` when the wrapper timeout fired, `ended=`), `ovmf-vars.fd`,
`serial.log`, `qemu.log`, `qmp.sock`. `pid` is QEMU's own, or the
`timeout(1)` wrapper's when `--timeout` wraps it — both carry the run's
`qmp.sock` path in argv, which the status check verifies. `exit.status` is
written only after the QEMU/timeout child is truly gone: a forwarded
TERM/INT joins the child (escalating to KILL after a 30s grace period,
mirroring `timeout --kill-after`), so a run can never be recorded `exited`
while the owned process still lives.

## Status states

`status-qemu.sh --name NAME [--state-dir DIR] [--lines N] [--check]`

| state | meaning | `--check` |
| --- | --- | --- |
| `live` | pid alive, `/proc` start time matches the receipt, argv carries this run's `qmp.sock`; QMP `query-status` reported (`vm status:` line) | 0 |
| `exited` | `exit.status` recorded (code, timeout, end time) | 4 |
| `stale` | pid gone without a record, or pid **reused** by an unrelated process (start-time/argv mismatch) | 5 |
| `broken` | run dir without a complete launch (no pid/exit records) | 5 |
| `no-run` | no such run dir | 3 |

Two independence rules are deliberate. **QEMU's exit code is never guest
boot success.** And within the serial log, the deployment layer's probe
convention — `USB_BOOT_PROBE_BEGIN`, `USB_BOOT_CHECK_FAILURES=<n>`,
`USB_BOOT_PROBE_END` — puts the verdict **only** in the
`USB_BOOT_CHECK_FAILURES` line: an end marker alone reports `VERDICT
UNKNOWN`, never a pass. (Precedent: a rehearsal reached the SDDM greeter
while its probe reported `failures=2` from over-strict assertions —
greeter-up and probe-passed are different claims.)

Evidence rule: a receipt or log that **exists but is unreadable** by the
current user is reported as exactly that ("NOT READABLE … rerun as
owner/root"), never as absence. Root-launched runs inspected by an
unprivileged user hit this constantly.

## Limits and caveats

- Without KVM, TCG is slow — boot minutes, not seconds. Plan timeouts
  accordingly (`--timeout` uses `timeout --signal=TERM --kill-after=30`).
- Non-debug OVMF builds print little to the serial console; an empty
  `serial.log` is not a failure. The in-guest probe is the console voice
  that matters.
- The tools adopt only runs they created. A pre-existing ad-hoc QEMU run
  without a run-dir receipt/QMP socket is `no-run` to `status-qemu.sh`, by
  design — it cannot be retroactively supervised.
- `QEMU_BIN` overrides the QEMU binary (a test seam; also handy for pinned
  emulators).

## Tests

`tests/integration/test_mkosi_qemu.py`: stub-QMP lifecycle (live → SIGTERM →
exited), timeout recording, mounted-target and nonempty-run-dir refusals,
state-dir defaults (installed kit vs checkout), pid-reuse staleness, all
five probe-verdict states, the unreadable-log evidence rule, and a real
OVMF/TCG smoke launch against a tiny empty disk (skipped when qemu/OVMF are
absent). No test touches a real USB device.

### Deployment evidence

The [workstation USB deployment receipt](/doc/btrfs/usb-deployment.md) records
the separate real-device rehearsal and incremental-image trial that motivated
these tools, including named-run status and guest-probe outcomes. Its deployment
layer selects a writable rehearsal snapshot and restores the previous root/loader
selection after the foreground launcher returns.
