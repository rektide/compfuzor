---
type: Investigation
title: Donor Galaxy Book battery — charge-cap discovery and reverse-engineering handoff
description: Windows software stack and SABI transport evidence for the SM-W727 battery charge cap, why source gates predict Linux exposes no control, candidate commands, and gated next experiments.
resource: /doc/power/battery-discovery0.glm53m.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-11-13}
updated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-13}
sources:
  - resource: opencode://ses_e29f7e142ffe5lfGLRhsvYDFC1
    title: Link the subsequent manual Windows validation and observed extended setter, preserving the original read-only discovery as historical evidence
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

## Follow-up — manual Windows validation

The [current battery account](./donor-battery.md) supersedes this discovery's
command guesses: manual 85%/100% toggles were observed at the WMI provider
boundary, using selector `0x0065`, prefix `82 cc dd`, and value `55`/`00`.
Donor's DSDT independently confirms the WMI-to-firmware route. The original
read-only session below is preserved; its "no commands issued" and open-command
statements describe that earlier session, not the subsequent human-driven tests.
The related [pen investigation](../input/donor-pen.md) found a Windows software
pressure filter rather than a firmware setting.

## Outcome and boundary

The Windows "battery cap" on the donor (Samsung Galaxy Book 12 LTE,
SM-W727VZKBVZW) is Samsung's **Battery Life Extender**, a Samsung Settings
(GalaxySetting) feature named in the installed software. The supporting
software stack was **inventoried** (UI app, broker services, firmware service,
kernel driver, ACPI device, WMI bridge), and the wsabi.dll → WMI
`WmiAcpiMethod.CallSabiFunction` transport's request-buffer layout is
**decoded from static binary evidence**. The battery-specific routing from UI
through the broker to a leaf transport is *not* proven — it rests on strings
co-presence in the staged binaries, not on traced calls — and the specific
SABI command number this firmware uses for the charge cap is **not yet
extracted**; it has two era-ranked candidates (below) and experiments that
would decide between them.

**No charge-cap state was changed, no firmware method was executed, and no SABI
command (not even a read) was issued during this investigation.** Everything
below is read-only inventory, file copying for static analysis, and source
reading. The 85% question ("fixed 85% mode" vs "arbitrary limit") remains
open with a lean: the feature name and its 2017-era binaries point toward a
boolean mode, but the exact command and its argument semantics are unproven,
and the arbitrary-percentage control documented in kernel source belongs to
the newer epoch this machine likely predates.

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
Performance}` — **no battery-cap value was found under the queried Samsung
keys**, a bounded negative: the GalaxySetting app's 8 KB `settings.dat` hive
was staged but not parsed, and unqueried hives were not examined. The finding
is consistent with (but does not prove) firmware-side persistence.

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
builds a **21-byte (0x15) request buffer**. The instruction
`66 c7 45 58 43 58` (`mov WORD PTR [rbp+0x58], 0x5843`) stores the little-endian
value 0x5843, so the **wire bytes are `43 58`** (ASCII "CX" when read as bytes;
the *value* 0x5843 reads "XC" only as a big-endian ASCII constant). The
`0x58`-relative offsets below are **RBP-relative stack slots**; the normalized
wire offset is the buffer position actually marshalled:

```
stack slot    wire offset  size   content
[rbp+0x58]    0x00         2      safn = 0x5843  (wire bytes 43 58; SABI v3 main_function value)
[rbp+0x5a]    0x02         2      sasb (command/feature selector, passed in by caller)
[rbp+0x5c]    0x04         1      rflg (reply flag; not initialized on request)
[rbp+0x5d]    0x05         16     data payload from caller
```

marshalled into WMI in-parameter `inData.DataBuffer` (uint8 array) with
`Bytes`=0x15, executed as method **`CallSabiFunction`** (WmiMethodId 1) on
`WmiAcpiMethod` instance `ACPI\PNP0C14\0_0`, result read from `outData`
(`Size` + `DataBuffer`). The 21-byte length and the SAFN 0x5843 leading word
match the Linux `samsung-galaxybook` driver's `sawb` settings buffer
(`GB_SAFN 0x5843`, `GB_SAWB_LEN_SETTINGS 0x15`). That match establishes a
**shared container layout** — it does not by itself establish that this
firmware implements the same command set or descends from the same firmware
lineage; which sasb selectors this firmware honors remains unverified.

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

So the *candidate* Windows control path, assembled from inventory and
strings co-presence, is:

```
GalaxySetting.exe (UWP UI, "Battery Life Extender" toggle)
  → Samsung System Agent / SafiService (named-pipe IPC)
    → either wsabi.dll → WMI root\wmi WmiAcpiMethod.CallSabiFunction (→ ACPI WMI mapper → firmware SMI)
      or DeviceIoControl(IOCTL_SAFIDRV_PROCESS_SABI_COMMAND) → SafiDrv.sys → ACPI\SAM0701
        → (inferred, unobserved terminal) EC / firmware NVRAM / other persistent state
