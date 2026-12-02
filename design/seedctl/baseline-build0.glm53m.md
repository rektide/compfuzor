---
type: Report
title: Opening baseline - measured headless playground build
description: Assessed the actual mkosi/seedctl baseline, built and sealed a small reproducible headless Debian base for nspawn and guest-local Ansible, probed it with real seedctl commands and an nspawn boot, and identified the deadline-scheduler sample for the next builders.
resource: /design/seedctl/baseline-build0.glm53m.md
status: draft
generated: {by: 'model:zai-coding-plan/glm-5.3#max', at: '2026-12-02'}
sources:
  - {resource: 'opencode://ses_dc7872b5ffeJgTfZNbdw68l8A', title: 'Opening baseline build: render, build, seal, seedctl probes and nspawn boot of the headless playground'}
  - {resource: /design/seedctl/reimpl-build-plan0.gpt62ast.md, title: 'Current commission (headless playground) and landing order'}
  - {resource: /design/seedctl/reimpl-reading-guide0.gpt62sol.md, title: 'Four operator jobs and reading order'}
  - {resource: /design/seedctl/unified-seedctl0.gem4.md, title: 'Destination architecture for the unified seedctl'}
  - {resource: /doc/mkosi/seedctl-built.md, title: 'Existing qualification evidence and what is historical'}
  - {resource: /kernel-io-scheduler.etc.pb, title: 'Deadline-scheduler sample play for the next builder'}
  - {resource: /files/mkosi/seedbuild.ts, title: 'Build lane exercised for the console variant'}
---

# Opening baseline: the headless playground

