---
type: Investigation
title: Donor GNSS follow-up — bcm4752-init audit and donor firmware-artifact evidence
description: Source-level audit of mbicz/bcm4752-init against donor's known UART/ACPI/Windows configuration, static evidence of embedded BCM4752 RAM-patch tables in donor's own BcmGnss.dll, the sufficiency answer for usable GPS, and a staged falsifiable route.
resource: /doc/hardware/donor-gnss-followup0.glm53m.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.3#max', at: '2026-11-13'}
updated: {by: 'model:openai/gpt-6.1-sol#high', at: '2026-11-13'}
sources:
  - resource: opencode://ses_e29f7e142ffe5lfGLRhsvYDFC1
    title: Integration review — distinguish patch candidates and protocol hypotheses from compatibility proof, preserve multiple bring-up unknowns, and prioritize the missing positioning engine
  - resource: opencode://ses_e29b2e0bbffeLnr8AlReExhwuf
    title: This session's continuation — bcm4752-init source audit, bounded static patch-table scan of donor's Windows GNSS stack, companion-file inventory, sufficiency analysis and staged route
  - resource: /doc/hardware/donor-sensors.glm53m.md
    title: Evidence report — SSE4752 UART/ACPI topology, Windows driver stack, and calibrated uncertainty this follow-up builds on
  - resource: /doc/hardware/donor-sensors-proposals.glm53m.md
    title: Proposal D phases (D0-D3) and the parent's calibration of serial-open effects, power-sequencing assumptions, and firmware-impossibility boundaries
  - resource: file:///home/rektide/archive/mbicz/bcm4752-init/SPEC.md
    title: Observed wire protocol spec at archived commit 6b81adb (SHA-256 c969e81321304235277b970e4eebe9b051cca8ab58d6993755f76bb8eedfa263)
  - resource: file:///home/rektide/archive/mbicz/bcm4752-init/src/bcm4752_init.c
    title: The audited implementation at the same commit (SHA-256 781d64c305c4b7d18ac126c271b51645e1b7cdee6850eda537074bebcd3023d8)
  - resource: file:///home/rektide/archive/mbicz/bcm4752-init/tools/extract_patch.py
    title: Patch record-table format and validation semantics reused for the bounded donor-binary scan (SHA-256 dbf8615b299367890e3fb0a389dc674332cb16ecbc5e2734396d4351495b3b1e)
  - resource: /.test-agent/donor-sensors/drivers/BcmGnss.dll
    title: Donor's own Windows GNSS engine binary (SHA-256 f309d50c7cdc0f09ddf39ba442fb2cd45f65b7223b9dc3926772c3bf782cf222) in which embedded patch tables were found
  - resource: /.test-agent/donor-sensors/analysis/scan-bcmgnss.txt
    title: Bounded structure-scan output — PE sections, record-table candidates under both pointer interpretations, revision-string contexts
  - resource: /.test-agent/donor-sensors/gnss-files1.txt
    title: Read-only donor-side inventory showing no external GNSS firmware files (only LTO/time assistance data and the driver package)
---

# Donor GNSS follow-up — is bcm4752-init enough?

## The short answer

**No — bcm4752-init alone is not sufficient for usable GPS, and it was never
claimed to be.** A successful run leaves the BCM4752 booted and streaming
**GLME measurement frames**; turning those frames into positions and NMEA is
the job of Broadcom's host-side measurement engine, which the project
deliberately does not implement. gpsd cannot consume GLME. What the project
*does* give us — power-cycle, boot handshake, RAM-patch upload, and mode
switch — is exactly the missing half of bring-up, and this session's static
analysis found strong evidence that donor's own `BcmGnss.dll` contains the
other missing ingredient: embedded BCM4752 RAM-patch record tables in a
recognizable format. The remaining hard gap is the GLME→position engine.

**Candidate bring-up recipe:** `bcm4752-init` + a compatible patch selected from
donor's DLL + a usable, correctly configured UART + validated receiver power/
wake state may yield GLME streaming if the borrowed protocol matches donor's
ROM. These conditions are not yet validated. Even successful streaming is
"the radio is on", not "GPS works". For fixes you additionally need one of:
a compatible vendor engine run in a chroot/container, or a from-scratch GLME
client — the latter is the firmware-protocol expedition the parent asked me to
checkpoint rather than open.

Scope note: this was all investigation — no serial opens, no device commands,
no firmware upload, no position capture, no Linux boot. The
[proposal boundaries](/doc/hardware/donor-sensors-proposals.glm53m.md) from
the calibration commit (serial-open effects, power-sequencing humility,
one-negative-DLL-is-not-permanent-impossibility) still stand.

