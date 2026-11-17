---
type: Analysis
title: Linux Samsung-amp quirk survey — what the in-tree ALC298 transport assumes
description: Read-only source survey of the 7.3 kernel tree (plus v6.11/v7.1 tags) enumerating Samsung amp quirks, transport users, ALC298 generic init, Maxim register interpretation, 144d:c14f absence, and ranked hypotheses for the donor's silent replay.
resource: /doc/audio/linux-samsung-amp-quirks0.glm53m.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.3#max', at: 2026-11-17}
sources:
  - resource: opencode://ses_e150921e7ffewos6zsyUBlkPCa
    title: Commissioning and hosting session for this survey wave (sunstripe speaker bring-up); this document was produced by its glm-5.3 subagent, whose child-session ID was not exposed to the analysis context
  - resource: file:///usr/local/src/linux/sound/hda/codecs/realtek/alc269.c
    title: Samsung amp v1/v2, LG Gram Style, and Huawei Matebook X implementations, fixup tables, and lifecycle
  - resource: file:///usr/local/src/linux/sound/hda/codecs/realtek/realtek.c
    title: alc_init/alc_suspend/alc_resume lifecycle, EAPD setup, coefficient accessors, ALC298 headset coefficient lists
  - resource: file:///usr/local/src/linux/sound/hda/codecs/realtek/realtek.h
    title: alc_write_coef_idx macros binding coefficient access to node 0x20
  - resource: file:///usr/local/src/linux/sound/hda/codecs/generic.c
    title: pcm_playback_hook invocation points on PCM open/prepare/cleanup/close
  - resource: file:///usr/local/src/linux/include/sound/hda_verbs.h
    title: AC_VERB_SET_PROC_COEF 0x400 / AC_VERB_SET_COEF_INDEX 0x500 / AC_VERB_SET_DIGI_CONVERT_3 0x73e encodings
  - resource: file:///usr/local/src/linux/sound/soc/codecs/max98925.h
    title: MAX98925 register map and BLOCK_ENABLE/GLOBAL_ENABLE bit definitions
  - resource: file:///usr/local/src/linux/sound/soc/codecs/max98925.c
    title: MAX98925 power-on defaults and DAPM enable semantics
  - resource: git://c03c1a14507dfaf8b856c2608f9ac216021fc222?tag=v6.11#sound/pci/hda/samsung_helper.c
    title: 6.11-era Samsung v2 helper with per-transaction busy-poll and codec-side coefficient preamble (read via git show in /usr/local/src/linux)
  - resource: ./donor.md
    title: Donor investigation handoff, live Linux baseline, and prospective fixup shape
  - resource: ./donor-evidence.md
    title: Recovered c14f register table (E2) and transport reconstruction (E3) compared against in-tree code here
---

# Linux Samsung-amp quirk survey (donor ALC298, 144d:c14f)

Read-only survey of `/usr/local/src/linux` (Linux 7.3.0, Git HEAD
`c03c1a14507dfaf8b856c2608f9ac216021fc222`, split Realtek layout) plus the
same checkout's `v6.11` and `v7.1` git tags where noted. No hardware was
touched; nothing under `/usr/local/src` was modified. All `alc269.c:LINE`
references are the 7.3 worktree file; `git v6.11:...` marks tag reads.

Context: donor (SM-W727, ALC298 subsystem `144d:c14f`) has two external amps
at coefficient targets `0x31`/`0x34` reached via node 0x20 coefficient slots
`0x22` (target) / `0x23` (register) / `0x25` (data) / `0x26` (trigger); three
replay attempts on the live machine (trigger `0x8010` flat, `0xb010` with a
`0x4000` lock-bit RMW dance, enable-only) were acoustically silent although
coefficient writes verifiably landed. See [donor evidence](./donor-evidence.md).

## (a) Complete Samsung quirk inventory

### v1 — `alc298_fixup_samsung_amp` (alc269.c:1843)

Transport helper (alc269.c:1830-1836):

```c
static inline void alc298_samsung_write_coef_pack(struct hda_codec *codec,
						  const unsigned short coefs[2])
{
	alc_write_coef_idx(codec, 0x23, coefs[0]);
	alc_write_coef_idx(codec, 0x25, coefs[1]);
	alc_write_coef_idx(codec, 0x26, 0xb011);
}
```

