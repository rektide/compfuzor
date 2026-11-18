---
type: Investigation
title: Donor Galaxy Book audio — amplifier investigation and tool handoff
description: Windows driver identity, verified reverse-engineering setup, static amplifier evidence, and the remaining Linux validation boundary for SM-W727.
resource: /doc/audio/donor.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-13}
updated: {by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-11-18}
sources:
  - resource: opencode://ses_e2cc28655ffeG4VH3o6rSZ2Ppt
    title: Inventory donor over SSH, verify debugging tools and direct Ghidra 12.2 on both hosts, preserve the analyzed project, and distinguish candidate fixes from tested behavior
  - resource: opencode://ses_e150921e7ffewos6zsyUBlkPCa
    title: Boot sunstripe (donor) into Linux, collect the read-only baseline, repair PipeWire routing, and stage the guarded hda-verb amplifier experiment
  - resource: opencode://ses_e29f7e142ffe5lfGLRhsvYDFC1
    title: Clarify amplifier targets and Linux fixup hooks, then connect the separate Windows battery/pen observation work without implying kernel HDA access
  - resource: https://github.com/morluto/rea/issues/3626
    title: Proposed driver-aware REA analysis, not an implemented prerequisite
  - resource: https://github.com/svnscha/mcp-windbg
    title: WinDbg MCP installation and kernel-versus-user-mode debugger capabilities
  - resource: https://github.com/morluto/rea/blob/main/docs/windows-ghidra-p0.md
    title: REA version and target-role admission boundaries
  - resource: https://github.com/infernix/samsung_tabpro_s/pull/10
    title: Related SM-W700 amplifier workaround with different subsystem identity
  - resource: https://github.com/FaixWoof/samsung_tabpro_s/blob/b96a0a7d78722700de1d93192519ece5850deda9/audio/RESEARCH.md
    title: Related board's captured amplifier trace and acoustic validation, not validation of donor
  - resource: file:///usr/local/src/linux/sound/hda/codecs/realtek/alc269.c
    title: Local Linux 7.3 source Samsung amplifier implementations and subsystem table
  - resource: file:///usr/local/src/linux/sound/hda/codecs/realtek/realtek.c
    title: Realtek initialization applies INIT fixups; suspend invokes shutdown and power hooks
  - resource: file:///usr/local/src/linux/sound/hda/common/hda_local.h
    title: Distinction between PCI-subsystem and codec-subsystem quirk matching
  - resource: file:///usr/local/src/linux/sound/hda/common/hwdep.c
    title: Existing HDA raw-verb ioctl and CAP_SYS_RAWIO requirement
  - resource: file:///usr/local/src/linux/sound/hda/common/Kconfig
    title: SND_HDA_HWDEP enables out-of-band codec debugging
---

# Donor audio investigation

## Outcome and boundary

**The leading diagnosis is missing board-specific amplifier initialization.**
Donor's exact Windows driver contains a `c14f` board branch selecting two
external amplifier targets, `0x31` and `0x34`. The corresponding Realtek driver
also contains explicit amplifier enable/disable and initialization routines.
These are different targets from Linux's existing Samsung amplifier quirks.

This is **static driver evidence, not a tested Linux repair**. Donor was running
Windows throughout this investigation. We have not observed its Linux routing,
codec state, current kernel, or acoustic output, and have not established that
Windows playback is audible. Windows PnP status `OK` is not an acoustic test.
No codec writes, driver replacements, boot-debug changes, or reboots were made.

## Exact target

| Item | Observed value |
| --- | --- |
| SSH target | `donor` |
| Computer model | Samsung Galaxy Book 12 LTE |
| Baseboard | `SM-W727VZKBVZW` |
| OS during collection | Windows 10 Home x64, `10.0.19045` |
| Audio controller | Intel SST, `8086:9d71`, subsystem `144d:c14f` |
| Codec | Realtek ALC298, `10ec:0298`, subsystem `144d:c14f`, revision `1001` |
| Codec instance | `INTELAUDIO\FUNC_01&VEN_10EC&DEV_0298&SUBSYS_144DC14F&REV_1001` |
| Realtek driver | `RTKVHD64.sys`, version `6.0.1.8261`, service `IntcAzAudAddService` |
| Realtek INF | `oem7.inf`, original `hdxsstsamsung.inf` |
| Bus driver | `IntcAudioBus.sys`, `9.21.0.2307`, `oem15.inf` |
| OED driver | `IntcOED.sys`, `9.21.2307.2`, `oem22.inf` |

