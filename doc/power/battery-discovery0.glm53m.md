---
type: Investigation
title: Donor Galaxy Book battery — charge-cap discovery and reverse-engineering handoff
description: Windows software stack and SABI transport evidence for the SM-W727 battery charge cap, why Linux exposes no control, candidate commands, and safe next experiments.
resource: /doc/power/battery-discovery0.glm53m.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-11-13}
sources:
  - resource: opencode://ses_e2cb915c6ffeMmGBmMgypLiDXQ
    title: Read-only donor inventory of Samsung power software, staged-binary static analysis, kernel-source comparison, and this handoff
  - resource: file:///usr/local/src/linux/drivers/platform/x86/samsung-laptop.c
    title: Local Linux 7.3 SABI driver — battery_life_extender commands 0x65/0x66 and the DMI chassis gate
  - resource: file:///usr/local/src/linux/drivers/platform/x86/samsung-galaxybook.c
    title: Local Linux 7.3 Galaxy Book driver — SAWB buffer, CSFI methods, charge_control_end_threshold implementation
  - resource: file:///usr/local/src/linux/Documentation/admin-guide/laptops/samsung-galaxybook.rst
    title: Kernel doc — Samsung Settings interop presets 50/60/70/80/90 and the no-start-threshold limitation
  - resource: file:///usr/local/src/linux/Documentation/ABI/testing/sysfs-class-power
    title: charge_control_end_threshold sysfs ABI and its arbitrary-percentage caveat
  - resource: opencode://ses_e2cc28655ffeG4VH3o6rSZ2Ppt
    title: Prior donor audio session whose remote.py helper, scratch layout, and driver inventory this work reused
---

# Donor battery charge-cap discovery

## Outcome and boundary

The Windows "battery cap" on the donor (Samsung Galaxy Book 12 LTE,
SM-W727VZKBVZW) is Samsung's **Battery Life Extender**, a Samsung Settings
(GalaxySetting) feature that reaches the firmware through the **SAMSUNG SABI
command protocol tunneled over WMI** on the standard ACPI WMI mapper device.
The full Windows software chain is identified and the exact wire format of the
transport is decoded from static binary evidence. The specific SABI command
number this firmware uses for the charge cap is **not yet extracted** — it has
two strong candidates (below) and a short list of experiments that would
decide between them.

**No charge-cap state was changed, no firmware method was executed, and no SABI
command (not even a read) was issued during this investigation.** Everything
below is read-only inventory, file copying for static analysis, and source
reading. The 85% question ("fixed 85% mode" vs "arbitrary limit") is answered
provisionally: all named evidence points to a boolean firmware-baked mode, and
the arbitrary-percentage path is documented as the newer-epoch feature this
2017 machine predates.

## Observed facts (donor, this session)

Machine and firmware (from `Win32_ComputerSystem`/`Win32_BIOS`/`Win32_BaseBoard`,
`.test-agent/donor-battery/inventory.txt`):

- Model: `Galaxy Book 12 LTE`, board product `SM-W727VZKBVZW`
- BIOS: `P04HAE.000.180312.WY.1545`, American Megatrends, 2018-03-11
- OS: Windows 10 Home 19045 (22H2), admin SSH account `rektide`
- **SMBIOS chassis type: 32 (Tablet)** (`Win32_SystemEnclosure`)
- ACPI `SAM*` devices present: `SAM0101` (AMOLED panel), `SAM0201` (K2HH
  accelerometer), `SAM0203` (SX9310 proximity), `SAM0204` (BH1733 ALS),
  `SAM0602` (ModemCtrl), `SAM0603` (AppNodeEnum), **`SAM0701` (Samsung
  Firmware Interface Device)**. No `SAM0426`–`SAM0430`/`SAMB430`.

Battery (from `powercfg /batteryreport` and `root/wmi`, `inventory.txt`,
`inventory5.txt`):

- Name `SR Real Battery`, chemistry LION, design capacity **39,039 mWh**,
  full-charge capacity **36,960 mWh** (94.7% of design), cycle count **37**
