---
type: Investigation
title: Sensel Morph firmware recovery — shipped updater capability assessment
description: Static analysis of donor's SenselApp identifies package download, logical flash write and verification readback paths, but does not establish safe extraction from a running Morph or portability of a dump.
resource: /doc/hardware/sensel-morph0.gpt61s.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: '2026-11-13'}
sources:
  - resource: opencode://ses_e29a0493dffekfhCufSld0L9Ds
    title: Static Unity/Mono updater analysis, passive donor enumeration, package/cache survey and gated recovery assessment; connect retention and human-reported 0.7.79 follow-up revising package-first priority
  - resource: /.test-agent/sensel-morph/Assembly-CSharp.dll
    title: Selected Windows app's managed implementation; SHA-256 756b6e81f45c9388f6acb29038e99063be270472b290e7fa167a9267a618cc81
  - resource: /.test-agent/sensel-morph/inventory.txt
    title: Read-only selected-app file inventory, present Sensel PnP interfaces and existing process identity
  - resource: /.test-agent/sensel-morph/cache-inventory.txt
    title: Donor-side selected artifact hashes, app.info and bounded Sensel cache inventory
  - resource: /.test-agent/sensel-morph/assets.txt
    title: Offline Unity object inventories, configured version bytes and explicit MonoBehaviour decode limitations
  - resource: /.test-agent/sensel-morph/update.il
    title: ILSpy 11.2.0.10050 execution-free CIL rendering of SenselAppUpdate
  - resource: /.test-agent/sensel-morph/rea-evidence.json
    title: Retained REA static managed evidence; exact records used are identified below
  - resource: file:///home/rektide/archive/CreativeInquiry/Sensel-Morph-Liberation/docs/communications_protocol.md
    title: User-supplied userland CDC transport precedent, inspected at Git 486b2804ec51c7cab3da2f648e4f40588ac5f1e3
  - resource: file:///home/rektide/archive/CreativeInquiry/Sensel-Morph-Liberation/python/tools/morph_capture.py
    title: Existing ordinary register parser, serial setup and capture lifecycle; not a firmware extractor
  - resource: file:///home/rektide/archive/CreativeInquiry/Sensel-Morph-Liberation/docs/third_party_archive/sensel-api/sensel-lib/src/sensel.c
    title: Archived public SDK source showing soft-reset side effects in open and close
  - resource: /sensel-morph-liberation.src.pb
    title: Compfuzor's existing Morph CDC integration and bridge lifecycle
  - resource: /files/donor-controls/README.md
    title: Existing Windows observation capability and its explicitly limited transport and runtime scope
---

# Sensel Morph firmware recovery

## Outcome and boundary

**Follow-up:** [retention and readback-first recovery](/doc/hardware/sensel-morph-retention-readback0.gpt61s.md)
audits the download-array lifecycle and human-reported firmware **0.7.79**.
It revises the package-first priority below: ordinary exited-app owners are
unlikely to have automatic leftover payload files; device readback is the
preferred long-term investigation, with normal-mode safety still unestablished.
The original acquisition and static evidence below are preserved.

**An offline replacement for this updater is technically plausible. A safe
owner-to-owner firmware extraction tool is not yet established.** There is a
concrete, unusually useful lead: the shipped updater reads back the same logical
flash region it writes and compares it byte-for-byte with its download. This is
host-code evidence of an intended readback facility, not a successful dump and
not proof of bootloader permission in normal operating mode.

The desired chain remains three separate gates:

1. Recover an authentic update package, or establish what a device read returns.
2. Establish whether that object is reusable on a specific other hardware revision.
3. Engineer and separately authorize a fail-safe write/recovery procedure.

This pass performed **no device protocol requests**, port opens, firmware writes,
reset, bootloader transition, UI interaction, driver installation, registry/config
change or reboot. It did not launch the app or request any vendor endpoint.
SenselApp was already running when passively enumerated; its pre-existing network
activity was not instrumented or controlled, so this is not a claim that the
existing process made no traffic. The company being defunct is human-supplied
context, not independently verified here.

Only the selected `C:\Users\rektide\Downloads\senselapp` installation and
Sensel-named cache locations were examined on donor. Proprietary binaries,
decompiled material, receipts and identifiers remain in ignored
`.test-agent/sensel-morph/`; no firmware image or flashing tool is committed.

