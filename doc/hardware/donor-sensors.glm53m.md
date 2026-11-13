---
type: Investigation
title: Donor Galaxy Book sensors and GNSS — Linux support investigation
description: Evidence-grounded identity, bus topology, and Linux driver/gap analysis for SM-W727's SX9310 proximity, K2HH accelerometer, BH1733 ambient light, and BCM4752 GNSS, with smallest coherent additions and validation gates.
resource: /doc/hardware/donor-sensors.glm53m.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.3#max', at: '2026-11-13'}
sources:
  - resource: opencode://ses_e29b2e0bbffeLnr8AlReExhwuf
    title: This investigation — DSDT topology analysis, read-only Windows inventory and driver-binary corroboration, Linux 7.3 source survey, support matrix and gaps
  - resource: /.test-agent/donor-controls/acpi-tables-20261113/DSDT.dsl
    title: Retained donor DSDT disassembly (DSDT.dat SHA-256 5eac06073a50e25b94c55f888e08308ebf37a27b60e0fa959f0debbd5028dd55, iasl 20260408)
  - resource: /.test-agent/donor-sensors/inventory1.txt
    title: Windows PnP identity, parent, INF contents, services, and firmware-table counts for the four devices (this session, read-only)
  - resource: /.test-agent/donor-sensors/copy1.txt
    title: Driver-binary copy manifest with SHA-256 values for offline identity corroboration
  - resource: /doc/audio/donor.md
    title: Same-machine identity (SM-W727VZKBVZW, Windows 10 19045) and prior donor tooling context
  - resource: file:///usr/local/src/linux/drivers/iio/proximity/sx9310.c
    title: Linux 7.3 SX9310/SX9311 IIO driver with STH9310/STH9311 ACPI IDs and register defaults
  - resource: file:///usr/local/src/linux/drivers/iio/accel/st_accel_core.c
    title: Linux 7.3 st_accel LIS2HH12 settings, mount-matrix, and ST _ONT orientation handling
  - resource: file:///usr/local/src/linux/drivers/iio/accel/st_accel_i2c.c
    title: Linux 7.3 st_accel I2C binding whose ACPI table (SMO8840/SMO8A90) lacks Samsung IDs
  - resource: file:///usr/local/src/linux/drivers/gnss/Kconfig
    title: Linux 7.3 GNSS subsystem coverage — MediaTek, SiRFstar, u-blox serial and USB receivers only
  - resource: https://github.com/tobigun/samsung-kernel-smg800f/blob/master/drivers/sensors/k2hh.c
    title: Samsung's own Android kernel K2HH driver — STM vendor, WHO_AM_I 0x41, LIS2HH12 register model
  - resource: https://github.com/mbicz/bcm4752-init
    title: Independent BCM4752 Linux bring-up precedent (Yoga Book) — rfkill power, 921600 8N1, RAM-patch upload, GLME mode
---

# Donor sensors and GNSS — Linux support investigation

## Outcome and boundary

**Existing mainline drivers make two of the four devices — the SX9310
proximity pair and the K2HH accelerometer — promising candidates for small
ACPI-ID-match first experiments. The ambient light sensor needs a genuinely
new small IIO driver. The GNSS receiver needs transport/firmware work with no
mainline counterpart. None of this is established support for donor until a
Linux boot validates identity, resources, and behavior on this board.**

All observations here come from Windows-side, read-only inventory (PnP
identity, driver INFs and binaries, retained ACPI tables) plus source study of
a local Linux 7.3 checkout. **No sensor was activated, no register was written,
no GNSS location was requested, and no Linux boot has been observed by these
investigations**; the Linux claims below are about source support and match
tables, never about donor's running kernel. A note on what a "first
experiment" means: a driver probe is itself an activation step — after its
early WHO_AM_I read, `sx9310`/`st_accel` write default configuration registers
and enable the chip, so loading a module is a gated experiment, never a
read-only observation. Kernel source references are bound to
`/usr/local/src/linux` at Git HEAD
`c03c1a14507dfaf8b856c2608f9ac216021fc222` (self-identifies as 7.3.0), with no
unstaged changes in the inspected files. The DSDT is the retained export whose
SHA-256 is recorded above. The user's desire for support is not authorization
for firmware probing; this document proposes no live experiments before a
Linux baseline exists.

