---
type: Design
title: Releasing the source medium after a live btrfs BlockDeviceReplace
description: Kernel-grounded reference inventory, ordered USB-release procedure, and proposed safety gates for the pivot-bdr wrappers.
resource: /.design/pivot-bdr/handles0.gpt61s.md
status: draft
generated: { by: "model:openai/gpt-6.1-sol#high", at: 2026-11-12 }
sources:
  - resource: "opencode://ses_e31f19c5affesysap0MMalUw9E"
    title: Source inspection and handle-release research for the mkosi desktop USB-to-disk BDR flow
  - { resource: /files/pivot-bdr/bin/bdr-preflight.sh, title: Existing source checks }
  - { resource: /files/pivot-bdr/bin/bdr-migrate.sh, title: Existing draft/write/default/boot-handoff flow }
  - { resource: /files/pivot-bdr/bin/bdr-format.sh, title: Separate fresh-format path }
  - { resource: /files/repart/repart.ts, title: Draft identity gates, mounted-target rejection, and BDR execution }
  - { resource: /files/repart/defs/bdr.d/50-root.conf, title: Mounted-source replacement definition }
  - { resource: /files/repart/defs/universal.d/00-grub.conf, title: BIOS boot partition }
  - { resource: /files/repart/defs/universal.d/10-esp.conf, title: Fixed 384M destination ESP }
  - { resource: /files/repart/defs/universal.d/20-swap.conf, title: Fixed destination swap }
  - { resource: /files/repart/defs/universal.d/50-root.conf, title: Growable destination root }
  - { resource: /mkosi.src.pb, title: Desktop flat btrfs, UEFI, 1G ESP, and first-boot partition swap }
  - { resource: /.design/pivot/README.md, title: Historical distinction between mount-tree pivot and storage migration }
  - resource: https://github.com/torvalds/linux/blob/v6.17/fs/btrfs/dev-replace.c
    title: Replace start, active-swapfile rejection, mapping switch, completion, and source invalidation
  - resource: https://github.com/torvalds/linux/blob/v6.17/fs/btrfs/volumes.c
    title: Active-device reassignment, superblock scratching, and source bdev close
  - resource: https://github.com/torvalds/linux/blob/v6.17/fs/btrfs/super.c
    title: Btrfs anonymous superblock and filesystem-owned device opening
  - resource: https://github.com/torvalds/linux/blob/v6.17/mm/swapfile.c
    title: swap_info_struct device/file retention and swapoff lifecycle
  - resource: https://github.com/torvalds/linux/blob/v6.17/block/bdev.c
    title: Exclusive claims, block-device openers, and partition-to-whole-device opens
  - resource: https://github.com/torvalds/linux/blob/v6.17/drivers/block/loop.c
    title: Kernel retention of the loop backing struct file
  - resource: https://github.com/torvalds/linux/blob/v6.17/drivers/md/dm-table.c
    title: Device-mapper table device reference ownership
  - resource: https://github.com/systemd/systemd/blob/54b24a3855de37e5e19235c44acd113eb6ce6830/src/repart/repart.c
    title: Synchronous BDR, source_fd retention, partition-table finalization, and rollback attempt
  - resource: https://github.com/systemd/systemd/blob/54b24a3855de37e5e19235c44acd113eb6ce6830/src/shared/btrfs-util.c
    title: BTRFS_IOC_DEV_REPLACE invocation and result checking
  - resource: https://github.com/systemd/systemd/blob/54b24a3855de37e5e19235c44acd113eb6ce6830/man/repart.d.xml
    title: BlockDeviceReplace contract and partition-table failure warning
  - resource: https://github.com/systemd/systemd/blob/54b24a3855de37e5e19235c44acd113eb6ce6830/src/core/mount.c
    title: Device-bound mount dependencies and special handling for root
  - resource: https://github.com/systemd/systemd/blob/54b24a3855de37e5e19235c44acd113eb6ce6830/man/systemd.mount.xml
    title: x-systemd.device-bound and stop propagation
  - resource: https://github.com/systemd/systemd/blob/54b24a3855de37e5e19235c44acd113eb6ce6830/src/gpt-auto-generator/gpt-auto-generator.c
    title: Generated root/ESP mount units
  - resource: https://github.com/kdave/btrfs-progs/blob/6797ce7600556138081382441bbc6104f35736e2/Documentation/btrfs-replace.rst
    title: Live replacement, size requirement, and newer-kernel interruption warning
  - resource: https://github.com/kdave/btrfs-progs/blob/6797ce7600556138081382441bbc6104f35736e2/Documentation/ch-swapfile.rst
    title: Swapfile physical mapping restrictions
  - { resource: "https://man7.org/linux/man-pages/man8/swapon.8.html", title: Swap inspection, targeted swapoff, and insufficient-memory failure }
  - { resource: "https://man7.org/linux/man-pages/man8/losetup.8.html", title: Association inspection and lazy loop detach }
  - { resource: "https://man7.org/linux/man-pages/man8/dmsetup.8.html", title: DM open count and non-forced versus deferred removal }
  - { resource: "https://man7.org/linux/man-pages/man2/umount.2.html", title: Busy and lazy unmount semantics }
  - { resource: "https://man7.org/linux/man-pages/man5/proc_pid_fd.5.html", title: Process descriptor discovery and access limitations }