## Findings matrix

Here **observed** means observed in bytes, metadata, source or passive inventory,
not necessarily executed behavior.

| Question | Standing | Finding and limit |
|---|---|---|
| App identity | Observed / derived | Unity 2017.3.1f1-era Windows x64 player, managed Mono CIL; serialized app version fields indicate **0.19.32**. Assembly version `1.2.0.0` and Unity bundle version `1.0` are different metadata. |
| Connected Morph | Observed | Present `VID_2C2F&PID_0003`, CDC serial `COM3` at `MI_00`, MIDI `MI_03`, HID `MI_02/04/05`. No protocol query or firmware version acquired. |
| Network dependency | Observed | Version metadata plus **two firmware payloads**, main `encrypted.sensel` and BLE `sensel_ble_fjord.senselble`. Reviewed downloader has no account/authentication exchange. |
| Cached update package | Bounded negative | None found as a named file or Unity TextAsset in the inspected installation/cache scope. Download buffers are kept in memory by this code. No process-memory acquisition performed. |
| Main host update path | Observed | Logical header `0xC0`, package region `0xC4`, reset/activation `0xC8`; chunked serial register transport. Not raw MCU-address programming. |
| Readback | Observed host intent; device capability unknown | Main update explicitly calls `ReadRegisterVS(0xC4, buffer)` after writing, then compares with the package. Normal-mode access, locks, length discovery and returned representation are unproven. |
| Read protection | Observed name only | Register constant `FLASH_READ_PROTECT = 0xC9`. No reviewed use establishing semantics, state, unlock procedure or whether an unlock erases data. **Do not write it.** |
| Bootloader identity / implementation | Unknown | No bootloader binary, USB-mode inventory or MCU identification recovered. The host reconnects through the same `2c2f:0003` discovery path; this does not prove a separate PID does not exist. |
| Package crypto / compatibility | Unknown | Main bytes are forwarded unchanged; filename says encrypted. Algorithm, keys, signature, anti-rollback, on-device validation and revision compatibility are not established. |
| Donor extraction helper | Plausible, not ready | CDC transport/parser can be reused conceptually, but no safe `0xC4` normal-mode contract or portable-image contract yet. |
| Future writer | Plausible host reconstruction | Static host sequence is recoverable; device-side preservation, recovery and compatibility gates remain mandatory. No writer built or tested. |

## Artifact and evidence identity

All hashes are SHA-256. The following copied bytes matched donor-side hashes:

| Selected artifact, relative to installation | SHA-256 |
|---|---|
| `SenselApp.exe` | `65909bfa8f56e645ea2a3c592086ad231de595489c4b880e394e896337c06d20` |
| `SenselApp_Data/Managed/Assembly-CSharp.dll` | `756b6e81f45c9388f6acb29038e99063be270472b290e7fa167a9267a618cc81` |
| `SenselApp_Data/globalgamemanagers` | `bdc66555b193af09c597e77e01d501719beddcacb0297a7962e1abc09f23b55d` |
| `SenselApp_Data/globalgamemanagers.assets` | `5b05c91a7eed6d13a8fb94f7e3be7127de6d6091b6806eb35805355c9fa6cf3b` |
| `SenselApp_Data/resources.assets` | `a3f188cac6470c07292ffffdf20142ec21a67484a896a6b7c061dad49d1fe50c` |
| `SenselApp_Data/sharedassets0.assets` | `04ee77140752c24a0f6d52b84c809920a676df079ef76598cb994365f4d476e4` |
| `SenselApp_Data/level0` | `55c96634380ceaea5a950da48281b052eed7de4fcd6897417a72c3a994b9418b` |

`UnityPlayer.dll` was inventoried/hashed on donor, not copied or decompiled:
`d1818372c27d7a3051062f581c6b826cc771ffdfb55a4085eec296d6beb3e3a5`.
File-version resource `2017.3.1.16522547` identifies the player, not the app's
firmware release. `app.info` names company `Sensel`, product `SenselApp`.

REA admitted complete managed metadata, Unity/Mono CIL, AnyCPU for the assembly,
MVID `dd5cf278-859d-4b8f-a86d-24f4b3ae99b7`. Relevant retained records:

- Artifact identity: `ev_a5623378c895c91fd72ed3ba30cd5cb14a6c5d12febe86945afad2a5c0f7a4e1`.
- Selected managed members/CIL anchors: `ev_d40a2d70b45521ab576f215c4369ed3a336311783321b9f327889e40e4addf76`.

These tools did not load or execute target assemblies. ILSpy **11.2.0.10050**
produced the separate `decompiled-resolved/` rendering using the installation's
adjacent managed dependencies. That output is **reconstructed C#, not original
source**; key calls were also checked in `update.il`. No native disassembler
session or Ghidra project was needed or opened.

UnityPy **1.25.4** enumerated object types offline. In `sharedassets0.assets`,
object path ID **141**, file offset **370776** (`0x5a858`), has the name
`SenselVersionInfo`, script reference path ID 138 in external file 1, and three
trailing little-endian integers at object offsets **52, 56, 60**: `0, 19, 32`.
`globalgamemanagers.assets` MonoScript 138 names that class in
`Assembly-CSharp.dll`; its declared fields are Major/Minor/BuildVersionNumber.
This grounds the configured **0.19.32** interpretation. Custom MonoBehaviour
type trees were stripped/partial: the parser read only their base, and the
version's remaining 12 bytes were decoded explicitly, not silently treated as
a complete typetree result.

### Repeatable host-code coordinates

Tokens below are build-local to the assembly hash/MVID above. RVA and file
offset select the method header; IL offsets are relative to its instruction body.

| Method | MethodDef token | RVA / file offset | Evidence of interest |
|---|---|---|---|
| `Sensel.SenselDevice._ReadRegisterVS` | `0x06000026` | `0x344c` / `0x184c` | 584-byte IL body; dedicated `addr == 196` streaming case |
| `Sensel.SenselDevice._WriteRegisterVS` | `0x06000029` | `0x3770` / `0x1b70` | 379-byte IL body; length/offset header, 512-byte blocks |
| `Sensel.SenselDevice.OpenDeviceByID` | `0x06000037` | `0x3f70` / `0x2370` | Reads firmware/sensor information and decompression metadata |
| `Sensel.SenselDevice._GetFirmwareInfo` | `0x06000039` | `0x40dc` / `0x24dc` | Reads nine bytes starting at register `0x06`, including device ID/revision |
| `SenselApp.SenselAppUpdate.FirmwareLocalUpdate` | `0x060002ed` | `0x59f18` / `0x58318` | Local-file code exists, but no usable caller/path setter found |
| `SenselApp.SenselAppUpdate.FirmwareUpdateBLE` | `0x060002ee` | `0x59fcc` / `0x583cc` | Separate BLE DFU path |
| `SenselApp.SenselAppUpdate.VariableWriteLED` | `0x060002ef` | `0x5a040` / `0x58440` | Main package outer chunks of at most 2048 bytes |
| `SenselApp.SenselAppUpdate.FirmwareUpdate` | `0x060002f0` | `0x5a15c` / `0x5855c` | 1190-byte IL body; header write `IL_019a`, readback call `IL_0359`, final header write `IL_03f1` |

Further file/function references below refer to `decompiled-resolved/` in the
ignored staging directory unless explicitly identified as archive source.

## What the network supplies

`SenselAppUpdate.DownloadFirmware` selects one of three literal bases:

```text
http://senselapp.com/release/
http://senselapp.com/firmware/    # Developer.dat exists
http://senselapp.com/internal/    # Internal.dat exists; takes precedence
```

It downloads `encrypted.sensel` into `file`, then
`sensel_ble_fjord.senselble` into `fileBLE`. These are ordinary `WWW` byte
requests; no per-device serial, challenge, account token, host-side decryption
or signature check appears in this method or the reviewed update methods.
Both downloads must succeed to clear `download_fail`; failure of BLE retrieval
can therefore block the combined workflow even if main bytes arrived.

`SenselAppMapper.ReadVersion` separately obtains `app_version.txt` (parses
`APP_VERSION`, `APP_UPDATE_PRIORITY`) and `version.h` (parses
`VERSION_MAJOR/MINOR/BUILD`). `CheckVersion` compares version numbers, not board
revisions. `SenselAppMapper.Start` starts `DownloadFirmware`; it is not necessary
to click an update button to enter the download code. This is why launching it
for exploration would be inappropriate under the present boundary.