Exact target: Samsung Galaxy Book 12 LTE, baseboard `SM-W727VZKBVZW`,
Windows 10 Home x64 `10.0.19045` during collection (see the
[audio account](/doc/audio/donor.md) for machine identity). Windows
time stamps in receipts are local −05:00.

## Support matrix

| Device | Windows identity (observed) | Bus/address/resources (DSDT) | Linux chip driver, 7.3 | Donor ACPI match | Smallest coherent addition |
| --- | --- | --- | --- | --- | --- |
| `SAM0203` ×2 (SAR1, SAR2) | "SX9310 Proximity", Samsung `SX9310GRIP.dll` v1.0.0.2 | I2C5 `0x28` + GpioInt pin `0x02000014`; I2C0 `0x28` + GpioInt pin `0x02000013`; 400 kHz | Yes — `drivers/iio/proximity/sx9310.c` (IIO proximity) | **No** — ACPI table has only `STH9310`/`STH9311` | Add `SAM0203` to `sx9310_acpi_match` (sx9310.c:994–999); probe opens with a WHO_AM_I read that cleanly rejects a mismatch |
| `SAM0201` (ACC1) | "K2HH Accelerometer", Samsung `K2HHAcc.dll` v1.0.0.2 | I2C5 `0x1D`, 400 kHz, no IRQ; `ROTM` orientation + `PRIM` methods | Yes for the register-compatible part — `st_accel` supports `lis2hh12` | **No** — ACPI table has only `SMO8840`/`SMO8A90` | Add `{"SAM0201", LIS2HH12_ACCEL_DEV_NAME}` to `st_accel_acpi_match` (st_accel_i2c.c:132–137); decide orientation wiring |
| `SAM0204` (ALS1) | "BH1733 Ambient Light Sensor", `BH1733Als.dll` v1.0.0.3, ROHM-copyrighted INF | I2C5 `0x29`, 400 kHz, no IRQ; vendor `_DSM` carries ALS calibration data | **None in tree** (only a ChromeOS EC enum mentions BH1730) | None | Genuinely new IIO light driver for the BH1730FVC/BH1733 register family, gated on exact-part corroboration (see §SAM0204) |
| `SSE4752` (GPS0) | "Broadcom GNSS Bus Driver - 4752", `BcmGnssBus.sys` v20.24.8864.18 + `glgps` UMDF stack | UART on `\_SB.PCI0.UA00` (PCI 8086:9d66), ACPI default 115200, Windows HAL runs 921600; GpioInt pin `0x0202000E` | GNSS core present; **no Broadcom driver** (`drivers/gnss` has MediaTek/SiRF/u-blox serial + one USB id) | None | Not an ID-add: needs transport + RAM-patch bring-up; nearest path is userspace on the existing LPSS UART tty (Yoga Book precedent) |

## Platform plumbing these devices sit on

Donor runs Intel LPSS I2C/UART controllers in **mixed modes**, observed from
Windows parents (inventory1.txt §1/§4) and the DSDT mode switches
(`SMD0`/…/`SMD8` select ACPI `_HID` vs PCI `_ADR`):

| Controller | Donor instance (observed) | Occupants |
| --- | --- | --- |
| I2C0 | PCI `8086:9d60` (PCI mode; DSDT `INT3442` if ACPI mode) | SAR2 (`SAM0203` UID 2) @ `0x28` |
| I2C4/I2C5 | ACPI `INT3446` / `INT3447` | I2C5: SAR1 @ `0x28`, ACC1 @ `0x1D`, ALS1 @ `0x29`; (pen/touchpad live on other controllers) |
| UART0 (`UA00`) | PCI `8086:9d66` (PCI mode; DSDT `INT3448` if ACPI mode) | GPS0 (`SSE4752`) |
| GPIO (`GPI0`) | ACPI `INT344B` | GpioInt sources for SAR1/SAR2/GPS0 |

