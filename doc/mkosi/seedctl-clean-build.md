---
type: Guide
title: Build two clean desktop seed generations
description: Debian package and toolkit inputs, pinned only where a value is present and otherwise resolved at prepare time; local mkosi build from the rolling Debian mirror, Btrfs lineage, an optional golden image with its own boot gate, Debian's own apt sources with a switched-off cacher, and boot-bundle handoff for seedctl rehearsals.
resource: /doc/mkosi/seedctl-clean-build.md
status: active
generated: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-22}
modified: {by: 'model:zai-coding-plan/glm-5.4', at: 2026-11-27}
sources:
  - resource: 'opencode://ses_ddfa27412ffekXEt1J15sZdAkX'
    title: The 2026-11-28 mount-unit scratch run and the homed storage default through the image seam
  - resource: 'opencode://ses_de177ffe2ffefDcX8ZldZI0L2K'
    title: Third pass on the recipe; the rolling mirror instead of a snapshot archive, pinning made a capability, the golden image an optional step, the image's apt sources, and the scratch run that verified them
  - resource: 'opencode://ses_de59c51ebffewWBarcY0JWOYEQ'
    title: Second pass on the recipe; the clean tree as a git archive instead of a worktree, prepare safe to run twice, and a partition seed for each run's golden image
  - resource: 'opencode://ses_de9002d93ffefmdhxT82C27yBj'
    title: Seedctl validation lane, build home; canonical run directory under var/builds and the proposed blessed names
  - resource: 'opencode://ses_df9473b47ffeBpmjQRK58D1fUk'
    title: V2 cold-rehearsal and independent stock-service boot evidence
  - resource: 'opencode://ses_e0beb1e55ffeJ20lDaEciOpJeK'
    title: Linked downstream boot evidence and documented the incremental-parent consequence of a seed relay
  - resource: /tests/integration/seedctl-clean-qualification.gpt62sol.md
    title: Clean booted-seed deployment, B-alone verdict, and actual Btrfs relay receipts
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
| OS packages | Debian Forky amd64 from the rolling mirror, `deb.debian.org` | G1 package closure plus one installed Debian Trixie kernel package from the same mirror |
| Kernel | whatever the tree built: `7.3.5+deb14-amd64` on 2026-11-26 | the newest `linux-image-*+deb13-amd64` in the signed Trixie index at prepare time: `6.12.117+deb13-amd64` that day |
| Kernel `.deb` SHA-256 | read from the signed Forky index; APT installs G1 | read at `prepare` from the signed Trixie index and checked against the downloaded file; kept in the run's `inputs/g2.txt` |
| Source | rendered at the `render_commit` of `files/mkosi/seed-clean.pins`, the revision under test | Same base and toolkit |
| Toolkit | the newest GitHub release of mise and the newest release Node marks LTS, each archive checked against its digest before extraction | Inherited unchanged |

**Nothing is pinned unless a value is present.** `files/mkosi/seed-clean.pins`
keeps the shape of the pins: the snapshot, the build date, the render commit,
Node and mise with their digests, and the second kernel's package name. A
line that is commented out is not a pin, and that is how the file ships. When
`prepare` runs, `seed-clean-resolve.py` uses each pin that is present and
derives each that is absent:

- an absent snapshot is the rolling mirror: the build fetches from
  `http://deb.debian.org` with a proxy and from `https://deb.debian.org`
  without one
- an absent build date is the run day
- an absent second kernel is the newest `linux-image-*+deb13-amd64` in the
  signed Trixie main index, by Debian version order
- an absent mise is the newest GitHub release, with the digest GitHub records
  for that release's asset
- an absent node is the newest release that `nodejs.org/dist/index.json`
  marks LTS. Its digest is that release's `SHASUMS256.txt`, which
  `seed-clean.node-release-keys.asc` must have signed: the Node release keys
  as GitHub served them for `nodejs/release-keys`, with the commit recorded
  in the file. A pinned `node_sha256` must equal that signed digest.