`ReadVersion` also leads to a distinct analytics POST unless `robot.dat` exists:
`http://senselanalytics-env.US-east-1.elasticbeanstalk.com/api/senselanalytics`.
Its JSON includes serial, device firmware version, app version and timestamp.
That is not observed firmware authorization. **None of these URLs was fetched.**
App instructions to reconnect to the internet were treated as target UI data,
not instructions for the investigator.

### Local package/cache survey

- The complete selected installation file listing has no named `.sensel`,
  `.senselble`, `.hex`, firmware manifest or standalone updater binary.
- `Application.persistentDataPath` corresponds to the inspected
  `AppData\LocalLow\Sensel\SenselApp` home; only two Unity Analytics files were
  listed there. Top-level Sensel-named directories under Local, Roaming and
  ProgramData were also checked. No broad unrelated-app search was performed.
- The five copied Unity serialized files contain **no TextAsset objects**.
  `resources.assets` contains textures, sprites, materials and fonts. Large
  `.resS` texture-stream payloads were not copied/scanned; this is not proof
  that no arbitrary bytes could be hidden anywhere in the installation.
- `FirmwareLocalUpdate` reads a local path and dispatches by `.sensel`
  extension, but `filePath` is initialized empty and no other assignment or
  caller was found in this assembly. It is **not an established offline UI**.
- Successful download buffers may exist only in the already-running process.
  Memory extraction could be considered separately; none was attempted.

Thus preserving an authentic cached/downloaded package from an owner remains
the cheapest preferred route. The present pass did not acquire one and does
not establish redistribution rights merely because the old URL was public.

## Transport and storage semantics

`SenselDevice.GetDeviceList` filters Windows COM devices for `2c2f:0003`, opens
at **115200**, requests magic (`S3NS31`) and serial, then closes. This method is
**active protocol discovery**, unlike the passive PnP inventory used here.
Present PnP interfaces corroborate the ordinary USB composite configuration;
the detailed endpoint table in Liberation's protocol document was measured
on its author's device, not re-measured on donor.

`_GetFirmwareInfo` maps a nine-byte read at `0x06` to protocol, major/minor,
16-bit build, release, 16-bit device ID and byte revision. Donor's actual values
remain unknown; do not substitute the archive author's `0.16.78`, device 3,
revision 1 for this unit.

### Main updater sequence, statically observed

This is an account of code, **not an execution recipe or permission to send it**:

1. Open selected device by enumeration index. Construct two 36-byte logical
   headers. Both have LE32 `36` at offset 4, file length at offset 24, and other
   untouched bytes `0xff`. Their first words differ: preliminary bytes
   `01 23 45 67`, final bytes `ed fe fe ca` (LE32 `0xcafefeed`). Their actual
   device-side meaning is inferred to be invalid/pending versus valid/committed;
   no bootloader implementation was examined to confirm this.
2. Write preliminary header to logical `FLASH_HEADER` **`0xC0`**.
3. For firmware major >0 or major 0/minor >6, perform **BLE update first**, then
   write `1` to **`0xC8`** (`FLASH_APP_RESET`), close and wait for reconnect.
4. Write main `file` bytes to logical **`0xC4`** (`FLASH_APP`) using outer
   2048-byte chunks and offsets into that logical object.
5. Allocate `file.Length` bytes, call `ReadRegisterVS(0xC4, buffer)` and compare
   every byte with `file`. Return value/count is ignored by this caller.
6. On mismatch mark failure and close. On equality write final header to
   `0xC0`, write reset/activation `0xC8`, close and wait for reconnect.

Header failure, chunk failure and final commit exceptions are caught and
discarded in several places. Progress can advance despite failed operations;
the UI's COMPLETE state is not an independent proof of a successful boot.
Reconnect uses device/joystick counts and enumeration index, **not a robust
same-serial binding**. A replacement must not copy these failure policies.

The register map additionally names `0xC1` calibration, `0xC2` factory,
`0xC3` stats, `0xC5` overlays, `0xC6` errors, `0xC7` factory app and `0xC9`
read protection. These are **logical names, not physical addresses or proven
partition boundaries**. Separate registers name device UID, serial block and
digitizer MAC. Overlay read/write code is real, but overlay data is not firmware.
No basis was recovered for equating any of these objects with MCU internal
flash, external SPI flash, bootloader bytes or RAM. Calibration and identity
must not be copied to another owner under the label “firmware.”