All of this plumbing is upstream in the inspected tree: `drivers/mfd/intel-lpss-acpi.c:133–160`
matches `INT3442`–`INT344A` (SPT) and instantiates the designware I2C / 8250
UART platform devices; `drivers/i2c/busses/i2c-designware-platdrv.c:262` and
`i2c-designware-pcidrv.c` cover both modes; UARTs via `8250_dw`;
`drivers/pinctrl/intel/pinctrl-sunrisepoint.c:567` matches `INT344B`; and
`drivers/platform/x86/intel/int3472/` provides the discrete
clock/regulator glue that ACPI-mode LPSS controllers may declare. **Whether
these bind on donor is unobserved until Linux boots** — it is the first
validation gate, before any sensor driver is judged.

The newer `drivers/platform/x86/samsung-galaxybook.c` binds only
`SAM0426`–`SAM0430` (samsung-galaxybook.c:1435–1441, newer Galaxy Books), so it
neither overlaps nor conflicts with donor's `SAM02xx`/`SSE4752` devices.

## SAM0203 — Semtech SX9310 proximity (two instances)

### Observed identity and topology

Windows lists two Sensor-class devices `ACPI\SAM0203\1` and `\2`, both "SX9310
Proximity", driven by Samsung UMDF driver `SX9310GRIP.dll` (INF `oem0.inf` =
`SX9310GRIP.INF`, "Sensors 2.0 SX9310 Proximity Driver", class object
`BSX931XProxDevice`). The driver project path in its PDB
(`G:\Perforce\KabylakeStart2\DEV\src\drivers\SX9310_GRIP`) matches donor's
Kaby Lake platform generation. The DSDT declares:

- `\_SB.PCI0.I2C0.SAR2` — `_HID "SAM0203"`, `_UID 0x02` (DSDT.dsl:27332–27336);
  `_CRS` I2C address `BADR = 0x28` (27365), speed `SPED = 0x00061A80` (400 kHz,
  27366), GpioInt `INT1 = GNUM (0x02000013)` on `\_SB.PCI0.GPI0` (27367) — GPIO
  controller pin `0x02000013` in Samsung's `GNUM` numbering (11814–11819:
  number + group×0x18). These are pin descriptors, **not** x86 global system
  interrupts or Linux IRQ numbers; the IRQ a driver actually receives is
  produced by the GPIO driver's ACPI translation at Linux boot. SAR2's `_STA`
  returns present only when `SMOD` (27340–27346) is nonzero — `SMOD` is a byte
  in Samsung's global platform-state region (28657) whose meaning the table
  does not document.
- `\_SB.PCI0.I2C5.SAR1` — same HID, `_UID 1` (27568–27571), address `0x28`
  (27596), GpioInt pin `0x02000014` (27597) under the same caveat, `_STA`
  unconditional.

Both carry a `_DSM` under UUID `7681541e-8827-4239-8d9d-36be7fe12542`
(SAR2 at 27372 ff): function 0 returns bitmap `0x3F`, function 1 returns a
0x40-byte configuration blob, functions 3/4 expose and advance a `GRST` state
with debug strings like `"Grip2 WORKING!"`. The binary embeds this exact GUID
byte pattern (little-endian) — `SX9310GRIP.dll` contains it, confirming the
Windows driver evaluates this DSM. Interpreting the function-1 blob as
(reg, value) pairs is consistent with the SX9310 register space: it touches
`0x03` (IRQ_MSK), `0x04` (IRQ_FUNC) and the `0x10`–`0x1A` PROX_CTRL block that
`sx9310.c:38–77` defines. The two instances are tuned differently (SAR1:
`0x12←0x49, 0x13←0x0F, 0x14←0x0F, 0x15←0xCD, 0x19←0x85, 0x10←0x22`; SAR2:
`0x13←0x03, 0x14←0x2F, 0x15←0xC2, 0x19←0xAD, 0x10←0x42`), i.e. different
combined-plate/shield/gain/resolution choices. This interpretation is
inference from the register-space match, not a decoded vendor spec.

The driver name "GRIP" plus the machine's Intel XMM726x WWAN modem (Windows
"Modem Interface driver for Xmm726x", `USB\VID_8087&PID_07EF`) fit SAR
(specific-absorption-ratio) grip sensing feeding transmit-power back-off —
consistent with, but not proven by, the observations.

