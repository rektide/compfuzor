---
type: Guide
title: Build versioned desktop seed generations
description: Prepare verified Debian and machine-toolkit inputs, build a clean or inherited OS tree, and optionally provision and qualify an isolated golden image.
resource: /doc/mkosi/seedctl-clean-build.md
status: active
generated: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-22}
modified: {by: 'model:openai/gpt-6.2-sol#xhigh', at: 2026-11-28}
sources:
  - {resource: 'opencode://ses_ddef33227ffe5F6h2jxsaQLQm3', title: 'Builder-only seedbuild CLI and offline fixtures for the resolver port'}
  - {resource: 'opencode://ses_ddf46bd13ffelZbxCXd2am5kU0', title: 'Typed generation landing and installed-machine OVMF qualification'}
  - {resource: 'opencode://ses_ddfa27412ffekXEt1J15sZdAkX', title: 'Mount-unit scratch run and homed configuration'}
  - {resource: 'opencode://ses_de177ffe2ffefDcX8ZldZI0L2K', title: 'Rolling mirror, optional boot gate and image APT sources'}
  - {resource: 'opencode://ses_de59c51ebffewWBarcY0JWOYEQ', title: 'Git archive, repeat prepare and unique repart seed'}
  - {resource: 'opencode://ses_de9002d93ffefmdhxT82C27yBj', title: 'Build-store validation'}
  - {resource: 'opencode://ses_df9473b47ffeBpmjQRK58D1fUk', title: 'Cold rehearsal and stock-service evidence'}
  - {resource: 'opencode://ses_e0beb1e55ffeJ20lDaEciOpJeK', title: 'Downstream boot and relay transaction identity'}
  - {resource: 'opencode://ses_dfa813a11ffeXWuc3UZh6fbajO', title: 'First desktop-tree build and artifact checks'}
  - {resource: /design/seedctl/validation-log.md, title: 'Historical runs and measured timings'}
  - {resource: /design/seedctl/pair0.gpt62sol.md, title: 'Initial selector validation'}
  - {resource: /design/seedctl/update0.gpt62sol.md, title: 'Same-machine update and bridge design'}
  - {resource: /tests/integration/seedctl-clean-qualification.gpt62sol.md, title: 'Historical boot and relay qualification'}
  - {resource: /doc/mkosi/toolkit.md, title: 'Disk layout, provisioning and recovery'}
---

# Build versioned desktop seed generations

The recipe builds a Debian Forky `desktop-tree` on Btrfs. It also builds a
second, synthetic sibling with one verified Trixie kernel to exercise same-day
incremental send and the old-kernel/new-root bridge. Neither is a deployed disk.
First install makes the writable slot alongside its immutable receive, installs
the machine seed separately, and writes a version-named ESP entry from the
generation's own `/boot`. There is no separate boot bundle.

## Inputs and scope

- `files/mkosi/seed-clean.pins` requires `render_commit`. Commit changes to the
  rendered inputs first, then point the pin at that revision. Unset pins use the
  rolling mirror, the UTC day, the newest release Node marks LTS, GitHub's latest
  mise release, and the newest qualifying Debian Trixie amd64 kernel.
- `prepare` records resolved inputs in `inputs/resolved.json`, exports the shell
  view `inputs/resolved.txt`, and records the second kernel in `inputs/g2.txt`.
  Repeating it checks the recorded archives and restores `resolved.txt` without
  deriving inputs again. A new day or input set needs a new run.
  The recipe assigns the primary the UTC minute of resolution, and reserves the
  following minute for its synthetic sibling, including midnight rollover.
- A private profile can set `APT_PROXY: 'http://127.0.0.1:3142/'`. The build uses
  plain HTTP through the cacher, or HTTPS without it. The image has Debian's own
  APT sources, a commented-out proxy snippet and locked root. No builder account,
  private keys or workstation provisioning chain are included.
- Prepare checks the Debian indices and archives, Node's signed checksums and
  the mise digest. [`seed-machine.opt.pb`](/seed-machine.opt.pb) renders the
  toolkit, repart and fstab-option packages and public entry points separately.
  It produces `inputs/machine-seed.tar`, a trusted offline install input. The
  OS ships no toolkit files under any machine mount. The homed storage default
  is configured as `subvolume`; this does not install homed or enroll a user.

## Reproduce in a fresh Btrfs directory

[`seedbuild`](/files/mkosi/seedbuild.ts) runs directly from the source checkout
on Linux. Use a trusted host Node with native TypeScript stripping and `execve`
(Node 24+, or 22.18+ on the Node 22 line). Use its absolute path for `sudo`,
not a user runtime shim. This is separate from the verified Node archive that
`prepare` extracts into `RUN/host-node/` for the later toolkit calls. There is
no package install or bundling step for `seedbuild` itself. The resolver uses
`curl`, `gpg`, `gpgv`, `xz` and the host Debian archive keyring; evidence and
some private stage helpers still use Python 3.