Fixup body (alc269.c:1843-1870), verbatim tables:

```c
	static const unsigned short init_seq[][2] = {
		{ 0x19, 0x00 }, { 0x20, 0xc0 }, { 0x22, 0x44 }, { 0x23, 0x08 },
		{ 0x24, 0x85 }, { 0x25, 0x41 }, { 0x35, 0x40 }, { 0x36, 0x01 },
		{ 0x38, 0x81 }, { 0x3a, 0x03 }, { 0x3b, 0x81 }, { 0x40, 0x3e },
		{ 0x41, 0x07 }, { 0x400, 0x1 }
	};
	static const struct alc298_samsung_amp_desc amps[] = {
		{ 0x3a, { { 0x18, 0x1 }, { 0x26, 0x0 } } },
		{ 0x39, { { 0x18, 0x2 }, { 0x26, 0x1 } } }
	};

	if (action != HDA_FIXUP_ACT_INIT)
		return;

	for (i = 0; i < ARRAY_SIZE(amps); i++) {
		alc_write_coef_idx(codec, 0x22, amps[i].nid);
		...per-amp preamble, then shared init_seq...
	}
```

- Targets: `0x3a`, `0x39` — selected once per amp via coefficient `0x22`
  (alc269.c:1862), then each register row = coef `0x23` := reg, coef `0x25`
  := value, coef `0x26` := `0xb011`.
- Register space: 16-bit numbers `0x0019..0x0041` plus one page-4 register
  `0x400`; enable `0x38 := 0x81` occurs mid-table, more registers follow it.
- **Lifecycle: `HDA_FIXUP_ACT_INIT` only** (alc269.c:1858) — re-runs from
  `alc_init()` on every resume (`realtek.c:782`), no playback hook, no
  suspend/shutdown counterpart, no polling, no delays, no GPIO, no EAPD of
  its own.

### v2 — `alc298_samsung_v2_*` (alc269.c:1872-1984, 2143-2155)

Amp descriptor table `alc298_samsung_v2_amp_desc_tbl[]` (alc269.c:1878-1910):
four amps at nids `0x38`, `0x39`, `0x3c`, `0x3d`, each 15-18 rows of 16-bit
registers in pages `0x20`/`0x23` (e.g. `{ 0x23e1, 0x0000 }`,
`{ 0x2012, 0x006f }`, ... `{ 0x23ba, 0x0094 }`). Same transport helper and
trigger `0xb011` as v1.

- `alc298_samsung_v2_enable_amps` (1912-1927): per amp, coef `0x22` := nid,
  then `{ 0x203a, 0x0081 }, { 0x23ff, 0x0001 }`.
- `alc298_samsung_v2_disable_amps` (1929-1944): `{ 0x23ff, 0x0000 },
  { 0x203a, 0x0080 }` — note `0x80` = enable-bit clear, not zero.
- `alc298_samsung_v2_playback_hook` (1946-1956): enable on
  `HDA_GEN_PCM_ACT_OPEN`, disable on `HDA_GEN_PCM_ACT_CLOSE`.
- `alc298_samsung_v2_init_amps` (1958-1984): sets `spec->num_speaker_amps`;
  **disables all amps first** ("prevent any physical damage", 1967-1968);
  per amp writes coef `0x22` := nid, the init table, then
  `alc_write_coef_idx(codec, 0x89, 0x0)` (1977); registers
  `spec->gen.pcm_playback_hook` (1983).
- Wrappers `alc298_fixup_samsung_amp_v2_2_amps` / `_4_amps` (2143-2155):
  **`HDA_FIXUP_ACT_PROBE` only** — the full init table never re-runs after
  suspend/resume; only the enable/disable pair rides the playback hook.

### v2's ancestor: `git v6.11:sound/pci/hda/samsung_helper.c`