The keys are the one trust anchor the recipe carries; refresh them
deliberately. The resolver writes every value, pinned or derived, to the
run's `inputs/resolved.json` with where it came from, how it was chosen and
where its digest came from, and the same values as `KEY=VALUE` lines to
`inputs/resolved.txt`. Every step after `prepare` reads that record and not
the pins file. On 2026-11-27 the unpinned resolve took
`linux-image-6.12.117+deb13-amd64` `6.12.117-1`, mise `2026.11.14` and Node
`26.13.1` with the digest `5c063e46…`: the three the pins had held.

**`render_commit` stays required.** Where the render comes from is being
settled with the operator separately, and that mechanism is not changed here:
the pin is the last commit that changes what the playbook renders, so a
change to the playbook or to `files/` is committed first and the pins file
after it.

**When pinning is worth it.** For two things. To reproduce a recorded run:
copy the values out of its `inputs/resolved.json` into the pins file, and the
same versions are built again; a rolling mirror may have moved under them,
and the InRelease hashes in that record's `suites` say whether it has. To
hold a known-good set while something else moves: a playbook change, a new
kernel or a toolkit under test, against inputs that do not change with it.
Outside those two, a pin hides what a run used, and an unpinned run shows it.

A record that exists is the run's. A second `prepare` checks the recorded
archives again, downloads only what is missing or different, and derives
nothing a second time, so a later day does not move a run that was prepared
already. Inputs of another day are a new run directory.

Until 2026-11-27 every input was pinned. The pins were refreshed on
2026-11-26 from the 2026-11-22 run, which had used snapshot `20261121T000000Z`,
kernels `7.3.4+deb14-amd64` and `6.12.107+deb13-amd64`, mise `2026.11.12` and
Node `24.22.3`; Node moved to `26.13.1`, the current LTS line, at the
operator's choice.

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

The root password is locked on purpose. No passwords or personal keys are
baked. Any unattended guest test needs its own probe/access policy on a
scratch clone, not a credential written to the immutable parent. The later
in-machine desktop provisioning playbook chain
(including source builds such as Umbriel and Vicinae) did not run; it isn't
part of the mkosi tree profile. The pinned toolkit lane supplies the standard
public `mise` binary and private Node path, but extracts verified Node directly
rather than asking mise to resolve and fetch it. The Node archive records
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

From this repository, the commands below give Ansible a tree extracted
from the render commit with `git archive`, and use the current committed
recipe for the host-side steps:

```sh
umask 077
w=$(mktemp -d /usr/local/src/mkosi-git/var/builds/run.XXXXXX)
revision=$(sed -n 's/^render_commit=//p' files/mkosi/seed-clean.pins)
git archive --format=tar --prefix=tree/ "$revision" | tar -xf - -C "$w"
mkdir -p "$HOME/.ansible/private" "$w/tree/private"
```

An archive is the exact tree of the commit: it can be neither dirty nor at
another revision, and it registers nothing in the repository. Until
2026-11-27 the tree was a `git worktree add --detach`, which left a
registration behind at every run; those of `run.NJWsWp`, `run.kGy7hk` and
`run.McTV6g` are still there until someone removes them by hand.
`prepare` checks only that the tree is not a checkout and holds
`mkosi.src.pb`.

`/usr/local/src/mkosi-git/var/builds/` is the canonical scratch root for
builds. The playbook creates it for the rendering user (`DIRS` in
`mkosi.src.pb`). On a host whose install predates that, create it once with
the same owner and mode before the first run:

```sh
sudo install -d -m 0770 -o "$USER" -g "$(id -gn)" /usr/local/src/mkosi-git/var/builds
```