---

# Releasing the old medium after BDR

## Decision summary

**BDR moves a filesystem, not a whole disk and not the userspace mount tree.**
After successful replacement, the live root, ordinary open files, executables,
mmaps, cwd, and deleted-but-open files **on that btrfs filesystem** continue on
the destination. They do not have to be closed. **The root mount is not an
unavoidable old-device pin, and a reboot is not intrinsically required to
release the USB.** Booting from the target remains a separate correctness gate.

The desktop's **separate source-disk swap partition and ESP remain on USB**.
They must be released, along with any other source-backed filesystems,
mappings, and direct block opens, before removal. An active **swapfile inside
the btrfs being moved is different: the kernel refuses the replace** until it
is swapped off. Keep these two swap cases separate in both policy and messages.

Recommend three separately reported outcomes:

1. **Filesystem moved:** repart succeeded and the live btrfs device graph leads
   only to the target, not the old medium.
2. **Source releasable:** source swap, mounts in all inspected namespaces,
   mappings, direct opens, and outstanding release errors are absent under a
   stated inspection/quiescence scope.
3. **Target boot-ready:** a distinct operator boot-chain check; not implied by
   either preceding outcome.

No existing code was changed for this research. Proposed automation below is
not an implemented feature or an authorization to tear down arbitrary devices.

## Actual source and destination in this repository

- [`bdr-migrate.sh`](/files/pivot-bdr/bin/bdr-migrate.sh) previews `pivot`, waits
  for `BDR_CONFIRM`, then calls `write`. The preview does **not** replace
  anything. Its current final message establishes neither source release nor
  target boot readiness.
- [`repart.ts`](/files/repart/repart.ts) renders `universal.d` plus `bdr.d`;
  `writeCommand()` revalidates the draft/target and source checks, then changes
  `--dry-run=yes` to `no`. `rejectMounted()` checks mounts, **not all device use**.
- Destination: 1MiB BIOS boot area, **384M ESP**, fixed `@SWAP@` swap, and
  growable root with an 8G floor. BDR additionally requires the destination root
  device to be at least as large as the source device, **not merely its used
  bytes**. The 8G floor is not a promise that a grown desktop root fits.
- [`mkosi.src.pb`](/mkosi.src.pb) desktop is UEFI, UKI, **flat btrfs root**, with
  a **1G ESP**, and first-boot discoverable partition swap on the same disk.
  Actual mounts/activation must be measured: `/boot` may be an ordinary root
  directory, a bind mount, or another mounted filesystem. Never infer that
  `/boot` needs unmounting merely from its name.
- The 1G-to-384M ESP reduction matters operationally: the source configuration
  comments estimate one UKI at about 238M. Do not blindly copy its entire ESP
  or assume that files visible through a mounted `/efi` or `/boot` came with
  btrfs. Collect required boot material **before** detaching that ESP; report
  insufficient destination ESP space explicitly.

## Kernel model and corrections to the working theory

### Filesystem objects follow the filesystem; a physical swap map does not

Linux v6.17 `fs/btrfs/dev-replace.c` describes write duplication plus a scrub
copy of existing extents. `btrfs_dev_replace_finishing()` drains the relevant
I/O, switches chunk-map stripes to the target, transfers the source devid and
device UUID to it, and removes the source from filesystem membership. Existing
inodes and VFS objects remain objects of the same filesystem; their later I/O
uses that updated mapping. An ordinary file descriptor is not a permanent
sector-address binding to the disk that served its first read.

`btrfs_assign_next_active_device()` in `volumes.c` updates `sb->s_bdev` when
applicable and `latest_dev`; `btrfs_rm_dev_replace_free_srcdev()` calls
`btrfs_close_bdev()`, which releases the old bdev file. Btrfs uses an anonymous
superblock in `super.c`, with its own device-opening lifecycle. It is not the
ordinary single-device-mount model where the original physical bdev must stay
open until the last root inode goes away. **Do not transplant the historical
`pivot_root` pinning problem into a completed device replace.**

In contrast, `swap_info_struct` in `mm/swapfile.c` retains a swap file and bdev;
swap extents map swap offsets directly to physical device blocks. Btrfs
explicitly checks `btrfs_pinned_by_swapfile()` and returns `-ETXTBSY` when
replacing that device. The desktop's adjacent raw swap partition is not in
the btrfs chunk map at all: it remains active and on USB across replacement.