## 1. What bcm4752-init actually implements

Audited at archived commit `6b81adb81b7122041e020d204756d042b1e50b07`
(clean checkout, file hashes in the OKF sources). The split between
**implemented code** and **documented assumption** is unusually honest —
SPEC.md marks every fact `[OBSERVED]` or `[INFERENCE]`.

**In code** (`src/bcm4752_init.c`, 815 lines):

| Piece | What it does | Donor fit |
| --- | --- | --- |
| Power | rfkill(GPS) block/unblock via `/dev/rfkill` `CHANGE_ALL`, tty runtime-PM forced `on`, 1000 ms settle | `--no-power` skips all of it; donor has no GPS rfkill in its DSDT |
| Line | `B921600, CS8, CREAD, CLOCAL, CRTSCTS`, all iflag/oflag/lflag cleared, flush; optional `--modem-lines` asserts RTS+DTR | donor's flow-control wiring unverified; options exist either way |
| Boot | 16-byte `0x80` autobaud burst + sync frame, expects byte-identical echo | borrowable; donor's chip ROM unverified |
| Handshake | query word `0x00`, query item `0x95`, write item `0x16=0`, query `0x94` — exact expected replies | byte-plan verified against a captured vendor run on the precedent board |
| RAM patch | container parser ("BCM4752PATCH" magic) + the SPEC §5 chunking algorithm (1020-byte chunks, 160-byte writes, 9-byte headers, remainder word, per-piece verify frame) | patch content is the input; see §3 |
| Mode switch | `fe00fd000055aa00fffc`, expects the 17-byte GLME handshake frame | end state: receiver in GLME mode |
| After | `--hold MS` reads GLME frames (delimited by `e0 … e0 01`) and **hex-dumps them**; default exit re-blocks rfkill (powers the receiver down) | nothing here decodes, fixes, or emits NMEA |
| Safety | `--dump-plan` prints the exact frame plan with zero hardware access | useful pre-flight artifact for review |

**Documented assumptions, not established:** the meaning of opcodes/items and
the autobaud interpretation (`[INFERENCE]`); the 4-byte per-piece
acknowledgement values (logged, never gated on — SPEC §4); the general
piece-splitting rule (only four captured pieces known); a second frame layout
for ASIC revision `4752_B3` (seen in the vendor binary's tables, never
exercised); and everything after the mode switch (SPEC §8).

## 2. What a successful run leaves you with — and what it doesn't

The repository contains **no GLME payload semantics, no PVT computation, and
no NMEA generation** — verified in the source (frame *delimiting* and hex
dump only) and declared out of scope by SPEC.md §8. On the precedent board,
NMEA came from the **vendor daemon** (`glgps_intelx86android`) running beside
the receiver; the project's author ran that daemon under a chroot from the
stock Android ROM to capture 324 NMEA sentences during verification.

The architecture this implies for donor:

```
BCM4752 ──UART──> [init: bcm4752-init]   one-shot, then exits
        ──UART──> [GLME engine]          computes fixes → emits NMEA
                          └──> gpsd/geoclue → applications
```

- **gpsd** consumes NMEA and its known binary protocols; it cannot consume
  GLME frames. Feeding it the raw UART gives it nothing.
- **Offline fixes are possible in principle** — the engine is autonomous
  (ROM almanac, cold start; assistance/LTO is an accelerator, per the config
  schema) — but that autonomy belongs to the engine we do not yet have on
  Linux. Do not equate "UART chatter" with "fixes": GLME frames flowing only
  means the receiver is measuring.
- Donor's own Windows engine (`BcmGnss.dll`, a UMDF port of the same
  "glmeaseng" codebase — see §3) is the natural vendor engine for this
  machine, but running Windows UMDF GNSS drivers under Wine is unproven and
  out of current scope; the Android-daemon-in-chroot route is precedented on
  *another product's* ROM and carries its own compatibility and licensing
  questions. A from-scratch GLME client is a real expedition (unknown
  payload semantics beyond framing).

**Bridging the gap, honestly ranked:** (1) evaluate a compatible Android
glgps daemon in a chroot as the author did — research task, compatibility
risk, licensing caution; (2) GLME client reimplementation — expedition, park
behind an explicit decision; (3) there is no evidence the chip emits NMEA
without a host engine, so "just listen longer" is not a bridge.

## 3. Donor's own artifacts: embedded patch tables found

