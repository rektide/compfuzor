---
type: Reference
title: Btrfs compression and boot policy
description: Staged fstab, systemd-boot and optional CONFIG-owned GRUB delivery with target-pinned Node execution across sudo.
resource: /doc/compress/README.md
status: active
modified: {at: '2026-12-01', by: 'model:openai/gpt-6.2-sol'}
sources:
  - resource: opencode://ses_dcc6264b5ffete2WcjHDNS9H6h
    title: Apply zstd:5 to Workhorse live mounts, fstab, and its default boot entry
  - resource: opencode://ses_ddef448f4ffeBTh1mlmN2tUH8a
    title: Migrate the staged and live compression actions to generic mount-options
  - resource: opencode://ses_e61f4a277ffedFDNqffaqdzpDe
    title: Correct bootloader inference, preserve root selection, stage nano, then extract standalone GRUB ownership and argument-configured misebin support
  - resource: /compress-etc-fstab.etc.pb
    title: Host policies and staged artifacts
  - resource: /doc/config/consumer-toolkit.md
    title: Canonical CONFIG assembly and explicit install ownership
  - resource: /doc/misebin.md
    title: Shared Node resolution and sudo trust boundary
---

# Btrfs compression and boot policy

[`compress-etc-fstab.etc.pb`](/compress-etc-fstab.etc.pb) stages a declared
policy. **Rendering does not edit fstab, remount filesystems, or regenerate
boot entries.** Installation and live application are separate actions.

## Current machines

| Machine | Compression | Btrfs mounts | Root subvolume | Active loader |
| --- | --- | --- | --- | --- |
| workhorse | zstd:5 | `/`, `/mnt/darkstar`, `/mnt/alchemical` | `/root` | systemd-boot |
| nanomachine | zstd:5 | `/`, `/mnt/bitblaster`, `/mnt/keepstar` | `/root/default/voodoowarez/amd64` | systemd-boot |

Nano's loader was confirmed with `bootctl status` on 2026-11-05: product
`systemd-boot 258~rc3-1`, current entry
`a3471722d7da43dd8777b64514f2303d-6.12.10-amd64.conf`. The earlier inference
that it used GRUB was **wrong**: `/boot/grub/grub.cfg` was merely present.
Reading the EFI-selected loader and entry corrected that claim. We have not
verified its filesystem default-subvolume setting with a privileged query;
the selected root path is verified from the live mount instead.

Nano's observed fstab uses `LABEL=nanostore` for `/`, `LABEL=keepstar` for
keepstar, and `PARTLABEL=bitblaster` for bitblaster. No device identifiers are
rewritten by the options processor. Nano's NTFS mount `/mnt/nanoshakes` is
outside this Btrfs policy.

## Defaults, not per-subvolume mount policies

Btrfs compression mount options are **filesystem-wide**, shared by mounts of
its subvolumes. The earlier conversational claim that different subvolume
mounts could independently choose levels was incorrect. Separate devices/
filesystems can use different policies; inode compression properties and
flags are another mechanism. Do not infer property-level support or level
precedence without checking the running kernel and btrfs-progs versions.

Fstab still describes every declared mount, including the root's explicit
`subvol=` path. Matching boot-time rootflags avoids disagreement between
early mounting and systemd's later remount. The separate uninstall declaration
removes only `compress`; removing compression must not remove root selection.

`COMPRESS_ALGO` accepts `zstd`, `lzo`, or `zlib`. `ZSTD_LEVEL` controls the
positive zstd level (1–15); lzo and zlib use their default levels here. Both
can come from the controller environment or `-e` at render time:

```sh
ZSTD_LEVEL=5 ansible-playbook -i 'nanomachine,' compress-etc-fstab.etc.pb
ansible-playbook -i 'nanomachine,' compress-etc-fstab.etc.pb -e COMPRESS_ALGO=lzo
```

Selected values appear in deployment `env.export`, alongside an absolute
`NODE_BIN` resolved **on the target**. These are render-time policy inputs;
editing an exported level alone does not rebuild the JSON declaration.

### Why zstd:5 for media storage?

