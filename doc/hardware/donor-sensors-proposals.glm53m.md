---
type: Proposal
title: Donor Galaxy Book sensors and GNSS — implementation proposals
description: Approachable proposal companion to the donor-sensors evidence report — what each device could unlock, concrete first patches, chip-vs-board support layers, confidence and unknowns, and a recommended implementation sequence with alternatives.
resource: /doc/hardware/donor-sensors-proposals.glm53m.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.3#max', at: '2026-11-13'}
updated: {by: 'model:openai/gpt-6.1-sol#high', at: '2026-11-13'}
sources:
  - resource: opencode://ses_e29f7e142ffe5lfGLRhsvYDFC1
    title: Integration review — qualify pre-validation data claims, serial-open effects and location privacy, and the scope of a negative firmware search
  - resource: opencode://ses_e29b2e0bbffeLnr8AlReExhwuf
    title: This session's continuation — review-driven calibration of the evidence report, then this proposal companion with first-patch shapes, layer model, and sequencing
  - resource: /doc/hardware/donor-sensors.glm53m.md
    title: The evidence base this proposal builds on — identities, DSDT topology, Windows driver stack, Linux source survey, validation gates, and calibrated uncertainty
  - resource: file:///usr/local/src/linux/drivers/iio/accel/st_accel_i2c.c
    title: ACPI match table pattern (st_accel_acpi_match, lines 132-137) proposed for extension
  - resource: file:///usr/local/src/linux/drivers/iio/proximity/sx9310.c
    title: SX9310 driver and its ACPI match table (lines 994-999) proposed for extension; optional-IRQ behavior verified in sx_common.c
  - resource: https://github.com/tobigun/samsung-kernel-smg800f/blob/master/drivers/sensors/k2hh.c
    title: Samsung's own K2HH driver establishing the LIS2HH12 register model and WHO_AM_I 0x41
  - resource: https://github.com/mbicz/bcm4752-init
    title: BCM4752 userspace bring-up precedent from a different board — handshake, RAM patch, GLME; requirements borrowed, not donor-observed
---

# Donor sensors and GNSS — proposals

## Read this first

This is the optimistic companion to the
[evidence report](/doc/hardware/donor-sensors.glm53m.md). The report owns the
observations and the calibrated uncertainty; this document owns the *what we
could do with them*. Every proposal below inherits the report's caveats — in
particular: no Linux boot has been observed by these investigations, a driver
probe is itself an activation step (after its WHO_AM_I read it writes
configuration registers), and **nothing here is authorization**: the user
chooses slices after reading. No time estimates are offered or implied.

The one-line story: **two tiny ACPI-ID additions could wake an accelerometer
and two proximity sensors using existing mainline drivers; the light sensor
wants a small new driver; the GNSS receiver is a separate expedition with a
firmware question at its center.**

## What each device could unlock

| Device | User-visible payoff if it lands | Who consumes it on Linux |
| --- | --- | --- |
| K2HH accelerometer | Automatic screen rotation; tablet/laptop orientation detection; the foundation for any motion-aware behavior | iio-sensor-proxy → GNOME/KDE/Phosh orientation; any IIO reader |
| SX9310 proximity ×2 | Grip/presence detection near the antenna edges; a data source for future cover-aware or palm-detection heuristics; groundwork (only that) for any later WWAN policy work | IIO events today; no automatic consumer yet |
| BH1733 light sensor | Adaptive brightness that actually works outdoors — the panel is a bright AMOLED and donor ships a vendor lux curve in ACPI | iio-sensor-proxy light → desktop brightness daemons |
| BCM4752 GNSS | Real satellite positioning for navigation and clock discipline — the only location source that needs no network | gpsd/geoclue (after firmware bring-up) |

Honest value ranking for *use*: accelerometer and light sensor change daily
usability; proximity is enabling work with no consumer yet; GNSS is high value
but behind the highest uncertainty of the four.

## Chip support is not board support

Four layers separate "a driver exists upstream" from "donor's sensor is
useful". The proposals attack specific layers on purpose:

| Layer | Meaning | Accelerometer | Proximity | Light | GNSS |
| --- | --- | --- | --- | --- | --- |
| 1. Chip driver | Talks the chip's register protocol | Exists (`st_accel`, LIS2HH12 model) | Exists (`sx9310`) | **Missing** | **Missing** (transport + protocol) |
| 2. Board match | ACPI ID row so the driver binds donor's node | Add `SAM0201` | Add `SAM0203` | Part of new driver | `SSE4752`, part of new driver |
| 3. Board data | Orientation matrix, lux curve, electrode tuning — Samsung put these in donor's ACPI | `ROTM` matrix on the node | Register configs in a vendor `_DSM` | Calibration curve in a vendor `_DSM` | (RF/clock facts in the Windows config XML) |
| 4. Integration/policy | Who acts on the data | Rotation daemons | Nothing today; SAR/modem power policy is a separate, compliance-relevant decision | Brightness daemons | gpsd/geoclue; firmware supply path |

Layers 1–2 are cheap and well-precedented here. Layer 3 is where board
personality lives — the data exists (the report decodes all three blobs), but
whether to consume it in-kernel is a real design choice, not boilerplate.
Layer 4 is mostly userspace, except proximity policy, which these proposals
deliberately do **not** touch.

## Proposal A — accelerometer (SAM0201 / K2HH): the highest-confidence start

**Claim strength:** Samsung's own GPL kernel driver establishes K2HH speaks
the LIS2HH12 register model (WHO_AM_I `0x41` at reg `0x0F`); `st_accel`
already supports that model and already has the exact ACPI-ID-row pattern for
vendor-mounted ST parts (`SMO8840`/`SMO8A90`).

**Proposed first patch** (shape, not landed code):

```c
/* drivers/iio/accel/st_accel_i2c.c */
static const struct acpi_device_id st_accel_acpi_match[] = {
	{"SMO8840", (kernel_ulong_t)LIS2DH12_ACCEL_DEV_NAME},
	{"SMO8A90", (kernel_ulong_t)LNG2DM_ACCEL_DEV_NAME},
	{"SAM0201", (kernel_ulong_t)LIS2HH12_ACCEL_DEV_NAME},	/* Samsung Galaxy Book 12 "K2HH" */
	{ }
};
```