This is the session's main new evidence, obtained by bounded static analysis
of the already-copied binary (strings + a structure scan reusing the
extractor's validated record semantics; no disassembly, no firmware written).

`BcmGnss.dll` (9,800,328 bytes, SHA-256 `f309d50c…`) contains:

- **The GL measurement engine's patch loader**, by its own debug strings:
  `GlMeSrdAsicInitPatchLoader::{Init,InitSegment,GetBlockAddress,GetBlockBank,
  GetBlockCRC,GetBlockCheckSum,GetBlockSize,SetNextBlock,HasMoreBlockToSend}`,
  source path `..\..\glmeaseng\gldinectrl\controller_sm\glmesrd_asicinit_patchloader.cpp`,
  build tag `make-ESW:://depot/client/core/rel/v19.13/propri…`, plus
   `"Patch CRC Received(0x%X, 0x%lX)"` — a lead suggesting SPEC.md's unexplained
   per-piece 4-byte acknowledgement values may be block CRCs. The exact call
   path, checksum algorithm and relation to those bytes remain unverified.
- **BRI boot-stage functions**: `bri_wait4patchload`,
  `bri_wait4patchblockload`, `bri_wait4patchbankswitch` — the SEC/BRI
  handshake lives in this Windows stack too.
- **ASIC revision strings** `4752_B1`, `4752_B2`, `4752_B3` (plus other
  Broadcom parts: `47521_A0/A1`, `4753_A0/A1`) and build-tagged variants
  `@21999_4752_B2` / `@21999_4752_B3`.
- **Embedded patch record tables** in `.data`, found by scanning for the
  extractor's 24-byte record format (flags ≤ 1, sane length, in-image pointer)
  with pointers interpreted as PE virtual addresses:
  - table at file `0x72fe10`: `0x7000`/4060 B, `0x7fec`/4 B, `0x8000`/6925 B —
    **shape-identical to the Yoga Book's transmitted patch set**, including
    the 6925-byte record that the vendor daemon splits into 4096 + 2829
    (SPEC §6 documents exactly that layout);
  - table at file `0x73c480`: the same three records **plus `0x6000`/4086 B**
    — a fourth patch region the precedent board's daemon never sent;
  - a partial/duplicate at `0x72fec8`; record data blobs sit nearby in
    `.data` around file `0x72d2a0–0x733f80`.
- **No external firmware files in the inspected GNSS locations**: the observed
  Broadcom location data includes `C:\ProgramData\Broadcom\Location\lto2.dat` (100 KB long-term-orbit
  *assistance* data) and `ntpp.txt` (time assistance); the driver-store
  package adds only a CP210x USB-bridge variant (`BcmGnssGpioCp210x.dll`,
  `CP210xRuntime.dll`) for the INF's "ACPI USB hybrid" flavor, not donor's
  UART wiring.

**What this does and does not establish.** Structure and strings identify
embedded patch-table candidates and patch-loader/revision vocabulary in donor's
Windows engine. This is much stronger than a filename-based hope, but mapping
each table to a chip revision and proving its use still need code-path analysis.
It does **not** establish: which table Windows selects for donor's particular
receiver revision (B2 with or without the `0x6000` record — only observed
behavior or disassembly of the selection path can tell); that the bytes are
compatible with donor's chip ROM (a matching checksum can establish transfer
integrity without proving ROM compatibility); or that the Android-build container format
extractor can be pointed at these tables as-is (the Windows tables live at
different offsets and select by VA, so an extractor variant is needed —
bounded work reusing the same format). Nothing was extracted into a usable
firmware image in this session, and nothing here should be read as one.

A well-grounded next static slice, if wanted before any boot: disassemble the
table-selection path (references to the `@…4752_B2/B3` build tags or
`GlMeSrdAsicInitPatchLoader::Init`) in Ghidra/REA to learn the selection rule
and identify the static selection conditions. Which branch actually runs may
still require device revision evidence. This is a bounded function-level slice
using the existing setup. The bounded
negative in *this* scan (no external patch files) does not preclude other
artifacts elsewhere.

## 4. Dependency and artifact checklist for donor

