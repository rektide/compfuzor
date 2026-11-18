---
type: Analysis
title: Linux Samsung-amp survey round 2 — verb-overlap decode, git archaeology, and the missing 0e/0f/10 rows
description: Deeper read-only dig against /usr/local/src/linux (7.3 worktree + v6.11/v7.1 tags + full git history) covering exhaustive Samsung quirk hunt, commit archaeology for every amp quirk, MAX9892x register semantics for the suspected loop-bound gap, AVS-vs-legacy verb equivalence, coefficient 0x36 history, and the hwdep/kernel verb-encoding overlap that reframes the trigger values.
resource: /doc/audio/linux-samsung-amp-quirks1.glm53m.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-11-18}
sources:
  - resource: opencode://ses_e150921e7ffewos6zsyUBlkPCa
    title: Commissioning and hosting session for this survey wave (sunstripe speaker bring-up); produced by its glm-5.3 subagent, whose child-session ID was not exposed to the analysis context
  - resource: file:///usr/local/src/linux/sound/hda/core/device.c
    title: snd_hdac_make_cmd 16-bit parm overlap into the verb field — the decode that rewrites the trigger semantics
  - resource: file:///usr/local/src/linux/sound/hda/common/hwdep.c
    title: hwdep verb ioctl unpacking (nid/verb/payload split) and its 8-bit payload mask
  - resource: file:///usr/local/src/linux/sound/hda/core/regmap.c
    title: cache_coef gating of PROC_COEF caching in the regmap layer
  - resource: file:///usr/local/src/linux/sound/soc/codecs/hda.c
    title: AVS codec probe path reusing the standard codec-core and realtek patch
  - resource: file:///usr/local/src/linux/sound/soc/codecs/max98926.c
    title: MAX98926 default table initializing registers 0x0B-0x10
  - resource: file:///usr/local/src/linux/sound/soc/codecs/max98926.h
    title: MAX98926 IRQ_ENABLE0-2 / IRQ_CLEAR0-2 register names at 0x0B-0x10
  - resource: git://c03c1a14507dfaf8b856c2608f9ac216021fc222#commit/a2d57ebec1e1
    title: v1 Samsung amp quirk introduction (Kacper Michajłow, 2022, Windows-driver extraction)
  - resource: git://c03c1a14507dfaf8b856c2608f9ac216021fc222#commit/a2ef03fe617a
    title: Huawei Matebook X quirk introduction (2019) documenting skipped Windows read sequences
  - resource: git://c03c1a14507dfaf8b856c2608f9ac216021fc222#commit/dcfed708742c
    title: Samsung v2 introduction (QEMU capture, completeness constraint)
  - resource: git://c03c1a14507dfaf8b856c2608f9ac216021fc222#commit/7e4d4b32ab95
    title: v2 refactor that silently dropped the busy-poll, 0x24 slot, and codec-coefficient preamble
  - resource: git://c03c1a14507dfaf8b856c2608f9ac216021fc222#commit/cc051fbd7f40
    title: LG Gram Style 14 fix landing a userspace HDA-verb workaround verbatim
  - resource: https://github.com/thesofproject/linux/issues/4055
    title: Galaxy Book2 speaker thread with QEMU-captured verb scripts, per-side sequences, trigger verb 0x4b0, and power-state persistence observations
  - resource: ./linux-samsung-amp-quirks0.glm53m.md
    title: Round-1 survey this wave extends
  - resource: ./donor-evidence.md
    title: Donor E2/E3 evidence compared against the new decode
---

# Linux Samsung-amp survey — round 2

Read-only follow-up to the [round-1 survey](./linux-samsung-amp-quirks0.glm53m.md)
against `/usr/local/src/linux` (7.3 worktree, HEAD
`c03c1a14507dfaf8b856c2608f9ac216021fc222`; tags `v6.11`/`v7.1`; full git
history via pickaxe). Context update honored: all replay shapes (flat
`0x8010`, `0xb010`+lock RMW, Huawei-framed, compiled hwdep helper, clean
boot, PCM running, live acoustic monitor) were acoustically silent while
coefficient readback works. This round looks for what else differs.

## The decode that reframes the transport — verbs, not coefficients

The single most consequential new fact is in
`snd_hdac_make_cmd` (`sound/hda/core/device.c:225-243`):

```c
	if ((addr & ~0xf) || (nid & ~0x7f) ||
	    (verb & ~0xfff) || (parm & ~0xffff)) { ... reject ... }
	val = addr << 28;
	val |= (u32)nid << 20;
	val |= verb << 8;
	val |= parm;          /* NOT masked to 8 bits */
```