### Completion is later than a progress display

The inspected systemd `btrfs_replace()` uses the synchronous ioctl and checks
its result. Repart nevertheless keeps a direct **source_fd** open for the
operation's lifetime; release checking must wait for the entire process to
exit. Repart also finalizes the partition table and can attempt a reverse
replace if later work fails. Its manual explicitly warns that failed table
write plus failed rollback can leave the running filesystem on storage with
no durable partition-table entry, lost on reboot. **Do not unplug at 100%
progress, on a kernel “finished” message, or after an unsuccessful `write`.**

### Old superblock invalidation is real, but not a backup or universal guarantee

On the successful writable-source path, v6.17 calls
`btrfs_scratch_superblocks()`: it clears superblock magic on readable mirrors
(or resets zoned superblock log zones), syncs, and emits a change event. The
older wording in a nearby comment says “1st superblock”; the actual helper
iterates mirrors. This makes ordinary accidental mounting of the old btrfs
unlikely by design. It **does not** preserve a bootable rollback copy, erase
file data, affect the source ESP/swap/GPT, or guarantee successful invalidation
through source I/O failure/read-only media. Some helper failures are warnings
or skipped reads rather than a propagated replace failure. Reprobe with
`blkid -p OLD_ROOT`, inspect kernel errors, and test the deployed kernel; do not
automatically run `wipefs` as a release step.

## Reference inventory

**F** = blocks/refuses a valid replace (or must be a destructive-safety refusal).
**R** = may survive a successful replace and block clean source release.
**N** = not an old-medium reference after verified completion. Conditional
entries explicitly identify which device/layer they concern.

| Mechanism | Class | Why, and what to do |
| --- | --- | --- |
| Live btrfs source device while copying; unfinished/suspended/cancelled replacement; in-flight filesystem I/O | F / R until completion | Source remains required until commit, source close, and repart finalization. Never remove it while the operation is ongoing or its final location is uncertain. |
| Root mount and other mounts/binds/subvolumes of the **same replaced btrfs** | N | They retain the superblock, not an irrevocable reference to the removed physical device. Verify the btrfs device graph rather than unmounting root. |
| Ordinary root files, executable/library mmaps, cwd/chroot/process root, deleted-but-open files on that btrfs | N | Inode/extent semantics follow the mapping switch; PID 1, journald, and desktop processes need not be restarted just to close these. |
| **Active swapfile whose extents are on the replaced device** | F | Btrfs's device pin check refuses with `ETXTBSY`. Swapoff and keep its activation unit from restarting before write. In this single-device flow every active file swap on the source FS is suspect. |
| **Active raw swap on a different partition of the source disk**; swap on a source-backed DM/loop stack | R | Kernel swap file/bdev retention continues independently of btrfs. Even zero USED swap keeps the device open. Stop the relevant `.swap` unit / use targeted `swapoff`, then verify `/proc/swaps`. |
| Mounted source ESP, XBOOTLDR, other filesystems; a different btrfs FS on another partition | R | Their superblocks open their own block devices. BDR only changes the selected filesystem. Unmount every source-backed instance. Read-only mounts also count. |
| Binds and private/container mount namespaces of those **other filesystems** | R | Another `vfsmount` can retain the superblock after the host mount is removed. Inspect mount namespaces, not just the caller's `/proc/self/mountinfo`. |
| Open regular files, deleted-but-open files, cwd/root, executable/library maps on those other filesystems | R | Dentry/mount/inode references keep them busy, even with no pathname remaining. Close the consumer or stop its owning service/container. Maps can persist after the FD closes. |
| Lazy-detached mount; open mount-tree FD; namespace retained by an FD/bind mount | R | Disappearing from ordinary mount output is not final release. `umount -l` defers teardown; namespace/open-tree references need owner-driven release. |
| Source-root DM-crypt/LVM/linear mapping, MD array, multipath, or other kernel block consumer | R | Btrfs may close the mapping after replace, but that layer's table/array still opens USB underneath. Remove/deactivate **only the old, identified stack**, from consumers down to backing devices. A suspended DM table still retains devices. |
| A mapping also needed by the new root or target ESP/swap | F for proposed teardown | Do not tear it down; the destination still depends on it. In particular repart's target-side temporary loop/DM machinery is not an old-source leak merely because it is a loop/DM device. Trace its backing graph. |
| Loop backed directly by source disk/partition, or a file on an unmoved source filesystem | R | Loop retains a kernel `struct file` even after losetup exits. Unmount/disable upper consumers, detach, wait, and verify the backing association actually vanished. |
| Loop backed by an ordinary file on the successfully replaced btrfs | N for USB | Its backing file follows the moved filesystem, just like an ordinary open file. It need not be detached merely because its pathname existed before BDR. |
| Raw block-device FDs on old disk/partitions, including alternate `/dev` names or deleted device nodes | R; unsafe writers warrant F policy | `struct file` keeps a bdev open; an ordinary nonexclusive read open can coexist with replacement. It is not automatically a kernel replace error. Another writer is an integrity hazard, not a condition to ignore until release. Compare `st_rdev`, not link text. |
| Repart's own source FD, probes from udev/blkid/udisks/fwupd/SMART, imaging tools | R while open | Some are short-lived. Wait for repart and known jobs, settle udev, inspect actual owners. Do not stop infrastructure speculatively. |
| Kernel-held files outside a process FD table: loop, active swap, registered io_uring files, queued file rights, filesystem exports/other consumers | R if backed by old storage | `/proc/*/fd` is not a complete kernel reference census. Known stacks have their own inventory; unusual users require owner-specific checks/instrumentation. |
| Busy or claimed **destination**, including target swap, mounts, DM/MD/loop use, or overlap with the source's backing media | F safety gate | Destination must be disposable and independent. Exclusive claims can return `EBUSY`; absence of mounts alone is insufficient before `--empty=force`. Never rely on eventual kernel rejection after repart has begun writing. |
| Read-only/errored/frozen source, concurrent exclusive btrfs operation, scrub, unsupported topology, undersized target | F / blocking operation | These are replace readiness constraints rather than handles to close. Freeze can block or, on newer kernels, interrupt work. Do not report a clean release merely because the ioctl failed. |
| systemd `.device` object, udev database entry, GPT, EFI boot variable, `resume=` configuration, device-node pathname alone | N as a reference | Metadata or future policy is not an active bdev open. It can nevertheless cause reactivation or broken future boot/resume; handle that separately. An `O_PATH` FD to a node is similarly not proof that the underlying block device was opened. |