Both clean scripts refuse a run directory anywhere else: it must sit directly
under an `mkosi-git/var/builds/` directory, be named `run.<letters>` and be on
Btrfs. The 2026-11-22 run predates this rule and lives under
`.test-agent/seed-clean-build/`.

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
#APT_PROXY: 'http://127.0.0.1:3142/'
```

The profile carries no version. The recipe passes the resolved Node version and
the locked root password to the render itself, and checks that both arrived.

Uncomment `APT_PROXY` on a host that runs [apt-cacher-rs](/apt-cacher-rs.src.pb)
listening on `127.0.0.1:3142`: the build then fetches from
`http://deb.debian.org`, which is the only scheme the cacher caches, and the
mirror follows the proxy automatically. Without a proxy the mirror is
`https://deb.debian.org`. Either way mkosi 27.1 takes the suite and its
`-updates` from the mirror, and takes `-debug` and `-security` from
`http://deb.debian.org` itself, which it does not mirror. The cacher pays off
across runs only on this rolling mirror: every snapshot timestamp was a new
set of addresses, so nothing it cached was ever asked for again. The proxy
never reaches the image: it is a build-time setting, and the tree built with
the cacher on 2026-11-11 carries no proxy anywhere in its `/etc/apt`. apt also
retries ten times now: one archive once reset its connection four times inside
seven seconds and cost the whole transaction, with apt's default three spent.

```sh
files/mkosi/seed-clean-build.sh prepare "$w" "$w/tree" private/seed-clean.yml
sudo -n files/mkosi/seed-clean-build.sh build "$w" online > "$w/logs/mkosi-desktop-tree.log" 2>&1
sudo -n files/mkosi/seed-clean-install.sh senders "$w" > "$w/logs/senders.log" 2>&1
sudo -n files/mkosi/seed-clean-install.sh image "$w" > "$w/logs/image.log" 2>&1     # optional
sudo -n files/mkosi/seed-clean-install.sh verify "$w" > "$w/logs/verify.log" 2>&1    # optional
sudo -n python3 files/mkosi/seed-clean-evidence.py "$w"
```

`prepare` can be run again in the same run directory, for example after a
failed download or render: it fetches the inputs and renders again, and the
block it adds to `mkosi.images/desktop-tree/mkosi.conf` is there once
afterwards.

**Verification levels.** The optional steps are the levels, and each run's
`handoff.json` says which ran:

- *Iterate* (the default): `prepare`, `build`, `senders`, evidence. About
  fifteen minutes, nine of them the build; the file-metadata gate runs, the
  image and the boot do not.
- *Ship*: add `image` and `verify`. The golden image is made, booted, and
  hashed, and `handoff.json` carries it.
- *Record only*: skip evidence as well and keep the logs.

## Steps

`seed-clean-install.sh` takes a step, and each is safe to run again the way
`prepare` is: complete, it says so and does nothing; interrupted, it removes
its own partial products and makes them again. A step writes its receipt in
`evidence/` last, with nothing attached, and the next step requires it.

| Step | Every run | What it makes |
| --- | --- | --- |
| `senders` | yes | `sender/g1-ro` and `sender/g2-ro`, `bundle-g1` and `bundle-g2`, the full and incremental receive receipts on `receive.raw`, and the package, module and boot evidence. It needs no image |
| `image` | no | the golden `A.raw`: systemd-repart and seedctl provision from `g1-ro` and `bundle-g1`, with this run's seed; provision also lays out the `machine`, `home` and `homed` state sub-volumes and writes the slot's mount units |
| `verify` | no | the VM boot gate: a cold copy booted under OVMF by the guest-proof harness and compared with the pair recorded at provision |
| `seed-clean-evidence.py` | yes | `handoff.json`, after whichever optional steps ran; it may run again after each |

**The golden image is optional.** The senders, the boot bundles, the receive
receipts and the package and module evidence need no image. `handoff.json`
exists and is honest without one: `A` is `null`, `guestBoot` is `null`, and
the generations, the receive receipts, the file-metadata gate and the run's
inputs stand as they are. After `image`, `A` carries the image's path, size,
SHA-256, the recorded pair, the repart seed and the disk id read back from it.