```

The wsabi.dll leaf transport and its wire format are proven from disassembly;
which of the two leaf transports SafiService itself uses for battery commands
was not traced, and the battery-specific UI→broker→leaf routing is likewise
unproven. The persistence medium at the terminal is inference (below), not
an observation.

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
  Sub-Notebook) or specific old boards; the donor's chassis type 32 (Tablet)
  is outside that set. Additionally `samsung_init` (source lines 1667-1668)
  returns `-ENODEV` immediately when `efi_enabled(EFI_BOOT)` — **before** the
  force/DMI check — so on a UEFI-booted system the module refuses to load and
  `force=1` cannot bypass it. Binding also still requires the legacy SABI
  memory interface (`SECLINUX` / `SwSmi@`) to exist in this firmware, which
  the Windows stack's WMI tunnel suggests may be superseded.
- Together these source gates **predict** that stock Linux auto-binds neither
  driver on this machine. This session ran Windows-only; donor Linux binding
  behavior was not observed here, and the user's Linux boot mode (UEFI vs
  legacy) is unmeasured — Windows on this 2018 AMI firmware is almost
  certainly UEFI, but that does not measure how the donor's Linux is booted.

`samsung-galaxybook.c` + its admin-guide doc — the 2019+ driver:

- Binds only ACPI IDs `SAM0426`–`SAM0430`, `SAMB430` (SCAI device). The donor
  has `SAM0701` instead → source predicts no binding, consistent with the
  user's report that Linux sees no control (not an observation of this
  session, which ran Windows-only).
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
| What does Windows set? | The "Battery Life Extender" feature; user reports it caps at **85%** | Feature name observed in binaries; the 85% value and single-mode shape are user-reported, not artifact-derived |
| Is the percentage selectable in the UI? | No slider/preset strings found in the staged 2017 binaries; the newer preset strings (50–90) belong to the post-2019 Galaxy Settings/SCAI era | Inferred lean (absence + era), not established; exact command semantics unproven |
| Where does the value live? | Not found in the queried Samsung registry keys (bounded negative; app `settings.dat` unparsed); survives OS reinstall per user → firmware-side state (EC / UEFI variable / other) behind the SABI-family path | Inferred; medium unidentified |
| Arbitrary threshold possible on this machine? | Unknown; requires the SABI command's argument semantics. If it is the boolean 0x66 form, no. If the firmware implements the SASB 0x7a/GUDS 0xe9 form, possibly yes with byte values | Open — the decisive experiments are below |

## Candidate SABI commands (for future, explicitly approved, work)

Both go through the 21-byte buffer whose wire bytes start `{43 58 | sasb:u16
LE | rflg | data[16]}` on `WmiAcpiMethod.CallSabiFunction` (or the equivalent
ACPI method once the WMI block's GUID/AML is identified from Linux):

1. **Boolean extender (SABI v3, most likely for this era)** — sasb `0x65`
   (get) / `0x66` (set), data `0x81` on / `0x80` off. This is exactly
   `samsung-laptop`'s `battery_life_extender`.
2. **Threshold form (newer SCAI epoch)** — sasb `0x7a`, data
   `{0x82, 0xe9, 0x91|0x90, value}` (get/set, value 0 = 100). If this
   firmware accepts it, the cap is arbitrarily settable.

These are era-ranked guesses, not verified selectors: the firmware's command
semantics are unknown, and issuing even a "get" with an era-guessed selector
executes unvalidated firmware code — an SMI path could in principle have
side effects regardless of the caller's intent. Before invoking either,
validate the AML behind the WMI method (experiment 1) and obtain explicit
approval; prefer whichever selector the AML or decompiled managed logic
corroborates over either guess.

## Next experiments (ordered, cheapest evidence first; 3–4 are gated)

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
3. **SABI GET via WMI (firmware method execution — gated):** from Linux,
   evaluate the identified WMI method (via `acpidbg`, `acpi_call`, or a small
   module using `wmi_evaluate_method`) with a GET-form 21-byte buffer for the
   corroborated candidate. This executes firmware code whose semantics are
   only era-guessed, so it requires AML validation from experiment 1 plus
   explicit approval first; "it is only a get" is not a safety argument.
4. **Write experiments, only after 1–3:** prefer the kernel's standardized
   surface or the identified WMI shim — a small dedicated driver/module that
   evaluates the exact validated WMI method — over probing the legacy
   `samsung-laptop` driver. In particular **do not reach for
   `modprobe samsung-laptop force=1`**: `samsung_init` refuses to load outright
   under `efi_enabled(EFI_BOOT)` (source lines 1667-1668, before the
   force/DMI check), so on a UEFI boot `force=1` cannot work at all; on a
   legacy boot it would still be an unvalidated probe with init side effects
   (e.g. the SECLINUX-era `set_linux` command; the SwSmi v3 config marks it
   0xff/not present, per source). Donor Linux boot mode is unmeasured, but
   the principle stands either way: dedicated validated shim, not force
   probing the legacy driver.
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

- Chain of evidence for the wsabi WMI transport: strings (class/method names)
  → disassembly (buffer layout, SAFN value 0x5843 stored as wire bytes
  `43 58`, length 0x15) → live WMI schema (method `CallSabiFunction`,
  WmiMethodId 1, instances on PNP0C14) → kernel source cross-check (SAFN
  0x5843, SAWB len 0x15 — a layout match, not proof of a shared command
  set). Agreement of four independent sources; **high confidence in the
  transport and its wire format**.
- Feature name "Battery Life Extender": verbatim in `SamsungSystemManager.exe`
  strings; corroborated by the kernel driver's same-named SABI commands;
  **high confidence** this names the Windows feature the user operates. The
  UI shape (single toggle vs presets) and the 85% value are user-reported,
  not artifact-derived.
- "Linux binds neither driver": a **source-gate prediction** — chassis 32
  observed vs DMI table (samsung-laptop), SAM0701 observed vs ACPI ID table
  (samsung-galaxybook), plus the unconditional `efi_enabled(EFI_BOOT)`
  refusal in `samsung_init`. Donor Linux was not booted or observed in this
  Windows-only session; the prediction is consistent with the user's report.
- Battery-specific UI→broker→leaf routing: **unproven**; rests on inventory
  and strings co-presence, not traced calls.
- Exact charge-cap SABI command for *this* firmware: **open**; the two
  candidates are era-ranked, not confirmed.
- 85% as the baked-in cap value: from the user's report only; not yet
  corroborated by any artifact in this session.
- Persistence medium (EC / UEFI variable / other firmware state): bounded
  registry-negative observed (queried Samsung keys only; `settings.dat`
  unparsed), reinstall-survival user-reported; **medium confidence that it
  is firmware-side, medium unidentified**.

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
- Donor Linux boot mode (UEFI vs legacy) is unmeasured; it decides whether
  `samsung-laptop`'s EFI_BOOT refusal even applies to the donor's own Linux,
  though the dedicated-WMI-shim recommendation does not depend on it.

## Cross-references

- [`doc/audio/donor.md`](/doc/audio/donor.md) and
  [`doc/audio/donor-evidence.md`](/doc/audio/donor-evidence.md) — the sibling
  audio investigation on the same donor documents the tooling this battery
  pass reused: the SSH `remote.py` EncodedCommand pattern (and its
  command-line length limit this pass worked around with scp + `powershell
  -File`), donor-side staging directories, and the Ghidra/debugger setup the
  audio session established. Same machine identity (SM-W727VZKBVZW, BIOS
  P04HAE) — its driver-inventory outputs corroborate this doc's platform
  facts. The audio report owns amplifier evidence; this report owns
  battery/power.