The scope is mechanisms, not an impossible exhaustive list of all kernel
drivers. Any additional driver retaining a bdev or a file on an unmoved source
filesystem belongs in the R class until its owner proves release.

## Concrete procedure: drop the medium

Run in the real host namespace as root, with console/recovery access. Commands
below are operator recipes, **not a paste-all cleanup script**. Device names
are examples; identify them from the actual btrfs source and hardware identity.
For a stacked source, replace the simple partition list with its full backing
and holder graph. Retain this inventory **before** write: afterward `/` will
correctly identify the target and cannot tell you which disk used to be USB.

### 1. Snapshot identities and quiesce only relevant reactivation

```sh
SRC=/
OLD=/dev/sdb                  # verified old physical USB disk, not the target
TARGET=/dev/nvme0n1           # independently verified disposable destination
btrfs filesystem show "$SRC"
findmnt -o TARGET,SOURCE,FSTYPE,MAJ:MIN,OPTIONS
lsblk -p -o NAME,MAJ:MIN,TYPE,PKNAME,FSTYPE,UUID,PARTUUID,MOUNTPOINTS,SERIAL,WWN "$OLD" "$TARGET"
lsblk -s -p -o NAME,MAJ:MIN,TYPE,PKNAME /dev/sdb2  # example OLD_ROOT from btrfs
swapon --show=NAME,TYPE,SIZE,USED,PRIO --bytes
systemctl list-units --all --type=mount --type=automount --type=swap
systemd-inhibit --list
```

Save old disk/partition major:minor values, source FS UUID/devid, source root
path, serial/WWN/by-id and relevant graph edges into the migration receipt.
Major:minor identifies the currently attached object; revalidate hardware
identity too, because a number can be reused after unplug/replug.

Prevent suspend/hibernate during write and release, for example run the actual
write under `systemd-inhibit --what=sleep --mode=block --why='BDR migration'
COMMAND ...`. Avoid freeze/snapshot jobs too. Stop specific automatic mount
or swap activators as agreed with the operator; a dry-run/preflight must not
change activation state. Do not rerun global GPT/fstab generation as cleanup:
it can reselect devices or recreate source units.

### 2. Before write: only mandatory source swapfile release

Use `/proc/swaps` / `swapon --show` to distinguish partition and file swap. For
each active file, resolve its **containing filesystem**, not just its name;
for this single-device source an active swapfile on that FS must be off before
replace. Stop its owning `.swap` unit and prevent restart for the operation,
or use `swapoff /absolute/source/swapfile` if unmanaged. Do not proceed if it
remains active or ownership cannot be resolved.

The desktop's raw USB swap **can safely remain during replace**. Swapping it
off early is logically valid but needs RAM/alternate swap and may fail or cause
severe pressure. `MemAvailable` versus swap USED is a useful estimate, not a
guarantee. Prefer post-write release with target swap available; do not make a
successful migration depend unnecessarily on an early swapoff. Never use
`swapoff -a` here, or make a new temporary swapfile on the very btrfs about to
be replaced.

### 3. Write, wait for repart exit, then prove the storage location