**Where the VM boot gate went.** It belongs to `verify`, which works with or
without a golden image. With one it boots a copy of that image, the stronger
claim: the shippable bytes boot. Without one it provisions a throwaway image
from the same `g1-ro` snapshot and `bundle-g1`, with a seed of its own, boots
that and discards it; `guestBoot.subject` is then `throwaway`, and the claim
is that this run's sender and bundle boot, which is all a golden image of
them could show either way. This was chosen over a throwaway boot in the
every-run path because the raw was asked to be an isolated step: a boot costs
minutes and some 8 GB while the throwaway lasts, and a run that wants the
proof runs one command for it. It was chosen over leaving the gate attached to
the golden image because a run without an image would then have no way to
learn that it boots. The harness refuses root, so `verify` hands it a cold
reflink copy owned by the invoking account and keeps the logs; the copies are
removed after a pass and left after a refusal.

### The image's apt sources

The installed system's `/etc/apt` is mkosi's work, not the recipe's. With apt
in the tree, mkosi 27.1 writes `/etc/apt/sources.list.d/forky.sources` itself,
and always with Debian's own mirror: `http://deb.debian.org/debian` for
`forky` and `forky-updates`, `http://deb.debian.org/debian-security` and
`http://deb.debian.org/debian-debug`, whatever mirror, snapshot or proxy the
build used. The tree of 2026-11-26 was built from a snapshot and carries only
that mirror; the tree of 2026-11-11 was built through the cacher and carries
no proxy. Plain http is Debian's default as well, and the scheme a cacher can
serve.

The recipe adds one file beside them, through the one seam it owns in the
image, the desktop-tree subimage's `mkosi.extra` tree that `prepare` already
writes to: `/etc/apt/apt.conf.d/20apt-cacher-rs`, a copy of
`files/mkosi/seed-clean.apt-cacher-rs`. It is the cacher's own way of being
used, `Acquire::http::Proxy "http://HOST:3142/"`, commented out, with a note
saying what to flip on where apt-cacher-rs serves. The sources stay as they
are then: the cacher is asked for the same Debian addresses. It is an apt.conf
entry and not a second sources list because apt-cacher-rs is a proxy and
documents no other way to be addressed, and a sources list naming it would
repeat the canonical one and drift from it. The file sorts before `30proxy`,
the name the fleet's client lane installs, so a pushed snippet wins if the
two are ever both on.

The same seam carries `/etc/systemd/homed.conf`, a copy of
`files/mkosi/seed-clean.homed.conf`: `[Home] DefaultStorage=subvolume`, so
homed homes are sub-volumes of the persistent `home` store rather than the
LUKS an unencrypted `/home` would otherwise default to (homed.conf(5); LUKS
stays a per-user choice through `homectl create --storage=luks`). The
setting is inert in this image because the `systemd-homed` package is not
installed: the tree's package manifest has `systemd` and `libpam-systemd`
but no homed. When the provisioning chain adds the package, Debian's preset
enables `systemd-homed.service` and `systemd-homed-activate.service` by
default, so no enable action is needed beside installing it, and the file
then governs new homes immediately.

The evidence step checks the built tree before it writes `handoff.json` and
refuses otherwise: every source URI is Debian's own, no active line under
`/etc/apt` names a proxy, a snapshot or the cacher's port, and the cacher file
is comments alone. `handoff.json` carries the finding as `aptSources`.

`image` partitions with a seed that is new for each run.
Without one, `systemd-repart` takes the build host's machine ID as the seed
and derives the GPT disk id, the partition ids and the file system UUIDs from
it, which is why both images of 2026-11-26, in `run.kGy7hk` and `run.McTV6g`,
have the disk id `451ad068-d719-42a6-a2f0-77e0b6089a02` and the same ids and
UUIDs after it; two such images cannot be attached at once. The seed is drawn
from the kernel, kept in `inputs/repart-seed` and written to `handoff.json`
as `A.repartSeed`, beside the disk id read back from the image as
`A.diskUuid`. The two retained images keep their shared ids. seedctl's
`identity` command is unrelated: it clears machine identity on an offline
clone, the machine ID, host keys and what first boot regenerates, and leaves
block ids alone.
The real build uses native-root `image.sh desktop-tree`, no incremental
root cache, and a fresh run-specific package cache; APT validates Debian's
signed indexes. Pre-fetching does not loosen the package pins. If the desktop
APT transaction is stuck on its downloads, preserve the exact no-locking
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
tries the official Debian CDN for exact matching bytes and then the address the
run built from, and records the transport used. Stop the stalled build,
let it exit, preserve its log, then run `build "$w" locked-cache` to reconstruct
the same image with those run-local packages and indexes. Don't reuse archives
or metadata from a different run. An offline APT transaction is not a networkless
build: pinned upstream toolkit assets are still fetched by the postinst.