### Framing and readback limits

The managed host uses ordinary register framing; Liberation independently
documents fixed reads (`81 reg size`) and payload-sum checksums. For an offset
variable write, `_WriteRegisterVS` builds a 13-byte header:
`01 reg 00 08`, LE32 byte count, LE32 logical offset, then the low byte of the
sum of those eight count/offset bytes. Blocks carry LE16 length, at most 512
payload bytes, and an 8-bit payload sum. The host reads acknowledgement bytes
but does not validate their values in this implementation.

For **`0xC4`**, `_ReadRegisterVS` sends `81 c4 00`, consumes three prefix bytes,
then LE16 block lengths, payloads and checksum bytes. Length bit 15 is masked
off; an outgoing one-byte `01` acknowledges each `0xC4` block. Unlike other
variable reads, its loop continues until the **caller-supplied expected byte
count**, irrespective of the continuation bit. Prefixes and checksum bytes
are discarded rather than checked. Initial empty response returns zero;
later no-progress and malformed streams are insufficiently defended.

Consequences:

- This is a specific **host-side logical flash read command**, not merely a
  generic memory-read guess. But it is only used **after pending-header write,
  possible reset/BLE update and package write**. Those prerequisites could
  change access permissions or what object is exposed.
- Verification compares returned bytes with `encrypted.sensel` **without host
  transformation**. An encrypted package/staging mirror is plausible; a dump
  of installed decrypted execution flash is not established. Echo/staging versus
  durable flash read is also not distinguished by static host code alone.
- No normal-mode “get image length” use or read of `0xC0` was found. Its
  size field is a promising lead, not an established safe getter. Do not guess
  a full-chip size or read beyond an evidenced object length.
- There is **no established bootloader-side read permission**, lock state or
  way to reproduce this readback without altering the device first.

### BLE is a separate image and risk

`SenselAppUpdateBLE` sends DFU control through `0xB5` and packet data through
`0xB6`. It builds SLIP-delimited/escaped HCI-style packets, three-bit sequence
fields, a header checksum, CRC16 calculations seeded `0xffff`, start/init/data/
stop messages and up-to-512-byte image chunks. This resembles legacy serial
DFU, but **does not identify a specific Nordic chip or prove its bootloader**.
No BLE firmware readback routine was recovered. The main package alone is
therefore not a proven complete donor-to-recipient recovery set.

## Extraction helper: a defensible design, not yet authorization

Liberation is useful transport precedent, **not proof of firmware access**.
Inspected archive Git revision is `486b2804ec51c7cab3da2f648e4f40588ac5f1e3`,
clean at inspection. Its `python/tools/morph_capture.py` has useful explicit
timeouts, `read_exact`, fixed-response ack/register/size checks and checksum
validation. Its `write_vs` uses the **size-only `04` header**, unlike this
updater's **offset-bearing `08` header**. Its normal capture lifecycle changes
scan/config/LED state and is not a read-only extraction program.

The archived public SDK is an especially important trap: `sensel.c:1334–1355`
calls `senselSoftReset` inside `senselOpenDeviceByID`, and `senselClose` at
1451–1456 also soft-resets. Do not use its convenient open/close wrappers for
a supposedly passive dump. The managed app's ordinary open differs, but its
close can stop scanning if its polling thread is active. Use a deliberately
minimal transport, with reviewed DTR/RTS/open/close behavior, not entire app or
capture-tool startup/shutdown.

A future commissioned helper should have:

- **Inventory-only default**, exact USB/device/serial and port selection;
  refuse ambiguous devices and competing app/bridge ownership.
- No write-register, reset, unlock, bootloader, scan or LED functionality in
  the extraction build. Protocol request/ACK transmissions must be explicitly
  distinguished from mutation commands; “read-only” is about device effects,
  not an absence of outgoing bytes.
- Separately reviewed normal-mode getters for identity, version, object length
  and protection state. **No brute-force register sweep or unlock attempt.**