Execute the confirmed draft through the existing `repart write` interface.
On nonzero exit, **stop the release procedure** and inspect source/target and
repart rollback outcome; do not infer either direction from the error alone.
After a successful return:

```sh
btrfs replace status -1 "$SRC"
btrfs filesystem show "$SRC"
findmnt -n -T "$SRC" -o TARGET,SOURCE,FSTYPE,MAJ:MIN,UUID
lsblk -p -o NAME,MAJ:MIN,TYPE,PKNAME,FSTYPE,UUID,PARTUUID,MOUNTPOINTS "$TARGET"
sync
```

Require finished replacement, expected FS UUID and devid, and the **actual live
device's complete backing graph** leading to the target. In tooling prefer
`BTRFS_IOC_FS_INFO`/`DEV_INFO` and sysfs graph traversal to parsing human text;
cross-check `/sys/fs/btrfs/FSUUID/devices/`. No live member may lead back to OLD.
Verify the target GPT/root partition is present durably and investigate kernel
I/O errors. A retained target loop mapping can be legitimate; do not detach it
if the root still uses it. `findmnt` alone is not sufficient evidence for a
multi-device/stacked filesystem.

### 4. Drain old swap, with memory headroom

After the write guard is no longer inspecting the destination, optionally
activate the **positively identified new target swap** (already formatted by
repart): `swapon /dev/nvme0n1p3`. Confirm its actual device/UUID; never guess the
partition number in automation. No additional `mkswap` is required.

For each old swap entry, inspect and stop its unit; e.g. for this exact What:

```sh
systemctl list-units --all --type=swap
systemctl show dev-sdb3.swap -p What -p ActiveState -p FragmentPath
systemctl stop dev-sdb3.swap       # use the ACTUAL unit from the inventory
swapoff /dev/sdb3                 # only if still active / unmanaged
cat /proc/swaps
swapon --show=NAME,TYPE,SIZE,USED,PRIO --bytes
```

Device-unit names may be UUID aliases, not `dev-sdb3.swap`; use `What=` and
major:minor matching. A runtime mask of the **specific** activation unit can
prevent a known restart path; record it and only undo masks created by this
operation. A mask is not a kernel reference and does not replace swapoff.
Treat any swapoff error, including insufficient memory, as **release blocked**;
leave the USB connected. Successfully migrated root is not rolled back just
because swap release failed. Do not turn off unrelated zram/other swap.

### 5. Release old non-root filesystems, not the moved btrfs

First retain any needed ESP content, then stop its actual users/jobs. Typical
candidates are a running kernel-install/bootctl/package update or firmware
update, `fwupd.service` (and `fwupd-refresh.service`/timer where installed),
desktop automount via udisks, and user applications browsing the ESP. Stop
`efi.automount` / `boot.automount` **if present and source-related**, before
stopping their mount units. Stop descendant mounts first; do not blindly stop
`boot.mount` if `/boot` is just a directory on the moved root.

```sh
findmnt -rn -S /dev/sdb1 -o TARGET,SOURCE,FSTYPE,MAJ:MIN
findmnt -R /efi
systemctl show efi.mount efi.automount -p What -p Where -p ActiveState -p BindsTo -p Requires
fuser -vm /efi
lsof +f -- /efi
systemctl stop efi.automount      # only if loaded and relevant
systemctl stop efi.mount          # or normal umount /efi if unmanaged
```

Use the same process for `/boot` and every other unmoved source-backed mount,
including binds and container namespaces. `fuser -m` without careful mount
selection can describe the whole root filesystem; **never `fuser -km /`**.
Inspect owners, close files/cwd or stop the right service; do not indiscriminately
kill every PID shown. `lsof +L1` helps expose unlinked open files, but filter by
the actual unmoved filesystem and inspect mappings too. A read-only remount
does not release the bdev. A successful lazy/forced unmount is **not** acceptable
release evidence; use normal unmount and resolve `EBUSY`.

**No default stop of systemd-udevd or journald.** Udev is needed for target
nodes and completion events; its probes should finish. Journald's ordinary
`/var/log/journal` FDs on the migrated root follow btrfs. Stop/redirect it only
if evidence shows its files are on a separate source-backed mount. Likewise
fwupd is a candidate ESP consumer, not a universally present mandatory blocker;
do not interrupt an in-progress firmware flash. Device-policy dependencies
deserve inspection, not blanket service shutdown: current systemd skips
implicit device dependencies for `/`, but other/generated/custom mount units
can have `BindsTo=` / `StopPropagatedFrom=` references to source devices.

### 6. Tear down only old-source block stacks, top down

