---
type: Investigation
title: Donor battery — observed 85/100% control and Linux transport
description: Manual Windows toggles captured at the ACPI WMI boundary, the matching DSDT route, and the remaining Linux implementation and getter boundaries.
resource: /doc/power/donor-battery.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-13}
sources:
  - resource: opencode://ses_e29f7e142ffe5lfGLRhsvYDFC1
    title: Coordinate manual battery and pen changes, capture existing Windows calls with Frida, export ACPI tables without executing AML, and distinguish observed setters from a future Linux implementation
  - resource: /doc/power/battery-discovery0.glm53m.md
    title: Earlier read-only discovery and its explicitly unverified command candidates
  - resource: /files/donor-controls/README.md
    title: Maintained observation tools, smoke-test boundary, and private capture locations
  - resource: file:///home/rektide/src/compfuzor/.test-agent/donor-controls/controls-combined-20261113-2.jsonl
    title: Completed provider-boundary requests and replies during manual Windows changes
  - resource: file:///home/rektide/src/compfuzor/.test-agent/donor-controls/acpi-tables-20261113/DSDT.dsl
    title: Offline iasl disassembly of donor's exported DSDT, including AMW0 WM00 and SAWS
  - resource: file:///usr/local/src/linux/include/linux/wmi.h
    title: Current wmidev_evaluate_method interface for a prospective Linux WMI driver
---

# Donor battery control

## Current outcome

**The 85%/100% Windows control now has an observed firmware request, not merely
a guessed command number.** The human found the installed Book Settings app,
confirmed its two-mode UI, and manually changed the setting while logging-only
Frida hooks observed the existing Windows WMI provider. No investigator-written
firmware request was executed. Linux has not yet been booted or tested.

This is the current account for the SM-W727VZKBVZW donor, BIOS
`P04HAE.000.180312.WY.1545`. The [original discovery](./battery-discovery0.glm53m.md)
retains the earlier inventory and uncertainty. Its era-ranked `0x65`/`0x66`
boolean and newer `0x7a` threshold guesses are **not the observed setter below**.

## Observed Windows request

| Coordinate | Observed value |
| --- | --- |
| WMI namespace/class | `root/wmi:WmiAcpiMethod` |
| Class GUID | `C16C47BA-50E3-444A-AF3A-B1C348380001` |
| Instance | `ACPI\PNP0C14\0_0` (case-insensitive) |
| Method | `CallSabiFunction`, WMI method ID `1` |
| Captured API | `WmiExecuteMethodW` in the provider host, not a guessed application export |
| Request/reply length | 21 bytes each |

The exact two observed requests, hexadecimal:

```text
85%:  43 58 65 00 00 82 cc dd 55 00 00 00 00 00 00 00 00 00 00 00 00
100%: 43 58 65 00 00 82 cc dd 00 00 00 00 00 00 00 00 00 00 00 00 00
```

Normalized positions:

| Byte offset | Meaning grounded in these observations |
| --- | --- |
| `0–1` | SAFN `0x5843`, little-endian wire bytes `43 58` |
| `2–3` | Selector `0x0065`, little-endian |
| `4` | Request flag `00`; captured replies contain `aa` here |
| `5–7` | Observed control prefix `82 cc dd` |
| `8` | `55` (decimal 85) for 85%; `00` for the UI's 100% mode |
| `9–20` | Zero in the captured requests |

For both modes the API returned Win32 status `0`, 21 output bytes, and:

```text
43 58 65 00 aa 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
```

Those are observed transport results, not a general specification for every
firmware response. The captured setter's reply does not report the selected
threshold back. **A getter has not been identified.** Do not call a bare `0x65`
or manufacture a neighboring selector and describe it as a safe read.

The presence of a decimal-85 byte suggests parameterized threshold handling,
but only `0` and `85` were correlated with this UI. It does not establish
arbitrary-percentage support. A first Linux implementation should accept only
these two reviewed modes.

## Manual differential and limits

The human reported an initial 85% selection, then changed to 100%, back to 85%,
and repeated the pair after trace coverage was expanded. In the combined trace,
the instructed changes produced:

| UTC time, 2026-11-13 | Mode | Byte 8 | API status |
| --- | --- | --- | --- |
| `18:40:13.448` | 100% | `00` | `0` |
| `18:41:09.585` | 85% | `55` | `0` |

