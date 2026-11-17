---
type: Research
title: Encoded Btrfs transport for superbfowle USB delivery
description: Host and loop-image evidence for Btrfs protocol selection, encoded extent preservation, and receive failure handling in target-sync.
resource: /design/mkosi-kernel-sync/transport0.gpt62sol.md
status: draft
generated: { by: "model:openai/gpt-6.2-sol#medium", at: 2026-11-17 }
tags: [compfuzor, mkosi, usb, btrfs, compression, replication]
sources:
  - resource: "opencode://ses_e144f12dcffeogBaRm6N7plmRj"
    title: This session — v7.1 source inspection, loop-image streams, encoded payload hashes and truncation tests
  - resource: /design/mkosi-kernel-sync/draft0.glm53m.md
    title: Prior kernel wave measurements and deferred encoded transport
  - resource: /design/mkosi-incremental/draft0.gpt61sol.md
    title: Prior correction distinguishing storage compression from wire size
  - resource: /files/mkosi/target-sync.sh
    title: Current single-snapshot send, cleanup, and activation order
  - resource: https://github.com/kdave/btrfs-progs/tree/v7.1/Documentation
    title: Btrfs-progs v7.1 documentation including the send-stream format and compression policy
  - resource: https://github.com/kdave/btrfs-progs/blob/v7.1/cmds/receive.c
    title: Receive fallback errno list, decompression, and subvolume finalization
  - resource: https://github.com/torvalds/linux/tree/v7.1/fs/btrfs
    title: Upstream v7.1 send, ioctl and encoded-write implementation cross-check
---

# Encoded Btrfs transport for superbfowle USB delivery

**Recommendation:** Default to `--transport auto`, resolving to explicit
`btrfs send --proto 2 --compressed-data` on this host and to plain v1 only
when protocol support is missing before transfer. Check both pipeline exits
and keep the UUID gate before activation. No compression-level flag for
encoded transport: a successful encoded receive preserves the sender's
compressed bytes, even on the `zstd:3` target. This note does not change
[target-sync](/files/mkosi/target-sync.sh).

## What v2 and encoded receive do

Installed capability receipts (help excerpts):

```text
$ uname -r
7.1.0-debplus.1
$ btrfs --version
btrfs-progs v7.1
-EXPERIMENTAL -INJECT -STATIC +LZO +ZSTD +UDEV +FSVERITY +ZONED CRYPTO=builtin
$ cat /sys/fs/btrfs/features/send_stream_version
2
$ btrfs send --help
--proto N          … 0 to use the highest version supported by the sending kernel (default: 1)
--compressed-data  send data that is compressed on the filesystem directly without decompressing it
$ btrfs receive --help
--force-decompress … always decompress it instead of writing it with encoded I/O
Compression support: zlib, lzo, zstd
```

Verified against `git show v7.1:<path>` in `~/archive/kdave/btrfs-progs`
(tag commit `4ab0e80be9e3bb1db2e6038e6d4316d35fb7ba8b`):

- `Documentation/btrfs-send.rst` and `cmds/send.c`: plain defaults to v1;
  `--proto 2` alone uses v2 framing, **not** compression. `--compressed-data`
  without an explicit protocol implies v2. `--proto 0` chooses the sender's
  kernel maximum, not a protocol negotiated with the receiver (2 here).
  Explicit `--proto 1 --compressed-data` fails. Reading the version field
  with `od -An -tu4 -j13 -N4` on this little-endian host confirmed headers 1,
  2, 2 for plain/v2/encoded; metadata-only sends gave 2 for `--compressed-data`
  alone and `--proto 0`, and exit 1 for the conflicting v1 flags.
- `Documentation/dev/dev-send-stream.rst` (`ENCODED_WRITE`, command 25) and
  upstream Linux v7.1 `fs/btrfs/send.c:send_extent_data`: stream eligible
  compressed inline or regular extent bytes, compression **type**, and the
  offsets/lengths for the logical slice. This is not compression of the
  whole stream. Uncompressed data is sent as normal `WRITE`, as are compressed
  slices whose stored payload would exceed the slice's logical length;
  unchanged parent data and cloneable ranges do not have to be written again.
- `cmds/receive.c:process_encoded_write`: calls `BTRFS_IOC_ENCODED_WRITE` on
  the open destination file; a successful ioctl bypasses normal compression.
  `ENOTTY`, `EINVAL`, or `ENOSPC` cause **per-command** userspace decompression
  and ordinary `pwrite`; `--force-decompress` skips the ioctl. Other ioctl
  errors (e.g. `EPERM`, `EIO`, `EOPNOTSUPP`) are fatal at the default error
  limit. Decompression and rewriting can also fail; `ENOSPC` fallback is
  not a guarantee of space. Fallback needs the appropriate userspace decoder
  (this build has all three); encryption is rejected. Upstream v7.1
  `fs/btrfs/inode.c:btrfs_do_encoded_write` shows examples of `EINVAL`:
  incompatible LZO sector size, misalignment, or a `NODATASUM` inode.