```sh
lsblk -p -o NAME,MAJ:MIN,TYPE,PKNAME,MOUNTPOINTS "$OLD"
losetup --list --output NAME,BACK-FILE,BACK-MAJ:MIN,AUTOCLEAR
losetup -j /dev/sdb2             # direct backing-node association only
losetup -j /path/to/old-image.raw # known image, if still named
dmsetup ls --tree
dmsetup info -c -o name,major,minor,open,attr
dmsetup deps -o devname OLD_MAPPING
```

`losetup -j OLD` does **not** discover all images stored on OLD's filesystems.
Enumerate all loops, resolve backing file filesystem/device identities, and
include deleted backing files. BACK-MAJ:MIN for a btrfs-backed file may be an
anonymous filesystem dev_t, not the physical partition; resolve via btrfs.

After upper mounts/swap/users are gone: `cryptsetup close OLD_CRYPT`, deactivate
only the relevant old LVs/VG, `mdadm --stop /dev/mdOLD`, or
`dmsetup remove OLD_MAPPING` according to ownership. Do not use DM force/error
tables or deferred removal to claim success. A DM map with **open count zero
still holds its backing devices** until its table is removed. No global
`dmsetup remove_all`, `vgchange -an`, or `losetup -D`.

For a positively identified old loop use `losetup -d /dev/loopOLD`, then
`udevadm settle` and re-enumerate. Detach can be lazy/autoclear even when it
returns success; require disappearance of the **backing association**, not
necessarily disappearance of the reusable `/dev/loopN` node. Investigate
remaining holders rather than repeatedly issuing detach.

### 7. Verify under an explicit inspection scope

For the simple direct-partition USB source, this read-only shell inventory
checks the physical disk and each partition. Add every identified holder and
stack node for a more general source. Exit status 1 from `findmnt` means no
match; other command errors are not “empty”.

```sh
OLD=/dev/sdb
lsblk -nrpo NAME,TYPE "$OLD"
lsblk -nrpo NAME,TYPE "$OLD" |
  while read -r dev kind; do
    case "$kind" in disk|part)
      findmnt -rn -S "$dev" -o TARGET,SOURCE,FSTYPE,MAJ:MIN
      mm=$(lsblk -dnro MAJ:MIN "$dev")
      ls -l "/sys/dev/block/$mm/holders/"
    ;; esac
  done
cat /proc/swaps
losetup --list --output NAME,BACK-FILE,BACK-MAJ:MIN,AUTOCLEAR
dmsetup info -c -o name,major,minor,open,attr
lsns -t mnt -o NS,PID,COMMAND
```

The shell pipeline is for visual inspection, **not a combined success-code
gate**. Tooling must check every subprocess and traverse holders recursively.
Empty `/sys/dev/block/MAJ:MIN/holders` proves only no listed **stacked block
holders**, not absence of a mounted filesystem, swap, or ordinary raw-device
open. No generic physical-disk opener count is exposed there. DM's open count
applies to the DM map, not to all opens of its backing USB.

For every distinct mount namespace in `lsns`, inspect it using a live
representative PID (e.g. `findmnt -N PID -o TARGET,SOURCE,FSTYPE,MAJ:MIN`), or
`nsenter -t PID -m -- findmnt ...`. Compare device identity and filesystem
membership, including binds; do not just grep `/dev/sdb` strings. Check
namespaces retained only by namespace FDs/bind mounts too; a process-only
namespace listing can miss them. Permission/hidepid/container visibility
failures make the result **unknown**, not clean.

This example scans raw block FDs by device number, including aliases and
deleted device nodes. Supply the verified old disk/partitions **and old graph
nodes**; it does not close anything or reopen the device for I/O:

```sh
python3 - /dev/sdb /dev/sdb1 /dev/sdb2 /dev/sdb3 <<'PY'
import glob, os, stat, sys
wanted = {os.stat(p).st_rdev for p in sys.argv[1:]}
hits = errors = 0
for proc in glob.glob('/proc/[0-9]*'):
    try:
        entries = os.listdir(proc + '/fd')
    except FileNotFoundError:
        continue
    except PermissionError as exc:
        print('UNKNOWN', exc, file=sys.stderr); errors += 1; continue
    for fd in entries:
        p = proc + '/fd/' + fd
        try:
            s = os.stat(p)
            if stat.S_ISBLK(s.st_mode) and s.st_rdev in wanted:
                print('BLOCK-FD', p, os.readlink(p)); hits += 1
        except FileNotFoundError:
            pass  # process/FD exited during this non-atomic sample
        except PermissionError as exc:
            print('UNKNOWN', exc, file=sys.stderr); errors += 1
sys.exit(2 if errors else 1 if hits else 0)
PY
```

These are conservative candidates; inspect `/proc/PID/fdinfo/FD` flags to
distinguish `O_PATH`. For regular files on **unmoved** source filesystems,
inspect `lsof`, `/proc/PID/{cwd,root,exe,fd,map_files}`, `/proc/PID/maps` and
FD mount IDs in that process's `mountinfo`. File `st_dev` identifies a
filesystem, not necessarily a physical disk; btrfs has anonymous device
numbers. Deleted-but-open files still have an inode and mount reference;
textual readlink matching loses them and aliases. A moved-root deleted file
is harmless to USB release; an unmoved-ESP deleted file is not.

