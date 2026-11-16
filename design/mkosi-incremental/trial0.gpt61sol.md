---
type: Research
title: BaseTrees preserves the frozen lineage, with avoidable finalization churn
description: Local mkosi 27.1 BaseTrees directory build from the frozen USB-lineage base; measured 27013563-byte incremental send versus a 672-byte same-delta snapshot control, without USB writes.
resource: /design/mkosi-incremental/trial0.gpt61sol.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: '2026-11-16'}
tags: [mkosi, btrfs, incremental, basetrees, trial, lineage]
sources:
  - resource: opencode://ses_e19a15c7fffexIil0ZzYwnM3q2
    title: Commissioned local BaseTrees build, frozen-result and manual-control sends, installed-source verification, stream analysis and safety checks
  - resource: /design/mkosi-incremental/draft0.gpt61sol.md
    title: Prior source-audited BaseTrees proposal and snapshot-versus-reflink distinction
  - resource: file:///usr/lib/python3/dist-packages/mkosi/__init__.py
    title: Installed 27.1 BaseTrees installation, build finalization and directory-output movement
  - resource: file:///usr/lib/python3/dist-packages/mkosi/tree.py
    title: Installed snapshot selection and cross-filesystem move fallback
  - resource: file:///usr/lib/python3/dist-packages/mkosi/sandbox.py
    title: Installed snapshot ioctl opens the source read-only
  - resource: https://github.com/systemd/mkosi/blob/v27.1/mkosi/__init__.py
    title: Exact upstream bytes corresponding to the cited installed build implementation
  - resource: https://github.com/systemd/mkosi/blob/v27.1/mkosi/tree.py
    title: Exact upstream bytes corresponding to the cited installed copy-tree implementation
  - resource: https://github.com/systemd/mkosi/blob/v27.1/mkosi/sandbox.py
    title: Exact upstream bytes corresponding to the cited installed snapshot ioctl
  - resource: /files/mkosi/machine-install.ts
    title: Existing snapshot installation and general nspawn provisioning machinery
  - resource: /files/mkosi/target-sync.sh
    title: Existing retained-parent transport and separate deployment activation
  - resource: /doc/btrfs/README.md
    title: Tree lineage, installation and replication boundaries
---

# BaseTrees trial: preserved lineage, not a smaller delta

## Result

**Yes, installed mkosi 27.1 can compose directly from our immutable frozen
lineage using a Btrfs snapshot. No, it did not preserve more lineage, produce a
smaller delta, or demonstrate simpler machinery than direct snapshot mutation.**

| Result, plain/default-protocol incremental send | Bytes | Interpretation |
| --- | ---: | --- |
| Mkosi BaseTrees result | **27,013,563** | **25.762 MiB**; ancestry preserved, but much larger than the requested marker |
| Exact manual control: same marker contents and mode | **672** | Snapshot → install 76-byte file → freeze |
| Preliminary control, different marker mode/name | 664 | Superseded by the exact control; not the parity baseline |

The trial is nowhere near a full roughly 20.55 GB logical tree transfer.
However, it **does not meet the stronger “KBs–low MBs” overhead expectation**:
mkosi regenerated 20.41 MB of byte-identical indexes and produced substantial
timestamp metadata. The snapshot UUID relationship and decoded send stream
settle the lineage question more precisely than that size heuristic alone.

This is a bounded extra-file composition experiment, **not** an APT upgrade,
kernel update, nspawn workload benchmark, receive test, or boot test. No normal
build/provision/delivery loop was changed or accepted as standard.

## Safety, installed version and retained artifacts

First command was `df -hT / /tmp/opencode /usr/local/src/mkosi-git`:

- `/` and the kit are host Btrfs on `/dev/nvme0n1p6`: **6.5 GiB available**, not
  the previously reported 89 GiB. `btrfs filesystem usage -b /` estimated
  **6,936,731,648 bytes** free; metadata DUP had about 4.38 GB logical slack.
- `/tmp/opencode` is on **tmpfs**, initially about 31 GiB available. It was used
  for configuration, logs and bounded stream files, **not** the build workspace.
- `lsblk` showed the S-Talent serial `P604230-SA12-120A07E` on `/dev/sda` and
  its auxiliary `/dev/sdb` device, with **no mounted partitions**. No command
  mounted, wrote, sent or received to either device. No kit `image.sh` invocation.
- All new Btrfs trees are under the distinct scratch root below. No existing
  replication subvolume was made writable, mutated or deleted, and no existing
  output name was selected. The original base remained `ro=true`, generation
  **1293378**, with the same UUID and unchanged dpkg-status SHA-256. Its snapshot
  listing/exclusive accounting naturally changed as new descendants shared data.
- Existing `var/output/mkosi-desktop-tree` before/after `btrfs subvolume show`
  receipts compared identically. No other existing output was a destination.
