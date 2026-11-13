---
type: Investigation
title: Sensel Morph — download retention and a readback-first recovery direction
description: Whole-assembly buffer-lifetime audit and shipped Unity networking-wrapper analysis; implications of human-reported firmware 0.7.79 and the remaining normal-mode flash-read safety gates.
resource: /doc/hardware/sensel-morph-retention-readback0.gpt61s.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: '2026-11-13'}
sources:
  - resource: opencode://ses_e29a0493dffekfhCufSld0L9Ds
    title: Follow-up commission reporting firmware 0.7.79; whole-assembly retention audit, shipped networking-wrapper inspection and extraction-focused decision gates
  - resource: /doc/hardware/sensel-morph0.gpt61s.md
    title: Predecessor artifact hashes, passive Windows identity, updater sequence and original package-first recommendation
  - resource: /.test-agent/sensel-morph/Assembly-CSharp.dll
    title: Exact managed app bytes, SHA-256 756b6e81f45c9388f6acb29038e99063be270472b290e7fa167a9267a618cc81
  - resource: /.test-agent/sensel-morph/Managed/UnityEngine.UnityWebRequestWWWModule.dll
    title: Shipped WWW wrapper, SHA-256 90df00f655e052286cb99c52b375c31816e74f7c805cd2fdaf6f511160f9df9a
  - resource: /.test-agent/sensel-morph/Managed/UnityEngine.UnityWebRequestModule.dll
    title: Shipped UnityWebRequest and DownloadHandlerBuffer wrappers, SHA-256 4be159646cfa6d609fdab9ea97af5e59eea00963a4b31c7117259c3d97ea5f7c
  - resource: /.test-agent/sensel-morph/rea-retention-evidence.json
    title: Complete retained static managed evidence including all-app direct field accesses and selected Unity networking members
  - resource: /.test-agent/sensel-morph/update.il
    title: Exact updater and download-iterator CIL coordinates used below
  - resource: /.test-agent/sensel-morph/mapper-followup.il
    title: Mapper owner lifetime, startup and update-UI CIL
  - resource: /.test-agent/sensel-morph/device-followup.il
    title: Register-read framing and 0xC4 length/ACK control flow in CIL
  - resource: file:///home/rektide/archive/CreativeInquiry/Sensel-Morph-Liberation/docs/third_party_archive/sensel-api/sensel-lib/src/sensel_register_map.h
    title: Public SDK register map self-identifying as 0.7.60, protocol 1; no flash-region/protection definitions
  - resource: file:///home/rektide/archive/CreativeInquiry/Sensel-Morph-Liberation/docs/third_party_archive/sensel-api/sensel-lib/src/sensel_register.c
    title: Ordinary fixed/variable register readers; variable reader lacks the managed updater's streaming continuation protocol
  - resource: file:///home/rektide/archive/CreativeInquiry/Sensel-Morph-Liberation/python/tools/morph_capture.py
    title: Existing userland parser precedent; not evidence for normal-mode flash access
---

# Retention and readback-first recovery

## Decision in brief

**Make device readback the preferred long-term recovery investigation. Do not
make obtaining an old update download a prerequisite.** The predecessor's
package-first recommendation is revised by the retention audit below:

- An ordinary owner who updated, exited the app and moved on is **unlikely to
  have an automatically saved firmware file** from this build. There is no
  discovered save step to leave one behind, rather than an explicit save-and-
  delete lifecycle. A community appeal for ordinary leftover files is a weak
  primary strategy.
- Someone whose **same app process is still alive after a successful download**
  is a materially better lead: main and BLE arrays remain owned by the updater,
  with no discovered post-flash clearing. Successful download alone suffices;
  performing an update is not necessary to populate these arrays.
- The human reports this Morph has **firmware `0.7.79`**. This was **not queried**.
  It takes the reviewed host's **BLE update + reset/reconnect** branch before
  the main readback. It does not make the readback safe to reproduce in normal
  mode, nor prove the bytes read would be portable installed firmware.

Peer extraction is **plausible but still unestablished, not disproven**. Its
blocking fact is device-side normal-mode behavior of the flash objects, not the
absence of a serial framing implementation. No new device/host runtime action,
memory acquisition, network request or donor access was performed in this
follow-up. Work was static on already-staged copies and the supplied archive.

## Narrow findings matrix