`hdxsstsamsung.inf:83` maps this exact codec/subsystem to
`IntcAzAudModelMaxim`. Its install section at lines 1933–1948 includes
`CusEffectSettingsMaxim.AddReg`. The live device registry independently reports
`InfSection=IntcAzAudModelMaxim` and the same matching device ID. That section
also provisions `DSMCORE` DSP effect parameters; do not mistake DSP tuning data
for a direct list of HDA verbs or blindly transplant Windows DSP firmware.

The three installed driver packages were exported with `pnputil /export-driver`
and a selected ZIP copied locally. Remote SHA-256 values were checked against
all eight selected local files. Principal identities:

```text
RTKVHD64.sys
03c6f7d21684d1026c0b106eddb798902cbda207ae0ccb4b350b5831592ef81a
hdxsstsamsung.inf
e646f7530f32845512eba42f437c1c1e377ccd6ccd693f85bd65c7fe5e15c01f
RTAIODAT.DAT
960fbbc807c1f2796abc4807605d3530ebee8fd95629ac77b9e5dda006683153
```

## Tool setup actually verified

All added Windows software is contained under
`C:\Users\rektide\audio-investigation`; existing Scoop installations were not
replaced. No listening HTTP/debugger port or persistent tracing session was
started.

| Tool | Result |
| --- | --- |
| Existing Ghidra | `12.2`, Scoop path `C:\ProgramData\scoop\apps\ghidra\12.2-20261016`; with existing Temurin JDK 27, opened the transferred analyzed project read-only and successfully exported `FUN_0004818c` pseudocode/assembly on Windows |
| Local Ghidra | Same official `12.2` release downloaded for Linux analysis; driver import, auto-analysis, function queries, and decompilation succeeded with JDK 26 |
| REA | Connected MCP server `6.7.0`; its provider check rejects Ghidra 12.2 as `unsupported_version`, so native analysis used Ghidra directly without modifying or downgrading either program |
| Frida | Existing `frida 17.26.2`, `frida-tools 14.13.1`; version and local process enumeration work |
| WinDbg engines | Official WinDbg `1.2611.4001.0` bundle unpacked privately; CDB/KD report `10.0.29680.1004`; x64 `cdb.exe`, `kd.exe`, and `dbgeng.dll` have valid Microsoft signatures |
| WinDbg MCP | `mcp-windbg==1.6.0` in private Python venv; initialization, tool listing, and a harmless `list_dumps` request succeeded locally on Windows and through SSH from Linux |

WinDbg bundle SHA-256:
`158f6365f365a939429977f7bc4ca3d15f8c2a39bc3acd2b297fc36a31d69274`.
This is the downloaded bundle identity, not an independently published checksum;
the extracted engine signatures were separately validated.

### Reuse the Windows MCP server

The launcher already exists at
`C:\Users\rektide\audio-investigation\start-windbg.ps1`
([maintained launcher](/files/donor-audio/start-windbg.ps1)):

```sh
ssh -T donor powershell -NoProfile -NonInteractive -File 'C:\Users\rektide\audio-investigation\start-windbg.ps1'
```

That is an **MCP stdio command**, not an interactive debugger console. Configure
a client to launch it if desired. The current agent's MCP registration was not
edited; successful transport testing does not add tools to a running session.
The launcher selects explicit x64 CDB/KD paths and a private Microsoft symbol
cache. It starts no debug session until an MCP caller requests one.

`windbg-smoke.py` in the same directory performs an initialize/list/read-only
smoke test with the private venv's Python. Frida attaches to user-mode processes;
it does not expose a kernel `.sys` driver's HDA transactions by itself. Similarly,
installing KD/MCP does not enable Windows kernel debugging. Live driver tracing
would need its own setup and recovery plan; do not casually enable boot debug,
disable driver signing/Secure Boot, or reboot an unattended target.

### Analysis receipts and resumption