### Linux coverage and gap

`drivers/iio/proximity/sx9310.c` (CONFIG_SX9310,
`drivers/iio/proximity/Kconfig:157`) is a complete regmap-I2C IIO driver for
SX9310/SX9311 with triggered buffers and proximity events, built on
`sx_common`. It matches ACPI `STH9310`/`STH9311` (sx9310.c:994–997) and OF
`semtech,sx9310/9311`; the optional `semtech,*` properties (sx9310.c:792–868)
have in-driver defaults, so an ACPI node with no properties still configures
the chip. WHO_AM_I is register `0x42` expecting `0x01`/`0x02`
(sx9310.c:125–127, 882–905) — the probe's first chip check reads it; a
mismatch fails cleanly at probe, and a match proceeds into the driver's
default-register writes (sx9310.c:709 ff.), i.e. configuration, not just
identification. **No
`SAM0203` exists anywhere in the tree**, so today the devices do not bind.

Notable cross-reference: the same `7681541e…` GUID is already in the tree as
`BMC150_DSM_GUID` (drivers/iio/accel/bmc150-accel-i2c.c:39) — used there for
`DUAL250E` keyboard-angle reporting, a *different* function of what is
evidently a shared vendor GUID family. Donor's usage (sensor register config)
is Samsung-specific and unhandled.

### Smallest coherent addition

One ACPI-ID row `{"SAM0203", &sx9310_info}` (plus `SAM0203` thinking for both
UIDs — Linux i2c-core instantiates both I2C devices distinctly; the driver
matches per-device). The GpioInt resources map to `client->irq` through the
ACPI GPIO layer once `INT344B` pinctrl is running. Risks in words: a WHO_AM_I
mismatch fails cleanly, but a match leads the probe into its default-register
writes and compensation enablement — module load is the first activation step
and should be gated as such, not treated as a read-only identity check.
`SMOD` may keep SAR2 absent at boot. Linux defaults tune different electrodes
than Samsung's DSM blob, and whether the resulting detection thresholds behave
usefully on this enclosure is untested.

**Sensing is not the Windows feature.** An IIO proximity device provides
*detection* only. The Windows stack's apparent purpose is SAR-driven LTE
transmit-power back-off around the XMM726x modem — a compliance-relevant radio
policy. The Linux driver's defaults are not established as safe or equivalent
for any radio-power decision, and nothing proposed here wires proximity events
into WWAN power policy. A future consumer that wants that integration must
first validate tuning against the ACPI DSM configuration; until then treat the
device as a generic proximity sensor with unknown board tuning.

## SAM0201 — ST K2HH accelerometer (LIS2HH12 register model)

### Observed identity and topology

Windows: `ACPI\SAM0201\1`, "K2HH Accelerometer", UMDF `K2HHAcc.dll`
(`oem3.inf` = `K2HHAcc.INF`, class `K2HHAccDevice`, PDB
`G:\Perforce\KabylakeStart2\DEV\src\drivers\K2HH_ACC`). DSDT:
`\_SB.PCI0.I2C5.ACC1`, `_HID "SAM0201"`, `_UID 1` (27815–27817), address
`0x1D` (27835), 400 kHz, **no interrupt resource** — the Windows driver polls.
It exposes `ROTM`, returning orientation matrix `RBF1 = [[0,-1,0], [-1,0,0],
[0,0,1]]` (27840–27878), and `PRIM` returning `1` (primary sensor, 27869) — the
Windows SensorsCx orientation conventions.

The register model is pinned by Samsung's own Android kernel driver
(`drivers/sensors/k2hh.c`, © Samsung, GPLv2): vendor string `"STM"`, model
`"K2HH"`, `WHOAMI_REG 0x0F`, `K2HH_CHIP_ID 0x41`, `CTRL1..CTRL7` at
`0x20`–`0x26`, status `0x27`, axes `0x28`, interrupt regs `0x30+`, FS mask
`0x30` on CTRL4, ODR mask `0x70` on CTRL1 (10–800 Hz), sensitivities 61/122/244
at ±2/4/8 g. That is exactly the LIS2HH12 settings block in Linux
`st_accel_core.c:1079–1130` (`.wai = 0x41`, ODR addr `0x20` mask `0x70`, FS
addr `0x23` mask `0x30`, gains 61/122/244). That is exactly the LIS2HH12
settings block in Linux `st_accel` (`.wai = 0x41` at st_accel_core.c:1080).
K2HH is therefore register-compatible with LIS2HH12 per Samsung's own code;
nothing was probed
on donor to confirm this chip answers `0x41`.