Use mkosi 27.1 or a compatible build, native root for build/installation,
ordinary user for rendering, and at least 80 GiB free. The golden disk and
receive scratch are sparse files (32 and 24 GiB logical). No physical device
is an input to these scripts.

```sh
host_node=/usr/bin/node   # or another trusted, compatible host Node
seedbuild=$PWD/files/mkosi/seedbuild.ts
"$host_node" "$seedbuild" --help
"$host_node" "$seedbuild" build --help

umask 077
w=$(mktemp -d /usr/local/src/mkosi-git/var/builds/run.XXXXXX)
revision=$(sed -n 's/^render_commit=//p' files/mkosi/seed-clean.pins)
git archive --format=tar --prefix=tree/ "$revision" | tar -xf - -C "$w"
mkdir -p "$HOME/.ansible/private" "$w/tree/private"
```

Create a separate mode-0600 YAML profile under `~/.ansible/private/` and link
it as `$w/tree/private/seed-clean.yml`. Set `SRCS_DIR` and `ETCS_DIR` to the
run's absolute `src/` and `etc/` paths, and use the isolated-render settings:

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
# APT_PROXY: 'http://127.0.0.1:3142/'
```

```sh
"$host_node" "$seedbuild" prepare "$w" "$w/tree" private/seed-clean.yml
sudo "$host_node" "$seedbuild" build "$w" clean > "$w/logs/mkosi-desktop-tree.log" 2>&1
sudo "$host_node" "$seedbuild" senders "$w"
sudo "$host_node" "$seedbuild" image "$w"   # optional
sudo "$host_node" "$seedbuild" verify "$w"  # optional
sudo "$host_node" "$seedbuild" evidence "$w"
```

For a delta-friendly build, replace `clean` with `from-previous "$parent"`,
where `$parent` is yesterday's versioned immutable generation in another run
of the same Btrfs store. A relative pointer may be resolved once to its real
subvolume. Mkosi starts from this base; the recipe refuses if the output is not
a snapshot of that exact parent. Both modes accept trailing `online` (default)
or `locked-cache`. The latter consumes existing run-local APT prefetch archives
and `inputs/g1-prefetch.tsv`, not an inherited package cache. No `seedbuild`
stage captures the APT URI list or invokes the prefetch helper; the recipe
above uses `online`. From-previous does not automatically remove inherited
packages outside the recipe's declared changes.

## Steps

Each command takes an explicit `RUN` and runs only the named stage. There is no
`all` command and no implicit build or publication.

| Step | Output |
|---|---|
| `prepare` | Resolved inputs and archives, isolated mkosi configuration, machine seed archive |
| `build` | Writable mkosi desktop tree; build log must go to `logs/mkosi-desktop-tree.log` |
| `senders` | Two `sender/<version>-ro` subvolumes, boot closure and package manifests, independently checked full and incremental receives |
| `image` | Optional cold golden `A.raw`, partitioned with its own random seed and provisioned by seedctl |
| `verify` | Optional OVMF check on a cold copy of `A.raw`, or a disposable image when `image` was skipped |
| `evidence` | `handoff.json` after the file metadata and APT source checks; optional image/boot fields are null when not run |
| `publish` | Explicitly advance the builder pointers to an already appraised run |

The second kernel's module overlay and native Type-1 entry are created and
checked in its own `/boot` before making it read-only. G1's kernel and module
files remain for the bridge. Do not boot or modify `A.raw` in place. A retained
generation is an incremental parent only for the same sender UUID and send
transaction; a relay must supply its own delta, or the target needs a full
receive. See the [toolkit](/doc/mkosi/toolkit.md) for deployment.

## Publish on the builder

```sh
sudo "$host_node" "$seedbuild" publish "$w"
```

Publish uses the existing `handoff.json` and checks it against the primary
sender evidence and the sender's read-only property. It does not repeat the
appraisal. Rerun `evidence` first if the handoff should include later `image`
or `verify` results. Only `publish` advances the pointers in
`var/builds/desktop/amd64/`. It holds two relative symlinks: the primary's
`<version>-ro` and `handoff.json`. The real subvolume stays under its run;
neither a golden disk nor the synthetic sibling is published at that level.
Old runs are not deleted, a slower older run cannot move the pointer backward,
and a different run cannot reuse the same minute. Keep the exact resolved
subvolume for an incremental send. There is no lineage database or tip file.

## Qualification boundary

The `seedbuild` entry point and TypeScript resolver were checked with offline
fixtures, not a native run. These checks do not qualify a new build or image.

The 2026-11-28 installed-machine scratch run passed `prepare` (204 s),
`build` (431 s), `senders` (150 s), `image` (192 s), OVMF/TCG `verify` (361 s)
and evidence (98 s). Senders needed the exact Debian-generated empty-site
`/usr/local/man` link removed before snapshotting. The boot reported the dated
image, all ten mount/automount units active, and `/usr/local` bound from the
dated machine store. This proof predates the bundle cut, so it does not prove
the new version-named loader entry, from-previous build, retirement or homed
account activation. Historical timings and relay tests are in the
[validation log](/design/seedctl/validation-log.md).