| Claim | Standing | Evidence / limitation |
|---|---|---|
| Downloader saves firmware to disk | Not found in bounded static audit | No file-writing/cache API on this data path; ordinary `WWW(string)` uses `DownloadHandlerBuffer`. Native HTTP/OS persistence is not audited. |
| Update erases download arrays from RAM | No such target-code cleanup found | Whole-app direct field accesses show no post-download null/reset writes; input-array writes/clears were not found in updater/BLE callees. |
| Same live app likely retains bytes | Strong code-grounded inference | Mapper → updater → `byte[]` references survive update/reconnect/UI visibility changes. Object destruction or process exit ends this guarantee. No live heap observed. |
| Exited app likely leaves an owner-friendly payload | Unlikely for this build | No explicit saved file; unexamined lower caches/dumps are not a dependable distribution mechanism. |
| Ordinary identity getters have 0.7-era precedent | Observed source evidence | Archived SDK map says `0.7.60`, protocol 1, ordinary firmware/device fields; not an observed `0.7.79` transaction. |
| `0xC0` / `0xC9` are safe normal-mode getters | Unknown | Map names and generic reader are not register-specific semantics; no such read caller found. |
| `0xC4` dumps currently installed firmware | Unknown | Only app call is post-write verification, after state-changing steps. Caller knows package length; the read request itself carries no length limit. |

## Exact evidence scope and coordinates

