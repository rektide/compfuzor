---
type: Guide
title: Donor Windows control observation
description: Explicit-PID Frida logging for existing WMI and HID calls, read-only ACPI table export, manual differential practice, and retained battery/pen evidence.
resource: /files/donor-controls/README.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-13}
sources:
  - resource: opencode://ses_e29f7e142ffe5lfGLRhsvYDFC1
    title: Develop and smoke-test logging-only Windows observers, capture manual control changes, validate cleanup, and export ACPI tables through documented APIs
  - resource: /doc/power/donor-battery.md
    title: Observed battery request and firmware mapping from the differential
  - resource: /doc/input/donor-pen.md
    title: HID feature observation resolved against the Windows pressure filter
---

# Windows control observation

This capability observes **existing user-mode control calls** on donor. It
does not invoke a battery command, set a pen feature, attach a kernel debugger,
or provide Windows HDA/amplifier register access.

## Scope and prerequisites

- Windows host with Python and Frida. Donor's existing `frida 17.26.2` was
  reused; no Frida server/listening port, driver installation, Secure Boot
  change, or reboot was needed.
- Sufficient rights to attach the explicitly selected processes. Administrative
  SSH access worked for these Samsung services and the WMI provider host.
- A human operating the settings UI, one feature at a time.

**Logging-only is not zero impact:** Frida injects code and temporarily hooks
functions; timing and process stability can be affected. Hooks never invoke
control exports, replace functions, write request buffers, or alter return
values. Use a bounded session and retain a recovery path.

## Observer

Copy `observe.py`, `settings.js`, and `wmi.js` together into a new private
directory on Windows. Identify current processes with `Get-Process` and inspect
the WMI hosts' loaded modules; the successful capture host loaded `wmiprov.dll`
and `WMICLNT.dll`. Multiple hosts may exist. Old PIDs are not reusable identities.

After selecting and checking `$PenPid` and `$WmiProviderPid`, for example:

```powershell
$Python = 'C:\ProgramData\scoop\apps\python\current\python.exe'
& $Python -u .\observe.py --settings-pid $PenPid --wmi-pid $WmiProviderPid `
  --seconds 1800 --output .\capture.jsonl