Another matching `00`/`55` pair appeared at `18:44:33.439`/`18:44:36.508` during
the subsequent UI activity. Do not count these automatically as independently
instructed experiments. The last captured battery setter selected `55`; the
human confirmed restoring 85%.

Standard battery snapshots provided an independent behavioral check:

- Initially, with 85% selected and about 93% reported charge: AC online,
  `Charging=False`, `ChargeRate=0`.
- After the first 100% selection: AC online, `Charging=True`,
  `ChargeRate=7993` in the Windows provider's reported units.
- After restoring 85%: AC online, `Charging=False`, `ChargeRate=0`.
- `FullChargedCapacity` stayed **36,960 mWh**. It is not a cap-state indicator
  in these snapshots.

This demonstrates a charging-state differential above the configured limit,
not a measured full discharge/charge cycle or proof of the exact 85% stop point.
The provider capture establishes the firmware-facing request; it does not by
itself reconstruct the complete application-to-broker call graph.

## ACPI route, recovered while Windows remained running

The [table exporter](/files/donor-controls/export-acpi.ps1) read DSDT/SSDT bytes
using Windows `GetSystemFirmwareTable`; it did not evaluate AML. Donor DSDT:

```text
length: 126060 bytes
OEM/table: SECCSD / LH43STAR
SHA-256: 5eac06073a50e25b94c55f888e08308ebf37a27b60e0fa959f0debbd5028dd55
```

`iasl 20260408` disassembled it successfully, with an unrelated conflicting
`External (BNUM)` warning. This is not a claim that the generated ASL recompiles
cleanly. The API exposes only the first SSDT for duplicate table signatures;
this is not a complete SSDT collection.

In the retained `DSDT.dsl`:

- Lines `26203–26217`: `\_SB.PCI0.AMW0` is a `PNP0C14` WMI device. `_WDG`
  maps GUID `...0001` to method object `00`, one instance, method flag `0x02`.
  The version GUID `...0000` is a separate data block; `...0002` maps to `WM01`.
- Lines `26224–26264`: `AMW0.WM00` accepts the input buffer. Its special
  SAFI/DSAB branch is for selector `0x7a`; the observed `0x65` request goes
  through `SAWS(Arg2)` instead.
- Lines `26180–26198`: `SAWS` holds `MTX1`, copies the 168-bit/21-byte command
  to `SABF` in the firmware's `SAWB` memory region, invokes `MSMI(SANO)`, and
  returns the buffer. `MSMI` is defined at lines `1547–1555`.

Thus the WMI mapping and AML routing agree with the live provider capture.
This establishes a firmware transport, not the terminal storage medium or a
full SMM-handler reconstruction. **Use the WMI/ACPI method, not hardcoded
physical-memory or port writes.**

## Next Linux implementation slice

1. Boot donor into Linux and confirm the exact DMI/BIOS and WMI GUID/device
   mapping. Check for existing driver ownership before binding anything new.
2. Build a small, explicitly loaded, DMI-guarded WMI test module using
   `wmidev_evaluate_method(wdev, 0, 1, ...)` and exactly the reviewed 21-byte
   buffers. This can use an existing distribution kernel plus matching headers;
   it need not require a custom kernel image. Secure Boot/module-signing policy
   must be checked rather than disabled casually.
3. Make probe read-only: no automatic setter on module load, boot, or resume.
   Expose only an explicit privileged 85/100 operation, serialize requests,
   validate response type/length/status, and retain the response.
4. With recovery available, test both modes and the charging differential.
   Do not promise a current-state readback based on a cached last-written value.
5. Identify a real getter by further observed UI behavior or static firmware/app
   analysis before presenting a complete standard power-supply threshold ABI.
   Then assess upstream integration under `drivers/platform/x86/` and battery
   power-supply extensions.

Do not force-bind `samsung-laptop` or merely add `SAM0701` to the newer
`samsung-galaxybook` driver's ID table: their binding gates and transports differ,
as the original discovery explains. No Linux setter/module is supplied yet.

## Evidence preservation and related work

The [observation toolkit](/files/donor-controls/README.md) records private capture
locations, hashes, coverage limits and resumption. All observers stopped and
detached; the investigator made no driver, boot-debug or amplifier changes.

- [Pen sensitivity](../input/donor-pen.md): the same manual differential reached
  a Windows filter's software pressure remapping, not this firmware transport.
- [Audio investigation](../audio/donor.md): sibling hardware work. User-mode
  WMI/HID observation does not provide kernel HDA transaction access.