`parm` is accepted up to **16 bits** and OR'd over the command word,
overlapping the verb field's low byte. So:

- `snd_hda_codec_write(codec, 0x20, 0, AC_VERB_SET_PROC_COEF /*0x400*/, 0xb011)`
  produces the 32-bit command for **verb `0x4b0`, payload `0x11`**.
- Every in-tree "coefficient value" whose high byte is nonzero is really a
  vendor verb: `0xb011`→`0x4b0/0x11`, `0xb010`→`0x4b0/0x10`,
  `0xb017`→`0x4b0/0x17`, `0xb000`→`0x4b0/0x00`, `0xf000`→`0x4f0/0x00`,
  `0x8010`→`0x480/0x10`, `0x2fcf`→`0x42f/0xcf` (the ALC256 Samsung
  headphone fix, alc269.c:6083-6088), `0x5757`→`0x457/0x57`.
- The amp "transport" therefore lives in the **verb low byte**, and the
  trigger slot 0x26 is a command register, not data.

This is independently confirmed by field evidence, not just inference:
the QEMU-captured Windows-driver verb scripts in the Galaxy Book2 thread
(thesofproject/linux#4055, drlucas/joshuagrisham) end every amp transaction
with the literal command `hda-verb /dev/snd/hwC0D0 0x20 0x4b0 0x11`, and
the repeating per-register pattern shown there is:

```text
0x500 0x23        # SET_COEF_INDEX 0x23
0x423 0xa6        # verb 0x423, payload 0xa6   (== "coef 0x23 := 0x23a6")
0x400 0x0
0x400 0x64        # value
0x4b0 0x11        # TRIGGER
```

with the left/right speaker sequences differing only in the
`0x423 0xa6` vs `0x423 0x91` selector rows (issue comments; joshuagrisham
pinpointed "speaker turns on" moments at the `0x4b0 0x11` lines of his
~3,900-line capture). The in-tree v2 encoding `{ 0x23a6-style values } +
0xb011` is the same command stream expressed through the parm-overlap
convention.

### Why this matters for our silent replay (hwdep packing)

The hwdep ioctl (`sound/hda/common/hwdep.c:21-33`) unpacks the userspace
32-bit word as `nid = word>>24`, `verb = (word>>8)&0xffff`,
`payload = word&0xff`:

- A helper that packs `word = nid<<24 | verb<<8 | parm` with a **16-bit
  parm** gets the overlap for free: verb `0x400` + parm `0x8010` unpacks
  to verb `0x480`, payload `0x10` — identical to the kernel path. Correct.
- A helper that **masks the payload to 8 bits** (or passes verb `0x400`
  with payload `0x10` directly) sends a plain `SET_PROC_COEF 0x10`
  instead of the `0x480/0x10` bridge command. The amp never sees a
  transaction, while coefficient-RAM readback of the *data* slots (target
  `0x31`, reg `0x38`, val `0x80` — all ≤ 8 bits) still verifies fine.
  **Both observed symptoms at once.**

Concrete check for the existing helper logs: after a "trigger", read
coefficient 0x26 back (`0x500 0x26` + `0xc00`): a real bridge command
should leave status bits (the 6.11 v2 poll watched bit `0x10`), whereas a
mistakenly-plain PROC_COEF write leaves the literal written value sitting
in the slot. Also confirm the helper's ioctl word for one trigger decodes
to verb `0x480`/`0x4b0`, not `0x400`.

## (1) Exhaustive Samsung hunt beyond alc269.c — nothing new

- Worktree `sound/`: `0x144d` appears only in `alc269.c` (17 rows),
  `alc662.c:839` (R720), `analog.c:356-358` (AD1986A), and
  `ac97_patch.c:1832` — the round-1 inventory is complete.
- Smart-amp side-codec drivers (`sound/hda/codecs/side-codecs/`:
  `tas2781_hda*`, `cs35l41_hda*`, `cs35l56_hda.c`) contain **no Samsung
  SSIDs**; `sound/hda/codecs/cirrus/` (cs420x/cs421x/cs8409) none either.
- `git grep 0x144d v6.11 -- sound/` returns the same three files
  (patch_realtek.c 17, patch_analog.c 3, ac97_patch.c 1).
- No `DMI_MATCH` Samsung entries anywhere in `sound/`;
  `sound/soc/samsung/` is Exynos SoC platform code, unrelated to x86 HDA.
- `sound/hda/core/intel-dsp-config.c`: no Samsung/`0x144d`/`8086:9d71`
  special-casing (round 1, re-verified).

Verdict: there is no hidden Samsung handling elsewhere in the tree, at
any examined generation.

## (2) Git archaeology — who wrote what, and what they said

| Quirk | Intro commit | Date/author | Key statements |
| --- | --- | --- | --- |
| Huawei Matebook X | `a2ef03fe617a` | 2019-08-09, Tomas Espeleta (revived by tiwai) | "reverse engineered from the Windows driver"; the Windows stream is a "repeating pattern of verbs" where "the only values that are changing periodically are written on indexes 0x23 and 0x25"; **"skipped reading sequences (0x500 - 0xc00 sequences are ignored)"** — the Windows driver interleaves coefficient *reads* that the quirk omits and still works; shipped model-option-only due to "significant risk" |
| Samsung v1 | `a2d57ebec1e1` (stable `b2c973b52f14`) | 2022-08-27, Kacper Michajłow | "Magic initialization sequence was extracted from Windows driver and cleaned up manually"; replaced plain HEADPHONE_VERY_QUIET rows on c169/c176/c189/c18a/c812; bko#207423, LP#1851518; no ordering/delay/EAPD constraints recorded |
| Samsung v2 | `dcfed708742c` | 2024-07-24, Nick Weihs | data "captured using a modified version of QEMU"; **"Elliding any part of the data seems to cause sound to not work"** |
| v2 refactor | `7e4d4b32ab95` | 2024-09-09, Joshua Grisham | removed EQ values as "unnecessary… somewhat worse sound profile"; playback hook added to match Windows behavior; **the busy-poll, the 0x24 slot, and the codec-coefficient preamble were dropped without individual justification** — the message never mentions them |
| LG Gram Style 14 | `cc051fbd7f40` | 2026-01-23, Damien Dagorn | "normal routing and volume changes, but internal speakers stay silent unless a userland HDA-verb workaround is applied" — the donor symptom class; quirk lands the userspace workaround verbatim (5-verb transport, trigger `0x4b0/0x11`) |
| Later rows | `9fb16a5c5ff9`, `ea31be8a2c8c`, `3a6b7dc431aa`, `5740434e1e0f`, `740b3c6780ec` | 2024-2026 | row additions only; no new constraints |

Removed/reverted attempts (content pickaxe; note the first `--all` runs
aborted with exit 128 on a partial-clone promisor fetch of a Raspberry
Pi remote ref — no network — so the clean results below are bounded to
`master` where the whole traversal completed with exit 0):

- `-S'0x8010'` over `sound/pci/hda/` + `sound/hda/codecs/` on `master`:
  exactly three commits, all pin-default false positives — the codec
  split `aeeb85f26c3b` and two 2013 ASUS bass-speaker pin quirks
  (`61a75f138a35`, `a30c9aaa900a`, both adding `0x80106111` pin
  configs). **No functional `0x8010`-trigger code has ever existed in
  mainline** — the SM-W700 PR's `0x480/0x10` encoding is the sole field
  evidence for it, on a different board.
- `-S'0xc14f'` over the Realtek patch files (`patch_realtek.c`,
  `samsung_helper.c`, `sound/hda/codecs/realtek/`) on `master`: **zero
  commits, exit 0** — no Samsung `c14f` quirk attempt has ever existed
  in the entire mainline history of the only files where one could live.
  Message-grep over all history is likewise silent for `c14f`, `c135`,
  `SM-W7`, and `tabpro`, and the worktree plus `v6.11`/`v7.1` tags
  contain no `0xc14f` in `sound/`.
- No Samsung amp revert exists (the only Realtek-adjacent reverts are
  unrelated).

Field-workflow facts from the linked issue thread (external evidence,
quoted for constraint context): the Windows capture method was QEMU +
QemuHDADump; one reporter found "the audio configuration carries until
the computer is **fully shutdown**, reset isn't enough" and that
verb-replay-from-Linux got only the left speaker while
"initialize from windows and reset to linux" got both (majosamaso,
2022); the successful capture replay needed the full ~1,500-3,900 verb
stream, with per-side sequences nearly identical and ramps early in the
file (lgirdwood: many writes are volume ramps — take the last value per
verb).

## (3) Registers 0x0b-0x10 — do they exist on the amp part?

Yes. On the MAX98925/98926 family (the donor's register-map family per
round 1):

- `max98925.h:24-28` / `max98926.h:24-29`:
  `0x0B IRQ_ENABLE0`, `0x0C IRQ_ENABLE1`, `0x0D IRQ_ENABLE2`,
  `0x0E IRQ_CLEAR0`, `0x0F IRQ_CLEAR1`, `0x10 IRQ_CLEAR2`.
- The Linux MAX98926 driver itself initializes exactly this range at
  probe: `max98926.c:33-38` writes `{0x0B..0x10}` all `0x00`, and treats
  `IRQ_CLEAR0/1` as writable device registers (max98926.c:195-196).
- The Huawei table (alc269.c:1215-1217) writes `0x0c, 0x0d, 0x0e, 0x0f,
  0x10` = 00; the sibling SM-W700 table reportedly also writes
  `0x0e/0x0f/0x10` (parent's input; not in this tree).
- Donor's statically-recovered E2 table covers `0x0b, 0x0c, 0x0d` and
  then jumps to `0x1a` — a 12-register gap (`0x0e-0x19`).

**Verdict on the smoking-gun question:** the missing rows are real amp
registers and both other recovered tables for this family include them,
so the gap is genuine evidence of a misrecovered loop bound (or a dropped
sub-loop). But their semantics make them a poor *acoustic* gate:
`IRQ_ENABLE`/`IRQ_CLEAR` written `0x00` mask all sources and clear no
flags — nothing in the Maxim driver ties them to audio path enablement.
The missing `0x0e-0x10` rows are the fingerprint of an incomplete
recovery, not the silence itself; the more dangerous consequence of a bad
loop bound is what it implies about the *other* recovered rows (values
and ordering). The sibling-values diagnostic is exactly the right
discriminator: if the sibling table produces sound through the same
transport, the transport is fine and donor's table/values are wrong; if
it is also silent, the transport path (packing, trigger verb family, or
power prerequisites) is implicated.

## (4) AVS vs legacy HDA — verbs are identical; power sequencing differs

`sound/soc/codecs/hda.c` (the ASoC HDA codec used by AVS):

- `hda_codec_probe` (hda.c:174-231): finds the **hlink**
  (`snd_hdac_ext_bus_link_get`), syncs bus runtime PM, then calls the
  same `snd_hda_codec_device_new` + `snd_hdac_regmap_init` +
  **`driver->ops->probe`** — i.e. the realtek patch, fixups and all, run
  identically under AVS.
- `hda_codec_probe_complete` (hda.c:144-170): `pm_runtime_set_active`,
  `snd_hda_codec_set_power_save(codec, 2000)`.
- AVS does **not** override `exec_verb` (no hits in `sound/soc/intel/avs/`);
  both stacks execute verbs through `snd_hdac_bus_exec_verb`
  (sound/hda/core/bus.c). hwdep exists under both (created from the codec
  core, `sound/hda/common/codec.c`).

So verb execution is byte-identical across stacks; the differences are
controller-level: AVS firmware owns link/codec power domains
(`snd_hdac_ext_bus_link_get/put` around codec probe) and stream routing.
The sibling's AVS success cannot be explained by "AVS sends verbs
differently" — but it can be explained by AVS leaving codec/link/amp
power domains in a state the legacy path doesn't reproduce. Note the
issue-thread precedent above: Windows-initialized state also made the
difference between one speaker and both on Book2 Pro 360. With our PCM
verified running during replay, clock availability is covered; residual
power-domain differences remain untested from this tree alone.

## (5) Coefficient 0x36 on node 0x20 — never written for ALC298, any tag

`git grep 'coef_idx(codec, 0x36'` across `v4.19`, `v5.4`, `v6.1`,
`v6.11`, `v7.1` and the worktree: every hit is an ALC256/285/225-family
path (pcbeep remap `0x5757`, alc285 "Passthrough Control" bits 13/14,
`realtek.c:264` bit 13, alc269.c:502/576-602/3192). No ALC298 path
writes codec coefficient 0x36 in any generation, so the live `0x6000`
is not something Linux ever sets or requires for ALC298 — bits 14:13
set would read as "passthrough mode 3" only if ALC298 shared ALC285's
undocumented semantics there (speculative). No action follows from this
tree.

## (6) hwdep vs kernel writes — equivalence conditions and failure modes

- hwdep `HDA_IOCTL_VERB_WRITE` executes via `snd_hda_codec_read()`
  (hwdep.c:28) — **synchronous** CORB+RIRB round trip, no caching. Kernel
  `snd_hda_codec_write()` sends without waiting for a response
  (device.c:1077+, `codec_write` passes `res = NULL`). hwdep verbs are
  thus *more* synchronous than kernel fixup verbs; there is no
  write-cache that could suppress them.
- The regmap layer would only cache PROC_COEF if `codec->cache_coef` were
  set (regmap.c:44-45, 84-85, 210-211, 228-229); nothing in-tree sets it,
  so coefficient verbs are never cache-suppressed in either direction.
- **Failure-mode trap:** `codec_read` returns `(unsigned int)-1` on exec
  failure (device.c) and `verb_write_ioctl` copies that `res` to
  userspace with ioctl return 0 (hwdep.c:30-32). A RIRB-timeout verb
  looks like a successful ioctl with `res = 0xffffffff`. The compiled
  helper should assert `res != 0xffffffff` per verb (and per the packing
  note above, assert the decoded verb is `0x4b0`/`0x480`, not `0x400`).
- The LG Gram Style quirk (alc269.c:1993-2003) proves raw verbs like
  `0x420/0x423` through the same codec node work from kernel context
  with no extra framing — for that amp family.

## Ranked new findings

1. **Verb-overlap decode + hwdep packing risk** (`device.c:225-243`,
   hwdep.c:21-33): "coefficient `0x8010`/`0xb011`" values are really
   vendor verbs `0x480/0x11`, `0x4b0/0x11`. A userspace helper that packs
   payloads as 8-bit silently downgrades every trigger to a plain
   PROC_COEF write — matching our exact symptom pair (data-slot readback
   OK, no acoustics). Verify the helper's ioctl words decode to the
   intended verbs, and read coefficient 0x26 after a trigger to see
   status bits rather than the written literal. This is checkable from
   existing helper logs without new hardware writes.
2. **`0x8010` has never existed in mainline** (master-bounded pickaxe over
   `sound/pci/hda/` + `sound/hda/codecs/`, exit 0: only three pin-default
   false positives): the sibling's `0x480/0x10` is board-specific
   field evidence, not an in-tree-validated encoding. Donor's own driver
   evidence uses the `0x4b0` family with a `0x440` lock dance
   (`0x4000`-bit RMW in the same decode). If the packing check passes,
   the trigger-family difference (0x480 vs 0x4b0) moves to the top of the
   transport suspects — the Huawei-framed replay used `0x4b0/0x10`
   without the lock dance, and the lock dance variant used `0x4b0`
   without confirming the busy bit ever clears.
3. **Table misrecovery is corroborated but not acoustically explained**
   (max98926.h:24-29, max98926.c:33-38, alc269.c:1215-1217): missing
   `0x0e-0x10` (IRQ_CLEAR0-2) rows prove the E2 recovery dropped
   registers; semantics say they wouldn't gate sound by themselves. The
   sibling-values diagnostic remains the right discriminator; treat any
   donor-table value as suspect, not just the missing rows.
4. **Power-domain persistence precedent** (issue #4055, majosamaso
   2022): verb-replay-from-cold got only one speaker on a Book2 Pro 360;
   Windows-init-then-reboot got both; state survives reboot, not full
   shutdown. Combined with (4)'s finding that AVS and legacy verbs are
   byte-identical, the sibling's AVS success plausibly rode on
   controller/power state, not verb encoding — our clean-boot protocol is
   the strictest condition; a Windows-warm-boot trial is a legitimate
   later experiment, with the usual acoustic-observation gates.
5. **History's constraint statements**: QEMU-captured tables were
   all-or-nothing on v2 boards (`dcfed708742c`); the Huawei Windows
   trace contained interleaved reads that were dropped without harm
   (`a2ef03fe617a`); the 7.3 refactor's poll/preamble removal was
   untested justification-free surgery on a different amp family
   (`7e4d4b32ab95`); LG Gram Style 14 proved a userspace workaround can
   land verbatim as a quirk (`cc051fbd7f40`). None of these accounts
   mentions EAPD, GPIO, or explicit delays as requirements — the only
   non-verb prerequisite anyone recorded is the power-domain behavior
   in finding 4.

## Suggested next checks (no hardware writes)

1. Re-examine the helper's verb-packing code and existing logs: decode
   each trigger ioctl word into nid/verb/payload; read coefficient 0x26
   post-trigger from any captured state; assert `res != 0xffffffff`.
2. When the sibling-values diagnostic runs, instrument the same
   assertions so a silent result cleanly implicates transport rather
   than table.
3. If both donor- and sibling-table replays stay silent with verified
   packing, prioritize a Windows-warm-boot experiment (finding 4) over
   further table variants.