Finally settle udev, allow known probes to exit, `sync`, and repeat the
inventory while reactivation is quiesced. Optional explicit operator action:
`udisksctl power-off -b "$OLD"` on supported USB devices, only after verifying
the target is not on that drive/enclosure or affected sibling LUN. It is an
additional controlled ejection action, not a complete reference proof or a
default wrapper side effect. Do not use partition-table reread, raw writes,
`wipefs`, sysfs device deletion, or disconnect as a diagnostic experiment.

### What “zero references” can honestly mean

**There is no single standard command, nor an atomic combination of these
commands, proving every kernel reference is gone.** An FD can close just before
another opens; mounts can be detached; kernel file owners need not appear in
`/proc/*/fd`. A successful exclusive open is also not a zero-open-count test:
ordinary nonexclusive readers can coexist with exclusive claims. `findmnt`,
`lsblk`, `holders`, `losetup`, and `dmsetup` each answer a narrower question.

For this controlled desktop flow, a defensible release gate is: successful
repart exit; target-only btrfs membership/backing graph; no old-backed swap;
normal release of all other old-backed mounts across inspected namespaces;
no old-backed stack; no unexplained direct block open; no probe/permission
errors; no known reactivation; synchronization complete. Report its scope and
remaining uncertainty. For a strict machine-level opener census, a privileged
kernel debugger/instrumentation could inspect the running kernel's bdev
opener/holder state and outstanding file owners under controlled quiescence;
that requires version-specific implementation, not a portable shell claim.

## Proposed wrapper behavior

### Must do before any destructive write

1. Keep `bdr-preflight` **read-only**. Resolve/record source FS UUID, devid,
   real block graph and physical media; report all source-disk swap, mounts,
   mappings, and suspicious opens. Add target context so overlap can be checked.
2. **Fail** for an active source-btrfs swapfile (actionable “swapoff first”),
   invalid/readonly source, conflicting replace/exclusive operation, unresolved
   topology, or source/target backing overlap. Raw source writers should be
   refused absent an explicitly understood exception. Do not demand that the
   running root or all of its normal FDs disappear.
3. Warn that **partition swap, ESP, and unrelated source-backed mounts/mappings
   remain after BDR**; their presence alone is not a replace failure. Report
   the actual desktop swap entry, even when its USED is zero. If immediate
   removal was requested, these become required release actions, not merely
   informational warnings.
4. Recheck at **write time**, not only before preview. Extend the draft receipt
   beyond its source pathname: bind the expected source FS/device/hardware
   identities and revalidate them before executing. Existing draft integrity
   checks protect the target better than they protect the source selection.
5. Strengthen `repart.ts` target checks for **both pivot and format**: mounted
   targets are only one unsafe case. Fail for active target swap, block
   holders/mappings/loop associations, unexplained raw opens/writers, and
   source overlap. Do not rely on an ioctl to fail before `--empty=force`
   mutates anything. A regular-file target also needs backing-file/loop use
   checks. This is a recommendation, not a claim that those checks exist.

### Must do after write; automation should be deliberate

- In `bdr-migrate`, wait for full successful `write`, then verify live membership
  and target table/graph before announcing **filesystem moved**. A cleanup
  failure must say “moved, source still in use”, not “migration rolled back”.
- Preserve the old-medium receipt; report source references and a concrete
  release plan. Prefer an **explicit release mode/subcommand** rather than
  implicit global teardown. With operator consent it can activate confirmed
  target swap, stop exact old swap units, swapoff exact old entries, stop
  exact old automounts, and normally unmount exact old ESP/non-root mounts.
- Source swapfile release is **pre-write mandatory**. Source **partition**
  swapoff is normally **post-write**, optionally pre-write when headroom and
  policy permit. ESP unmount is not a replace prerequisite and should normally
  wait until boot files are retained and post-write preparation is arranged.
- Do not automatically kill processes, stop udev/journald, remove arbitrary
  DM/MD/LVM stacks, lazy-unmount, wipe signatures, or power off the enclosure.
  Unknown owners and non-owned mappings are explicit blockers requiring a
  human/owner choice. No automatic prune/reconciliation behavior.
- Distinguish `clean`, `busy`, and `unknown` probe outcomes; return a non-clean
  release status for either of the latter. Keep actionable ownership/evidence
  in stderr/receipt, not mixed into the existing draft-path stdout channel.
- `bdr-format` has **no live-source release responsibility**. Its relevant
  change is the shared target-use safety gate, not swapoff/mount cleanup.