| Item | Needed for | State | Source of truth |
| --- | --- | --- | --- |
| UART tty (`/dev/ttyS*` for LPSS UART0, PCI `8086:9d66`) | everything | **Linux-source support exists** (8250_dw, both LPSS modes); donor enumeration unobserved | DSDT `_CRS`; report §SSE4752 |
| Port free of other consumers | init + listen | plausible (Bluetooth is on the other UART controller per Windows topology) but unverified | boot inventory |
| Flow control / modem lines | framing integrity at 921600 | unverified; precedent used CRTSCTS; `--modem-lines` exists | boot experiment, gated |
| Power / wake / reset control | receiver alive | **unknown** — donor DSDT power methods are empty stubs, which establishes nothing about actual power architecture; no GPS rfkill node known | boot: rfkill inventory, GPIO pin `0x0202000E` purpose |
| RAM patch | booting the receiver | strong embedded-table evidence in donor's `BcmGnss.dll` (§3); selection + compatibility unestablished | this session; next slice §3 |
| Init tool | handshake + patch + mode switch | candidate for reuse; no-power mode exists, but donor protocol/flow-control compatibility is untested; extractor variant needed | audited commit `6b81adb` |
| GLME engine (fixes → NMEA) | **usable GPS** | **missing on Linux** — the decisive gap; options in §2 | — |
| gpsd/geoclue | consuming NMEA | trivially available once NMEA exists | — |
| Antenna / sky view / testing consent | validation | unknown antenna quality (tablet internals); position capture is a deliberate privacy decision | human |
| Configuration | engine tuning | donor's own `BcmGnssConfig.xml` (RF type `GL_RF_4752_BRCM_EXT_LNA`, 26 MHz, assistance settings) documents the board's RF facts | already copied + hashed |

## 5. Smallest coherent route to usable GPS (staged, falsifiable)

- **Stage 0 — baseline boot** (unchanged from Proposal D0): enumerate the
  UART tty, rfkill, GPIO state; with explicit approval, a receive-only listen
  for unsolicited NMEA. Falsifier-free: silence is *expected* per §2 and
  proves nothing either way.
- **Stage 1 — firmware candidate** (mostly done this session): embedded
  table candidates located; add the bounded selection-rule disassembly
  slice (§3). Output: a named table choice with its evidence.
- **Stage 2 — first authorized active test**: extract the chosen table into
  the `BCM4752PATCH` container (extractor variant, reviewed), run
  `bcm4752-init --tty <UA00> --patch <container> --no-power --hold 2000`
  (or with power handling if Stage 0 revealed a control). **Success is
  crisply defined**: the expected autobaud echo, reviewed per-piece responses
  for the selected layout, and GLME handshake frame. **Stop conditions**:
  silence, unexpected acknowledgement or malformed framing. These do not each
  identify a unique cause: check power/wake, port ownership, baud/flow control,
  protocol and patch/ROM selection rather than diagnosing from one symptom.
  Code reuse looks promising, but required donor adaptations remain untested.
- **Stage 3 — the engine decision (the real fork)**: GLME frames in hand,
  choose between vendor-daemon-in-chroot evaluation, a GLME client
  expedition, or parking at "receiver proven alive". Until Stage 3 yields
  NMEA, there is no GPS — and that is the checkpoint this follow-up returns
  at, per the parent's instruction not to open the protocol expedition.
- **Stage 4 — optional hardening**: packaging, a `gnss-bcm4752` mainline
  conversation, power/wake integration.

**First-test blockers** include donor's power/wake state, usable UART and flow
control, patch selection, and ROM/protocol compatibility. Some preparation can
be done offline, but a source audit does not settle those hardware questions.
The positioning engine is the dominant gap for the user's actual goal. An
offline feasibility check of the engine options can precede Stage 2, avoiding
firmware bring-up work that only reaches measurements with no path to fixes.

## Scoped uncertainty

- All behavioral claims (handshake order, patch necessity, GLME-only output)
  come from the Yoga Book precedent and its captures, not from donor
  hardware; donor's chip revision and ROM are unknown.
- The table identification is structural: same record format, same addresses,
  same lengths as the precedent's transmitted set — but byte-level identity
  or compatibility with donor's receiver is untested, and the extra
  `0x6000` record's role is unknown.
- Which table Windows selects, whether `flags=1` records carry the same
  meaning as in the Android build, and the selection rule all await the
  disassembly slice or observed behavior.
- Donor's power architecture, the wake pin's purpose, and flow-control wiring
  remain boot-observation questions; empty DSDT stubs settle none of them.

## Related investigations

- [Sensor/GNSS evidence report](/doc/hardware/donor-sensors.glm53m.md):
  SSE4752 topology, Windows stack identity, validation gates.
- [Sensor/GNSS proposals](/doc/hardware/donor-sensors-proposals.glm53m.md):
  Proposal D phases this follow-up sharpens (D1 now largely answered).
- [Windows observation tools](/files/donor-controls/README.md): shared
  read-only observation practices.