```

Both PID options can be repeated. `--settings-pid` observes native device IOCTLs,
relevant registry value writes, device opens, and HID feature get/set calls.
`--wmi-pid` observes `WmiExecuteMethodA/W`, filtered to `ACPI\PNP0C14` instances.
No process is selected implicitly. The Python host and Frida attach are local
to Windows; an SSH stdio transport can carry the log back to Linux.

The output must be new. The observer writes JSONL to that file and stdout,
including hook readiness, PID/profile, script digest, UTC time and thread ID.
Wait for each expected `ready` record **and** `observer-armed` before requesting
a human action. A loaded hook is not proof that the desired operation crosses
it; the first narrow settings-only trace missed the battery request.

The default is a continuous **30-minute capture window**, not a short burst.
Choose a longer finite window with `--seconds` if needed. Stop early from another
PowerShell session by creating its marker:

```powershell
New-Item -ItemType File .\capture.jsonl.stop
```

Normal exit/error cleanup detaches owned sessions. Inspect `observer-stopped`
and any `detach-error`/script-error records; a terminal marker alone is not
proof that every hook worked. The marker is checked periodically; it is not
a command channel to the target application. Cleanup does not delete captures
or other state. Abrupt host termination has not been tested as a cleanup path.

### Coverage limits

- No kernel instrumentation, firmware execution by the observer, arbitrary
  asynchronous completion tracing, or process restart/relaunch tracking.
- Native device buffers are capped at 128 bytes; WMI buffers at 256 bytes.
  Lengths/truncation are reported. Each script reports when its 10,000-event
  limit is reached. These limits were not reached in the manual captures.
- Network/AFD IOCTLs are excluded from the maintained settings profile. Existing
  or reused device handles may have unknown/stale path attribution.
- A pending native IOCTL is not a final failure. Use the enclosing API's final
  result where available, as with `HidD_SetFeature` in the pen experiment.
- Nested forwarded APIs can produce duplicate observations. Pair calls/replies
  by PID, thread and API; do not collapse distinct repeated UI requests.
- Raw logs can contain device identifiers and private process buffers. Keep
  captures private; publish only reviewed, necessary protocol evidence.

## ACPI table export without Linux boot

Run the separate [exporter](./export-acpi.ps1) with a new output directory:

```powershell
.\export-acpi.ps1 -OutputDirectory .\acpi-capture
```

It uses `EnumSystemFirmwareTables`/`GetSystemFirmwareTable`, saves only DSDT and
the first API-visible SSDT, records signature inventory and SHA-256 values, and
does **not** evaluate ACPI methods. It deliberately does not copy the MSDM
product-key table. Duplicate SSDT signatures cannot all be selected through this
API. Copy the files to Linux for offline `iasl -d DSDT.dat`; use Linux `acpidump`
later if a complete SSDT set is required. Respect disassembler warnings.

## Offline pen-filter analysis

[`PenSeeds.java`](./PenSeeds.java) exports pseudocode and assembly from Ghidra
12.2 for the exact retained `PenS2Helper.sys` digest, refusing any other artifact
and requiring a fresh output directory. It never executes the driver. Its
byte-identical scratch predecessor was compiled and run for the investigation;
see the [pen account](../../doc/input/donor-pen.md#address-bound-filter-evidence)
for addresses, interpretation and limitations. Keep Ghidra project paths outside
dot-prefixed directories, as in the audio investigation's workaround.

## Verification and retained evidence

The discovery predecessor captured the human's battery and pen changes. The
maintained version removes unused .NET-wrapper hooks/socket noise and requires
explicit PIDs. It was separately smoke-tested on donor: both profiles loaded,
reported readiness, and detached cleanly. No further setting change was made
during that smoke test. The maintained ACPI exporter reproduced the same DSDT
and SSDT hashes as the discovery exporter.

Local checks:

```sh
PYTHONDONTWRITEBYTECODE=1 TMPDIR=/tmp/opencode python3 files/donor-controls/test_observe.py
node --check files/donor-controls/settings.js
node --check files/donor-controls/wmi.js
```

Four unit tests cover argument scope, stop/detach, detach on load failure, and
capture overwrite refusal. They do not simulate the Windows ABI or hardware.

Private scratch is `.test-agent/donor-controls/`. Completed original JSONL
captures were copied back from donor and their SHA-256 values matched remotely:

| Capture | SHA-256 |
| --- | --- |
| `controls-battery-20261113-1.jsonl` — initial narrow hooks | `20a49422ad2bdfacee0b1018a7120a4c46970dfd36c8e2ab21dc78122a79c62c` |
| `controls-provider-20261113-1.jsonl` — first provider capture | `2e35a78405c6ef2d1c4875611dec8ed287ab7bea9f90cf6709faebccc965e421` |
| `controls-combined-20261113-2.jsonl` — battery/pen differential | `c1b771188323da38f83485f55834fb6293361cdeb2f47dcaf05802ff5ec1b0cb` |

All ended with `observer-stopped`, without detach/script errors. The scratch
also retains standard battery snapshots, registry/device/module inventory,
hash receipts, pen-driver analysis and offline ACPI disassembly. Captures and
proprietary binaries are **not committed**. Their remote copies are under
`C:\Users\rektide\battery-investigation`; the maintained scripts were smoke-tested
under `controls-tools-20261113` there. The superseded discovery scripts remain
as receipts rather than being silently replaced.

## Related investigations

- [Sensors and GNSS](../../doc/hardware/donor-sensors.glm53m.md): reuse of the
  exported ACPI tables plus read-only Windows enumeration to scope Linux
  support for the SX9310 proximity, K2HH accelerometer, BH1733 light sensor,
  and BCM4752 GNSS.
- [Battery](../../doc/power/donor-battery.md): firmware-facing setter observed,
  Linux implementation and a getter still pending.
- [Pen](../../doc/input/donor-pen.md): feature report is consumed by a Windows
  pressure-remapping filter; do not replay it to Linux digitizer firmware.
- [Audio](../../doc/audio/donor.md): different transport boundary. These tools
  do not make Frida a kernel-driver tracer or enable WinDbg kernel debugging.