Local scratch: `/home/rektide/src/compfuzor/.test-agent/donor-audio/`.
It contains inventories, hashes, driver exports, direct-Ghidra query script,
tool/transport smoke outputs, and decompiled functions grouped by query.
The retained Ghidra project is
`/tmp/opencode/cosmic-comet-audio/projects/audio.gpr` (temporary, not a durable
backup). Ghidra rejected a project path containing `.test-agent`; placing the
project under `/tmp/opencode` fixed that without relocating evidence inputs.

A closed-project backup is preserved as scratch `audio-ghidra-project.zip`
and copied to donor. Its SHA-256 was checked on both hosts:
`9b6ac18df5c3ac77b90cc02144178c34027ec031d61bd8dfe9565aef8d30d98b`.
The backup was extracted on donor as
`C:\Users\rektide\audio-investigation\ghidra-project\audio.gpr` and a
read-only function query succeeded there. Open that **project** in the installed
Ghidra GUI to continue without re-importing the driver. `AudioSeeds.java` is
beside it in `audio-investigation`; the donor-side query output is
`audio-investigation\ghidra-smoke\`.

The downloaded Ghidra ZIP's verified official release checksum is
`2c2cd776db3c1f6a097ba418922378ac3649cadd5e844a6f5f088ae628a7be67`.
The extracted installation is in scratch `tools/ghidra_12.2_PUBLIC/`.
No proprietary driver binary is committed to this repository.

## Evidence interpretation

See the [address-bound driver evidence](./donor-evidence.md) for the recovered
board flags, amplifier routines, and the remaining call-path questions.

Linux source inspected at `/usr/local/src/linux` identifies itself as 7.3.0;
Git HEAD was `c03c1a14507dfaf8b856c2608f9ac216021fc222`. In that checkout's
`sound/hda/codecs/realtek/alc269.c`:

- no `144d:c14f` subsystem quirk is present;
- `alc298_fixup_samsung_amp` targets `0x3a` and `0x39` with trigger `0xb011`;
- Samsung v2 variants target `0x38`, `0x39`, `0x3c`, `0x3d`;
- donor's driver instead selects `0x31`, `0x34`.

The absence is bounded to that source checkout and the separately read upstream
file, not a claim about all distributions or every future kernel.

Compfuzor's existing [audio doctor](/audio-doctor.etc.pb) addresses a different
failure class: PipeWire graph stalls and local USB/DAC recovery. Its playback
flow check can consume audio without proving a speaker responded, and its
recovery lane contains machine-specific rebind targets. Do not run that recovery
ladder as a substitute for diagnosing donor's amplifier path. The new collector
does not play a tone or alter settings.

The related SM-W700 fix in the linked PR uses the same two indirect addresses
and reports measured speaker recovery after replay. But that machine is
`8086:9d70/144d:c135`, not donor's `9d71/c14f`, and its initialization values
cannot be assumed correct for donor. Its reported success motivates the method;
it is not permission to weaken its hardware guards or proof that donor is fixed.

## Next Linux session

1. Boot donor into Linux when recovery and listening are available. Preserve a
   cold-boot baseline rather than relying only on a Windows-to-Linux warm boot.
2. Run the [read-only collector](/files/donor-audio/collect-linux.sh) as the
   desktop user: `bash collect-linux.sh > donor-linux-audio.txt`. If dmesg is
   restricted, collect its audio lines separately with appropriate privilege.
   Check exact DMI/PCI/codec identity, selected driver (HDA/AVS/SOF), topology,
   mixer mute state, headphone detection, and active speaker route first.
3. Confirm whether headphones, speakers, HDMI, and microphone differ. Use direct
   ALSA playback to distinguish hardware/driver behavior from PipeWire routing.
   A successful PCM open or advancing meter does not establish audible sound.
4. Finish the exact `c14f` initialization path and transport reconstruction
   described in the evidence document. Preserve sequencing, polling, delays,
   masks, and speaker protection; do not substitute a different board's dump.
5. Only then review a tightly hardware-guarded, explicit one-shot experiment.
   Start with low playback volume, a short test, a recovery path, and a real
   acoustic observation. Microphone recording requires a deliberate privacy
   decision; it was not performed in this session.
6. Once working, characterize playback cleanup, cold boot, suspend/resume, and
   headphones before proposing a `144d:c14f` kernel quirk. Do not turn an
   unverified replay into an automatically enabled boot service.

No runnable amplifier-write script is supplied yet. The next useful missing
input is donor's Linux baseline, not another general-purpose tool installation.

## Addendum — Linux experiment and eventual kernel landing point (2026-11-13)

The original handoff identified the missing subsystem quirk and the source file,
but did not map the userspace experiment or the registration/lifecycle hooks for
an eventual fix. The following is a source-grounded plan, **not implemented or
tested donor support**. Source locations refer to the Linux 7.3 revision named
above; the inspected files had no unstaged changes when checked for this addendum.

### What the amplifier targets mean

`0x31` and `0x34` are amplifier selector/address values used by the Windows
driver through the ALC298's vendor-specific transport. They are not ALSA card
numbers or HDA node IDs, and are not established as directly accessible Linux
I2C addresses. Their exact physical channel mapping remains unverified.
The recovered path is HDA commands to the Realtek codec, then indirect amplifier
register transactions; see [E3's transport reconstruction](./donor-evidence.md#e3--transport-is-more-than-four-blind-coefficient-writes).

### Testing without a custom kernel

A stock kernel can potentially support the one-shot experiment through
`hda-verb`, or a userspace helper using the same raw-verb ioctl. First confirm
`CONFIG_SND_HDA_HWDEP=y`, identify the actual HDA codec device under
`/dev/snd/hwC*D*`, and verify raw-I/O access. The inspected implementation requires
`CAP_SYS_RAWIO` (normally obtained by running as root). Not every hwdep device is
an HDA codec, and availability through donor's selected Linux driver is still
unverified. Start with an identity query, not vendor-register writes.

The eventual helper must preserve transaction ordering, bounded polling, delays,
and masks, rather than execute a bare register table. This tests donor only when
run on donor's hardware; another laptop can check tooling, not amplifier values.
It does not solve driver coordination or resume integration. The baseline and
safety gates in [Next Linux session](#next-linux-session) still apply; no runnable
amplifier-write tool or automatic boot service is authorized by this addendum.

### Prospective Realtek fixup

If the missing amplifier setup is confirmed, the likely home is
`sound/hda/codecs/realtek/alc269.c`, not PipeWire or the Intel controller driver.
That file handles ALC298 as well as ALC269. In the inspected revision:

| Location in `alc269.c` | Proposed change |
| --- | --- |
| Samsung amplifier functions, around line 1843 | Add a board-specific transport/setup implementation for donor's validated sequence |
| Fixup enum, around line 4243 | Add an ID such as `ALC298_FIXUP_SAMSUNG_GALAXY_BOOK_12` |
| `alc269_fixups[]`, around line 6058 | Register an `HDA_FIXUP_FUNC` entry pointing to the new fixup |
| Samsung rows in `alc269_fixup_tbl[]`, around line 8006 | Match `144d:c14f` to that fixup |

For example, a **proposed registration shape**, not an applied patch:

```c
HDA_CODEC_QUIRK(0x144d, 0xc14f, "Samsung Galaxy Book 12",
               ALC298_FIXUP_SAMSUNG_GALAXY_BOOK_12),
