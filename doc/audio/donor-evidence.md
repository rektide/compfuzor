---
type: Analysis
title: Donor ALC298 — address-bound amplifier evidence
description: Recovered c14f board selection, two amplifier initialization routines, transport semantics, and explicit limits on deriving a Linux replay.
resource: /doc/audio/donor-evidence.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-13}
sources:
  - resource: opencode://ses_e2cc28655ffeG4VH3o6rSZ2Ppt
    title: Decompile donor RTKVHD64.sys with Ghidra 12.2 and follow subsystem selection through amplifier state and register-write helpers
  - resource: /files/donor-audio/AudioSeeds.java
    title: Digest-bound static query and pseudocode/assembly exporter
  - resource: file:///usr/local/src/linux/sound/soc/codecs/max98925.h
    title: Comparable register names, not proof of donor's exact amplifier part
  - resource: file:///usr/local/src/linux/sound/soc/codecs/max98926.h
    title: Shared register map reinforces the need not to infer exact silicon from offsets alone
  - resource: https://github.com/FaixWoof/samsung_tabpro_s/blob/b96a0a7d78722700de1d93192519ece5850deda9/audio/alc298-smw700-amp.tsv
    title: Different board's captured amplifier register values used only for comparison
---

# Address-bound audio evidence

The [investigation and tool handoff](./donor.md) gives target identity, installed
tools, and the next Linux validation boundary. All addresses below belong to
this exact artifact, **not a running Windows kernel**:

```text
RTKVHD64.sys, 6.0.1.8261, SHA-256:
03c6f7d21684d1026c0b106eddb798902cbda207ae0ccb4b350b5831592ef81a
Ghidra 12.2, PE x86-64, preferred image base 0x10000
RVA = reported analysis address - 0x10000
```

`FUN_...` names are Ghidra-generated labels. Types, argument counts, and inferred
control flow are provisional. The descriptions below are analyst names, not
recovered source symbols. No REA native Evidence IDs are claimed: REA rejected
the installed Ghidra version, and these results came from direct headless
Ghidra. Raw receipts remain in the scratch directory documented in the handoff.

## E1 — exact board selects two targets and a distinct initialization path

`FUN_0041cfb8` is a large board-policy constructor. Its `c14f` branch checks the
16-bit subsystem field at codec-context offset `0x44b4`, and performs these
assignments, among many others (normalized to **byte offsets**):

```text
board + 0x234 = 1
board + 0x264 = 0x31 (byte)
board + 0x265 = 0x34 (byte)
board + 0x34c = 1
board + 0x374 = 1
board + 0x378 = 1
board + 0x37c = 1
board + 0x3d4 = 1
```

The address writes are visible in instructions at `0x0041ed11` and
`0x0041ed18`. The `0x378` assignment is important: Ghidra renders it as
`*(undefined4 *)(param_1 + 0x6f) = 1` because this function's `param_1` is an
eight-byte pointer type. **Do not read `0x6f` as a byte displacement.** Other
methods use a numeric address and render the same field as `+0x378`.

In `FUN_00428d10`, the path for `board+0x37c != 0`, transition argument `1`,
and `board+0x378 != 0` calls `FUN_004301b4`. Subsequent enable/disable calls
depend on output/jack/state conditions. This is a static reachable path, not
proof of which transition executed on the live device.

The neighboring `c135` branch sets different fields, including `+0x380`, and
does not simply duplicate `c14f` policy. The related SM-W700 workaround must
therefore remain separate even though the amplifier target addresses overlap.

## E2 — candidate amplifier register initialization

`FUN_004301b4` loops over the two byte fields at `+0x264` and `+0x265` and calls
`FUN_00049520(transport, target, register, value)` for each row below.
Values are hexadecimal; this is **evidence, not a runnable replay recipe**.

| Amplifier register | Target `0x31` value | Target `0x34` value |
| --- | --- | --- |
| `0b`, `0c`, `0d` | `00` each | `00` each |
| `1a` | `00` | `00` |
| `1b` | `82` | `82` |
| `1c`, `1d`, `1e`, `1f` | `00` each | `00` each |
| `20` | `e2` | `e2` |
| `21` | `c0` | `c0` |
| `22` | `20` | `20` |
| `23` | `22` | `22` |
| `24` | `00` | `04` |
| `26` | `00` | `00` |
| `27`, `28`, `29` | `ff` each | `ff` each |
| `2a` | `fc` | `cf` |
| `2b` | `02` | `02` |
| `2c` | `48` | `48` |
| `2d` | `14` | `34` |
| `2e` | `02` | `02` |
| `2f`, `30`, `31`, `32`, `33`, `34` | `00` each | `00` each |
| `35` | `01` | `01` |
| `37`, `39` | `00` each | `00` each |
| `3a` | `f0` | `f0` |

It then releases its mutex and calls `FUN_00430080`, which writes amplifier
register `0x36 = 0x93` to both targets. `FUN_00430100` separately writes
register `0x38 = 0x80` to enable each target or `0x38 = 0` to disable it,
subject to its state-cache condition.