### Linux coverage and gap

`st_accel` (`st_accel_core` + `st_accel_i2c`) fully supports `lis2hh12` by I2C
name, OF compatible `st,lis2hh12`, and — the pattern to copy — ACPI IDs
`SMO8840` → `LIS2DH12` and `SMO8A90` → `LNG2DM` (`st_accel_acpi_match`,
st_accel_i2c.c:132–137). `SAM0201` is absent from the tree. Orientation: `st_accel` publishes an IIO
mount matrix, filled from firmware `mount-matrix` property or ST's `_ONT`
method (`apply_acpi_orientation`, st_accel_core.c:1414–1545) — Samsung's
`ROTM` is a different convention and is **not** consumed by anything in the
tree.

### Smallest coherent addition

Add `{"SAM0201", (kernel_ulong_t)LIS2HH12_ACCEL_DEV_NAME}` to
`st_accel_acpi_match`. A WHO_AM_I read of `0x41` at probe would confirm the
identity mapping; as with any driver probe, confirmation is followed by
configuration writes, so the load itself is the gated experiment. Two
follow-up decisions, not blockers: orientation (the `ROTM` matrix above needs
either a tiny board glue translating it, a quirk table entry, or userspace
rotation for screen-auto-rotate consumers), and the absent IRQ (polling or
hrtimer-triggered buffers; no data-ready events, which the Windows driver also
never used). Risk in words: low — an ID mismatch fails cleanly at probe; the
mounting matrix only affects user-facing orientation, not data validity.

## SAM0204 — ROHM BH1733 ambient light

### Observed identity and topology

Windows: `ACPI\SAM0204\1`, "BH1733 Ambient Light Sensor", UMDF
`BH1733Als.dll` (`oem25.inf` = `BH1733Als.INF`, carrying a "© 2015 ROHM
CO.,LTD." copyright; internal device class `Bh1730AlsDevice`; the INF also
matches `ACPI\VEN_SAM&DEV_0202`, a second ALS id not present on donor). DSDT:
`\_SB.PCI0.I2C5.ALS1`, `_HID "SAM0204"`, `_UID 1` (27879–27883), address
`0x29` (27901), 400 kHz, no IRQ.

Two independent corroborations of a BH1730-family relationship (a strong
lead, not proof that every register, formula, or the calibration layout
matches): the Windows driver's device class is literally named
`Bh1730AlsDevice`, and Kernel Bugzilla 206167 (title/summary quoted from the
search snippet; the page itself was not retrievable) describes this exact
machine's `SAM0204` as "device BH1733 … derivate from BH1730". Address `0x29`
also matches ROHM's documented BH1730FVC bus address. A `_DSM` under UUID
`518808e9-2eb8-42d3-b5e3-b135f94343c9` (27906 ff) returns, at function 1, an
0xEC-byte blob: an apparent register header (`0x80←0x13, 0x81←0xD3,
0x82–0x87←0x00`), ten (value, counts) pairs that read like an ALS response
curve (1 count @ ~5 lux through 500 counts @ ~100 lux), and ten IEEE-754
floats (~0.33, ~5.15, ~10.49, ~0.745, ~1.004, ~1.28, ~1.06, ~3.6, ~0.30,
~0.083). `BH1733Als.dll` embeds this GUID, confirming the driver reads it.
This decode is observational, not a vendor protocol spec.

### Linux coverage and gap

There is **no BH1730/BH1733 driver anywhere in the inspected tree**
(`drivers/iio/light/` holds the other ROHM parts bh1750/bh1780/bh1745; the
only "BH1730" string is the ChromeOS EC sensor enum,
`include/linux/platform_data/cros_ec_commands.h:2469`). Kernel Bugzilla 206167
reports the same absence for this machine. This is the one device needing a
new driver.