- An evidenced bounded `0xC4` contract: modes/revisions, maximum size, block
  semantics, termination and effects of early abort. If readback requires a
  header/reset/write transition, stop and reconsider; do not hide it in dump.
- Strict prefix/ack/checksum/length validation, finite total and no-progress
  bounds, no zero-filled/truncated “successful” output, transcript hashes and
  two independent matching reads after live-read authorization.
- A manifest separating package bytes, headers, firmware/hardware identities,
  acquisition mode and private per-device data. Label an unknown representation
  **unclassified logical-region capture**, not “portable firmware.”
- Offline fixture/fuzz tests and a deny-list/absence test proving no mutation
  opcodes are reachable. A serial mock can validate the host parser now; it
  cannot establish real-device safety or compatibility.

## Future write/recovery gates and consequential choices

**Recommended fork: recover and classify an authentic package first**, preferably
from an owner's retained download/installer/cache, before risking a working unit.
The reviewed host does not visibly require a live authorization service once
bytes exist, so an offline loader is plausible without replacing vendor servers.
Device-side signatures/encryption can still require the original genuine bytes.

| Path | Cheapest safe next action | Decision/evidence still needed |
|---|---|---|
| Package preservation | Ask owners for existing `.sensel` **and** `.senselble`, matching version metadata and installer provenance; hash offline | Rights to share, authentic version/revision mapping, actual format/crypto inspection |
| Running app buffer preservation | Consider separately authorized, exact-process read-only memory acquisition; no UI/network retry | Privacy/stability boundary; whether the buffers actually contain successful earlier downloads |
| Device extraction | Continue static evidence search for `0xC0/0xC4/0xC9` device semantics or an existing firmware image/bootloader | Explicit approval for any later bounded device getter; normal-mode read permission and size discovery |
| Offline writer | Document state machine and create a mock transport/validator only if commissioned | Known package and hardware match, proven bootloader survival, controlled recovery target and separate flashing authorization |
| Hardware-level recovery | Park, do not open/debug/unlock a working Morph now | MCU/storage identification, electrical access, readout protection, erase-on-unlock and physical risk; no basis yet to choose SWD/JTAG/SPI |

Before any actual writer: bind the same serial across reconnect; identify board
revision and installed bootloader; obtain a tested rescue path that does not
depend on the overwritten application; establish package limits and on-device
validation/rollback policy; preserve bootloader, factory/calibration/identity
regions; treat BLE as independently recoverable or deliberately excluded only
with evidence. Validate failures, interrupted staging and power-loss behavior
on an approved recovery target, not by assuming the existing magic-word sequence
is atomic. Stable wired power, battery state and USB reconnect behavior matter.
**No dual-bank, automatic rollback, factory restore or unlock safety was proven.**

Replaying a full raw dump is not the default destination. If the original
encrypted package is portable while device flash contains personalized or
decrypted state, the package is the safer artifact. Conversely, if `0xC4` reads
only a transient staging area, reading a normally functioning donor might not
recover its installed release at all. This fork is the central unresolved issue.

## Connections and coverage

- [Existing Morph integration](/sensel-morph-liberation.src.pb) provides the
  CDC identity, stable Linux port names and single-owner bridge lifecycle. It
  makes transport reuse credible, **not firmware recovery proven**; no playbook
  or service was changed or run by this investigation.
- [Declarative udev rules](/doc/udev/README.md) explains the existing
  permissions mechanism. Firmware work needs neither new drivers nor broader
  permissions merely because the same port can carry update commands.
- [Windows observation toolkit](/files/donor-controls/README.md) is a precedent
  for exact-PID, logging-only observation and private captures. Its existing
  WMI/HID profiles neither decode this serial protocol nor prevent updater
  network/device actions. Attaching it is not an offline-update safety boundary.
- [Donor sensors investigation](/doc/hardware/donor-sensors.glm53m.md) concerns
  internal Galaxy Book sensors/GNSS. The Morph is a separate external USB
  composite device; no sibling sensor protocol work was duplicated.

Coverage: app identity, downloader, named caches/resources, passive transport
identity and host update/readback sequence were examined. Device-side code,
actual package bytes, normal/bootloader permissions, chip/storage topology,
compatibility and failure recovery remain unresolved. There was no live
firmware validation; the helper/writer requirements above are proposals, not
implemented or accepted capabilities.