### Proposed blessed names under `builds/`

A proposal awaiting the operator (2026-11-26). Nothing has been moved.

| Directory under `var/` | What it holds | Owner, last change | Proposal |
| --- | --- | --- | --- |
| `builds/run.*` | One clean-build run each: inputs, private render, build workspace, logs, evidence | created by the playbook | The blessed scratch root (this guide) |
| `scratch-basetrees/trial0-sol-20261116-e19a15c7` | One trial base tree from the 2026-11-16 work | rektide, 2026-11-16 | Leave as historical evidence; future base trees go under `builds/basetrees/<name>` |
| `kernel-sync-trial/` | Working files of the 2026-11-17 kernel-sync trial: boot payloads, deltas, package lists | root, 2026-11-17 | Leave as evidence; future trials under `builds/trials/<name>` |
| `deploy/20261118/` | Scratch of the 2026-11-18 USB deployment | root, 2026-11-18 | Stays: a deployment is not a build |
| `qemu/<run>` | OVMF run directories, owned by `qemu.sh` | root, 2026-11-18 | Stays; see [qemu.md](/doc/mkosi/qemu.md) |
| `tmp/` | Temporary space the playbook's `image.sh` creates | rektide, 2026-11-02 | Stays |
| `output/`, `cache/`, `package-cache/` | mkosi's own output and caches | rektide | Stays; named by `mkosi.conf` |
| `replication/<name>/<date>` | Retained read-only send parents | root, 2026-11-18 | Stays; a deliverable, never scratch |

Sizes were not measured: `btrfs filesystem du -s` over this tree ran for
more than two minutes and was abandoned, and a `du` sum misleads here.

## Handoff and boundaries

Successful `handoff.json` names both sender snapshots, the two bundles and
exact entry names, each observed installed package manifest and complete
dependency lock, each boot manifest, receipts for real full and incremental
receives, the run's resolved inputs, and A when a golden image was made: its
installed pair and original image checksum. Read
it with `sudo` if needed; the run is private. Use A as a golden image: don't
boot or modify the original. Reflink a writable copy for QEMU. Keep both
sender RO siblings and A's retained `replication/g1-ro`; downstream B's receive
must match G1's stream identity for the incremental transfer. Filesystem and
subvolume identities differ if a scratch volume is recreated; use the exact
recorded epochs for a test run, not an example from earlier qualification.

### Recorded clean run

The 2026-11-22 run is `.test-agent/seed-clean-build/run.NJWsWp/`. About
363 GiB was available at the start. The isolated Ansible render used the
unmodified `3e3e5d07` checkout; the only source substitution was the newer
toolkit postinst, rendered with `24.22.3` exactly as at the declared fix
commit. The final mkosi invocation used signed snapshot metadata and the
`locked-cache` lane. The initial online desktop package transaction stalled
with 2,031 archives not yet present after the dependency solve. The prefetch
receipt records all 2,031 SHA-256-checked files; neither retry reused a root
cache. The disposable install-stage attempts kept under `first-install-attempt/`
and `second-install-attempt/` were not used as inputs.

Mkosi completed with 2,115 installed desktop packages; G2 had 2,116 (one
additional kernel package, no removals). Its native generic initrd package
transaction recorded 95 packages, including build-only inputs later stripped.
The two Type-1 manifests validate both kernel paths and ordered initrds;
the G1 manifest also matches against G2 unchanged. The sibling origin was
`b1567176-bb0b-d649-9dce-3e7fcd5368a7`. The two scratch transfer receipts
record a 7,138,774,482-byte full G1 stream and a **119,605,939-byte incremental
G2 stream**, both plain Btrfs protocol 2. The latter's actual header names G1
stream UUID `3cfdaf28-50b2-8e45-8c2c-4bff1a912bdc` as parent and preserves G2
stream UUID `953915d9-5e2f-a34b-91e7-4dbdb9c396be` on the RO receive. Both
kernel module trees match their SHA-256 inventories on that receive.