### Smallest coherent addition

A new small IIO `light` driver for the BH1730FVC/BH1733 register family,
matching donor's `SAM0204` only (the INF also lists `SAM0202`, a variant not
present on this machine — its appearance in an INF is not grounds to widen a
match). The driver's behavior must be gated on exact-part corroboration:
confirm the register map against ROHM's public BH1730FVC datasheet *and* the
retained `BH1733Als.dll` before trusting any read, and let a Linux-boot
identity/part-register read precede enabling measurement. Whether to consume
the `_DSM` calibration blob (and how to decode it exactly) is a deliberate
follow-up; a first driver can report raw/calculated values from datasheet
formulas. Risks in words: moderate — the BH1733↔BH1730 relationship is a
strong lead rather than proof, so the register map and gain/it interpretation
are the actual risk, not I2C plumbing (no IRQ, polled ADC).

## SSE4752 — Broadcom BCM4752 GNSS

### Observed identity, transport, and Windows stack

Windows: `ACPI\SSE4752\2&DABA3FF&0`, "Broadcom GNSS Bus Driver - 4752",
kernel service `BcmGnssBus` (`oem31.inf` = `BcmGnssBus.inf`, "Broadcom GNSS
**UART** Bus driver for Windows 8 and beyond", matching
`ACPI\VEN_SSE&DEV_4752&REV_0A00`; the INF also supports `VEN_BCM&DEV_4752`
and an "ACPI USB hybrid" REV_C200 variant — not donor's). Its child is the
Sensor-class "Broadcom GNSS 4752 Geolocation Sensor" driven by a UMDF stack
(`BcmGnss.dll`, `BcmGnssLocationSensor.dll`, `BcmGnssAtRil.dll`,
`BcmGnssGpioAcpi.dll`, `BcmGnssConfig.xml` — all copied and hashed; see
Retained evidence).

DSDT: `\_SB.GPS0`, `_HID "SSE4752"`, `_HRV 0x0A00` (28161–28164). `_CRS`
(28165–28192) is a **UART serial-bus connection to `\_SB.PCI0.UA00`** — the
LPSS UART0 that Windows runs as PCI `8086:9d66` — plus a GpioInt
(`RPIN = GNUM(0x0202000E)` — GPIO controller pin descriptor in Samsung's
numbering, not an IRQ number; its Linux IRQ, like its purpose, is unobserved;
the presence of
`BcmGnssGpioAcpi.dll` in the stack suggests the Windows HAL does use ACPI GPIO
around the receiver). The declared default baud in `_CRS` is 115200
(offset-0x0C dword `0x0001C200`); an unused variant buffer for `UA01` exists
(BUF1, never returned). The ACPI power hooks `UGPS`/`CGPS`/`CGLS` (12132–12143)
are **empty stubs** — ACPI performs no GNSS power sequencing.

`BcmGnssConfig.xml` is the decisive transport evidence: it configures
Broadcom's `glgps` engine ("GL" = Global Locate heritage) with
`PortName="BCMGNSS1"`, `BaudRate="921600"`, `RfType="GL_RF_4752_BRCM_EXT_LNA"`,
`FrqPlan="FRQ_PLAN_26MHZ_2PPM"` — i.e. the bus driver exposes the ACPI UART
resource as virtual COM port `BCMGNSS1`, and the Windows HAL speaks the
Broadcom GL protocol at 921600 8N1 to a BCM4752 with external LNA and 26 MHz
clocking.

### Linux coverage and gap

The GNSS subsystem (`drivers/gnss/`) supports MediaTek, SiRFstar and u-blox
serdev receivers plus one USB id (Sierra XM1210, drivers/gnss/usb.c:18–21);
there is **no Broadcom driver** and no `SSE4752` anywhere in the tree. The
Linux UART side is ready (8250_dw on PCI 9d66 or ACPI INT3448), and the gnss
core would accept a new serdev driver — but the chip is not a
NMEA-on-power-up receiver — with the crucial qualification that this
characterization comes from the precedent board below, not from any donor
runtime observation. Donor's own power-on behavior is untested.

The `mbicz/bcm4752-init` project (independent MIT reimplementation from
black-box UART analysis on the Lenovo Yoga Book YB1-X90F, same receiver)
documents what bring-up took on that board: rfkill(GPS) power-cycling, 921600 8N1
with CRTSCTS, a SEC/BRI boot handshake, upload of a **RAM patch that is
licensed Broadcom firmware** (extracted by the user from their own vendor
binary — no redistribution grant exists, cf. linux-firmware/WHENCE), then a
mode switch to GLME. NMEA on that device is produced after vendor-style
initialisation; a GLME-speaking client is otherwise needed. Donor differs in
known ways: no GPS rfkill/GPIO power control in its DSDT (the stubs above),
possibly different power feed (always-on, or hidden in the 7 unexported
SSDTs), and a Windows- rather than Android-flavoured vendor binary
(`BcmGnss.dll`) as the local patch source.

### Implementation options, honestly ranked

1. **Userspace bring-up on the plain tty** (no new kernel code): port the
   bcm4752-init method — open the UA00 tty, attempt vendor-style init, then
   consume GLME/NMEA (gpsd once NMEA flows). Donor's retained `BcmGnss.dll` is
   a *candidate* RAM-patch source, but this investigation has not established
   that it contains a patch record table, nor that any such patch matches
   donor's receiver configuration; presence and compatibility must be settled
   by offline static analysis first (load the reverse-engineering skill for
   that slice). The patch's license status is likewise not established by this
   evidence, and nothing seen authorizes redistribution — which constrains
   what may be distributed, and is a separate question from what an owner runs
   on their own machine.
2. **Mainline `gnss-bcm4752` serdev driver**: clean for the transport
   (ACPI `SSE4752`, baud, optional wake GPIO). A driver that loads its patch
   via `request_firmware()` from a separately supplied file is a normal
   upstream pattern — firmware distribution and licensing are concerns of the
   firmware artifact, not technical blocks to the driver's design. The real
   open questions are protocol reimplementation completeness (SEC/BRI
   handshake, GLME-vs-NMEA framing in-kernel), the wake GPIO's role, and the
   unverified power path — a consequential design discussion with upstream,
   not a quick win.
3. Doing nothing kernel-side remains reasonable: on the precedent board the
   receiver produced nothing usable before the patch, and nothing observed on
   donor contradicts that expectation — but that expectation itself is
   borrowed from another board until a passive Linux listen happens.

Risk in words: highest of the four — donor's power state is unverified (empty
ACPI stubs), the protocol/firmware requirements were established on a
different board rather than this one, and the candidate patch source's
presence and license status are both unestablished. No GNSS experiment was
performed here; **location data was never requested or recorded**.

