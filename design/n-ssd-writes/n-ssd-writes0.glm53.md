# n SSD write-wear assessment: sudo-free baseline

Wave 0 by glm-5.3 max (zai), 2026-11-01, session
`ses_e66a9f5ecffe7Qgdb80bdER6BI`, from operator direction the same day:
quantify write wear on host `n` without sudo, structured so a later
`smartctl -x /dev/sda` paste can slot in. All numbers below were read live
over ssh (read-only); no SMART was available.

## Situation

- Root fs is btrfs on `/dev/sda3` (subvol `/root/default/voodoowarez/amd64`).
  `sda` reports model `SAMSUNG MZ7LN256` (kernel-inquiry truncation of
  MZ7LN256HCHP-000H1), 500,118,192 × 512 B = 238.5 GiB — PM871-class OEM
  SATA TLC, no public datasheet. No NVMe on this host.
- `below-git` writes 24 h zstd shards to `/var/log/below/store` on sda:
  20 shards on disk, each ~595 MB (e.g. `data_01792713600`, Oct 23 23:59 =
  596,297,131 B), `du` total 5.7 G. The operator read this as "a drive write
  per day, this is bad" and decided to disable the unit.
- State found at measurement time: `systemctl is-active below-git` →
  **active**, `is-enabled` → enabled. The disable had **not** run yet, so
  every number below still includes below's contribution.

## Measured write volume (all sudo-free, 2026-11-01)

`/sys/class/block/sda/stat`, 512 B sectors, field 7 = sectors written:

| Metric | Value |
|---|---|
| Sectors written since boot | 2,703,344,451 |
| = bytes / GiB / TB(dec) | 1.384 × 10¹² B / **1,289 GiB** / 1.38 TB |
| Uptime | 3,174,074 s = 36.74 d |
| **Average write rate** | **35.1 GiB/day (37.7 GB/day)** |
| Reads since boot (field 3) | 127,480,385 sec = 60.8 GiB (write:read ≈ 21:1) |
| Discards since boot (field 14) | 3,333,274,696 sec = 1,589 GiB (43.3 GiB/day) |
| Avg write I/O size | 34.5 KiB (39.2 M completed + 20.4 M merged) |

Live 100.0 s sample (below still active): Δ 34,848 sectors = 17.0 MiB →
178 KB/s ≈ **14.4 GiB/day instantaneous**; 66.9 MiB TRIMmed in the same
window (deletion churn was actively running). A 100 s window is noisy; treat
15–35 GiB/day as the operating band and the boot average as the planning
number.

## Attribution

Per-process `/proc/<pid>/io` is readable only for same-uid (rektide)
processes; below, journald, and the kernel run as root and are not visible.
Every rektide-owned writer, cumulative since process start:

| Process | pid | write_bytes |
|---|---|---|
| opencode | 3771677 | 39.9 MiB |
| wireplumber | 1450 | 0.2 MiB |

Sum ≈ 40 MiB ≈ **0.003%** of sda's since-boot writes (counters include any
tmpfs writes; immaterial at this scale). The remaining >99.99% is
root/system:

- `below-git`: ~0.55 GiB/day (measured shard size) = **1.6%** of total.
- Swap on sda2 (16 G, 982 MB resident): `pswpout` 347,400 pages = **1.33 GiB
  total since boot** (~0.04 GiB/day) — statically held, effectively no churn.
  Ruled out.
- Everything else — **~34 GiB/day unattributed**: journald's rate (2.8 G
  persistent journal on sda; size visible, rate not sudo-free), btrfs
  metadata/CoW churn from rotating stores, other root services.
- Cross-check: `pgpgout` = 1,582,794,270 pages × 4 KiB ≈ 5.9 TiB written to
  all block devices since boot; sda took ~21% — the rest is the spindles.

## Endurance math for this drive

No OEM datasheet exists for MZ7LN256HCHP. Honest class anchors: JEDEC
JESD219 client workload (40 GB/day × 5 yr ≈ 73 TBW) and the retail analog
850 EVO 250 GB (150 TBW). Working band: **75–150 TBW**, host writes.

- System as measured: 35.1 GiB/day → 12.8 TiB/yr (13.8 TB/yr) =
  **9.2–18.3% of the TBW band consumed per year**; time-to-TBW
  **5.5–11 years**. Since-boot alone: 1.38 TB = 0.9–1.8% of the band.
- below at 595 MB/day: 0.219 TB/yr = **0.15–0.29% per year**. Drive-write
  equivalents: the whole system writes the drive every **6.8 days**; below
  alone would need **~427 days** per drive-equivalent — the "a drive write
  per day" read over-called below's share by ~430×.
- TBW counts host writes, so the comparison is like-for-like; NAND-level
  wear adds WAF on top (see attr 249 below).

## What to collect from the later `smartctl -x /dev/sda`

The NVMe field names don't exist on SATA; this is the mapping:

| Want (NVMe name) | SATA source in `smartctl -x` |
|---|---|
| Lifetime host writes (Data Units Written) | **241 Total_LBAs_Written × 512 B** — ground truth; must exceed 1.38 TB and ≈ age × ~35 GiB/day if steady |
| Wear consumed (Percentage Used) | **177 Wear_Leveling_Count** (Samsung normalized, 100→0; carries min/max erase counts) |
| Spare (Available Spare) | 5 Reallocated_Sector_Ct, 170 Available_Bad_Blocks (SATA has no direct spare-% attr) |
| Age (to annualize 241) | **9 Power_On_Hours** |
| Write amplification | 249 NAND writes ÷ 241, if attribute present |
| Health extras | 187 Reported_Uncorrect, 199 UDMA_CRC_Error |

## Recommendations

1. **Disabling below is a wear rounding error** — 1.6% of observed writes,
   0.15–0.29% of endurance per year. Keeping it off is fine for tidiness,
   but it neither caused nor fixes the wear picture. If it ever returns,
   its store belongs on the 40 T of spindles, which also stops the daily
   btrfs shard-rotation churn (43 GiB/day of TRIM) on the OS disk.
2. **The item worth chasing is the ~34 GiB/day of unattributed root/system
   writes** (suspects: journald rate, btrfs CoW churn). Re-read stat field 7
   in a week or two; the post-below delta plus SMART 241 closes the loop.
3. journald at 2.8 G on sda is fine by size; only cap (`SystemMaxUse=1G`) or
   relocate if the measured rate turns out to be significant.
4. Swap on sda2 stays — 1.33 GiB out in 36.7 days.
5. No urgency: at ~35 GiB/day the drive is running at roughly its JEDEC
   client design point (40 GB/day), 5.5–11 years to TBW. Fill in 241/177/9
   when the paste lands to get lifetime-consumed %.

Related: below is slated as the notification sink in
[ops-warning](/design/ops-warning/warning0.glm53max.md); that adoption, not
wear, is the reason its home matters.