The pre-refactor v2 (introduced by commit `dcfed708742c`, 2024-07-24, Nick
Weihs) had **richer transaction framing** that the 7.3 refactor
(`7e4d4b32ab95`, 2024-09-09, Joshua Grisham, "Refactor and simplify Samsung
Galaxy Book init") removed as unnecessary for these boards:

```c
static inline void alc298_samsung_write_coef_pack2(...)
{
	int i;

	for (i = 0; i < 100; i++) {
		if ((alc_read_coef_idx(codec, 0x26) & 0x0010) == 0)
			break;

		usleep_range(500, 1000);
	}

	alc_write_coef_idx(codec, 0x23, seq->coeff_0x23);
	alc_write_coef_idx(codec, 0x24, seq->coeff_0x24);
	alc_write_coef_idx(codec, 0x25, seq->coeff_0x25);
	alc_write_coef_idx(codec, 0x26, seq->coeff_0x26);
}
```

- **Busy-poll coefficient `0x26` bit `0x10` before every transaction**
  (up to 100 × 500-1000 µs) — bit 4 of the trigger slot is a busy/ack bit
  that the trigger sets and hardware clears.
- Writes **four** coefficient slots (`0x23` register, `0x24` data-high,
  `0x25` data-low, `0x26` trigger).
- Two trigger values: `0xb011` for ordinary rows and `0xb017` for rows where
  `0x24` ≠ 0 (24-bit data, e.g. the EQ block `0x2100..0x22dc`).
- **Codec-side preamble** (plain coefficient RAM, before any amp write):
  `fixups1[] = { 0x99=0x8000, 0x82=0x4408, 0x32=0x3f00, 0x0e=0x6f80,
  0x10=0x0e21, 0x55=0x8000, 0x08=0x2fcf, 0x08=0x2fcf, 0x2d=0xc020,
  0x19=0x0017, 0x50=0x1000, 0x0e=0x6f80, 0x08=0x2fcf, 0x80=0x0011,
  0x2b=0x0c10, 0x2d=0xc020, 0x03=0x0042, 0x0f=0x0062, 0x08=0x2fcf }`;
  **postamble** `fixups2[] = { 0x4f=0xb029, 0x05=0x2be0, 0x30=0x2421 }`.
- Each amp table began with a disable preamble
  (`0x2000:=1, 0x23ff:=0, 0x203a:=0x80`).
- Lifecycle was `HDA_FIXUP_ACT_INIT` (the 7.3 refactor moved it to PROBE +
  playback hook).

### LG Gram Style 14 — third in-tree transport variant (alc269.c:1986-2162)

`alc298_lg_gram_style_coef_write` (1993-2003), "derived from the HDA-verb
workaround for this model":

```c
	snd_hda_codec_write(codec, 0x20, 0, AC_VERB_SET_COEF_INDEX, 0x23);
	snd_hda_codec_write(codec, 0x20, 0, verb, idx);   /* verb = 0x420 or 0x423 */
	snd_hda_codec_write(codec, 0x20, 0, AC_VERB_SET_PROC_COEF, 0x00);
	snd_hda_codec_write(codec, 0x20, 0, AC_VERB_SET_PROC_COEF, val);
	snd_hda_codec_write(codec, 0x20, 0, AC_VERB_SET_PROC_COEF, 0xb011);
```

With `AC_VERB_SET_PROC_COEF = 0x400` (hda_verbs.h:91), the per-row verbs
`0x420`/`0x423` (2021-2029, 2031-2063) carry the register page in the verb
low byte: `{ 0x420, 0x3a, 0x81 }` ≡ v2's `{ 0x203a, 0x0081 }` and
`{ 0x423, 0xff, 0x01 }` ≡ `{ 0x23ff, 0x0001 }`. Same amp family as v2 (same
init rows), same trigger `0xb011`, init at PROBE (2157-2162), coef `0x89 :=
0` after each amp (2137), playback hook (2108-2117, 2140).

### Fixup registration and subsystem rows (7.3)

- Enum: `ALC298_FIXUP_SAMSUNG_AMP` / `_V2_2_AMPS` / `_V2_4_AMPS`
  (alc269.c:4243-4245).
- `alc269_fixups[]`: v1 (6058-6063) chains to
  `ALC298_FIXUP_SAMSUNG_HEADPHONE_VERY_QUIET`; v2 variants (6064-6071); LG
  Gram Style (6072-6075).
- `ALC298_FIXUP_SAMSUNG_HEADPHONE_VERY_QUIET` (6076-6082): one verb — pin
  `0x1a` `AC_VERB_SET_PIN_WIDGET_CONTROL 0xc5`. The ALC256 sibling
  (6083-6090) instead writes coefficient `0x08 := 0x2fcf`.
- `alc269_fixup_tbl[]` rows (all `SND_PCI_QUIRK`, i.e. PCI-subsystem match):
  - v1: `0xc169` (8007), `0xc176` (8008), `0xc188` (8009), `0xc189` (8010),
    `0xc18a` (8011), `0xc1a3` (8013), `0xc1a4` (8014), `0xc1a6` (8015),
    `0xc812` (8017), `0xc830` (8019), `0xca03` (8022), `0xc868` (8024).
  - v2 2-amps: `0xc1ac` (8012), `0xc870` (8025), `0xc872` (8026); also LG
    `1854:0488/0489/048a` (8354-8356, 4-amps) and `1854:0554` (8358, 2-amps).
  - v2 4-amps: `0xc886` (8027), `0xc1ca` (8029), `0xc1cb` (8030),
    `0xc1cc` (8031).
  - Non-amp Samsung: `0xc109` INV_DMIC (8006), `0xc740` ATIV_BOOK_8 (8016),
    `0xc824` HEADPHONE_VERY_QUIET via `HDA_CODEC_QUIRK` (8018 — the only
    codec-subsystem match in this set), `0xc832` (8021), `0xca06` (8023),
    `0xc902` (8028).
- Fixup-model names (module-param reachable, alc269.c:8616-8621):
  `huawei-mbx-stereo`, `alc298-samsung-amp`,
  `alc298-samsung-amp-v2-2-amps`, `alc298-samsung-amp-v2-4-amps`,
  `alc256-samsung-headphone`.
- Elsewhere: `alc662.c:839` (`0xc051` Samsung R720),
  `analog.c:356-358` (AD1986A Samsung mask `0xc000` range),
  `ac97_patch.c:1832` (`0x144dc01a`). None touch an amplifier transport.
- **No `0xc135` row exists either** — the sibling SM-W700 board from
  infernix/samsung_tabpro_s#10 has no in-tree quirk; that PR's userspace
  replay was never mainlined.

### Lifecycle summary

| Quirk | Init action | Re-run on resume | Playback hook | Suspend/shutdown |
| --- | --- | --- | --- | --- |
| v1 Samsung | INIT | yes (`alc_init` → `HDA_FIXUP_ACT_INIT`, realtek.c:782) | none | none (generic EAPD-off only) |
| v2 Samsung (7.3) | PROBE | **no** (enable/disable only via hook) | OPEN enable / CLOSE disable | none |
| v2 Samsung (6.11) | INIT | yes | none | none |
| LG Gram Style | PROBE | no | OPEN/CLOSE | none |
| Huawei MBX | INIT | yes | none | none |

`pcm_playback_hook` fires from `generic.c` `playback_pcm_open` (5300, call at
5315), `playback_pcm_prepare` (5320, 5332), `playback_pcm_cleanup` (5337,
5346), `playback_pcm_close` (5351, 5359).

## (b) Transport-user inventory

The coefficient-slot cluster `0x22/0x23/0x25/0x26` on node 0x20 is used
**only** in `sound/hda/codecs/realtek/alc269.c`:

| User | Target(s) | Register space | Trigger(s) | Extra framing |
| --- | --- | --- | --- | --- |
| Samsung v1 (1830-1870) | 0x3a, 0x39 | 16-bit `0x0019..0x0400` | `0xb011` | none |
| Samsung v2 (1872-1984) | 0x38, 0x39, 0x3c, 0x3d | 16-bit pages 0x20/0x23 | `0xb011` | disable-first, coef 0x89 := 0 |
| Samsung v2, git v6.11 | same | same | `0xb011`, `0xb017` | **busy-poll coef 0x26 bit 0x10**, coef 0x24 data-high, codec-side pre/postamble coefficients |
| LG Gram Style (1993-2162) | 0x38, 0x39, 0x3c, 0x3d | pages via verbs 0x420/0x423 | `0xb011` | PROC_COEF 0x00 write per row |
| Huawei Matebook X (1180-1244) | **0x31** | 8-bit `0x000c..0x003a` | `0xb010` (plus `0xb000`/`0xf000` moves) | node 0x06 `SET_DIGI_CONVERT_3` 0x00/0x80 toggles, `GET_PIN_SENSE` read on pin 0x21, skip-`0x25` special case for register `0x1e` |

The Huawei fixup (bko#197801, "Magic sequence to make Huawei Matebook X
right speaker working") deserves emphasis — it is the **only in-tree user of
target `0x31`** (donor's first target) and the only one whose register table
is the donor's 8-bit Maxim-family style. Per-transaction sequence
(alc269.c:1188-1207):

```c
	snd_hda_codec_write(codec, 0x06, 0, AC_VERB_SET_DIGI_CONVERT_3, 0x0);
	alc_write_coef_idx(codec, 0x26, 0xb000);

	if (first)
		snd_hda_codec_write(codec, 0x21, 0, AC_VERB_GET_PIN_SENSE, 0x0);

	snd_hda_codec_write(codec, 0x6, 0, AC_VERB_SET_DIGI_CONVERT_3, 0x80);
	alc_write_coef_idx(codec, 0x26, 0xf000);
	alc_write_coef_idx(codec, 0x23, initval->value_0x23);

	if (initval->value_0x23 != 0x1e)
		alc_write_coef_idx(codec, 0x25, initval->value_0x25);

	snd_hda_codec_write(codec, 0x20, 0, AC_VERB_SET_COEF_INDEX, 0x26);
	snd_hda_codec_write(codec, 0x20, 0, AC_VERB_SET_PROC_COEF, 0xb010);
```

Its table (1214-1226) ends `{ 0x36, 0x93 }, { 0x37, 0x0c }, { 0x3a, 0xf8 },
{ 0x38, 0x80 }` — the block-enable, then global-enable last. It has **no
subsystem-table row**: it is reachable only via model name
`huawei-mbx-stereo` (8616), chained to `ALC255_FIXUP_MIC_MUTE_LED`
(4837-4842).

No `0x8010` trigger exists anywhere in `sound/` (the only 0x8010 hits are
USB device IDs and unrelated codec defaults). `0xb010` appears only in the
Huawei fixup. `sound/soc` has no other user of the coefficient cluster (the
`es8389.c` hit is an unrelated regmap).

## (c) ALC298 generic-init coefficient writes

What the generic driver writes to node 0x20 coefficients for ALC298:
**almost nothing.**

- `alc269_probe` case `0x10ec0298` (alc269.c:9227-9229) sets only
  `spec->codec_variant = ALC269_TYPE_ALC298`. It keeps the defaults from
  9167-9168 (`alc_default_shutup`, `alc_default_init`) — no `alc269_fill_coef`
  (VB-only, 9101-9139), no `alc_fix_pll_init` (so `alc_fix_pll`,
  realtek.c:178-186, is a no-op: `pll_nid` unset for ALC298).
- `alc_default_init` (alc269.c:786-811) only touches the headphone pin; with
  donor's BIOS pin config (`hp_outs=0`, pins 0x14/0x1a/0x21 all `0x411111f0`)
  it returns immediately (`alc_get_hp_pin` → 0).
- `alc_init` (realtek.c:765-785): S4 → `alc_pre_init`; `init_hook`;
  `snd_hda_gen_init`; `alc_fix_pll` (no-op); `alc_auto_init_amp` →
  `alc_auto_setup_eapd(codec, true)` (realtek.c:353-362) which sets EAPD on
  pins `0x0f/0x10/0x14/0x15/0x17` — **including donor's speaker pin 0x17**
  (baseline shows EAPD 0x2, consistent); then INIT fixups.
- ALC298-typed coefficient writes exist only on headset-mic paths:
  `coef0298 = { UPDATE_COEF(0x19, 0x1300, 0x0300) }` plus the shared
  `coef0288` list `{0x4f fcc0→c400, 0x50 |=0x2000, 0x56 |=0x0006, 0x66
  0x0008→0, 0x67 0x2000→0}` (realtek.c:1241-1252, applied at 1319-1322;
  similar at 1444, 1592, 1689, 1807). None run without a headset mic.
- **No code writes codec coefficient `0x36` on ALC298.** Coefficient 0x36 is
  only meaningful in ALC256/285/225-family init (`alc269.c:502` PC-beep
  remap `0x5757`; `alc285_hp_init` realtek.c:565 comments "Passthrough
  Control" with bits 13/14; `alc269.c:3192`). The live machine's
  coefficient-0x36 read of `0x6000` therefore reflects power-on default or
  BIOS/Windows-set state that no in-tree ALC298 path establishes or needs —
  the tree offers no evidence that a codec-coefficient 0x36 write is a
  prerequisite for the amp transport.

Lifecycle around suspend: `alc_suspend` (realtek.c:808-816) → `alc_shutup`
(+ optional `power_hook`); `alc_resume` (818-829) → `msleep(150)` depop,
`snd_hda_codec_init` → full `alc_init` re-run.

## (d) Smart-amp register interpretation (MAX98925 family)

`sound/soc/codecs/max98925.h` names the donor's register offsets (verbatim,
lines 45-69 and 13-36):

| Reg | Name | Donor 0x31 | Donor 0x34 | Huawei | v1 Samsung |
| --- | --- | --- | --- | --- | --- |
| 0x1b | DAI_CLK_MODE2 | 0x82 | 0x82 | 0x82 | — |
| 0x20 | FORMAT | 0xe2 | 0xe2 | 0xc2 | 0xc0 |
| 0x21 | TDM_SLOT_SELECT | 0xc0 | 0xc0 | 0xc8 | — |
| 0x22 | DOUT_CFG_VMON | 0x20 | 0x20 | 0x26 | 0x44 |
| 0x23 | DOUT_CFG_IMON | 0x22 | 0x22 | 0x24 | 0x08 |
| 0x24 | DOUT_CFG_VBAT | 0x00 | **0x04** | 0x00 | 0x85 |
| 0x26 | DOUT_CFG_FLAG | 0x00 | 0x00 | 0x00 | 0x41 |
| 0x27-0x29 | DOUT_HIZ_CFG1-3 | 0xff | 0xff | 0xff | — |
| 0x2a | DOUT_HIZ_CFG4 | **0xfc** | **0xcf** | 0x8f | — |
| 0x2b | DOUT_DRV_STRENGTH | 0x02 | 0x02 | 0x02 | — |
| 0x2c | FILTERS | 0x48 | 0x48 | 0x48 | — |
| 0x2d | GAIN | **0x14** | **0x34** | 0x34 | — |
| 0x2e | GAIN_RAMPING | 0x02 | 0x02 | 0x02 | — |
| 0x35 | BOOST_CONVERTER | 0x01 | 0x01 | 0x01 | 0x40 |
| 0x36 | BLOCK_ENABLE | 0x93 | 0x93 | 0x93 | 0x01 |
| 0x37 | CONFIGURATION | 0x00 | 0x00 | 0x0c | — |
| 0x38 | GLOBAL_ENABLE | 0x80 en / 0 off | same | 0x80 (last) | 0x81 |
| 0x3a | Boost Limiter (max98925.c:82) | 0xf0 | 0xf0 | 0xf8 | 0x03 |

Bit-level decode (max98925.h:768-791, 806; max98925.c:97-133):

- `BLOCK_ENABLE 0x36 = 0x93` = bit7 `BST_EN` + bit4 `SPK_EN` + bit1
  `ADC_IMON_EN` + bit0 `ADC_VMON_EN` — boost converter, speaker path, and
  both current/voltage monitors on. Identical value in donor and Huawei.
- `GLOBAL_ENABLE 0x38` bit7 = `EN` (M98925_EN_SHIFT); `0x80` enables, `0x00`
  disables (max98925.c:519 writes 0 on remove). Donor's disable writes 0.
- `GAIN 0x2d` carries the DAI input mux in bit 5 (max98925.c:85-86): donor's
  per-target `0x14` vs `0x34` differ exactly in that bit — the two amps are
  routed different DAI channels (e.g. Left vs Right), as expected for a
  stereo pair. Donor's per-target `0x24` (VBAT reporting slot) and `0x2a`
  (HiZ cfg4) differences are likewise telemetry/slot config, not enables.
- Linux's MAX98925 power-on defaults (max98925.c:50-83) independently match
  the donor/Huawei values for `0x2b=0x02`, `0x2e=0x02`, `0x35=0x01`,
  `0x27-0x29=0xff` — strong confirmation the donor's amp speaks the
  MAX98925/MAX98926 register map (98926 shares the layout; exact part stays
  unverified). MAX98390 is a different paged register model and does not fit
  these offsets.
- The v1 Samsung and v2 register tables use different register families
  (16-bit numbers, page-4 register `0x400`, v2's `0x20xx` pages) — v1's
  `0x36 := 0x01`/`0x38 := 0x81` look like a different part generation; v2's
  `0x203a`/`0x23ff` are clearly another amp family. Donor belongs with the
  Huawei/8-bit Maxim group.

## (e) 144d:c14f absence confirmation

- 7.3 worktree: `rg 'c14f'` over `/usr/local/src/linux` returns only
  unrelated hits (crypto constants, VESA mode, Logitech HID ID, habanalabs,
  PCMCIA, media coefficients). **No quirk matches `0x144d:0xc14f`** in any
  codec driver, and no DMI match for `SM-W727`/`Galaxy Book 12` exists
  anywhere in `sound/` or `drivers/`.
- `git grep` at tags `v6.11` and `v7.1` (donor machine's generation and the
  sibling-PR era): zero `c14f` in `sound/`.
- `sound/hda/core/intel-dsp-config.c` and `sound/hda/controllers/intel.c`
  contain no Samsung/`0x144d` special-casing; `8086:9d71` needs none (plain
  SKL HDA path).
- Kernel trees under `/usr/local/src`: only the 7.3 checkout exists as a
  worktree (built, with `.ko` artifacts present). `linux-build-preserved/`
  holds 7.1.0 build outputs (patches/configs/image, no `sound/` source);
  `linux-config-debplus/` is config/packaging. The 6.11-era view is
  available only through the checkout's git tags, as used above. **No 6.11
  working tree is present.**
- The 6.11-era `sound/pci/hda/patch_realtek.c` (pre-split) carries the same
  v1, v2 (as `ALC298_FIXUP_SAMSUNG_AMP2` via `#include "samsung_helper.c"`,
  rows `0xc1ca`/`0xc1cc` at tag-lines 10560-10561), and Huawei code; model
  names `alc298-samsung-amp`/`alc298-samsung-amp2` (11001-11002). The LG
  Gram Style fixup does not exist at v6.11.

## (f) Ranked hypotheses for the silent replay

### 1. Missing per-transaction trigger framing (highest probability)

Our replays fired `0x8010` flat, or `0xb010` wrapped in the donor-derived
`0x4000` lock-bit RMW dance. Every in-tree implementation that is *known to
work* on this codec does more:

- The 6.11 v2 helper **polls coefficient `0x26` bit `0x10` until clear
  before every single register write** (`git v6.11:samsung_helper.c`,
  `alc298_samsung_write_coef_pack2`). Bit 4 of the trigger slot is a
  busy/ack bit; writing a trigger with `0x10` set starts the transaction and
  hardware clears it. Firing consecutive transactions without waiting can
  drop them even though each individual coefficient write lands in RAM —
  exactly our observed "readback works, speakers silent" symptom.
- In-tree working trigger values for full register writes all set bit 0:
  `0xb011` (v1/v2/LG) and `0xb017` (extended data). The Huawei sequence uses
  `0xb010` only after arming `0xb000` → `0xf000` state changes. `0x8010`
  (our flat attempt, the donor's `FUN_0042fed0`, and the SM-W700 PR) sets
  only bits 15/4; nothing in-tree validates that encoding for a *full
  register table*, and the donor's own E3 note warns the direct-enable
  routine is not proven interchangeable.
- Concrete next experiment: replay the donor E2 table with the in-tree
  framing — per row: poll coef `0x26 & 0x0010` until clear (bounded), write
  coef `0x23` := reg, coef `0x25` := val, coef `0x26` := `0xb011`; wrap the
  whole pass in the Huawei-style `0xb000`/`0xf000` pre-moves. Evidence:
  `git v6.11:samsung_helper.c:17-33`; alc269.c:1188-1207; alc269.c:1835.

### 2. Codec-side setup around the amp bus (node 0x06 digital-converter toggles, coefficient preamble)

The Huawei fixup — the only validated 8-bit-register implementation, and the
only in-tree target-`0x31` user — toggles
`AC_VERB_SET_DIGI_CONVERT_3 (0x73e)` on node `0x06` (`0x00` before, `0x80`
mid-sequence) around **every** transaction and issues a `GET_PIN_SENSE` read
on pin `0x21` at sequence start (alc269.c:1192-1199, 1233-1234). No other
code in the tree writes DIGI_CONVERT_3. This plausibly gates the codec's
internal serial link/clock toward the amp (the MAX98925 side needs its DAI
clocked — regs 0x1a-0x1f). The 6.11 v2 similarly wrote a codec-coefficient
preamble (`0x99/0x82/0x32/0x0e/0x10/0x55/0x08/...`) before touching any amp
register. Our replays did none of this. Evidence: alc269.c:1188-1244;
`git v6.11:samsung_helper.c` fixups1/fixups2.

### 3. Enable ordering and completeness for the Maxim family

Donor's own driver writes the full table, then block-enable
`0x36 := 0x93` (FUN_00430080), then global-enable `0x38 := 0x80` (FUN_00430100);
the Huawei table likewise ends `{0x36, 0x93}` → `{0x38, 0x80}`; v2/LG
disable-first ("prevent any physical damage") then enable per playback.
Our "enable-only" attempt wrote `0x38 := 0x80` without `0x36 := 0x93`
(boost+speaker+monitors), so silence there is expected; the full-table
attempts used wrong/unproven trigger encodings (hypothesis 1). The
per-target values `0x24`/`0x2a`/`0x2d` matter only after the transport
itself works (they are telemetry slots and DAI-mux/gain, (d) above).
Evidence: donor-evidence.md E2; alc269.c:1214-1226; alc269.c:1967-1968.

### Lower-ranked / context

- **Driver stack difference:** the sibling SM-W700 success ran 7.1.5
  `snd_soc_avs`, ours is 6.11 `snd_hda_intel` (dsp_driver=0). The tree shows
  no Samsung-specific dspcfg behavior difference; both stacks expose the
  same codec verbs, but AVS vs legacy power-management sequencing around
  coefficient writes is untested territory. Not actionable from this tree.
- **Codec coefficient 0x36 = 0x6000:** no in-tree ALC298 path reads or
  writes it ((c) above); cannot be a known prerequisite, but also cannot be
  ruled out as a Windows-set state the amp path depends on. A read-only
  dump of node-0x20 coefficients under Windows-equivalent state would be the
  only way to tell — out of scope here.
- **EAPD/GPIO:** EAPD on pin 0x17 is already on (baseline, and
  `alc_auto_setup_eapd` covers it); no Samsung amp quirk uses GPIO. Not a
  candidate.

## Surprising findings

1. The Huawei Matebook X fixup is a near-relative of donor's driver
   protocol that the earlier docs did not surface: same transport slots,
   target `0x31`, 8-bit Maxim register family, `0x36=0x93`,
   `0x38=0x80`-last ordering — and it is **module-param-only**
   (`alc269.c:8616`), with no subsystem row, so it is easy to miss in
   table audits.
2. The 7.3 v2 refactor deliberately deleted the per-transaction busy-poll
   and the four-slot write as "unnecessary" for the v2-family boards —
   but that family is a different amp (paged `0x20xx` registers). The
   poll is surviving evidence that at least the earlier implementation's
   author considered bare back-to-back coefficient writes unreliable.
3. In-tree trigger encodings: `0xb011` (v1/v2/LG), `0xb017` (24-bit data),
   `0xb010` with `0xb000`/`0xf000` arming (Huawei). Nothing in-tree ever
   uses `0x8010` — our first replay encoding appears nowhere in five
   years of merged mainline users of this transport.
4. The 6.11-era v2 ran at INIT (re-run on resume); the 7.3 refactor moved
   initialization to PROBE, so on current kernels those boards never
   re-init their amps after suspend — relevant precedent for choosing
   donor's eventual lifecycle (donor.md's lifecycle questions).
5. Coefficient `0x89 := 0` is written after each amp's init in v2 and LG
   (alc269.c:1977, 2137) — an undocumented post-amp transaction also worth
   preserving in any replay.