## Safe next Linux inventory and validation gates

1. Boot Linux with recovery available; capture `dmesg`, `/sys/bus/acpi/devices/`,
   `/sys/bus/i2c/devices/` (sysfs listings only — **no `i2cdetect`, no
   `new_device` writes, no register reads from userspace**), `/sys/bus/iio/`,
   `/dev/gnss*`, `/sys/class/rfkill/`, and `lsmod` for `intel_lpss`,
   `i2c_designware*`, `8250_dw`, `pinctrl_sunrisepoint`, `int3472`.
2. Gate 1 — controllers: all four I2C adapters and both UARTs enumerated,
   I2C5 at 400 kHz; SAR2's presence may depend on `SMOD` state.
3. Gate 2 — out-of-tree ID-add builds (sx9310 `SAM0203`; st_accel `SAM0201`)
   come first, and **module load is itself the activation experiment**: gate it
   explicitly rather than treating the sequence as sysfs-read-only. Expected
   probe-log reads: WHO_AM_I register `0x42` reads `0x01` (SX9310), and WHO_AM_I
   register `0x0F` reads `0x41` (K2HH); IIO device creation; GPIO-sourced IRQ
   assignment. Only after a probe is accepted are measurement sysfs attributes
   (`in_proximity_*`, `accel_*`) reads, and enabling buffers or events is a
   further, separately-acknowledged activation step.