App bytes/MVID and staged acquisition hashes are preserved in the
[predecessor](/doc/hardware/sensel-morph0.gpt61s.md#artifact-and-evidence-identity).
App hash is `756b6e81f45c9388f6acb29038e99063be270472b290e7fa167a9267a618cc81`;
MVID `dd5cf278-859d-4b8f-a86d-24f4b3ae99b7`. All app tokens below are scoped to it.
ILSpy **11.2.0.10050** rendered CIL and reconstructed C# without target execution.

REA's additional **all-assembly** static member result reports complete coverage,
no metadata/IL issues:
`ev_93eea7c237214e45d8547783abf6d350156947136a590ad4fa168cfb5de1573c`.
Its full result exceeded MCP delivery size; the retained record was exported,
not re-run or interpreted from a truncated preview. Direct call/field evidence
does not prove the absence of hypothetical external reflection/native mutation.

| App method | MethodDef | RVA / file offset | CIL anchors |
|---|---|---|---|
| `SenselAppMapper.Start` | `0x060001df` | `0x43100` / `0x41500` | Sole direct store of mapper's `sensel_update`; sole direct call to `DownloadFirmware` |
| `SenselAppMapper.OnDestroy` | `0x060001f8` | `0x44d8f` / `0x4318f` | 30-byte IL body closes visualizer only |
| `SenselAppMapper.UpdateFirmware` | `0x060001fc` | `0x450a8` / `0x434a8` | Rejects on `download_fail`; otherwise starts update, not re-download |
| `<DownloadFirmware>c__Iterator0.MoveNext` | `0x06000756` | `0x5a64c` / `0x58a4c` | 590-byte IL body; main store `IL_0129`, BLE store `IL_0226` |
| Same iterator `Dispose` | `0x06000759` | `0x5a8b6` / `0x58cb6` | Only `$disposing=true`, `$PC=-1`; no resource/array cleanup |
| `SenselAppUpdate.FirmwareUpdate` | `0x060002f0` | `0x5a15c` / `0x5855c` | Version branch `IL_01b5..0203`; C4 read call `IL_0359` |

Additional networking evidence:

- WWW module hash `90df00f655e052286cb99c52b375c31816e74f7c805cd2fdaf6f511160f9df9a`,
  MVID `f8899637-9360-4265-93ea-c225bc0bfff7`;
  `ev_e3a40baea693056ba5a9f06b2c44ddfc9ec7ec021f81f1793940d44e49c57f5a`.
  `WWW(string)` token **`0x06000003`**, RVA `0x2050`, file `0x250`;
  `get_bytes` **`0x06000014`**, RVA `0x24ec`, file `0x6ec`;
  `Dispose` **`0x06000027`**, RVA `0x2983`, file `0xb83`.
- UWR module hash `4be159646cfa6d609fdab9ea97af5e59eea00963a4b31c7117259c3d97ea5f7c`,
  MVID `d9e37cb3-43f4-46a0-8565-d1cb4ce917b6`;
  `ev_a43d34fa534591140aa0d8032f049e26716fd9d40e557eeb4a54e07ca753cee1`.
  `UnityWebRequest.Get` **`0x06000069`**, RVA `0x2b64`, file `0xd64`;
  `DownloadHandlerBuffer.GetData` **`0x060000c1`**, RVA `0x4648`, file `0x2848`;
  `DownloadHandler.InternalGetByteArray` **`0x060000bd`** has **no CIL body**
  (native InternalCall boundary).

Private `*-followup.cs` renderings retain readable wrapper bodies. Their XML
documentation originates in shipped metadata; statements from it are distinguished
from the native implementation actually being inspected.

## Buffer lifecycle: not a save-and-clean-up system

Updater fields **`file` `0x040004e3`** and **`fileBLE` `0x040004e4`** are private
managed byte arrays. Whole-app direct stores are exactly:

| Field | Direct store sites |
|---|---|
| `file` | Constructor `0x060002e9` creates empty array; downloader iterator `IL_0129` assigns `WWW.bytes`; `FirmwareLocalUpdate` `0x060002ed` assigns bytes read from a local file |
| `fileBLE` | Same constructor creates empty array; downloader iterator `IL_0226` assigns `WWW.bytes` |
| Mapper `sensel_update`, `0x04000380` | Only `SenselAppMapper.Start` constructs/stores it |

No post-flash `stfld null`, empty-array replacement or firmware export call was
found. Reviewed `_WriteRegisterVS`, `VariableWriteLED`, BLE packet builder and
CRC code read/copy package input; they do not overwrite the source arrays.

### Lifecycle by event

| Event | Exact target-code behavior | Retention implication |
|---|---|---|
| Startup | Mapper `Start`, reconstructed lines 245–246, creates updater and starts downloader immediately | A running app may hold packages even if no update was performed |
| Main download pending | Iterator `IL_002c` sets `wait_file`; creates/yields `WWW`; arrays are not cleared first | Initially both empty; any earlier arrays would remain until replaced |
| Main request fails | `IL_00eb..0113`: checks error, clears wait, sets failure, exits before either assignment | No failed/partial main body copied into `file`; any previous arrays remain |
| Main succeeds | `IL_0124` gets bytes; `IL_0129` stores `file`; starts BLE request | Main has an independent updater field before BLE succeeds |
| BLE request fails | `IL_01e8..0210`: wait false, failure true; no `fileBLE` store | Main remains available despite combined UI failure; BLE initially empty or an older array if re-invoked |
| BLE succeeds | `IL_0221/0226`: get/store BLE bytes; `IL_0232/023e` clear fail/wait | Both arrays owned by updater; no disk save or release |
| Download coroutine completes/disposes | Iterator returns false; `Dispose` only updates state flags | WWW references may become collectible with iterator. That does **not** remove updater's array references |
| Successful update | Firmware/BLE methods read arrays; completion/reset/reconnect changes state and device objects | No array clearing/replacement; packages still reachable through mapper/updater |
| Verify failure, reconnect failure, no device, swallowed I/O exception | Failure/return/state/UI paths do not store either array | Same retention; success is not required to preserve already-downloaded bytes |
| Retry through update UI | `UpdateFirmware` calls `FlashLatestFirmware`; no downloader call | Reuses bytes. If `download_fail`, UI shows internet error; no automatic retry here |
| Device reconnect or layout/navigation | `DevicesChanged`/`RefreshLayout` change flags; mapper `Update` starts **ReadVersion**, not DownloadFirmware; panels change visibility | Same updater persists under ordinary UI actions; version/analytics requests are separate |
| Hypothetical new download call | Public downloader would overwrite main on main success, BLE only on BLE success | Previous pair can become stale/mixed; only startup caller found, not an implemented redownload/retry loop |
| Mapper destroyed / app exits | `OnDestroy` closes visualizer only; no firmware saving; no firmware-specific exit handler found | No explicit preservation. Once owner object becomes unreachable GC may reclaim; process exit ends the live heap |

Unexpected exceptions/coroutine cancellation have no encompassing save/finally
path and can leave flags/partial acquisition state. This audit is of normal
control flow, not proof that arbitrary crashed processes retain complete arrays.
No package format/authenticity check follows `WWW.bytes`: an HTTP-success body
is not automatically a genuine firmware package.

### Why WWW disposal is not array erasure

The **shipped wrappers**, not just generic Unity advice, show:

1. `WWW(string)` calls `UnityWebRequest.Get(url)` and starts it.
2. `Get` creates `DownloadHandlerBuffer`, **not** an AssetBundle cache/file handler.
3. `WWW.bytes` returns `downloadHandler.data`, which dispatches through
   `DownloadHandlerBuffer.GetData` to native `InternalGetByteArray`.
   Shipped documentation describes a **copy of a native-memory buffer**; exact
   native copying/allocation implementation was not inspected.
4. `WWW.Dispose` calls `_uwr.Dispose`; UWR disposes handlers/destroys its native
   object; handler `Dispose` releases its native pointer. Nothing here reaches
   the updater's private managed fields. Moreover, the app downloader and its
   iterator contain **no explicit WWW.Dispose call at all**.

Ordinary managed-reference/GC behavior supports retention while the mapper is
alive, even if temporary WWW/native buffers have been finalized. Exact heap
addresses, physical residency/page-out, GC timing and extractor viability are
not observed. There is no justification for claiming disposal zeroes these
independently held arrays.

### Disk and caching audit boundary

The downloader's persistent-data paths only select `Developer.dat`/`Internal.dat`
channels with `File.Exists`. The local-update `FileStream` uses **Open + Read**;
it is not a cache writer. Searches across all reconstructed app code for file
writes, temp-path APIs, firmware filenames, cache APIs, array clearing and field
replacement found **no download-to-file, cache registration, firmware-file deletion
or post-update package cleanup**. Other file writers concern maps/art/images/
generic file browser/audio output, not these arrays.

The actual wrappers have `WWW.LoadFromCacheOrDownload` and cached AssetBundle
overloads, but the reviewed app does **not call them**; ordinary `WWW(string)`
takes a different constructor path. This materially weakens an assumption that
“Unity downloads must be in its asset cache.”

**Not audited:** UnityPlayer's native HTTP/cache implementation, OS HTTP caches,
proxy/browser downloads, antivirus quarantine, pagefile/hibernation, crash dumps,
backups or another app/installer release. Earlier directory checks were bounded
Sensel homes, not exhaustive disk forensics. Thus “no designed saved package”
is supported; “no bytes could ever persist on disk” is not. Forensic remnants
are sensitive, potentially incomplete and not a reasonable ordinary-owner ask.

## What a past updater can realistically contribute now

| Owner situation | Candid assessment and useful request |
|---|---|
| Updated long ago; app exited/rebooted | **Unlikely to have ordinary leftover firmware files from this build.** Ask for any deliberately saved package/capture, but do not make a download-folder search the main recovery strategy. Their working Morph is the more important long-term evidence source. |
| Same app process still running since successful download | **Good targeted preservation lead**, conditional on matching code/owner lifetime and successful acquisition. Do not close/relaunch/click update to “check.” Main may exist even if BLE failed. A new launch that only sees dead endpoints does not recreate old bytes. |
| Has original installer / installed app backup | **Useful for exact host-version/protocol archaeology**, not evidence it contains historical payloads. This installed build fetches at startup and its surveyed resources contain no TextAsset payload. Original installer bytes were not available here; another release may differ. |
| Deliberately saved update, network recording, debugger dump or backup | Worth preserving offline with dates/hashes; exceptional rather than expected automatic retention. Content/version/rights still need classification. |

Community outreach should prioritize **working units, known installed versions,
hardware revision evidence and exact old app/installer builds**, plus the narrow
“still-running process with prior successful download” exception. Device firmware
version and downloaded package version may differ: this app downloads “latest”
independently of the attached unit; do not label its RAM array `0.7.79` merely
because that unit is attached.

### Separate option: targeted RAM preservation, not a device reader

A purpose-built **externally read-only** extractor could in principle identify
the matching process/module, locate mapper/updater objects and copy just the two
managed arrays, lengths and provenance. This would avoid device commands and
network retries. No such extractor was built or run, and static references do
not prove that the needed objects exist in any particular current heap.

This needs **separate concrete approval**: select exact live PID/build, agree
privacy/output bounds and snapshot consistency. Prefer external process-memory
reads over calling/injecting app methods; do not invoke `WWW.bytes`, trigger GC,
restart the app or reconnect hardware. Full dumps can contain unrelated personal
data; Mono layout/object discovery, concurrent heap mutation and OS permissions
need engineering. Dump tools may suspend or inject, so “memory-only” is not
automatically zero-impact. Preserve private raw acquisition, export only verified
arrays and reviewed metadata. This is an opportunistic complement, not the
dependency for long-term peer readback.

## What human-reported firmware 0.7.79 changes

Keep three identities separate: **installed firmware `0.7.79` (human report)**,
**host app `0.19.32` (serialized metadata)**, and **bootloader/version unknown**.
No one of these establishes another.

### Branches actually selected in this host

- `FirmwareUpdate IL_01c4..01fd` checks major >0, else major 0/minor >6.
  **0.7.79 satisfies it**: `FirmwareUpdateBLE` at `IL_0203`, then `0xC8`
  write at `IL_022c`, close/reconnect, before main write/read. Build **79 is
  not tested**. Even for older versions that skip this branch, preliminary
  `0xC0` write still precedes the only main readback.
- Mapper `SetShowVisualizer` refuses firmware major 0/minor <8 (reconstructed
  lines 1446–1450). **0.7.79 is refused by this host's visualizer**; the refusal
  is a host policy, not proof the device lacks ordinary read capabilities.
- `SenselAppDevices.CheckSenselAppDevices` only reads modern hall/overlay data
  when major !=0 or minor >=17. `FlashMap` refuses major 0/minor <
  `MAP_VERSION_START`; this build sets it to **19**. Do not use modern overlay
  reads/maps as evidence of supported storage layout on `0.7.79`.

These explicit old/new feature gates argue **against assuming all modern host
operations work on 0.7.79**, even though its updater intends to handle that minor
generation. `_ReadRegisterVS` itself has no firmware-version dispatch; it cannot
resolve incompatibility just by being generic.

### A better-grounded ordinary-getter clue

The supplied archive at Git **`486b2804ec51c7cab3da2f648e4f40588ac5f1e3`** contains
`sensel_register_map.h:32–35` declaring **protocol 1, version 0.7.60**. Lines
39–47 define magic, firmware-version fields, device ID/revision/serial at the
same ordinary addresses used by the managed host. This is useful **same-minor-
generation source precedent**, stronger for old ordinary getters than borrowing
Liberation's author-measured `0.16.78` values. It does **not** prove donor's
actual protocol byte, revision, read protection or layout.

Crucially that public map has **no `0xC0..0xC9` flash definitions**. Its
`sensel_register.c:155–196` variable reader consumes a single size/payload/checksum;
it does not implement the updater's multi-block/high-bit/host-ACK stream. SDK
open/close also resets, as established in the predecessor. Reusing the whole
SDK is neither sufficient nor safe-by-default for extraction.

## Normal-mode readback: the remaining missing contract

Whole-app direct callers plus reconstructed call sites narrow the evidence:

| Object | Actual reviewed use | What is not established |
|---|---|---|
| `0xC0 FLASH_HEADER` | Two **writes**, preliminary and final, both 36 bytes; length populated from downloaded `file.Length` at bytes 24–27 | No header read, no proof normal mode exposes it, no length-field validity for an already-installed image |
| `0xC4 FLASH_APP` | Outer chunk writes; **one direct read caller**, `FirmwareUpdate IL_0359`, after writes/transitions; compares against download | No pre-update/normal-mode read, installed-vs-staging representation, encrypted/plaintext/echo distinction, persistence after activation |
| `0xC9 FLASH_READ_PROTECT` | Literal register-map name/value **201**, no reviewed direct read/write call | Width, getter semantics, access mode, state, relation to MCU RDP, unlock/erase effects; the name alone proves none |

Other VS read callers use serial, decompression metadata or overlays. Generic
`ReadRegister`/`ReadRegisterVS` can accept arbitrary addresses, but this is not a
device-side permission/side-effect specification. Resource inventory supplied
no device implementation. Neither an earlier public SDK nor Liberation fills
the `0xC0/0xC4/0xC9` semantic gap. No new firmware-side code was recovered.

### Why “try a tiny read” is not a minimally bounded contract yet

For C4, `_ReadRegisterVS` (`0x06000026`, RVA `0x344c`, file `0x184c`) emits
**`81 c4 00` with no length or offset**. The caller's buffer length only limits
host allocation/looping; it does **not** request a bounded slice from the device.
At CIL `IL_0036` the address selects the special stream; `IL_009e/00a6` mask
block size high bit with `0x8000/0x7fff`; `IL_00e5` discards checksum;
`IL_0119` transmits a one-byte `01` ACK. `IL_0122..0145` uses continuation for
other registers but **expected total length for C4**.

The device chooses initial block size. If it exceeds the supplied buffer, the
host returns zero without a proven cancel/resynchronization exchange. Otherwise
it ACKs even the last block before reaching its expected total. A later empty
block can make no progress; final-ACK consequences are unknown. Prefix bytes
are discarded, so their C4-specific expected values are not validated by this
code. Merely copying it and adding a smaller buffer is not a safety bound.

A **36-byte C0 buffer is also not automatically one simple VS request**: the
generic path for non-C4/non-large-overlay buffers >32 uses repeated offset/32-
byte reads. No caller demonstrates that this works for C0. A hypothetical
fixed-width header read would be another unverified device operation, not an
authorized shortcut. C9 is not a known one-byte status getter.

### Facts that would decide the fork

Device-side code/protocol evidence, or separately authorized, tightly specified
hardware tests, must establish:

1. Whether **unmodified normal 0.7.79** accepts C4 read and whether doing so only
   reads a logical object. No invalid-header write, mode change, reset or unlock
   may be smuggled into this claim.
2. Whether returned bytes are **current installed executable image**, original
   encrypted update container, stale/empty staging, or another representation;
   what changes at activation and whether data persists afterward.
3. A trustworthy **length/maximum and termination/cancel/ACK contract** before
   generic peer tooling can choose bounds. Can C0 be read safely, and does its
   recorded length describe the object C4 exposes on this firmware?
4. Protection semantics without invoking destructive unlock. A denied/absent
   read is an outcome to preserve, not permission to try writes or sweep memory.
5. Board/bootloader/version binding and exclusion of calibration/identity;
   complete recovery may also require BLE bytes, for which no readback is known.

An ordinary firmware/version getter, if later approved, would improve identity
evidence but **would not settle any of the flash-read facts above**. A C4 test
without trustworthy length and abort behavior is not the obvious safe next
live command. No particular live getter/test is authorized or recommended for
immediate execution by this document.

## Next coherent extraction-focused slice

**Advance an offline extraction specification and parser/fixture harness, not
a writer and not a guessed normal-mode reader.** It genuinely helps by making
the protocol assumptions inspectable and reusable across app versions, while
keeping the unresolved device effects impossible to hide behind library APIs.

Proposed bounded deliverable, **not built in this pass**:

- Static app inventory input: exact hashes/MVID, MethodDefs, register symbols,
  known getters and version gates; preserve conflicting older-host evidence.
  Optional OS inventory component must enumerate only—**never open a port**.
- **Offline bytes/transcript parser only**, with no serial, USB, socket, native
  SDK, process attach or request-emission dependencies. Recognize fixed responses
  and candidate C4 stream framing; unknown prefix/termination semantics remain
  parameters/unknowns rather than invented constants.
- Synthetic fixtures: valid payload-sum checksums, corrupted/truncated block,
  oversized length, zero progress after first block, total mismatch, high-bit
  clear before expected total, terminal ACK with unexplained trailing bytes,
  and header length at bytes 24–27. Reject empty “successful firmware.”
- Keep **observed parsing** distinct from a future transport state machine.
  Tests can establish malformed-input rejection and conservation of bytes;
  they cannot certify read-only device semantics or valid bootloader headers.
- After this spec, choose one missing-fact investigation: additional older
  shipped updater/device-side artifacts **if owners have them**, or a separately
  approved concrete normal-mode experiment once bounds/abort risk are explained.
  A multi-model or wider search wave would require its own commissioning.

The long-term goal remains **owners extracting from working devices**, not
owners locating mythical automatic cache files. It is feasible as an engineering
direction, but **actual extraction capability is still unknown and tooling is
blocked at the device semantic contract**, not merely awaiting implementation.
There is no evidence yet that defeating encryption or read protection is needed;
there is equally no evidence that neither will matter.

### What another owner should preserve

Ask for already-known firmware version (and how/date it was obtained), actual
app/installer version and hashes, platform, hardware revision/board evidence
if already known, successful-update history and whether the same process remains
alive. Preserve old app folders/logs/recordings without running the updater or
reconnecting/restarting anything to obtain “better” evidence. Treat serial/UID/
MAC, calibration, factory data, overlay mappings and process dumps as **private**;
share reviewed metadata first. A package's hardware/version compatibility is
not established by matching a human-readable firmware number alone.

Any future extraction must keep logical regions separate. Do not combine factory,
calibration, identity or user overlay bytes with another owner's application
image, nor call a whole-flash capture a redistributable update. Two matching
captures demonstrate repeatability, **not portability or completeness**. BLE
and bootloader preservation remain separate unresolved recovery requirements.

## Connections and limits

This is a focused extension of the [original assessment](/doc/hardware/sensel-morph0.gpt61s.md):
it preserves that artifact evidence but changes the priority of package hunting.
The [existing Morph deployment](/sensel-morph-liberation.src.pb) remains the
ordinary-input transport/lifecycle precedent, not a dump implementation. No
playbook, service, observation helper or device reader was modified. No GPS/GNSS
code or sibling same-wave analysis was read; that investigation is separate.