- Guards required more than **4 GiB** available before each build/control, and
  send files had a **1 GiB** shell file-size limit. No full copy, full send,
  package install/download, boot-image rebuild or USB operation was attempted.
- After the build, `df` showed about **6.1 GiB** free; after controls, analysis
  and receipt preservation, about **5.5 GiB**. This is shared-host free-space
  movement, not an exclusive allocation measurement for the trial.

`mkosi --version` returned **27.1**; executable `/usr/bin/mkosi`, Debian package
**27.1-1**, Python source `/usr/lib/python3/dist-packages/mkosi/`. Byte comparisons
of installed `__init__.py`, `tree.py` and `sandbox.py` against
`git -C /usr/local/src/mkosi-git/repo show v27.1:mkosi/<file>` all passed.
The kit's newer Git checkout was not executed.

Retained local paths:

```text
S=/usr/local/src/mkosi-git/var/scratch-basetrees/trial0-sol-20261116-e19a15c7
B=/usr/local/src/mkosi-git/var/replication/usb-20261112/base
R=/tmp/opencode/basetrees-trial0-sol-e19a15c7

$S/output/basetrees-trial0-result       # frozen mkosi result
$S/control-trial0-mode600              # frozen exact control
$S/control-trial0                      # frozen preliminary control, retained
$S/receipts/                          # persistent copy of config, scripts,
                                      # logs, streams, dumps and analysis
```

`$R` is the live tmpfs evidence directory; `$S/receipts` preserves its relevant
contents on Btrfs (about **36 MiB** by `du -sh`). Scratch trees were deliberately
left intact; retirement is a separate operator decision. No pushes.

## Actual build recipe

The isolated `$R/config/mkosi.conf` contained exactly these **30 lines**
(27 nonblank, including four section headers; 23 settings):

```ini
[Distribution]
Distribution=debian
Release=forky

[Output]
Format=directory
Output=basetrees-trial0-result
OutputDirectory=/usr/local/src/mkosi-git/var/scratch-basetrees/trial0-sol-20261116-e19a15c7/output
Overlay=no
SplitArtifacts=

[Content]
BaseTrees=/usr/local/src/mkosi-git/var/replication/usb-20261112/base
ExtraTrees=/tmp/opencode/basetrees-trial0-sol-e19a15c7/marker.txt:/etc/compfuzor-basetrees-trial0.txt
CleanPackageMetadata=no
Bootable=no
Bootloader=none
MakeInitrd=no
SELinuxRelabel=no

[Build]
UseSubvolumes=yes
WorkspaceDirectory=/usr/local/src/mkosi-git/var/scratch-basetrees/trial0-sol-20261116-e19a15c7/workspace
CacheDirectory=/usr/local/src/mkosi-git/var/scratch-basetrees/trial0-sol-20261116-e19a15c7/cache
PackageCacheDirectory=/usr/local/src/mkosi-git/var/scratch-basetrees/trial0-sol-20261116-e19a15c7/packages
Incremental=no
CacheOnly=always
WithNetwork=no
RepartOffline=yes
History=no
```

No includes, profiles, dependencies or toolkit scripts were loaded. Explicit
`UseSubvolumes=yes` matches the kit's rendered `etc/mkosi.profiles/btrfs/mkosi.conf`
semantics. The final JSON summary confirmed `UseSubvolumes=enabled`, one main
directory image, the intended paths, empty package/script/dependency lists,
empty split artifacts, and no tools tree or foreign-UID shifting.

The input marker was mode **0600**, **76 bytes**, containing this line plus LF:

```text
compfuzor BaseTrees lineage trial0: mkosi-native bounded delta, 2026-11-16.
```

Root invocation, without force:

```sh
mkosi --directory="$R/config" --debug-timing build
btrfs property set -ts "$S/output/basetrees-trial0-result" ro true
```

The extra file was installed **by mkosi's ExtraTrees stage**, not by editing the
result afterwards. Freezing was the only post-build result mutation. The
read-only original base was used directly: no writable staging source was
required. Mkosi opens the snapshot source read-only, as detailed below.

Build succeeded at **2026-11-16 22:01:10–22:01:35 UTC**, **25.274 s** elapsed;
base import took **0.1 s**. A preliminary timing wrapper failed before invoking
mkosi because `/usr/bin/time` is absent; the successful run used Bash's `time`.

## Measurements and ancestry

After freezing, these root commands wrote complete streams to tmpfs, then
counted the files; no send process depended on a live pipe consumer:

```sh
btrfs send -p "$B" -f "$R/trial.send" "$S/output/basetrees-trial0-result"
wc -c "$R/trial.send"
```

No compression flags or `-c` clone sources were supplied. This measures plain
default-protocol streams, not compressed on-disk usage. Trial send completed in
**3.500 s**. The exact control used:

```sh
btrfs subvolume snapshot "$B" "$S/control-trial0-mode600"
install -m 0600 "$R/marker.txt" "$S/control-trial0-mode600/etc/compfuzor-basetrees-trial0.txt"
btrfs property set -ts "$S/control-trial0-mode600" ro true
btrfs send -p "$B" -f "$R/control-exact.send" "$S/control-trial0-mode600"
wc -c "$R/control-exact.send"
```

The exact control send took **0.007 s**. Timings are single samples with different
cache conditions, not performance estimates. An initial mode-0644 control sent
664 bytes; the subsequent exact control matches mkosi's 0600 mode. Its longer
subvolume name also contributes to its 672-byte stream; names/times are not
normalized between streams.

| Subvolume | UUID | Parent UUID | Final state |
| --- | --- | --- | --- |
| Frozen original `base`, ID 393 | `9c118e2e-f37b-a545-80cf-16993479ce72` | `c23322c6-f599-884d-95fd-ae33976c5b5c` | readonly, original generation unchanged |
| Mkosi result, ID 400 | `53e9ac93-ab48-2f40-918f-1a167ffcd44c` | **`9c118e2e-f37b-a545-80cf-16993479ce72`** | readonly |
| Exact control, ID 402 | `d179b6d7-5f36-f645-b92d-8090307598c6` | **`9c118e2e-f37b-a545-80cf-16993479ce72`** | readonly |

The decoded trial stream begins with a **snapshot** command whose parent UUID
is the frozen base UUID. This, the output's direct parent UUID and the bounded
stream establish snapshot inheritance, not a full-copy or fresh-inode reflink
reconstruction. Qgroup reporting showed result **186.30 MiB exclusive**, control
**96 KiB exclusive**; neither is a wire-byte measurement. Logical apparent sizes
were **20,549,514,250 B** base and **20,549,514,384 B** result.

## Why a 76-byte change sent 27 MB

`btrfs receive --dump -f "$R/trial.send"` decoded successfully without receiving
or mounting anything. Parsing its 50,359 operations gave:

| Stream contribution | Bytes / count |
| --- | ---: |
| Rewritten `/usr/lib/udev/hwdb.bin` | **14,456,172 B** |
| Eleven rewritten `modules.*` indexes for `7.2.15+deb14-amd64` | **5,957,107 B** |
| Intended marker payload | **76 B** |
| Total `write` payload, 476 commands | **20,413,355 B** |
| Other stream encoding/metadata | **6,600,208 B** |
| `utimes` operations | **49,773** |

SHA-256 comparisons showed **all twelve regenerated index files were
byte-identical to the base**. They nevertheless occupied new inodes/extents and
were sent again. Of the `utimes` paths, **49,706** had changed atime but unchanged
mtime and ctime versus the base. This host uses `relatime`; walking the writable
clone changes metadata even when reading. Mkosi's recursive final size walk
(`__init__.py:2618–2652`, called at 4261) is one explicit whole-tree reader;
the trial did not trace and attribute each timestamp to an individual call.

The log also records sysusers, tmpfiles, presets and a newly enabled Vicinae
user-service link. Preset warnings about masked/missing units were nonfatal;
this is **not** proof those policy changes are desired. Dpkg status compared
byte-for-byte equal, and the decoded stream contains no boot/UKI data writes.

Source explains the observed extras:

- `build_image():4094–4102` unconditionally calls **cache-stage depmod and hwdb**
  when no OS cache is reused. `Incremental=no` intentionally takes that path.
- `run_depmod():3064–3110` skips up-to-date indexes only when `cache=False`:
  **`Bootable=no` does not suppress cache-stage depmod**.
- `run_hwdb():3219–3238` runs `systemd-hwdb ... update` unless overlay, extension
  or tools-image conditions apply; the ordinary BaseTrees image does not qualify.
- `build_image():4138–4143` still runs locale/sysusers/tmpfiles/presets/depmod/
  firstboot stages. Boot generation and these finalization policies are different
  controls. Empty configured locales avoided locale regeneration here.

