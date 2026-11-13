---
type: Investigation
title: Donor pen sensitivity — Windows filter, not digitizer firmware
description: Manual sensitivity changes reach a Samsung HID filter that consumes feature report 0x15 and remaps incoming pressure; Linux should reproduce input policy instead of replaying that report.
resource: /doc/input/donor-pen.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-13}
sources:
  - resource: opencode://ses_e29f7e142ffe5lfGLRhsvYDFC1
    title: Observe manual pen changes and restoration, identify the installed filter, and decompile its report handler and pressure transformation
  - resource: /files/donor-controls/README.md
    title: Logging-only observation tools and retained raw capture identities
  - resource: file:///home/rektide/src/compfuzor/.test-agent/donor-controls/controls-combined-20261113-2.jsonl
    title: Registry changes, HID feature requests and API completion results during manual changes
  - resource: file:///home/rektide/src/compfuzor/.test-agent/donor-controls/pen-analysis/oem34.inf
    title: Samsung PenS2Helper upper-filter installation for WCOM0027 collection 02
  - resource: file:///home/rektide/src/compfuzor/.test-agent/donor-controls/pen-decompiled/14000193c.c
    title: Ghidra pseudocode for local report 0x15 consumption; accompanying assembly was also inspected
  - resource: file:///home/rektide/src/compfuzor/.test-agent/donor-controls/pen-decompiled/14000164c.c
    title: Filter-local sensitivity-level to threshold conversion
  - resource: file:///home/rektide/src/compfuzor/.test-agent/donor-controls/pen-decompiled/140002304.c
    title: Incoming report pressure and contact-bit rewriting
  - resource: file:///home/rektide/src/compfuzor/.test-agent/donor-controls/pen-decompiled/140002848.c
    title: Pressure transformation and normalization
---

# Donor pen sensitivity

## Outcome

**For the observed sensitivity control, Windows changes a software HID filter's
pressure policy, not a persistent digitizer setting.** The control is more than
UI-local state, but its successful HID feature write is not evidence that the
report reached firmware: the installed Samsung filter consumes it locally.

The human manually changed and restored the Book Settings sensitivity control
on SM-W727VZKBVZW. The investigator only observed existing calls and inspected
copied files. No pen input stream, handwriting or screenshot was intentionally
recorded, and no investigator-written device request was issued.

## Runtime chain actually observed

1. `SamsungSystemService.exe` writes a DWORD named `PressureTH`; separate
   registry snapshots locate it at
   `HKLM\SOFTWARE\Samsung\SamsungSettings\PenPressureTH`.
2. `SamsungPenService.exe` opens the HID interface for `WCOM0027&COL02`.
3. It calls `HidD_SetFeature` with a **two-byte report** whose ID is `0x15`.
4. `HidD_SetFeature` returns `1` (success). Its internal asynchronous IOCTL
   initially returns `STATUS_PENDING` / Win32 `997`; that is not a failed final
   operation. The observer does not trace arbitrary asynchronous completions,
   but here the enclosing HID API supplies the final successful result.

The first change, described by the human as toward softer, produced:

```text
18:44:39.061Z  registry PressureTH = 4 (previous snapshot: 5)
18:44:39.436Z  HidD_SetFeature: 15 05
18:44:39.451Z  HidD_SetFeature returned 1
```

During restoration the slider produced several intermediate values and
overlapping callbacks; do not pair every registry event with the next report
as though they were a single-threaded transaction. The final registry snapshot
was **5**, and the final captured feature report was **`15 06`**, successful at
`18:45:34.761Z`. The human confirmed the original position was restored.
These are transport observations, not a measured sensitivity/pressure-curve
comparison. The human-described direction was not checked against measured pen
force or raw pressure events.

## Installed filter and artifact identity

`oem34.inf`, original `PenS2Helper.inf`, version **1.0.0.8**, dated 2017-09-25,
matches `HID\VEN_WCOM&DEV_0027&Col02` and installs `PenS2Helper` as an
**UpperFilters** entry. Live PnP properties independently report that filter.
The parent physical I2C HID device uses `hidi2c`; collection 01 is the mouse
collection. No driver was installed or replaced during this work.