It is a reasonable ratio/CPU tradeoff, not a measured benchmark for nano.
Ordinary `compress=` uses Btrfs's incompressibility heuristics and stores data
raw when compression is not worthwhile; this reduces work on already encoded
media, but does not eliminate all probing/compression cost. Zstd generally
compresses text/databases better than lzo; lzo can still be cheaper/faster for
compression. Choose zstd:5 here as requested, without `compress-force`.
Existing extents are not rewritten. New eligible writes use the current
policy, subject to inode flags, properties, and compression heuristics. There
is no automatic defragmentation/recompression: that can break reflink sharing
and is a separate storage operation.

## Nano: staged, operator installs and applies

The Nov 5 target render succeeded **without sudo**: `/etc/opt` is writable by
the operator. Ansible ran from workhorse's checkout against nano directly,
using `BECOME=false`, package/link bypasses, and `BINS_RUN_BYPASS=true` from
the playbook. No repository push or merge was necessary.

```sh
ssh -t nanomachine
sudo bash /etc/opt/compress-etc-fstab/bin/install.sh
sudo bash /etc/opt/compress-etc-fstab/bin/apply.sh
bash /etc/opt/compress-etc-fstab/bin/status.sh
```

Install updates `/etc/fstab` and `/etc/kernel/cmdline`. Apply remounts the
already mounted Btrfs targets; it does not mount missing drives. Existing
space-cache settings are left alone (nano has both v1 and v2 filesystems).
[Mount-options](/doc/mount-options/README.md) validates all requested targets
before one atomic fstab write, preserving unrelated fields and whitespace.
The playbook stages `etc/fstab.options.json` for install and file status and
`etc/fstab.uninstall.json` for removing compression, not restoring its previous
value. Apply uses the assertions from the fstab plan; it does not write fstab.

For next-boot early mounting, review `/etc/kernel/cmdline`, then opt in to
regeneration of the current kernel's BLS entry:

```sh
sudo KERNEL_INSTALL=1 bash /etc/opt/compress-etc-fstab/bin/install-kernel-bls.sh
```

No step reboots. `/proc/cmdline` remains the immutable arguments of the
current boot; a mismatch there is expected until reboot. Merely rebooting
does **not** regenerate BLS entries. The live mount options reported by
`findmnt` are the evidence for current compression, not `/proc/cmdline`.

## Optional GRUB receiver contribution

[The standalone GRUB receiver](/doc/grub/README.md) owns CONFIG assembly,
the native defaults fragment, and explicit menu regeneration. Compression
owns only `etc/grub-contribution.json`. Selecting `COMPRESS_BOOTLOADER=grub`
joins `install-grub-contribution.sh` to the normal install lane; it registers
that JSON through the receiver's existing `config-remote.mjs` interface,
rebuilding staged output only. Set `COMPRESS_GRUB_RECEIVER` for another
receiver location. Render `grub.etc.pb` first, and use its install/apply actions
when ready. Registration does not publish or regenerate anything live.

Both current hosts keep systemd-boot. On those hosts the contribution file
is inert and the registration action is not composed. There is no GRUB
auto-detection, fallback, or native GRUB installer inside compression anymore.
Superseded rendered GRUB files from the earlier compression-owned experiment
are not automatically pruned; no such native configuration was installed by
this session. Uninstall still does not remove boot parameters.

## Verification and history

- [Real render/CONFIG integration test](/tests/integration/compress.test.py)
  checks nano's policy, explicit root path, pinned Node, multi-mount writes,
   permissions, whitespace, retained subvolume on uninstall, lzo, and GRUB
   producer isolation. [Receiver integration](/tests/integration/grub.test.py)
   verifies the cross-deployment flow. Both use scratch roots, never live fstab.
- [Tool helper tests](/tests/integration/misebin.test.py) exercise sudo-user
  discovery, bad pins, capability failure, real executable resolution, and
  numeric version ordering. [Bin rendering tests](/tests/integration/bin_helpers.test.py)
  verify helper inclusion in actual generated shells.
- Workhorse's fstab repair retained `/root`, changed malformed
  `subvolid=/root` to `subvol=/root`, replaced absent `PARTLABEL=darkstar`
  with `LABEL=darkstar`, and matched its existing `space_cache=v2` state.
- Earlier repository synchronization pushed a temporary `compress-sync` ref
  to nano's checkout and merged it there. That also brought unrelated
  ancestor commits. It was broader than necessary for deploying this policy;
  this pass uses remote Ansible generation and does not repeat it.