4. Gate 3 — BH1733 driver development against the ROHM datasheet, validated
   first by an identity/part-register read on Linux, before enabling any
   measurement or reporting illuminance.
5. Gate 4 — GNSS: confirm UA00 tty exists and idles; check for unsolicited
   NMEA (passive read only); only after that, evaluate the patch-extraction
   fork with the RE skill and a deliberate go/no-go.
6. Re-export the complete SSDT set from Linux (`acpidump -o`), closing the
   7-of-8 SSDT gap, before trusting any "no other firmware glue" claim.

## Scoped uncertainty

- No Linux boot has been observed by these investigations, so donor's earlier
  history with Linux is unknown; every "will bind/work" claim above is
  source analysis, not observation. The tree inspected is one checkout
  (7.3.0, revision bound above), not a claim about distributions or later
  kernels.
- `GNUM` values are GPIO pin descriptors in Samsung's table numbering; the
  actual IRQ numbers Linux would see are unobserved until boot.
- Register-compatibility claims (K2HH↔LIS2HH12, BH1733↔BH1730 family) rest on
  Samsung's/ROHM's own code and naming, not on probing donor's chips; WHO_AM_I
  and part-register reads at probe are the built-in falsifier. The BH1733
  relationship in particular is a strong lead, not proof of full
  register/formula/calibration parity.
- The `_DSM` blob decodes (SX9310 register pairs; ALS curve) are informed
  interpretation of byte layouts, explicitly labeled as such.
- 7 of 8 SSDTs are unexported (registry ACPI mirror shows SSD1–SSD7 + SSDT;
  the exported first SSDT is SATA task-file data only) — additional Samsung
  glue could hide there.
- `SMOD` semantics, the GNSS GpioInt's purpose, GNSS power feed, and whether
  the XMM726x modem consumes the grip sensors are all unverified.

## Verification and retained evidence

Windows-side scripts are read-only PnP/registry/file enumeration, uploaded as
new uniquely named files to `C:\Users\rektide\sensor-investigation`
(earlier `inventory.ps1`-era scripts untouched):

| Local scratch (gitignored) | Content |
| --- | --- |
| `.test-agent/donor-sensors/inventory1.txt` | Device/parent/INF/service dump incl. all four INF bodies, LPSS controller modes, modem context, firmware-table counts |
| `.test-agent/donor-sensors/copy1.txt`, `…/drivers/` | Copied driver binaries + SHA-256 manifest (K2HHAcc.dll `2f3e1b7f…`, SX9310GRIP.dll `5619e41e…`, BH1733Als.dll `d58a0a25…`, BcmGnssBus.sys `2d33fffd…`, BcmGnss.dll `f309d50c…`, plus the GNSS UMDF stack and `BcmGnssConfig.xml`) |
| `.test-agent/donor-sensors/sensors-inventory-20261113-1.ps1`, `copy-drivers-20261113-1.ps1`, `remote-file.py` | The scripts themselves (helper adapted from donor-battery's with a new remote directory) |
| `.test-agent/donor-controls/acpi-tables-20261113/` | Retained DSDT/SSDT export (hash in OKF sources) |

Binaries were copied for offline identity corroboration only — strings and
GUID byte-pattern checks; nothing was executed, and no proprietary file is
committed. Local check for this document:

```sh
cargo run --quiet --manifest-path /home/rektide/src/rekon/tool/rust/Cargo.toml \
  -- check --okf doc/hardware/donor-sensors.glm53m.md
```

## Related investigations

- [Proposals](/doc/hardware/donor-sensors-proposals.glm53m.md): the
  proposal-focused companion built on this evidence — unlock potential, first
  patch shapes, support layers, and sequencing alternatives.
- [Battery](/doc/power/donor-battery.md): same-machine WMI/EC control path.
- [Pen](/doc/input/donor-pen.md): HID feature evidence and its Windows filter.
- [Audio](/doc/audio/donor.md): machine identity table and amplifier gap.
- [Windows observation tools](/files/donor-controls/README.md): the ACPI
  exporter and logging-only observers this work reused; the sensor
  investigation added no new observation capability beyond read-only
  enumeration.