This register layout resembles MAX98925/MAX98926: their Linux headers identify
`0x36` as block enable and `0x38` as global enable. **The exact amplifier part
number remains unverified.** Both parts share these offsets. It would be wrong
to identify MAX98390 merely from the Samsung brand or unrelated newer laptops.

The related SM-W700 capture has materially different values: for example
`1a=40`, `1b=86`, `20=51`, `21=08`, and `2d=79`, rather than the donor path
above. That comparison is another reason not to replay the old board's table.

## E3 — transport is more than four blind coefficient writes

`FUN_002e5628` is a coefficient-write/cache helper. Its nonzero preserve-mask
path computes `(old & preserve_mask) | value`, and its final command submission
uses HDA coefficient-index/proc-coefficient verbs via `FUN_00017d58` and
`FUN_00016564`.

`FUN_00049520`, used by E2, performs a richer transaction:

1. Poll the transport's trigger coefficient while bit `0x4000` is set, with a
   bounded retry count and delay-helper calls.
2. Perform an additional `FUN_000119fc(..., 0x73e00, 6)` operation.
3. Set trigger bit `0x4000` using a read-modify-write.
4. Select the target via `FUN_00049c04` (cached target selection).
5. Write the register selector and register data through configured coefficient
   slots.
6. For codec type `0x298`, use trigger value `0xb010`; other codec families have
   a different expression.
7. Delay, repeat the additional operation, and clear bit `0x4000`.

The helper's configured coefficient-slot constructor is `FUN_0004818c`;
`FUN_000152a8` allocates that object and stores it at codec-context `+0x4128`.
For codec `0x298`, that constructor binds target/register/data/trigger to
coefficient indices `0x22`/`0x23`/`0x25`/`0x26`, respectively (object fields
`+0x1c`/`+0x20`/`+0x28`/`+0x34`). This mapping was recovered separately rather
than guessed from the nearby direct-write routine.
Preserve this layer when designing a replay. A table of amplifier register
values alone does not capture bus setup, busy handling, pin routing, clock
configuration, or stream lifecycle.

There is also a distinct, directly visible routine at `FUN_0042fed0`:

```text
for target in [0x31, 0x34]:
    coefficient 0x22 = target
    coefficient 0x23 = 0x38
    coefficient 0x25 = enable ? 0x80 : 0
    coefficient 0x26 = 0x8010
```

This proves an explicit alternate enable/disable implementation exists in the
same board class. It does **not** prove that `0x8010` can replace E2's `0xb010`
helper, or that enabling register `0x38` alone is sufficient after cold boot.
Follow caller guards rather than combining plausible-looking routines.

## E4 — negative evidence and remaining uncertainty

- Windows enumerated no separate present PnP device with a Maxim/amp name or
  MAX98/MX98 instance ID. This fits an indirect codec-controlled amp, but absence
  from that bounded query is not proof of physical bus topology.
- The exported device registry contains `VerbInfo` entries with failed
  `C00002D3` status and `DrvPower=D3`, including old timestamps. They are not a
  successful initialization capture and their response fields must not be
  replayed or treated as live register state.
- `RTAIODAT.DAT` contains the full subsystem ID and a `Start2-C14F` directory
  entry. Its selected block includes effect/tuning records such as EDS and
  SBAM, not an established HDA-command trace. A generic `file` signature even
  misclassified it as thermal-camera data; that classification is not evidence.
- Intel SST ETW provider names exist, but `wevtutil` could not retrieve the HDA
  provider's manifest. No live ETW trace was started. Dynamic/WPP metadata and
  a reliable initialization trigger remain separate work.
- Ghidra omitted or misinferred some arguments and reported unresolved indirect
  flows in neighboring methods. Inspect the accompanying assembly before using
  a decompiler's apparent call signature as a hardware protocol specification.
- The exact clock/routing prerequisites, complete initialization ordering,
  speaker-protection obligations, and Linux power lifecycle are still open.

## Reproduce or extend

Use the [digest-bound query script](/files/donor-audio/AudioSeeds.java).
It writes pseudocode, assembly, and references into a **new** directory and
refuses other driver digests. Its `fields` search is a candidate-finder, not a
sound data-flow proof: unrelated objects can reuse the same displacement, and
`getCalledFunctions` cannot resolve every indirect call.

Example with the retained project (set `GHIDRA` to the installation directory):

```sh
"$GHIDRA/support/analyzeHeadless" /tmp/opencode/cosmic-comet-audio/projects audio \
  -process RTKVHD64.sys -noanalysis \
  -scriptPath "$PWD/files/donor-audio" \
  -postScript AudioSeeds.java /tmp/opencode/donor-next-query \
  0041cfb8 00428d10 004301b4 00430100 0004818c 00049520
```

First import uses `-import /absolute/path/RTKVHD64.sys` instead of `-process`
and omits `-noanalysis`. Do not create the Ghidra project in a directory whose
path contains a dot-prefixed component. Exporting existing analysis does not
run the driver, and does not test its behavior on donor.

The maintained exporter was compiled and run successfully with Ghidra 12.2
against the retained project for `0004818c`, `004301b4`, `00430100`, `00049520`,
and `0042fed0`; it produced both `.c` and `.asm` receipts in scratch
`verified-export/`. Earlier discovery runs used the scratch predecessor.