**Validation ladder** (from the report's gates): module load is the gated
activation step; probe log shows WHO_AM_I reg `0x0F` reads `0x41`; static
accelerometer readings look sane (one axis ≈ ±1 g at rest); then sysfs/buffer
reads. A mismatch fails cleanly at probe — the cheap falsifier.

**Rotation follow-up** — the sensor has no IRQ on this board (Windows polls
it too), which is fine for rotation. The orientation matrix from donor's
`ROTM` (`[[0,-1,0],[-1,0,0],[0,0,1]]`) can land three ways, in rising order of
invasiveness:

1. Userspace: many iio-sensor-proxy deployments accept a udev hwdb mount
   matrix for accelerometers — verify the exact mechanism on the target
   distribution before relying on it.
2. Kernel quirk: a small mount-matrix quirk keyed on the ACPI ID (precedent:
   `st_accel`'s existing orientation handling for ST's `_ONT` method shows the
   shape, though `ROTM` is a different convention).
3. Board glue that evaluates `ROTM` — the most general and the most design
   discussion; only worth it if more Samsung boards should benefit.

None of these necessarily block the initial ladder: if identity and reading
checks pass, useful data can precede correct user-facing orientation.

**What would kill it:** WHO_AM_I disagrees (identity chain wrong), or readings
are noise (address/wiring wrong). Both are cheap to discover.

## Proposal B — proximity (SAM0203 / SX9310 ×2): sensing first, policy never assumed

**Claim strength:** Windows names the part SX9310 outright; the mainline
`sx9310` driver is mature (ChromeOS lineage); `sx_common` probes fine without
an IRQ (verified in the bound source — the IRQ path is conditional), and both
donor instances *do* declare GpioInt pins, so events should be reachable once
the GPIO controller driver translates them at boot.

**Proposed first patch**:

```c
/* drivers/iio/proximity/sx9310.c */
static const struct acpi_device_id sx9310_acpi_match[] = {
	{ "STH9310", (kernel_ulong_t)&sx9310_info },
	{ "STH9311", (kernel_ulong_t)&sx9311_info },
	{ "SAM0203", (kernel_ulong_t)&sx9310_info },	/* Samsung Galaxy Book 12 grip/SAR */
	{ }
};
```

**Validation ladder:** gated module load; probe log WHO_AM_I reg `0x42` reads
`0x01` (if it reads `0x02`, the node is an SX9311 — one-line fix to
`&sx9311_info`); both instances enumerate (SAR2 on I2C0 is gated by Samsung's
`SMOD` and may legitimately be absent); proximity sysfs/events respond near
the antenna edges. If IRQs do not materialize, basic reads still work.

**The boundary that shapes this proposal:** an IIO proximity device gives
*detection*. Windows' apparent purpose is SAR-driven LTE transmit-power
back-off — a compliance-relevant radio policy around the XMM726x modem. The
driver's default electrode tuning is **not** established as equivalent to
Samsung's per-instance `_DSM` configuration, and no proposal here wires
proximity into WWAN power decisions. If that integration is ever wanted, it
needs deliberately validated tuning first and its own decision; the report's
`_DSM` decode is the reference material. Until then: sensing only, honestly
labeled.

**Tuning follow-up (optional, after sensing validates):** a board-glue could
translate the `_DSM` register pairs into driver settings for parity. Raw
detection responding does not itself establish board-calibration parity.

## Proposal C — ambient light (SAM0204 / BH1733): the new-driver item

**Claim strength:** strong lead, not proof: Samsung's Windows driver
internally calls it a **BH1730** device (`Bh1730AlsDevice`), the I2C address
`0x29` matches ROHM's BH1730FVC, and a years-old kernel bug report for this
exact machine says the same. Nothing in mainline drives any of it.

**Proposed shape:** a new small `drivers/iio/light/` driver — regmap-I2C,
polled (no IRQ on this board), ACPI `SAM0204` only (the INF also mentions
`SAM0202`, a variant this machine doesn't have; an INF mention is not grounds
to widen a match), exposing `in_intensity_*` raw and processed illuminance.

**Preconditions in order (the gates that keep this honest):**

1. Base the register map on ROHM's public BH1730FVC datasheet.
2. Corroborate map and formulas against the retained `BH1733Als.dll` by
   offline static analysis (already copied, hashed, and authorized for
   analysis; load the reverse-engineering skill for that slice).
3. On first Linux probe, read the part/identity register *before* enabling
   any measurement; only then activate and compare readings against the ACPI
   lux curve for plausibility.

**Design questions to settle while writing it:** exact part-ID register and
value; integration-time/gain defaults; whether the vendor lux curve belongs in
the driver or in userspace calibration. These are normal driver-writing
decisions with a clear evidence path — this is the most *ordinary* piece of
new work in the set.

**What would kill it:** part register disagrees with the BH1730 map — then the
DLL analysis escalates from corroboration to primary source, or the proposal
parks.

## Proposal D — GNSS (SSE4752 / BCM4752): the expedition

**Claim strength:** transport identity is solid (UART on LPSS UART0, ACPI
baud 115200, Windows HAL at 921600, GpioInt with unverified purpose, Broadcom's own INF
says "GNSS UART Bus driver"). Everything about *behavior* is borrowed from
the Yoga Book precedent (different board): it needed rfkill power-cycling,
the Broadcom SEC/BRI handshake, a **RAM patch**, and then spoke GLME frames —
NMEA only after vendor-style initialization. Donor's power path is unknown
(its ACPI power methods are empty stubs), and whether donor's retained
`BcmGnss.dll` contains a compatible patch is **not established** — that is
the expeditions's central question, and a separate firmware artifact's
license/redistribution status is neither established nor a technical block to
driver *design* (a mainline driver can `request_firmware()` a separately
supplied file).

**Phased proposal — each phase is independently stoppable:**

- **D0 — receive-only serial experiment:** first confirm whether UA00 is
  exposed as a usable tty and how its control lines behave. Opening/configuring
  a tty can change control lines or power state; it is not automatically a
  zero-impact observation. With explicit approval for possible location capture,
  listen without sending initialization commands at the two plausible bauds.
  Silence is inconclusive; unsolicited NMEA would change the bring-up plan.
- **D1 — patch-presence analysis (offline, no device):** static analysis of
  donor's own `BcmGnss.dll` for a Broadcom GL patch record table, and a
  compatibility read of the RF configuration (`GL_RF_4752_BRCM_EXT_LNA`,
  26 MHz — facts donor's config XML already states). This checks for a
  compatible firmware candidate in this particular binary. The
  [GNSS follow-up audit](/doc/hardware/donor-gnss-followup0.glm53m.md)
  largely answers this phase: embedded patch record tables are present in
  `BcmGnss.dll` in the precedent's record format, with table selection and
  byte-compatibility still open — and with the GLME-engine gap that gates
  *usable* GPS mapped explicitly.
- **D2 — userspace bring-up:** after establishing donor's power/wake behavior
  and a compatible firmware candidate, assess porting the bcm4752-init method
  (handshake, patch upload, mode switch) to its serial interface. Empty ACPI
  power methods do not prove power sequencing can be omitted. Then assess
  GLME/NMEA consumption and gpsd.
- **D3 — optional mainline `gnss-bcm4752`:** serdev driver +
  `request_firmware()`; a real design conversation with upstream about GLME
  framing, the wake pin, and power. Only worth starting after D2 proves the
  receiver alive.

**The fork to flag:** none of A–C depends on D. D can be parked at any phase
without blocking the rest. If D1 finds no patch in that DLL, seek another
legitimately available compatible artifact or park D; that bounded negative
does not establish permanent impossibility.

## Recommended sequence — and three legitimate alternatives

**Primary recommendation:** baseline boot (the report's Gate 1) → **A** →
**B** (same boot, same gating discipline) → **C** → **D only by explicit
choice**. Rationale: A validates the whole board path (controller, address,
GPIO-free probe, IIO exposure) with the least uncertainty and immediate
payoff; B reuses that validated path for a second driver; C is real but
well-bounded driver work whose first two gates need no hardware at all;
D's risk profile deserves its own decision.

**Alternative prioritizations, with their payoffs:**

- **User-value-first (A → C → B → D):** rotation and adaptive brightness are
  what a person actually feels each day; proximity has no consumer yet. Payoff:
  maximum daily-use improvement per unit of work; cost: B's enabling work
  drifts.
- **Upstream-first (C, then A+B, D deferred):** C is a clean, uncontroversial
  mainline contribution; A and B are tiny patches that upstream may take
  quickly; GNSS's firmware story makes it a poor first upstream battle.
  Payoff: lasting mainline support for this hardware family, not just donor.
- **De-risk-first (D0+D1 early, alongside A):** GNSS carries the set's
  largest unknown; an approved receive-only serial experiment and offline
  binary analysis can narrow it before deeper implementation work.
  Payoff: earlier evidence about whether to open another workstream or park D
  while attention concentrates on the sensors.

## Testing without a full custom kernel

A and B are one-module-each changes and C is a new module: when the running
kernel's configuration and module-signing situation permit, rebuild only the
affected modules (`st_accel` I2C binding; `sx9310` + `sx_common`; the new
light driver) against matching headers — no custom kernel image needed. If
the environment enforces signed modules, use the distribution's supported
module-signing path or test from an environment whose kernel accepts the
module. **Do not change Secure Boot settings for this.** D0–D2 may be
userspace-only if Linux exposes a suitable serial interface and the necessary
power/wake controls; that availability still needs validation.

## Standing safety notes (unchanged from the report)

Module load is device activation, not observation; measurement buffers and
events are further activation steps; proximity data is not wired into any
radio policy and default tuning is not validated for one; no GNSS location
requests happen during investigation; no firmware probing on Windows; no
Secure Boot or boot-configuration changes. Proposals here describe possible
work, not commissioned work.

## Related investigations

- [Evidence report](/doc/hardware/donor-sensors.glm53m.md): everything these
  proposals build on — identities, topology, driver survey, gates, and
  calibrated uncertainty.
- [Battery](/doc/power/donor-battery.md), [pen](/doc/input/donor-pen.md), and
  [audio](/doc/audio/donor.md): sibling donor investigations with their own
  Linux-boot boundaries.
- [Windows observation tools](/files/donor-controls/README.md): the shared
  read-only observation capability this work grew from.