Nice-to-warn: large source swap USED versus RAM, services currently touching
the ESP, target ESP capacity versus required UKIs, scheduled firmware/kernel
updates, device-bound units and old resume configuration. Sleep inhibition
around a real write is useful protective automation; a version check alone
does not establish interruption behavior or release safety.

## Next-boot correctness: one-liners only

- Btrfs filesystem UUID is retained; `root=UUID=...` can remain valid if discovery resolves only the target's live FS.
- GPT `PARTUUID` is the **target partition's** identity; BDR does not transfer the source GPT identity—read the actual target value and validate `root=PARTUUID=...` accordingly.
- The target UKI/bootloader/EFI entry must select the target root and target ESP; UEFI firmware having booted from USB is not a continuing kernel block reference.
- Revalidate any `resume=`/swap UUID, ESP mount selector, `rootflags=`, and default-subvolume override; the desktop's root is flat.
- Populate and validate the target boot chain, then rehearse reboot with USB absent; a running migrated root is not boot-readiness evidence.

## Uncertainty and required empirical checks

This is **source-grounded design research, not a successful hot-unplug test**.
Kernel mechanisms above were read at **Linux v6.17**; systemd and btrfs-progs
were inspected at the immutable revisions in `sources`. Record the actual
booted kernel, repart build, btrfs-progs, util-linux and systemd service-manager
versions in every rehearsal. The image's repart executable version is not
necessarily the host's PID 1 version.

1. **Kernel differences:** compare the deployed replace/close/superblock paths.
   The inspected btrfs-progs documentation specifically warns about cancellation
   from suspend, freezing, cgroup freezing, and signals after v6.19. Do not
   assume older suspended/resume semantics or a clean syscall means the same
   thing on every version. Test interruption/recovery with disposable media.
2. **Root release:** rehearse with an open/deleted root file, mapped executable,
   working directory, and root-subvolume/bind mounts held throughout replace;
   verify continued I/O after controlled source removal without reboot. Capture
   device membership, underlying opener evidence, and kernel logs first.
3. **Swap distinction:** test (a) raw USB swap active and USED>0, replacement
   succeeds, USB remains required until swapoff; (b) active btrfs swapfile,
   preflight fails and kernel rejects; (c) insufficient-memory swapoff, release
   stays blocked; (d) target swap activation followed by source drain.
4. **Namespaces and hidden files:** test source ESP binds in a private namespace,
   deleted-but-open files, mmap with FD closed, lazy detach, namespace FDs, and
   backing loops with deleted image paths. The simple FD sample is intentionally
   not a solution to these cases or io_uring/other kernel-held files.
5. **Stacks:** test source-root loop/DM and a loop on a regular file in the moved
   root; they have opposite USB-release implications. Inspect target-side
   temporary mappings and their persistence after repart. Never remove a target
   mapping on the assumption that all loops are leftovers.
6. **Source invalidation:** test successful normal reprobe plus all readable
   superblock mirrors; inject source write failures/read-only behavior. Treat
   stale udev/blkid caches separately from on-device signatures. Do not claim
   that replace success proves a stale source is unrecoverable or sanitized.
7. **Systemd policy:** inspect generated mount/swap units on the actual mkosi
   image and any custom `BindsTo=`/device dependencies; test removal and daemon
   reload behavior rather than assuming a kernel release retargets every unit.
   Root is special-cased in the inspected mount code, not universally covered
   by the ordinary device-bound-mount rule.
8. **Partition-table failure/rollback:** use disposable QEMU disks to verify the
   tool distinguishes final success, reverse replace, and a still-running root
   on an uncommitted target layout. No release/reboot advice on ambiguous state.
9. **Completeness/races:** ordinary proc/sysfs tooling cannot atomically prove a
   universal zero-ref property; agree the supported desktop/quiescence scope.
   Test the actual ejection path and any shared-enclosure implications before
   offering power-off automation. Probe permission failure must never be clean.

## Connections and scope boundaries

- **Historical tension:** [pivot session map](/.design/pivot/README.md) explains
  why literal mount-tree pivot could not free the original system disk while
  PID 1/daemons retained it. BDR changes storage under the same filesystem;
  that history is not evidence that BDR must reboot to release its source.
- **Implementation seam:** [repart's draft/write split](/files/repart/repart.ts)
  is the right place for destructive target/source identity checks; the
  [BDR wrapper](/files/pivot-bdr/bin/bdr-migrate.sh) owns the desktop-facing
  release plan and truthful multi-stage result, without hiding cleanup in a
  supposedly read-only preflight.
- **Source-specific evidence:** [mkosi desktop definitions](/mkosi.src.pb)
  establish why partition swap and ESP need explicit accounting here. A
  truly RAM-only one-filesystem source has a different release inventory.
- Only this new document is in scope for this session. Reciprocal/index edits
  and implementation are deliberately deferred under the read-only-code and
  single-new-document commission.
