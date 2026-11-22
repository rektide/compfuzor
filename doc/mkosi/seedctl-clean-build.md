---
type: Guide
title: Build two clean desktop seed generations
description: Pinned Debian package and toolkit inputs, local mkosi build, Btrfs lineage, and boot-bundle handoff for seedctl rehearsals.
resource: /doc/mkosi/seedctl-clean-build.md
status: active
generated: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-22}
sources:
  - resource: 'opencode://ses_dfa813a11ffeXWuc3UZh6fbajO'
    title: Clean desktop-tree mkosi build, archive verification, native transfers, and handoff
  - resource: /doc/mkosi/toolkit.md
    title: Shared image toolkit, native directory profile, and provisioning semantics
  - resource: /design/seedctl/pair0.gpt62sol.md
    title: First-pair validation and previous minimal qualification
  - resource: /design/seedctl/update0.gpt62sol.md
    title: Update and bridge evidence requirements
---

# Build two clean desktop seed generations

This build replaces the older minimal fixture for qualification. It uses the
repo's rendered **`desktop-tree`** mkosi profile, its Btrfs subvolume output,
all its desktop pkgsets, and the [shared guest toolkit](/doc/mkosi/toolkit.md).
`desktop-tree` is an
OS tree, not a deployed disk. A is made from that tree with the seedctl GPT
layout, first-install pair writer, and retained read-only receive. G2 is an
incremental transport source, not a standalone second mkosi build.

## Inputs and scope

| Input | G1 | G2 |
| --- | --- | --- |
| OS packages | Debian Forky amd64 from `20261121T000000Z` at `snapshot.debian.org` | G1 package closure plus one installed Debian Trixie kernel package from the same snapshot timestamp |
| Kernel | `7.3.4+deb14-amd64`, `linux-image-7.3.4+deb14-amd64` `7.3.4-1` | `6.12.107+deb13-amd64`, `linux-image-6.12.107+deb13-amd64` `6.12.107-1` |
| Kernel `.deb` SHA-256 | `c72ef341ed82cc4db5f8db150f968c088af507b624f06edba8eb9c8195e105e8` | `7794643cf4560de2a7e3b069e8ca8511ad2a568d652ea285f0fe051f79bc9e99` |
| Source | `3e3e5d07` plus the digest-locked toolkit input change, `fbcbeca07e12ac78f93ae370c2728e23e288c4a8` | Same base and toolkit |
| Toolkit | Official mise `2026.11.12`, Node `24.22.3`, archive digests checked prior to extraction | Inherited unchanged |

G2's kernel version is intentionally older: generation order is not version
order. Using a stable archived distribution package gives an independent real
release without rolling the Forky userspace backward. G2 **retains G1's kernel
and module bytes** for the old-entry/new-root bridge. The two RO snapshots
are siblings of one mkosi tree; only the G2 sibling is modified before making
it read-only. The builder's running kernel is not an input; no host `/boot`,
host `/lib/modules`, inherited seed, previous `.test-agent` product or USB is
used.

The tree's boot settings select mkosi's native **split Type-1** path instead of
the default UKI path, with host-module inclusion disabled. Generation bundles
copy the kernel and ordered initrds but omit all cmdline options; root discovery
uses the GPT/EFI systemd generator. G2 keeps the generic image-built initrd
userspace and early microcode, with a new module overlay from the distribution
package installed in its own tree. Both bundles are separately checked by
`seedctl`'s real parser and closure inspector. These checks do not establish
successful EFI boot or lifecycle behavior.

The root password is locked on purpose. No local keyboard login or personal
keys are baked. The later in-machine desktop provisioning playbook chain
(including source builds such as Umbriel and Vicinae) did not run; it isn't
part of the mkosi tree profile. The pinned toolkit lane supplies the standard
public `mise` binary and private Node path, but extracts verified Node directly
rather than asking mise to resolve and fetch it. The signed archive records
the upstream packager's UID; the install stage verifies the runtime binary
against the same archive and makes that subtree root-owned before taking
either snapshot. On mkosi 27.1 the image wrapper
also schedules the default `oci` dependency; it is an unused sibling output,
not a source for A or G2.

## Reproduce in a fresh Btrfs directory

Use native root for the mkosi build and installation phases, ordinary user
for rendering, and a host with Btrfs, loop devices, mkosi 27.1, the Debian
archive keyring, Ansible, systemd-repart, and the usual `btrfs`, `cpio`, `xz`,
`zstd`, `lsinitramfs`, `curl`, `gpgv`, and Python tools already available.
Do not reconfigure the host to run this recipe. It does not install products
into the shared host. Reserve **80 GiB free on Btrfs** including workspaces,
archives, and retention/testing headroom. A is a **32 GiB logical** sparse
image and the independent stream receiver a **24 GiB logical** sparse image.
No physical device may be passed to either script.