Seedctl provisioned `A.raw` and read back Btrfs default ID `257`
(`root/desktop/amd64/20261122-clean`) and sole ESP pin
`debian-7.3.4+deb14-amd64.conf`. Its retained RO `replication/g1-ro` has
the same G1 stream identity. Use the existing hashes rather than guessing
whether a later writable clone still matches the golden disk. Ansible syntax,
four focused toolkit tests, and document checks also passed.

The installation phase mounts only loops backed by the two new run-local
sparse images in a private namespace and detaches them before returning.
APT lock files pin actual installed packages and build-stage initrd inputs;
module and bundle digests are read back independently. UUID assignment,
maintainer scripts, and image timestamps are not normalized for byte-for-byte
output and no bit reproducibility is claimed. No Secure Boot, ARM64, physical
USB or physical power-loss qualification was attempted. The caller owns guest
boot, A→B provisioning, bridge testing, and update/rollback verdicts.

### The 2026-11-26 run

The refreshed pins were exercised in `/usr/local/src/mkosi-git/var/builds/run.McTV6g`:
build in 7 minutes 24 seconds, install in 9 minutes 33 seconds, and an evidence
step that passed its file-metadata gate, with 170,634 files compared for G1 and
4,254 for G2. `handoff.json` names source commit `afc78053` and kernels
`7.3.5+deb14-amd64` and `6.12.117+deb13-amd64`. A reflinked copy of `A.raw`
booted under OVMF and matched the pair recorded at install. Its golden image and
parents then provisioned the 64G USB stick; the
[validation log](/design/seedctl/validation-log.md) has each step and the
[findings](/design/seedctl/findings0.glm54.md) fold them up.

An earlier run of the same day, `run.kGy7hk`, was built before the build's umask
was corrected and is kept as the record of thirteen root-only files. Do not ship
from it. Neither run needed the prefetch lane: one build failed on a single
connection reset, and its second attempt reused the run's package cache.

### The 2026-11-27 scratch run

A scratch run exercised the four changes end to end and was removed
afterwards: nothing mounted, no loop device and no worktree were left, and
the two retained runs were not touched. Its profile set `APT_PROXY` to
`http://127.0.0.1:3142/`; its tree was the archive of `afc78053`; and every
input but the render commit resolved unpinned: Node `26.13.1`, the newest LTS
release, with the digest of its signed list; mise `2026.11.14`, with the
digest GitHub records; `linux-image-6.12.117+deb13-amd64` `6.12.117-1`, the
newest in the signed Trixie index; date `20261127`; the rolling mirror over
http.

| Step | Wall time | Result |
| --- | --- | --- |
| `prepare` | 2 min 30 s | inputs resolved and verified, the tree rendered |
| `prepare` again | 2 min 12 s | the same record, nothing fetched, rendered again |
| `build` | 9 min 08 s | 2,109 packages in G1's dependency lock |
| `senders` | 2 min 41 s | `g1-ro`, `g2-ro`, both bundles, both receive receipts |
| `verify`, no golden image | 6 min 00 s | a throwaway image provisioned and booted under OVMF, then discarded: PASS |
| evidence | 54 s | `handoff.json` with `A` null and `guestBoot.subject` `throwaway` |
| `image` | 1 min 25 s | `A.raw`, disk id `6865dc59…` |
| `image` again, receipt removed | 4 min 40 s | made again whole, with the same seed and disk id |
| `verify`, golden image | 4 min 23 s | a cold copy booted: PASS, bound to that `A.raw` |
| evidence | 2 min 03 s | `handoff.json` with `A` and the boot |

The file-metadata gate compared 170,614 files for G1 and 4,254 for G2 and
found none owner-only and none with a lost privilege bit. Complete, `senders`
and `image` run again in no time and say so. The built tree's `/etc/apt`
carried mkosi's four stanzas on `http://deb.debian.org`, the recipe's
`20apt-cacher-rs` at mode `0644` with nothing active in it, and no other
mention of a proxy.