- Battery is a standard `ACPI\PNP0C0A` Control Method Battery
- The 94.7% ratio is consistent with wear on a 2018 battery; it is **not** an
  85%-cap signature. Whether the cap is currently on or off is **unknown** —
  this firmware may not fold the cap into the reported full-charge capacity,
  and the cap toggle state was not read.

Windows software stack (from services/drivers/Appx/registry/filesystem
inventory, `inventory.txt`–`inventory3.txt`):

| Layer | Component | Evidence |
|---|---|---|
| UI | `SAMSUNGELECTRONICSCoLtd.GalaxySetting` 1.0.60.0 (UWP "Samsung Settings") | Appx listing; `AppxManifest.xml` (AppService `com.galaxysetting.service`, protocol `sec-uap-galaxysetting`) |
| Broker/service | `Samsung System Service` (`SamsungSystemService.exe`, Samsung System Agent 1.0.48) | Win32_Service, LocalSystem |
| Firmware service | `SafiService` — "Samsung Firmware Interface Service" | Win32_Service running from DriverStore `safidrv.inf_amd64_0e89535d35916282` |
| Kernel driver | `SafiDrv.sys` v1.0.0.7 (2017-10-09, WHQL-signed) bound to `ACPI\SAM0701` | `Get-PnpDeviceProperty` on `ACPI\SAM0701\1` → service `SafiDrv`, INF `oem32.inf` |
| WMI bridge | `root/wmi:WmiAcpiMethod.CallSabiFunction`, `WmiAcpiVersion`, instances on `ACPI\PNP0C14\0_0` (WMI mapper) | `Get-CimClass` schema dump (`inventory4.txt`) |

Registry `HKLM\SOFTWARE\Samsung` contains `PowerSetting`, `PowerSettingVZW`
(only `Version` values), and `SamsungSettings\{PenOption,PenPressureTH,
Performance}` — **no battery-cap value is stored in the registry**, consistent
with firmware-side persistence. The GalaxySetting app keeps an 8 KB
`settings.dat` hive (staged, not parsed).

## Static binary evidence (staged copies under `.test-agent/donor-battery/analysis/`)

All files copied to `C:\Users\rektide\battery-investigation\` on the donor,
then `scp`'d to the local scratch. Hashes of key files:

- `wsabi.dll` sha256 `a1c3675c9d48aee3fee36e3d045b773408f01727593cf2dc19bb51649a439c47`

### Transport decoded from wsabi.dll (objdump, observed)

`wsabi.dll` ("Windows SABI", PDB
`N:\WSABI\SRC\WmiAcpiTest_20120726\WmiAcpiInterfaceLib\x64\Release\WSABI.pdb`)
is the native x64 library that executes SABI commands over WMI. Strings:
`SELECT * FROM WmiAcpiMethod`, `SELECT * FROM WmiAcpiVersion`,
`SELECT * FROM MSSmBios_RawSMBiosTables`, `Global\WmiAcpiInterfaceMutex`,
debug traces `SABI In :` / `SABI Out:`. The call site at `0x180001ba3`–`0x180001be8`
builds a **21-byte (0x15) request buffer**:

```
offset 0x58: WORD 0x5843      ; SAFN signature ("XC"), same as SABI v3 main_function
offset 0x5a: WORD sasb        ; command/feature selector, passed in by caller
offset 0x5c: BYTE rflg        ; reply flag (not initialized on request)
offset 0x5d: 16 bytes data    ; payload from caller
```

marshalled into WMI in-parameter `inData.DataBuffer` (uint8 array) with
`Bytes`=0x15, executed as method **`CallSabiFunction`** (WmiMethodId 1) on
`WmiAcpiMethod` instance `ACPI\PNP0C14\0_0`, result read from `outData`
(`Size` + `DataBuffer`). This is the same SAFN 0x5843 signature and 0x15
length used by the Linux `samsung-galaxybook` driver's `sawb` settings buffer
(`GB_SAFN 0x5843`, `GB_SAWB_LEN_SETTINGS 0x15`) — the 2017 firmware already
spoke the SAWB-lineage protocol, just tunneled through WMI instead of the
newer direct `CSFI` ACPI method on `SCAI`.

### Feature identification (strings, observed)

- `SamsungSystemManager.exe`: "Battery Life Extender" appears verbatim —
  *"Galaxy Settings is not installed. Please install Galaxy Settings which
  includes Battery Life Extender, Screen mode, Pattern Log-in, User manual,
  and other Samsung features."* — plus " AMOLED Screen mode, BATT life
  extender", "Power plan control (SABI) - ", battery-temperature
  charge-stop strings, `WSABIHelper`.
- `SafiService.exe` (mixed-mode C++/CLI, PDB
  `E:\views\KBLVzW\DEV\src\drivers\SafiDrv\...` — "KBLVzW" = this Kaby Lake
  Verizon platform): `CallSabiFunction`, `InvokeSABICommand`, `IsSABISupport`,
  `IOCTL_SAFIDRV_PROCESS_SABI_COMMAND`, `IOCTL_SAFIDRV_GET_GPIO_VALUE`,
  `SAFI_EVENT_SUB_COMMAND_BATTERY`, `ChargingMonitor`, `HandleChargingEvent`,
  `FeatureManager`, `FeaturesForAll`, `FeaturesForVerizon`.
- `Samsung.Firmware.dll` (same driver source tree): `GUID_DEVINTERFACE_SAFIDRV`,
  `OpenSAFIDriver`, `InvokeSABICommand`, charger-type classification
  (`FastCharger`/`SlowCharger`/`InboxCharger`).
- `SafiIPCLib.dll`: named-pipe IPC server/client used by the service stack.

So the Windows control path is:

```
GalaxySetting.exe (UWP UI, "Battery Life Extender" toggle)
  → Samsung System Agent / SafiService (named-pipe IPC)
    → either wsabi.dll → WMI root\wmi WmiAcpiMethod.CallSabiFunction (→ ACPI WMI mapper → firmware SMI)
      or DeviceIoControl(IOCTL_SAFIDRV_PROCESS_SABI_COMMAND) → SafiDrv.sys → ACPI\SAM0701
        → EC / firmware NVRAM (charge cap state persists here)