```text
PenS2Helper.sys SHA-256:
cafcf2dfe8a64e9534c14377e93e6dd37d99154926bc494585e8cf8fa98694b1
SamsungPenService.exe SHA-256:
a6fae7ba1d3245e0decd7c05447d79c852632aa1033ec9805a4f2a50247c0ba5
oem34.inf SHA-256:
4ef5e84bbe5a970c2f33bdcfc63a46fcc56b1c8449481f8d4848e9c9301027f5
```

Remote and local copies matched. The service's managed metadata was inspected
without executing the assembly: REA Evidence
`ev_81b0ad05c41579ac6cd42ed62a8fff36f6bd73fa79375cd333c90a19a4d01a20`
identifies `SamsungPenService.SPenManager`, `SetSPenFeature`,
`PenPressureChangedCallback` and the relevant registry strings. That metadata
does not itself prove the native filter's behavior.

## Address-bound filter evidence

Direct Ghidra **12.2** analyzed that exact `.sys` file, preferred base
`0x140000000`. These are static addresses, **not live kernel addresses**;
`FUN_...` labels and inferred types are provisional.

- **`FUN_14000193c`** handles IOCTL `0xb0191` (HID set-feature). For a
  two-byte report with ID `0x15` and second byte greater than 1, it invokes
  `FUN_14000164c` and completes the request. The assembly branch at
  `0x140001c72–0x140001c8c` bypasses the lower-target forwarding path starting
  at `0x140001cbf`. Thus the matched report is consumed by this filter.
- **`FUN_14000164c`** stores the level at device-context `+0xc8`, threshold
  at `+0xc0`, and normalization factor `4095 - threshold` at `+0xc4`.
  Level `6` selects threshold `0` (neutral); level `5` selects `0x100`.
  This is a local state update, not a firmware transaction.
- **`FUN_140002304`** reads incoming little-endian tip pressure at report
  bytes `6–7`, passes it through `FUN_140002848`, writes the adjusted value
  back, and clears the contact bit (`byte 1 & ~1`) when adjusted pressure is
  zero under the active threshold policy.
- **`FUN_140002848`** applies threshold/normalization branches using a `0xfff`
  maximum, including the lower-range zero/one handling. A simple generic
  curve is not automatically an exact reproduction of this contact policy.

This explains why registry level `5` / report `15 06` can represent a neutral
Windows mapping. No drawing/force experiment verified that Linux currently
differs from it, and not every filter capability or report has been audited.

## Linux direction

Do **not** send `15 xx` to Linux hidraw merely because the Windows call
succeeded. The consumer of that private report is the Windows upper filter;
the physical digitizer need not implement it at all.

On Linux, first inventory the bound HID/input drivers, raw pressure range,
contact behavior, compositor and tablet configuration. If adjustment is useful,
prefer an existing tablet pressure-curve/range setting in that stack. If an
exact Samsung-policy equivalent is desired, investigate input-side remapping
(including contact behavior) and test it against raw events. A kernel HID fixup
or userspace remapper is a later design choice, not established necessity.

## Resumption and related work

Private scratch: `.test-agent/donor-controls/pen-analysis/` and
`pen-decompiled/`; [digest-bound exporter](/files/donor-controls/PenSeeds.java). Retained
Ghidra project: `/tmp/opencode/donor-controls-projects/pen.gpr` (temporary,
not a durable backup). A closed-project `pen-ghidra-project.zip` is retained in
scratch and copied to donor's `pen-analysis` directory; SHA-256 matched on both
hosts: `95db3742dca50e23cd58e461cf4cb20c443ef1652dab07c64657576bb93b57fb`.
Staged artifacts and the exporter are also on donor under
`C:\Users\rektide\battery-investigation\pen-analysis`.

- [Battery control](../power/donor-battery.md) is the contrasting firmware-backed
  setting captured in the same session.
- [Observation toolkit](/files/donor-controls/README.md) preserves how the manual
  changes were captured and the coverage limits.
- [Audio investigation](../audio/donor.md) remains separate: these user-mode
  observations do not enable kernel HDA/amplifier manipulation.