The cacher: in the build window its journal has 6,419 lines, all for
`deb.debian.org`. It downloaded 2,138 files from the mirror and served them
(2,135 finished, 1,707 MB, in 2 min 20 s) and served 4 from cache. That was
its first pass at the rolling mirror's current pool, so this run does not
show the payoff across builds. It does show a second ask being served from
cache: `prepare` asked for four Debian files some minutes after a trial of the
resolver had, and all four came from the cache.

The run found two defects, each fixed in its own commit: the build's mirror
check misread a bash substitution (`9e1b4506`), and the mounted provision
after the split was given three handles where it takes five (`4b07922f`).

### The 2026-11-28 mount-unit scratch run

A scratch run of the mount-unit policy — the slot's persistent mounts as
systemd units instead of fstab entries — went through `prepare`, `build`,
`senders`, `image`, `verify` and the evidence step, and was removed
afterwards. Its tree was archived from the mount-unit commits rather than
the pins' `render_commit` (a pins refresh belongs to the lane owner), so the
guest toolkit inside the image carried the new seedctl too. `prepare`
resolved Node `26.13.1`, mise `2026.11.14` and date `20261128` unpinned over
the cacher, and wrote the new `/etc/systemd/homed.conf` (sub-volume homes)
through the mkosi.extra seam beside the cacher entry; the build carried it
into the tree at mode `0644`. `image` provisioned the golden `A.raw` with
the `machine`, `home` and `homed` sub-volumes beside the slot, the shrunken
root-and-swap fstab, and the nine mount units with their enablement
symlinks in the slot, the machine store seeded from the slot's `/opt`.
`verify` booted a cold copy under OVMF: **PASS**, with the harness's new
qualification-mount read-out showing all nine units `loaded`/`active` and
findmnt showing `/opt`, `/srv`, `/var/local` and `/etc/opt` on
`nvme0n1p4[/machine/…]`, `/home` on `nvme0n1p4[/home]` with
`nosuid,nodev`, and `/var/lib/systemd/home` on `nvme0n1p4[/homed]` with
`nosuid,nodev,noexec` — the binds inheriting `compress=zstd:3` from the
staging mount. The serial log, `handoff.json` and the run directory were
removed with the run; the two retained runs were not touched.

### Updating B after A installs it

**Boot verdict:** The unmodified clean build passed A→B provision and B-alone
first boot. The [cold-bound v2 follow-up](/tests/integration/seedctl-clean-qualification.gpt62sol.md#cold-bound-v2-derivative-without-service-masks)
uses a fresh derivative with only the updated toolkit: Samba and TuneD are
neither masked nor reconfigured. The real one-command rehearsal passed with
the old EFI entry and kernel on the new root, and its receipt authorized
selection on the untouched prepared B. B booted G2 alone (ID 259, kernel
`6.12.107+deb13-amd64`) under its normal pin with all three stock services
running. Rollback from that booted disk accepted the ordinary generated
files written by Samba and TuneD, and B booted G1 alone again (ID 257,
kernel `7.3.4+deb14-amd64`). Both normal boots preserved machine identity
and declared device configuration. The older V4 run with three service
masks is retained as historical v1 evidence; those masks are not a v2 requirement.
See the [operator procedure](/doc/mkosi/seedctl-update.md#rehearse-the-bridge-then-select).

The [downstream guest run](/tests/integration/seedctl-clean-qualification.gpt62sol.md) booted a copy of A, installed B from one saved plan, and booted B alone. Keep A's retained G1 if it will continue distributing updates. When A sends its received G1 to B, the stream UUID is preserved, but B sees **A's send transaction**, not the original builder's. Consequently B rejected a direct G1→G2 delta from the builder. The verified route was builder → A (or its cold copy) → B, with each sender using its own matching G1 parent. Both source subvolumes stayed read-only; the relay used a writable filesystem mount so Linux could start the send. This allowed B to receive G2 without changing its selected G1 slot.