This is the opening baseline build of the [current commission](/design/seedctl/reimpl-build-plan0.gpt62ast.md#current-commission-headless-playground-and-check-in):
**G built and measured the baseline first**. Steering supersedes the desktop
and qualification acceptance in the longer direction: this is a discovery
playground, not a release candidate, and the old desktop/USB proof did not
drive it. Nothing here begins the two parallel builds: no composed workbench
was provisioned (Sol high's lane), no Btrfs toolkit was assembled (Sol xhigh's
lane), and no capture, spawn or release-candidate work was attempted.

Everything below ran from the compfuzor checkout at revision
`6475e085da2510eeebf403581aa6b5c6792c6b85` (change `qnpxumlp`, "Gate seedctl
implementation on a small headless playground review", working copy clean) in
private scratch under `.test-agent/seedctl-baseline0/`. No global installs, no
physical disk, no writes outside that scratch and the seedctl probes' own
read-only observations.

## What the baseline actually is

- **The deployed `/usr/local/src/mkosi-git` render is stale.** Its `bin/`
  (Nov 18) still carries the superseded names (`build.sh`, `image.sh`,
  `install.sh`, `slot.sh`, `stamp.sh`, `status.sh`, `tree-install`,
  `tree-replicate`, `target-sync`) and has **no `seedctl` or `seedbuild.ts`**.
  The checkout's `mkosi.src.pb` BINS list has moved on. Treat the deployed
  render as a historical lane; do not preserve those bin names.
- **The checkout's lanes work.** Rendering `mkosi.src.pb` with private
  `SRCS_DIR`/`ETCS_DIR` (the private-profile recipe the November clean-build
  runs already used) plus the bypass set produced a complete private kit in
  ~110 s: `bin/{seedctl,seedbuild.ts,machine-install.ts,...}`, the ETC config
  graph, and the toolkit payload (seedctl sources, repart, mount-options).
- **Host facts that bound the work:** `/usr/bin/mkosi` is 27.1 (the distro
  build — it cannot even print `--version` unprivileged here because
  `mkosi/resources/__pycache__` is root-only; it works under sudo, and the
  build lane runs as root anyway). The git checkout at
  `/usr/local/src/mkosi-git/repo` reports mkosi 28~devel. The host has
  passwordless sudo, the apt-cacher at `127.0.0.1:3142` is up, node 26.13.1
  (mise) and `/usr/bin/node` v26.12.0 (type-stripping capable) exist, and
  `/` is Btrfs with ~130 G free.
- **What exists from history:** a 9.9 G `mkosi-desktop-tree` in the deployed
  install's `var/output/` (Nov 11, provisioned through the old lane, no
  seedctl) and the Nov 26 clean-build runs (`var/builds/run.McTV6g`,
  `run.kGy7hk`) with their OVMF evidence. Per the steering, none of this
  drives the experiment; it is context, not acceptance.

## What I built

**Lane:** the existing non-desktop `mkosi.images/console` subimage —
`Format=directory`, btrfs profile (`UseSubvolumes=yes`), no repart/GPT, no
desktop pkgsets. Size is controlled purely by `CONSOLE_PKGSETS` at render
time; no file in the checkout was edited to build this.

**Package selection:** `CONSOLE_PKGSETS=["BASE","ZIM_HOST_PREREQS"]`.
`BASE` (222 pkgs) already carries systemd, openssh-server, btrfs-progs, git,
jq, zsh, sudo, tmux; `ZIM_HOST_PREREQS` adds only `ansible` (its zsh/git/jq
dedupe away). That is the whole delta for guest-local Ansible. `BASE_amd64`
(kernel, headers, microcode) was deliberately **excluded**: an nspawn
playground runs on the host kernel, and this cut keeps the tree at 2.2 G
instead of ~2.8–3 G. Any firmware-bootable lane adds it back as one pkgset
entry.

**Exact invocation** (from the compfuzor checkout, scratch `S` =
`/home/rektide/src/compfuzor/.test-agent/seedctl-baseline0`):

```sh
# 1. Private render (unprivileged). Extra vars are a JSON file — see the trap below.
ANSIBLE_HOME=$S/ansible-home TMPDIR=$S/tmp ansible-playbook -i 'localhost,' -c local \
  mkosi.src.pb -e @$S/render-extra.json
# render-extra.json: SRCS_DIR/ETCS_DIR -> $S, USERMODE+the usual bypass set,
# CONSOLE_PKGSETS=["BASE","ZIM_HOST_PREREQS"], password=seedplay

# 2. Private repart renderer (seedbuild execs it; the global /opt copy would write global var/)
cp -a $S/etc/mkosi-git/mkosi.toolkit/mkosi.extra/opt/repart-main/. $S/host-repart/
printf '#!/bin/sh\nexec "<node26>" "$S/host-repart/bin/repart.ts" "$@"\n' > $S/host-repart/bin/repart

# 3. Build (native root, ~2 min warm cacher)
sudo env PATH=<node26dir>:/usr/sbin:/usr/bin:/sbin:/bin TMPDIR=$S/tmp \
  REPART_DIR=$S/host-repart $S/src/mkosi-git/bin/seedbuild.ts build console
```

Reproducibility trap worth recording: `-e 'CONSOLE_PKGSETS=["BASE",...]'`
passes a **string** through this machinery and the Jinja loop iterates its
characters, silently rendering empty `Packages=` lines (the render still
succeeds). `-e @file.json` parses a real list. Anyone re-rendering a pkgset
override should check the rendered `mkosi.images/console/mkosi.conf`.

**Artifacts and sizes:**

| Artifact | Path | Size |
|---|---|---|
| Working OS tree (btrfs subvol) | `$S/src/mkosi-git/var/output/mkosi-console` | 2.2 G apparent (`btrfs filesystem du`: 1.51 GiB shared set) |
| **Immutable baseline** (RO snapshot) | `$S/baseline/20261202-ro` | 0 B exclusive — pure CoW of the tree |
| Default oci rider | `$S/src/mkosi-git/var/output/mkosi-oci` | 41 M |
| Rendered kit (ETC + bins) | `$S/etc/mkosi-git`, `$S/src/mkosi-git/bin` | ~15 M |

- 465 packages installed (226 direct + deps), Debian forky/sid.
- Size is dominated by `BASE`: `/usr/lib` 849 M of which **`/usr/lib/firmware`
  520 M**; `/usr/share` 446 M. The small floor of any house image is `BASE`,
  not the tier: getting smaller is a decision inside `BASE` (firmware,
  arch-test, criu…), not a tier knob.
- `mkosi.postinst` fetched **mise 2026.12.1** from GitHub during the build
  (`/usr/local/bin/mise`): the console lane needs GitHub at build time even
  with the apt cacher. That is a real network dependency to know about.
- The build took ~110 s (render) + ~2 min (build, warm cacher; 487 deb fetches
  served by the local cacher).

**Independent copies:**

- Writable child on any Btrfs (the intended next-builder entry point):
  `sudo btrfs subvolume snapshot $S/baseline/20261202-ro <work>/os`
- Cross-filesystem: `sudo btrfs send $S/baseline/20261202-ro | sudo btrfs receive <dest>`
- Full independent rebuild: the invocations above at the pinned revision with
  `$S/render-extra.json` (mkosi is not bit-reproducible; the pinned revision +
  rendered config + cacher give equivalent trees, not identical bytes).

**Includes / excludes:**

| In | Out |
|---|---|
| systemd (bootable to multi-user), openssh-server with `ssh.socket` preset enabled | any desktop/X/Wayland pkgset |
| `ansible` 2.22.0 (core), git, jq, zsh — the in-guest play prerequisites | kernel, headers, microcode (`BASE_amd64`) — not needed under nspawn |
| btrfs-progs, sudo, tmux, curl, standard BASE CLI fleet | compfuzor toolkit, Node, seedctl binaries in the OS (Sol xhigh's lane owns that) |
| fresh clone identity: `machine-id` = `uninitialized\n`, **8 build-time SSH host keys present**, D-Bus machine-id present | any provision play run (`etc/provision/mkosi-console` not executed), fstab/mount units, ESP/boot loader |

## Verification and limits

All commands ran through the rendered kit (`$S/src/mkosi-git/bin/seedctl`,
which execs the ETC copy of `files/seedctl/cli.ts` with host node 26):

| Check | Result |
|---|---|
| `machine-install.ts check-tree TREE` | **passed** the Debian metadata assertions (root:root dirs, shadow 0640:42, su/passwd 4755, sudoers 0440) — the build is native-root-correct |
| `seedctl identity plan --root TREE --json` | exit 0, read-only report: would write machine-id in place; found 8 SSH host keys + 1 D-Bus machine-id; status `planned` |
| `seedctl identity plan --root baseline/20261202-ro` | exit 0; correctly reports "Target is read-only; arm needs a writable clone" |
| `seedctl status --live` | exit 0 on this workstation: kernel 7.3.0-debplus.2, btrfs root, booted entry == loader default; **limit:** unprivileged `btrfs subvolume get-default` fails (`Operation not permitted`), so the Btrfs default reports unknown and one stderr ERROR line escapes |
| `seedctl discover --json`, `firstboot list` | exit 0; real inventories (disks, live root, firstboot catalog) |
| `btrfs property get baseline ro` → `ro=true`; write attempt → `Read-only file system` | the baseline is verifiably immutable |

**Lightweight boot (nspawn, not OVMF/USB):**
`sudo systemd-nspawn --boot --directory=... --machine=seedplay0 --private-network --register=no`
driven over a pty (`$S/boot-probe.py`, log `$S/logs/boot-console.log`):

- root login with the rendered playground password succeeded; Debian
  forky/sid; `systemd-detect-virt` → systemd-nspawn.
- **`systemctl is-system-running` → `degraded`**, sole failed unit
  `xfs_healer@-.service` (xfsprogs ships it; the container root is not XFS).
  This is the plain-mkosi-tree behavior that motivates the existing
  `configureSlot` healer *mask* in the seedctl lanes — observed here from the
  unconfigured side.
- `ansible [core 2.22.0]` and `openssh-server` dpkg-verified in-guest;
  `ssh.socket` **enabled** (preset) and **active** inside the private network
  namespace (no host port collision because of `--private-network`).
- First boot generated a fresh machine-id in the working tree
  (`57155e0a…`); the RO baseline still carries `uninitialized\n`.
- Scheduler sample safety verified live: host disks are readable through the
  container's `/sys` (`/sys/block/*/queue/scheduler: none [mq-deadline]`) and
  an in-guest write attempt was **refused: "Read-only file system"** — the
  host scheduler was not touched, and nspawn's read-only sysfs makes the
  sysfs-mutating half of the scheduler play structurally inert in the
  playground.
- `/opt/compfuzor-toolkit` absent in the OS, as the console lane intends.
- Honest harness note: the driver closed the console pty right after sending
  `poweroff`, so systemd-nspawn exited 1 (teardown artifact of my script, not
  a guest failure — every in-guest probe completed and echoed its rc).

**Not tested here (and not claimed):** any QEMU/OVMF boot, ESP/bootloader
closure (no kernel in this tree), the provision lane itself, capture/spawn
update paths, physical media. The [guest-proof harness](/tests/integration/seedctl-guest-proof.md)
remains the tool for those, per the plan — deliberately not exercised.

## The deadline-scheduler sample for the next builder

[`kernel-io-scheduler.etc.pb`](/kernel-io-scheduler.etc.pb) is the first
candidate play. What it actually is:

- `IO_SCHEDULER=mq-deadline` (validated enum: mq-deadline/none/kyber/bfq),
  recorded in `ENV_LIST` so reruns keep the parameter; `STATUSES` registers
  `status-io-scheduler.sh` (exit 1 on drift, 2 on error).
- Persistent policy: `scheduler.conf` + `apply.sh` (FILES), a udev rule
  `90-compfuzor-io-scheduler.rules` (UDEV_RULES), and the status bin.
- Immediate effect: `install-udev.sh` + `apply-udev.sh` (synthesized by the
  udev subsystem, need `$DIR/bin/links.mjs`, i.e. render **without**
  `LINKS_BYPASS`), `udevadm control --reload-rules` (needs udevd running or
  the task fails), and `apply.sh` writing `/sys/block/*/queue/scheduler` —
  which nspawn's read-only sysfs refuses, as verified above.
- In-guest prerequisites are all in the baseline: ansible, git, jq, bash.

**Why it is a good playground sample:** the safe half (rule + conf + status
bin landing in the machine store) exercises FILES/UDEV_RULES/BINS/ENV_LIST/
STATUSES end to end, while the dangerous half (host sysfs mutation, host udev
reload) is structurally sandboxed in nspawn. The next builder should watch
two real seams: the udev-reload task's failure mode when udevd is not running
in the container, and where the rule + bins land when the machine store is a
separate writable tree (the OS/machine boundary the workbench cut must
decide).

Suggested entry point for Sol high (not started):

```sh
S=/home/rektide/src/compfuzor/.test-agent/seedctl-baseline0
sudo btrfs subvolume snapshot $S/baseline/20261202-ro $S/work/os   # writable child
# then the composed-workbench lane: nspawn with the OS tree + a writable machine
# store + the live checkout bind, running kernel-io-scheduler.etc.pb in-guest.
```

`machine-install.ts provisionMachine` (direct-exec nspawn, host checkout
RO at `/opt/compfuzor`, host node bound over `/usr/local/bin/node`, resolver
bind) is the existing in-guest Ansible mechanism to compare against; it
defaults `COMPFUZOR_HOST_NODE=/usr/bin/node` (v26.12.0 here — capable).

## Finer layer boundaries observed

1. **The render/build seam is already the right `host/` shape.** One
   unprivileged declarative render (extra-vars JSON = profile) + one root
   `seedbuild.ts build <variant>` produced a private, measured, reproducible
   lane. `seedctl build` should keep driving exactly this mechanism rather
   than inventing a second build path.
2. **Split token-rendering from repart.** `seedbuild.ts` requires a full
   `opt/repart-main` + Node deployment (with its own `var/` scratch) purely to
   substitute `@ARCH@/@DATE@/@SWAP@` in the ETC tree before mkosi runs. That
   is a text transform; it should not need a disk-layout tool, a private copy
   of it, or a second runtime. This run had to manufacture `$S/host-repart`
   for exactly that reason.
3. **Node is a lane dependency, not an OS dependency.** Both the build
   (seedbuild/repart) and provisioning (host-node bind) needed host Node 26
   while the image ships none — the existing toolkit-boundary design
   (runtime travels with the toolkit, never `/usr/local/bin/node`) matches the
   observed reality.
4. **Variant selection cannot subtract.** `Dependencies=oci` in the main
   config means `build console` always also builds the 41 M oci image. Cheap
   here, but the default dependency set belongs to the render profile, not
   the CLI invocation.
5. **`BASE` is the floor.** 520 M of firmware in `BASE` sets the minimum size
   of every tier; a genuinely small playground floor is a house decision
   inside `BASE`. The tier pkgset knob cannot go below it.
6. **The healer mask has an unconfigured side.** Plain mkosi trees boot
   `degraded` via `xfs_healer@-.service` on non-XFS roots; the seedctl
   configure lane's mask fixes installed slots. If the playground is meant to
   boot clean, the mask (or preset) belongs in the mkosi tree lane too.
7. **What not to preserve:** the deployed `/usr/local/src/mkosi-git` bin
   family (`build.sh`, `image.sh`, `slot.sh`, `tree-install`, `target-sync`,
   …), the `machine-seed.tar` transport (already slated for deletion in the
   plan), and any acceptance framing inherited from the desktop/USB proof.
   The private-render recipe (SRCS_DIR/ETCS_DIR + bypass set + `-e @file`)
   is the pattern worth keeping.

## Handoff index (absolute paths)

| What | Path |
|---|---|
| Scratch root (README inside) | `/home/rektide/src/compfuzor/.test-agent/seedctl-baseline0` |
| Immutable RO baseline | `.test-agent/seedctl-baseline0/baseline/20261202-ro` (UUID `37e7355c-7c68-6449-975c-73ca51ca3187`, parent tree UUID `99fb0478-6f90-104d-b610-a3e5e810af87`) |
| Working tree (booted once; machine-id initialized) | `.test-agent/seedctl-baseline0/src/mkosi-git/var/output/mkosi-console` |
| Rendered kit | `.test-agent/seedctl-baseline0/etc/mkosi-git` and `.../src/mkosi-git/bin` (`bin/seedctl` works with host node on PATH) |
| Reproducible recipe | `.test-agent/seedctl-baseline0/render-extra.json` + the invocations above at revision `6475e085` |
| Logs | `.test-agent/seedctl-baseline0/logs/{render,build,probe-tree,probe-seedctl-host,probe-status-live,boot-console}.log`, `boot-probe.py` |

Deliberately not started, per the commission: the composed workbench (Sol
high), the portable Btrfs toolkit (Sol xhigh), capture, spawn, release
candidates, and any ticket work. Both builders should consume
`baseline/20261202-ro` (or a rebuild of it) and return their invocation,
artifact, what worked, where responsibilities crossed, and a proposed finer
breakdown — then stop for operator review.