These paths are in the [byte-matched v27.1 build implementation](https://github.com/systemd/mkosi/blob/v27.1/mkosi/__init__.py#L4062-L4165).

## What mkosi actually did to the base

1. [`install_base_trees():1234–1240`](https://github.com/systemd/mkosi/blob/v27.1/mkosi/__init__.py#L1234-L1240)
   calls `install_tree()` for the source. At **1186–1213**, default
   `preserve=True` and configured `UseSubvolumes` reach `copy_tree()`.
2. [`tree.copy_tree():175–204`](https://github.com/systemd/mkosi/blob/v27.1/mkosi/tree.py#L175-L204)
   selects the **subvolume snapshot** path for a subvolume source, absent/empty
   destination and Btrfs destination filesystem. At **193** it snapshots;
   `UseSubvolumes=yes` makes snapshot failure fatal. The `cp --reflink=auto`
   fallback at **153–173** was **not** used for this base.
3. [`sandbox.btrfs_subvol_snapshot():526–528`](https://github.com/systemd/mkosi/blob/v27.1/mkosi/sandbox.py#L526-L528)
   opens the base with **`O_RDONLY | O_DIRECTORY`**, then issues
   `BTRFS_IOC_SNAP_CREATE_V2` into the **destination's parent**. The original
   remains RO; the new snapshot is writable for composition.
4. The root is renamed into staging at `__init__.py:4205–4206`, then finalized
   through `move_tree()` at **3974–3993**. [`tree.py:239–266`](https://github.com/systemd/mkosi/blob/v27.1/mkosi/tree.py#L239-L266)
   tries `rename()` first, falling back to copying only across filesystems.
   Base, workspace and output were all on the same host Btrfs. The final
   result's direct base parent UUID corroborates the non-copy path.

**The base was read to create a writable child, not modified or made writable.**

## Machinery and standard-loop implications

For this exact file delta, excluding common path bindings, safety guards,
measurement and the shared input marker:

| Approach | Mutation + freeze machinery |
| --- | --- |
| Executed BaseTrees | **30 config lines + 2 commands**: build, freeze |
| Executed manual control | **3 commands**: snapshot, install, freeze |
| Minimal clone+nspawn equivalent | **3 commands**: snapshot, nspawn mutation, freeze; illustrative, **not executed** |

Both approaches then add the same two send/count commands. BaseTrees removes
one explicit snapshot command but requires a carefully isolated recipe and
adds policies unrelated to the intended delta. There is **no demonstrated
line-count win** for this small case. A postinst lane could centralize a real
mutation recipe, but would need a separate integration trial.

The existing [general provisioning runner](/files/mkosi/machine-install.ts)
(`provisionMachine`, lines 372–560) also resolves lanes, prepares corepack,
binds checkout/Node/resolver, runs installation and Zim import, and removes a
Node bind stub. This marker build replaces none of that behavior; comparing
its 30-line config to the whole runner would be misleading.

Before making BaseTrees standard:

1. **Keep immutable version-bound inputs and unique outputs**, same-filesystem
   workspace/output, explicit subvolumes and root ownership. Never point a
   forced destination at its own BaseTrees parent or route this through the
   kit's current `image.sh` graph.
2. **Decide finalization policy deliberately.** Depmod/hwdb rewrites, broad
   atime churn and preset changes are measured friction, not hypothetical.
   Investigate supported stage control or upstream changes rather than faking
   an extension/tools image or silently restoring generated state. A noatime
   scratch-mount experiment is prospective, not performed here.
3. **Preserve package metadata; keep `Incremental=no` for this version-bound
   composition until cache identity is handled.** The prior research found
   BaseTrees content absent from v27.1's cache manifest. `CacheOnly=always` was
   suitable only because this trial needed no packages; a real APT lane needs
   an explicit repository/freshness contract.
4. **Retain separate transport/activation.** [Target sync](/files/mkosi/target-sync.sh)
   still owns RO parent pairing and active slots; BaseTrees changes only the
   producer. Bootable/split artifacts were disabled solely for this non-kernel
   trial. This does not solve UKI/ESP/root coordination.
5. **Check host headroom again.** Initial free space was already low and ended
   lower. Retaining snapshots keeps old data live; no automatic pruning was
   introduced. Do not extrapolate this bounded run into an upgrade under the
   present free-space margin.

This extends [draft0's BaseTrees proposal](/design/mkosi-incremental/draft0.gpt61sol.md#2-basetrees-is-the-actual-build-on-an-existing-tree-pattern)
with executed evidence and strengthens its warning about finalization churn.
[Btrfs delivery](/doc/btrfs/README.md) remains the architectural home: a new
producer does not collapse build, replication, installation and activation.

## Verification limits and receipt inventory

- `bash -n` passed for `run-build.sh`, `freeze-and-measure.sh` and
  `exact-control.sh`; no persistent production script was changed.
- Successful mkosi build, marker `cmp`, unchanged dpkg-status `cmp`, read-only
  properties, UUID/parent relations, source generation, existing-output receipt
  comparison and both decoded stream structures were checked.
- `$S/receipts` contains `config/mkosi.conf`, final `summary.json`, marker,
  helper scripts, `build.log`, `measure.log`, `control-exact.log`, source/result/
  control subvolume receipts, `trial.send`, `control-exact.send`, the preliminary
  control stream, decoded dumps, `analysis.json` and `utimes-analysis.txt`.
- No stream was received, no boot was tested, no full-image send was measured,
  and no general package/provisioning-lane equivalence is claimed. Results
  establish **preserved lineage with additional churn**, not superior lineage
  or approval to replace clone+nspawn.