**Support is split between protocol and direct writes.** Upstream docs give
Linux ≥6.0 on the sender and btrfs-progs ≥6.0 at both ends for v2. Direct
receive additionally needs the encoded-write ioctl (Linux ≥6.0, privileged
`CAP_SYS_ADMIN`; see `fs/btrfs/ioctl.c:btrfs_ioctl_encoded_write`). A v2-capable
receiver with no ioctl can still consume the encoded stream if it has the
decoder. No special `ENCODED_IO` on-disk feature or format upgrade enables
this ioctl; ordinary on-disk compression compatibility (e.g. `compress_zstd`
incompat support for kernels mounting the target) is separate. The USB stick
is storage; the **host's** tools and kernel decode/apply the stream. A kernel
booting that stick later needs the stored compression algorithm, not v2 send
support. Reading the sender sysfs version and checking installed tools are cheap
preflight checks; `btrfs receive --dump` on a tiny trusted v2 encoded fixture
checks receiver parsing without writes, not the ioctl. A tiny receive on
disposable Btrfs with `strace -e ioctl,pwrite64` verifies direct I/O. The sender
sysfs value or target superblock alone cannot prove all extents will be
accepted by the ioctl.

## Compression level: write policy versus wire format

| Path | What sets the level? |
|---|---|
| Sender stores file extents | The policy at **write** time (`compress=zstd:7` here), subject to file policy and compression heuristics. A snapshot or changed mount option does not rewrite old extents. An explicit compressed defrag can rewrite eligible files, but is not a transport operation. |
| Native encoded send/receive | No send-time knob. Bytes produced by the sender's encoder survive unchanged on successful direct write; the protocol carries type, **not a numeric level field**. Do not infer that every extent was written at level 7 just from the current mount option. |
| Ordinary writes on receive | Plain v1, plain v2, ordinary `WRITE` within an encoded stream, and decoded fallback use destination write policy (`compress=zstd:3` here, subject to file attributes/properties and heuristics). Cloned parent extents retain their existing representation. |
| External compression | `btrfs send … \| zstd -N` and `zstd -dc \| btrfs receive …` control the compressor applied to the **whole stream** (use v1 for legacy compatibility; an external wrapper can also compress v2). This controls wire bytes, not target storage level. |

The target's `zstd:3` mount neither converts nor needs to match level 7 to
read direct-written data; reads decode the actual zstd frame. The level only
matters indirectly, via the frame's representation and size. New writes on
the target follow target policy, and later encoded sends can reuse preserved
payloads. Later plain sends emit logical data again. See
`Documentation/ch-compression.rst` for scope, levels and compatibility.

## Small delta receipts

Two sparse **1 GiB** loop images under
`/tmp/opencode/compfuzor-transport-e144f12d/`, mounted in a private namespace
at top level with `compress=zstd:7` (source) and `compress=zstd:3` (target),
as confirmed by `findmnt -n -o FSTYPE,OPTIONS --target`. Checked loop backing
paths before formatting; unmounted and detached both loops afterward. No
physical target or replication lineage accessed. `p0` contained a single
unchanged text file and was seeded via v1. Added 128 MiB of synthetic text
(128 one-MiB blocks of numbered “Updating entries for” rows using a seeded,
256-token dictionary), plus
`dd if=/dev/urandom of=src/live/random bs=1M count=96 status=none`, synced, and
snapshotted `p1` read-only. Each send used `-p src/p0 src/p1`. The scratch
`probe.sh` and `probe.log` are local receipts, not dependencies of this note.

| Mode | `wc -c` bytes | `WRITE` / `ENCODED_WRITE` (`receive --dump`) |
|---|---:|---:|
| v1 plain (no options) | 235,059,785 | 5,120 / 0 |
| Same v1 stream through `zstd -q -3 -c` | 115,298,323 | Same as v1 after decode |
| `--proto 2` | 234,940,537 | 1,792 / 0 |
| `--proto 2 --compressed-data` | 121,747,577 | 768 / 1,024 |

Encoded was **48.2% smaller** than v1; external zstd-3 was **50.9% smaller**.
The larger external compression window is not bound to Btrfs extent sizes or
on-disk padding; the smallest stream here is not necessarily the fastest
local receive. This is synthetic, not a prediction of elapsed time or USB
bytes written. The [kernel wave](/design/mkosi-kernel-sync/draft0.glm53m.md)
measured 1,017,963,573 B plain vs 690,363,800 B externally compressed, plus a
20.4 GB plain seed; neither was replayed here. The
[prior transport correction](/design/mkosi-incremental/draft0.gpt61sol.md)
explains why on-disk usage did not establish either stream size.

Received the same `enc.stream` three times against the original v1 target
parent. `strace -e trace=ioctl,pwrite64 -o MODE.trace btrfs receive [OPTIONS]
-f enc.stream dst` showed successful native ioctls (e.g.
`ioctl(6, BTRFS_IOC_ENCODED_WRITE, …) = 20480`). Each run passed `cmp` for both
files, got the same received UUID, and had `ro=true`:

| Receive mode | Successful encoded ioctls | `pwrite64` calls |
|---|---:|---:|
| Native | 1,024 | 768 |
| `--force-decompress` | 0 | 1,792 |
| First encoded ioctl simulated as `ENOTTY` (one-shot `LD_PRELOAD`) | 1,023 | 769 |

After filesystem sync, `btrfs send --proto 2 --compressed-data -p dst/p0
dst/p1` re-emitted 1,024 encoded commands for each of the native and forced
runs. Comparing command-25 DATA payload SHA-256 by offset and encoding
metadata (ignoring temporary paths and stream headers) gave **1,024/1,024
matches** for native and **0/1,024** for forced decode/rewrite against the source
stream. `compsize dst/p1/text` called both zstd (rounded disk usage 20M native
vs 19M forced); it does not report level. The payload identity is the stronger
evidence, and a higher write-time level is not a guarantee of smaller stored
extents for every workload.

## Failure and activation boundary

For each of v1, v2 plain, and encoded v2, tested `head -c 1048576 MODE.stream
| btrfs receive dst` and again with `-c` set to `$(stat -c %s MODE.stream)`
minus 10 bytes (the entire final END command). All six returned **receive
exit 1**, with `short read from stream` for the mid-command cut and
`unexpected EOF in stream` for missing END. All six left `dst/p1` present,
`btrfs property get -ts dst/p1 ro` → `ro=false`, and `Received UUID: -`;
`btrfs subvolume delete dst/p1` succeeded each time. This was not a crash test.

No transport mode makes receive atomic: the receiver creates/populates the
snapshot in place. `common/send-stream.c` checks framing/CRC; `cmds/receive.c`
finalizes with separate ioctls to set received UUID then RO, and the error
path closes resources, not the partially populated subvolume. Thus a failure
at finalization can leave even a received UUID without RO. In encoded mode,
recoverable ioctl errors do not by themselves fail the transfer; a fatal
encoded-write or decode error has the same partial-receive boundary as a
fatal plain write. Unsupported stream version fails during header parsing,
before creating the subvolume for that stream. Multiple subvolumes are not
one transaction; target-sync sends one.

`target-sync.sh:120–125` already attempts to delete the new target and host
snapshots on receive failure or UUID mismatch. Retain that scope; it does
not delete the parent and does not move the marker/default. But its plain
`/bin/sh` pipeline checks only the **receiver** by default. `false | true`
returns 0 with default pipeline status and 1 with `pipefail`; a successful
receiver is not evidence all upstream stages exited successfully. Use a
declared shell with `pipefail` (or wait for and check both processes explicitly),
log both exits, and require **RO plus matching received UUID** before creating
the active slot. Keep receive under a target/lineage lock or isolate it in a
private staging directory so cleanup can only remove artifacts owned by this
attempt. Report cleanup failures rather than claiming removal unconditionally
(today target deletion is suppressed). Signal/power loss can bypass cleanup;
preserve the existing refusal to overwrite stale names and require deliberate
recovery. This does not change the later active-slot/ESP flip crash windows.

## Proposed operator interface

- `--transport auto` (default): select `--proto 2 --compressed-data` when
  sender kernel advertises ≥2 and the installed sender/receiver support v2
  encoded streams. Current local architecture needs no per-stick protocol
  handshake. If the necessary protocol/tool capability is absent or unknown,
  log why and select legacy v1 **before** receive. Keep plain v2 as a test
  control, not another default tier: its byte saving was negligible here.
- `--transport encoded`: require v2 encoded streams; report a clear preflight
  failure if unsupported. Both this and `auto` allow btrfs-progs' per-extent
  decode/rewrite; they do not promise every write is direct. An older kernel
  on a future remote receiver is not by itself a reason to drop to v1 if its
  userspace parser and decoder support v2. Conversely a v1-only receiver needs
  v1. No blanket retry as v1 after an in-flight failure: it can mask real
  errors, cause extra writes, and contend with a partial snapshot.
- `--transport plain`: force v1 (omit v2 options so older tools also work).
  Log the selected mode alongside the parent/date, and in the successful sync
  receipt. Do not carry transport settings into stored lineage identity or
  reseed; the experiment applied v2 onto a v1-seeded parent.
- No `--compression-level` for local delivery. Leave ordinary write policy
  in the mounts/file policy and never remount or rewrite the existing chain
  to change a wire setting. If a future saved-stream or remote transport
  needs external zstd, scope a `--zstd-level N` to that mode only and check
  every compressor/decompressor exit too. Compressing and expanding a local
  pipe adds work without avoiding Btrfs storage compression on the receiver.

## Open questions

- On a representative **bounded** apt/kernel delta, how much does encoded
  transport save in elapsed time, CPU and physical target writes? None of
  those is implied by the byte counts, and the trial did not benchmark USB.
- Before landing the script change, rehearse sender failure after output,
  receive I/O failure, interruption, deletion failure and no-flip behavior on
  the loop harness, checking the marker and default stay unchanged on receive
  failure. Probe older remote receivers only if SSH delivery becomes real;
  the `ENOTTY` test above injected one error, not an older kernel.