```

which of the two leaf transports SafiService itself uses for battery
commands was not disassembled to completion; both terminate in the same
SABI command space.

### What was *not* found (negative results, bounded)

- No `7a 82 e9` byte triple (the newer threshold command tail
  SASB=0x7a/GUNM=0x82/GUDS=0xe9) in any staged binary as a literal.
- No `ldc.i4 0x65`/`0x66` IL constants attributable to a specific method —
  `1f 65`/`1f 66` byte pairs exist but cannot be attributed without a proper
  IL decompiler; treat as noise.
- The binary MOF (`wmof64.dll` resource, `FOMB` container, staged as
  `analysis/mof_800000a0_409.bin`) is compressed; the WMI GUID for the
  `WmiAcpiMethod` block was not extracted from it. It is directly obtainable
  from Linux instead (below).
- `root/wmi` exposes no Samsung-named battery control class beyond the
  generic `WmiAcpiMethod` (battery WMI classes are the standard
  `BatteryStaticData`/`BatteryStatus`/`BatteryCycleCount`/etc.).
- `BatteryStaticData` WMI queries return "Generic failure" on this build;
  `BatteryFullChargedCapacity`/`BatteryCycleCount` work.

## Kernel-side reading (local Linux 7.3 source, observed from source)

`samsung-laptop.c` — the SABI-era driver:

- SABI v3 (`SwSmi@` signature, main_function 0x5843) defines
  `get/set_battery_life_extender` = **0x65/0x66**, values 0x80 off / 0x81 on;
  also `get/set_usb_charge` 0x67/0x68. Exposed today as a deprecated sysfs
  `battery_life_extender` toggle and as the modern `charge_types` power-supply
  extension (`STANDARD`/`LONGLIFE`) — a **boolean**, no percentage.
- Its DMI gate matches only chassis types 8/9/10/14 (Portable/Laptop/Notebook/
  Sub-Notebook) or specific old boards. **The donor's chassis type 32 (Tablet)
  does not match**, so the driver will not bind without `force=1` — and
  binding still requires the legacy SABI memory interface (`SECLINUX` /
  `SwSmi@`) to exist in this firmware, which the Windows stack's WMI tunnel
  suggests may be superseded. Both points are why stock Linux looks read-only.

`samsung-galaxybook.c` + its admin-guide doc — the 2019+ driver:

- Binds only ACPI IDs `SAM0426`–`SAM0430`, `SAMB430` (SCAI device). The donor
  has `SAM0701` instead → no binding (matches the user's report that Linux
  sees no control).
- Battery charge control via ACPI method `CSFI` with
  `SAFN 0x5843, SASB 0x7a (power management), GUNM 0x82,
  GUDS {0xe9, 0x90|0x91, value}` exposing
  `/sys/class/power_supply/BAT*/charge_control_end_threshold` (accepts 1–100,
  stores 0 for 100). The kernel doc states Samsung-settings interop uses
  **50/60/70/80/90** and warns some devices auto-off below 30; no start
  threshold exists.

## Synthesis: fixed 85% or arbitrary?

| Question | Answer | Status |
|---|---|---|
| What does Windows set? | A single "Battery Life Extender" mode; user reports it caps at **85%** | Observed (feature name in binaries; 85% from user report) |
| Is the percentage selectable in the UI? | No evidence of any slider/preset strings in the staged 2017 binaries; the newer preset strings (50–90) belong to the post-2019 Galaxy Settings/SCAI era | Inferred from absence + era of the binaries |
| Where does the value live? | Not in Windows registry; survives OS reinstall per user → EC/firmware NVRAM behind SABI | Inferred (registry absence observed; persistence reported by user) |
| Arbitrary threshold possible on this machine? | Unknown; requires the SABI command's argument semantics. If it is the boolean 0x66 form, no. If the firmware already implements the SASB 0x7a/GUDS 0xe9 form (container format matches), possibly yes with byte values | Open — the decisive experiment is below |

## Candidate SABI commands (for future, explicitly approved, work)

Both go through the 21-byte buffer `{58 43 | sasb:u16 | rflg | data[16]}` on
`WmiAcpiMethod.CallSabiFunction` (or the equivalent ACPI method once the WMI
block's GUID/AML is identified from Linux):

1. **Boolean extender (SABI v3, most likely for this era)** — sasb `0x65`
   (get) / `0x66` (set), data `0x81` on / `0x80` off. This is exactly
   `samsung-laptop`'s `battery_life_extender`. A get first is the safe probe.
2. **Threshold form (newer SCAI epoch)** — sasb `0x7a`, data
   `{0x82, 0xe9, 0x91|0x90, value}` (get/set, value 0 = 100). If this
   firmware accepts it, the cap is arbitrarily settable; test **get (0x91)**
   first.

## Safe next experiments (ordered, cheapest evidence first)

1. **Linux enumeration (pure reads, no firmware calls):**
   `ls -l /sys/bus/wmi/devices/*/` — find the method block whose
   `method_id`/`guid` corresponds to `WmiAcpiMethod` (the DSDT WMTF method
   behind `CallSabiFunction`); dump the DSDT (`acpidump`/`acpiexec` or
   `/sys/firmware/acpi/tables/DSDT`) and locate the WMI method's AML plus any
   `SwSmi@`/SMM-triggering region to settle whether the legacy SABI memory
   interface exists. Check `/sys/class/dmi/id/chassis_type` (expect 32).
2. **Cap-signature differential (needs human to toggle in Windows once):**
   record `BatteryFullChargedCapacity` (or Linux `charge_full`/`energy_full`
   and a full-charge session's stop point) before/after toggling Battery Life
   Extender. If FCC drops to ≈85% of design when enabled, the cap is visible
   in the fuel gauge and Linux-side observability is trivial.
3. **Read-only SABI GET via WMI (firmware method execution — get explicit
   approval first):** from Linux, evaluate the identified WMI method (via
   `acpidbg`, `acpi_call`, or a small module using `wmi_evaluate_method`)
   with the 21-byte GET buffer for candidate 1, then candidate 2. Both are
   reads; still, SMIs can have side effects, so treat as gated.
4. **Only after 1–3:** a write experiment, ideally via the kernel's own
   `charge_types` (`modprobe samsung-laptop force=1` then
   `/sys/class/power_supply/BAT*/charge_type`) — but note `force=1` makes the
   driver probe SABI memory and may run its init side effects (e.g. the
   SECLINUX-era `set_linux` command; the SwSmi v3 config marks it 0xff/not
   present, per source). Prefer the WMI route before force-loading.
5. **BIOS setup check (human, F2 at boot):** some Samsung BIOSes expose
   Battery Life Extender in Setup; would confirm firmware ownership and give
   a no-OS control path. Out of this session's scope (boot settings).

## Reusable investigation method

What this session actually did, in order — the recipe transfers to other
Samsung/oem EC features:

1. **Read the in-tree kernel drivers first.** They encode the vendor's
   protocol epochs (SABI vs SAWB/SCAI), command numbers, and binding gates —
   cheap, authoritative, and it frames every later observation. Local tree
   beats web lore.
2. **Read-only OS inventory of the donor** through SSH with PowerShell
   scripts (EncodedCommand for short ones; scp + `powershell -File` past the
   8191-byte cmd limit — see `.test-agent/donor-battery/remote-file.py`).
   Section per subsystem: identity/BIOS/chassis, battery, services, drivers,
   Appx, filesystem, registry, WMI schema, scheduled tasks.
3. **Follow the stack, not the name:** UI app → broker service → firmware
   service → kernel driver → ACPI device. `Get-PnpDeviceProperty` on the ACPI
   node reveals the driving service; the DriverStore package is the unit of
   copy.
4. **Stage binaries out, then strings before disassembly.** Feature names,
   PDB paths (build-tree codenames like `KBLVzW` date/locate the code), and
   IOCTL/protocol vocabulary fall out of `strings` (ASCII + UTF-16LE).
5. **Targeted disassembly around known constants** (`0x5843` found the buffer
   builder in one grep). Decode just the marshalling, not the whole binary.
6. **Enumerate the live WMI schema, never execute methods** during
   inventory; `Get-CimClass` with qualifiers gives method IDs and parameter
   shapes without side effects.
7. **Record negatives and ambiguous hits** (the `7a 82 e9` absence, the
   un-attributable `1f 65` IL pairs) so the next pass doesn't re-litigate
   them.
8. **Classify every conclusion** as observed / inferred-from / open, and
   keep firmware execution behind an explicit approval gate.

## Verification and confidence

- Chain of evidence for the transport: strings (class/method names) →
  disassembly (buffer layout, 0x5843, length 0x15) → live WMI schema
  (method `CallSabiFunction`, WmiMethodId 1, instances on PNP0C14) → kernel
  source cross-check (SAFN 0x5843, SAWB len 0x15, CSFI/GUDS semantics).
  Agreement of four independent sources; **high confidence**.
- Feature name "Battery Life Extender": verbatim in `SamsungSystemManager.exe`
  strings; corroborated by the kernel driver's same-named SABI commands;
  **high confidence** this is the Windows feature the user operates.
- "Linux binds neither driver": chassis 32 observed vs DMI table in source
  (samsung-laptop); SAM0701 observed vs ACPI ID table in source
  (samsung-galaxybook); **high confidence** (binding itself was not tested
  on a running Linux, but both gates are source-checked).
- Exact charge-cap SABI command for *this* firmware: **open**; the two
  candidates are era-ranked, not confirmed.
- 85% as the baked-in cap value: from the user's report only; not yet
  corroborated by any artifact in this session.
- Persistence medium (EC/firmware NVRAM vs UEFI variable): registry absence
  observed, reinstall-survival user-reported; **medium confidence**, medium
  remains unidentified.

## Remaining blockers

- The managed feature logic (which numeric SABI command the Battery Life
  Extender path sends) sits in mixed-mode/pure-IL assemblies
  (`SafiService.exe`, `SamsungSystemManager.exe`); a proper IL decompiler
  (e.g. ilspycmd) or full decompilation of the native marshalling would pin
  it. Not installed/attempted here per tooling-scope restraint.
- WMI block GUID for `WmiAcpiMethod`: compressed BMF not parsed; easiest from
  Linux sysfs.
- Cap-state observability (does the fuel gauge reflect the cap?) needs the
  one-time Windows toggle differential.