From this repository, the commands below use an exact clean checkout for
Ansible and the current committed recipe for the host-side steps:

```sh
umask 077
mkdir -p .test-agent/seed-clean-build
w=$(mktemp -d "$PWD/.test-agent/seed-clean-build/run.XXXXXX")
revision=fbcbeca07e12ac78f93ae370c2728e23e288c4a8
git worktree add --detach "$w/tree" "$revision"
mkdir -p "$HOME/.ansible/private" "$w/tree/private"
```

Create a mode-`0600` profile in `~/.ansible/private/` and symlink it as
`$w/tree/private/seed-clean.yml`; set `SRCS_DIR` and `ETCS_DIR` to the new
run's absolute `src/` and `etc/` paths. Also include:

```yaml
USERMODE: true
PKGS_BYPASS: true
APT_BYPASS: true
REPO_BYPASS: true
GIT_BYPASS: true
MODULES_BYPASS: true
SYSTEMD_INSTALL_BYPASS: true
SYSTEMD_THUNK_BYPASS: true
LINKS_BYPASS: true
GLOBAL_BINS_BYPASS: true
BINS_RUN_BYPASS: true
APT_PROXY: ''
MKOSI_TOOLKIT_NODE: '24.22.3'
password: 'hashed:!'
```

```sh
files/mkosi/seed-clean-build.sh prepare "$w" "$w/tree" private/seed-clean.yml
sudo -n files/mkosi/seed-clean-build.sh build "$w" online > "$w/logs/mkosi-desktop-tree.log" 2>&1
sudo -n files/mkosi/seed-clean-install.sh "$w" > "$w/logs/install.log" 2>&1
sudo -n python3 files/mkosi/seed-clean-evidence.py "$w" "$revision"
```

The real build uses native-root `image.sh desktop-tree`, no incremental
root cache, and a fresh run-specific package cache; APT validates Debian's
signed indexes. Pre-fetching does not loosen the package pins. If the desktop
APT transaction is stuck on snapshot transport, preserve the exact no-locking
`apt-get … --print-uris -qq` output from that transaction's namespace as
`$w/inputs/g1-apt-uris.txt`. For the inspected `apt-get` PID from **this** mkosi
run (not a host package process):

```sh
sudo -n python3 - "$apt_pid" > "$w/inputs/g1-apt-uris.txt" <<'PY'
import subprocess, sys
from pathlib import Path
p = sys.argv[1]
args = Path(f'/proc/{p}/cmdline').read_bytes().decode().strip('\0').split('\0')
assert args[0] == 'apt-get' and 'Debug::NoLocking=true' in args
subprocess.run(['nsenter', '-t', p, '-m', '-r', '-w', '--', 'env', 'APT_CONFIG=/etc/apt.conf',
                'LC_ALL=C', '/usr/bin/apt-get', *args[1:], '--print-uris', '-qq'], check=True)
PY
sudo -n python3 files/mkosi/seed-clean-prefetch.py "$w"
```

The prefetcher matches all requested files to SHA-256 in the verified indexes,
tries the official Debian CDN for exact matching bytes (then the CDN snapshot
or original snapshot), and records the transport used. Stop the stalled build,
let it exit, preserve its log, then run `build "$w" locked-cache` to reconstruct
the same image with those run-local packages and indexes. Don't reuse archives
or metadata from a different run. An offline APT transaction is not a networkless
build: pinned upstream toolkit assets are still fetched by the postinst.

## Handoff and boundaries

Successful `handoff.json` names A, both sender snapshots, the two bundles
and exact entry names, each observed installed package manifest and complete
dependency lock, each boot manifest, and receipts for real full and incremental
receives. It includes A's installed pair and original image checksum. Read
it with `sudo` if needed; the run is private. Use A as a golden image: don't
boot or modify the original. Reflink a writable copy for QEMU. Keep both
sender RO siblings and A's retained `replication/g1-ro`; downstream B's receive
must match G1's stream identity for the incremental transfer. Filesystem and
subvolume identities differ if a scratch volume is recreated; use the exact
recorded epochs for a test run, not an example from earlier qualification.

The installation phase mounts only loops backed by the two new run-local
sparse images in a private namespace and detaches them before returning.
APT lock files pin actual installed packages and build-stage initrd inputs;
module and bundle digests are read back independently. UUID assignment,
maintainer scripts, and image timestamps are not normalized for byte-for-byte
output and no bit reproducibility is claimed. No Secure Boot, ARM64, physical
USB or physical power-loss qualification was attempted. The caller owns guest
boot, A→B provisioning, bridge testing, and update/rollback verdicts.