```

`HDA_CODEC_QUIRK` explicitly matches the codec subsystem; `SND_PCI_QUIRK` matches
the controller's PCI subsystem primarily. Confirm both on Linux before selecting
the final match and any additional codec/DMI guards. Do not broaden the match to
all Samsung machines or assign donor the existing Samsung amplifier fixup:
its targets, initialization values, and trigger differ from donor's evidence.

### Lifecycle decisions still requiring hardware evidence

- **Initialization and resume:** `HDA_FIXUP_ACT_INIT` is a candidate for setup
  that must be repeated after power loss. `realtek.c:765–784` applies it from
  `alc_init`; `alc269.c:990` resumes through `snd_hda_codec_init`. Determine
  the necessary timing relative to codec clocks and routing before choosing it.
- **Playback:** `alc298_samsung_v2_playback_hook` at `alc269.c:1946` demonstrates
  enable/disable on PCM open/close, registered through
  `spec->gen.pcm_playback_hook`. This is structural precedent, not proof that
  those events or register sequences are right for donor. Headphone routing and
  speaker protection still need explicit treatment.
- **Shutdown and suspend:** `alc_shutup` and `alc_suspend` in `realtek.c:788–814`
  expose `spec->shutup` and `spec->power_hook` for necessary shutdown behavior.
  Determine donor's requirements and preserve other installed hooks.

The older Samsung fixup runs on `INIT`, while the inspected v2 fixups initialize
on `PROBE`; do not copy either lifecycle blindly. A successful userspace replay
would establish a candidate sequence, not complete cold-boot, power-management,
or playback integration. Older kernel trees keep this family of code in
`sound/pci/hda/patch_realtek.c` instead of the split Realtek directory.

## Addendum — Linux baseline on sunstripe (2026-11-17)

Donor is now running Linux as host `sunstripe` (system hostname `dynabook`,
user `rektide`; Debian trixie/sid, kernel `6.11-amd64`, `6.11-1~exp1`).
Identity re-verified on Linux: DMI board `SM-W727VZKBVZW`; `00:1f.3`
`8086:9d71` subsystem `144d:c14f`; codec ALC298 `0x10ec0298`, subsystem
`0x144dc14f`, revision `0x100103` — the exact `c14f` board. Kernel audio log
is clean; `dmesg` is restricted but `journalctl -k` is available to the user.

- **Driver path:** `snd_hda_intel` (`dsp_driver=0`, legacy HDA; SOF/AVS modules
  loaded but unused), `snd_hda_codec_realtek` active. The eventual quirk home
  on this kernel generation is `sound/pci/hda/patch_realtek.c` (pre-split
  layout), not the split Realtek directory named for 7.3.
- **Autoconfig:** one line out — pin `0x17`, type speaker; `hp_outs=0`; mic
  `0x18`, internal mic `0x12`. Pins `0x14`/`0x1a`/`0x21` are all `0x411111f0`:
  **this BIOS pin config exposes no headphone output at all**; the only analog
  output is the internal speaker pin.
- **Baseline codec state:** pin `0x17` `Pin-ctls: OUT`, EAPD `0x2` enabled;
  Master `127/127` unmuted, PCM max. Everything upstream of the amplifier is
  up — consistent with the missing-amp-init diagnosis.
- **hwdep route:** `/dev/snd/hwC0D0` exists and the desktop user has ACL rw;
  `snd_hwdep` is loaded. `hda-verb` (alsa-tools) was **not** installed; verbs
  need `CAP_SYS_RAWIO` (root), so the userspace experiment requires a
  deliberate privileged step, not a persistent service.
- **PipeWire (separate defect):** the running session had created **no ALSA
  nodes** (only `auto_null`; device object without profile fields; zero
  `alsa*` nodes in `pw-dump`). One `systemctl --user restart wireplumber`
  recreated the `Built-in Audio Analog Stereo` sink. This restores desktop
  routing; it does not touch the amplifier question.
- **Direct ALSA playback:** `speaker-test -D hw:0,0` (Master temporarily
  lowered to `60/127`, restored after) opened the stream and advanced both
  channels — PCM-level success only. Acoustic observation is pending on a
  continuous user-run radio stream into the built-in sink as the monitor.
- **Clock oddity:** early-boot kernel messages are stamped Aug 24 while real
  boot was ~2026-11-16 23:22 — the RTC was ~85 days behind until NTP stepped
  it. Recorded, not chased.
- **Staged experiment:** `/tmp/amp-exp.sh` on the machine — stage A identity
  verbs (`0xF00` params `0x00/0x01/0x02`), stage B coefficient-cache reads on
  node `0x20` (`SET_COEF_INDEX 0x500` / `GET_PROC_COEF 0xC00`), stage C the
  short direct enable recovered as `FUN_0042fed0` (per target `0x31`/`0x34`:
  coef `0x22=target`, `0x23=0x38`, `0x25=0x80`, `0x26=0x8010`) with Master
  lowered first and 5 s listening windows. The full E2 table plus E3 transport
  replay is designed as the follow-up escalation, not the first write.
- **Receipts:** scratch `.test-agent/donor-audio/donor-linux-audio.txt`
  (collector output) and `sunstripe-kernel-audio.txt` (journal kernel lines).

### Replay experiments — all acoustically silent (2026-11-17/18)

Four write regimes executed with a continuous radio stream as the acoustic
monitor; PCM `RUNNING` verified at the ALSA level during each:

| Run | Shape | Result |
| --- | --- | --- |
| C | enable-only, flat `0x8010` (`FUN_0042fed0`) | silent |
| D | full E2 table, `0xb010` fire + lock-bit RMW + poll | silent |
| E | full E2 table, flat `0x8010`, sibling-PR shape | silent |
| F | full E2 table, in-tree Huawei framing (`0x73e` nid-6 gate, `0xb000`/`0xf000` arm, `0xb010` fire, pin-sense read, busy-poll) via hda-verb | silent |
| helper (VOID) | compiled in-process hwdep helper runs — including the clean-boot run and the sibling-table replay | invalid |

**Correction (2026-11-18):** the compiled helpers packed the hwdep word with
the nid at bits 26:20; the kernel hwdep ioctl decodes nid from bits 31:24
(`sound/hda/common/hwdep.c:28`). Every helper verb therefore went to nid
`0x02`, not the coefficient widget `0x20` — the amplifiers never saw those
transactions. The earlier conclusion that the sibling-table null "closes the
register-values thesis" is withdrawn: that run, the in-process-speed test,
and the clean-boot helper test are void. Only the hda-verb runs (C, D, E, F)
were validly encoded: `hda-verb` packs `nid<<24 | verb<<8 | param16`
(hda-verb.c `HDA_VERB`), and because `snd_hdac_make_cmd` ORs a 16-bit
parameter over the verb field, `SET_PROC_COEF(0x400)+0xb010` actually issues
Realtek vendor verb `0x4b0/0x10` — the in-tree quirk "coefficient values"
are vendor verbs in disguise. Corrected helpers (`amp-helper2`,
`amp-sibling2`) rerun the discriminator experiments.

Transport integrity is established independently of audibility: coefficient
writes verifiably land in coefficient RAM (readback shows last slot values),
coefficient `0x26` shows live volatile state, and its fire bit is consumed.
A userspace timing explanation is now excluded — the compiled helper
(1,002 verbs, µs-scale in-process ioctls) matched the sibling PR's proven
deployment shape and remained silent.

- The Huawei Matebook X quirk (`alc298_fixup_huawei_mbx_stereo`, alc269.c)
  is the closest in-tree relative: same slots, target `0x31`, near-identical
  key register values, and a `SET_DIGI_CONVERT_3` (`0x73e`, nid `0x06`) gate
  around every transaction — which independently decodes the E3 auxiliary op
  `FUN_000119fc(..., 0x73e00, 6)` as verb `0x73e` on nid `6`. See the
  [kernel survey](/doc/audio/linux-samsung-amp-quirks0.glm53m.md).
- **Volume regime lesson:** experiment scripts repeatedly hard-wrote hardware
  Master (`amixer`) to ~47%, which WirePlumber mirrors into the desktop
  slider — the user's volume kept dropping. Later runs use `wpctl` only; the
  desktop slider owns volume.
- Privilege posture: temporary sudoers grants for `/usr/bin/hda-verb` and
  `/usr/local/bin/amp-helper` (root-owned) exist on the machine; remove both
  (`/etc/sudoers.d/hda-verb-temp`, `amp-helper-temp`) when the effort closes.
- **Next:** clean-boot replay (mirrors the sibling's validated test
  conditions); if still silent, the open differentiators are the E2 table's
  static recovery itself (decompiler-vs-assembly), driver stack (legacy HDA
  6.11 vs the sibling's AVS), and donor-unique framing — resolvable by
  assembly-level Ghidra reconstruction of the full `FUN_00428d10` c14f path,
  or definitively by capturing donor's own live Windows coefficient stream
  with the already-installed Frida/WinDbg tooling.

## Related discovery

The [current battery account](/doc/power/donor-battery.md) follows manual Windows
85%/100% toggles through a captured WMI request and independently recovered ACPI
route. The [earlier discovery](/doc/power/battery-discovery0.glm53m.md) preserves
the initial unverified candidates. The [pen investigation](/doc/input/donor-pen.md)
instead resolves sensitivity changes to a Windows pressure-remapping filter.
The [shared observation tools](/files/donor-controls/README.md) advance targeted
user-mode WMI/HID debugging; they do not provide kernel HDA access or change this
audio investigation's untested Linux boundary.
