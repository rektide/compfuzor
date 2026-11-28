---
type: Guide
title: Build versioned desktop seed generations
description: Prepare verified Debian and machine-toolkit inputs, build a clean or inherited OS tree, and optionally provision and qualify an isolated golden image.
resource: /doc/mkosi/seedctl-clean-build.md
status: active
generated: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-22}
modified: {by: 'model:openai/gpt-6.2-sol#xhigh', at: 2026-11-28}
sources:
  - {resource: 'opencode://ses_ddea3ac5cffeN381JlPS7Zb1qE', title: 'Run the rendered seedbuild entry under the clean run’s existing private namespace and Node PATH'}
  - {resource: 'opencode://ses_ddeb2e429ffe9bW9f2CgmrbyEi', title: 'Remove the external APT cache replay lane and check command refusal before path access'}
  - {resource: 'opencode://ses_ddf08c533ffeBT6OrxMSo2mLVD', title: 'Remove the builder dispatcher and bind rendering and installation to one archived source'}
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

- The first `prepare` archives the checkout's committed `HEAD` into `RUN/tree`.
  Commit source changes first; uncommitted changes are not included. The run
  uses the same tree for renders and for the seedctl that installs the image.
  It chooses inputs from the rolling Debian mirror and uses the UTC day, the
  newest Node LTS, the latest mise release and the newest qualifying Trixie kernel.
- `prepare` records resolved inputs in `inputs/resolved.json`, exports the shell
  view `inputs/resolved.txt`, and records the second kernel in `inputs/g2.txt`.
  Repeating it checks the recorded archives and restores `resolved.txt` without
  deriving inputs again or moving to a newer checkout. Start a fresh run to
  use a different source revision or input set.
  The recipe assigns the primary the UTC minute of resolution, and reserves the
  following minute for its synthetic sibling, including midnight rollover.
- A private profile can set `APT_PROXY: 'http://127.0.0.1:3142/'`. The build uses
  plain HTTP through the cacher, or HTTPS without it. The image has Debian's own
  APT sources, a commented-out proxy snippet and locked root. No builder account,
  private keys or workstation provisioning chain are included.
- Prepare checks the Debian indices and archives, Node's signed checksums and
  the mise digest. [`seed-machine.opt.pb`](/seed-machine.opt.pb) renders the
  toolkit, repart and mount-options packages and public entry points separately.
  It produces `inputs/machine-seed.tar`, a trusted offline install input. The
  OS ships no toolkit files under any machine mount. The homed storage default
  is configured as `subvolume`; this does not install homed or enroll a user.

## Reproduce in a fresh Btrfs directory

Run the scripts directly from the checkout. Prepare uses Python 3, `curl`,
`gpg`, `gpgv` and the host Debian archive keyring. No host Node is required to
start; `prepare` extracts verified Node into `RUN/host-node/` for toolkit calls.
The `build` stage puts that Node first on its explicit `PATH` and calls the
rendered `bin/seedbuild.ts build desktop-tree` in the private mount namespace.
Use a fresh run for the cutover; a previously generated `bin/image.sh` in an
older kit is not an alias and is not removed by rerendering.

Use mkosi 27.1 or a compatible build, native root for build/installation,
ordinary user for rendering, and at least 80 GiB free. The golden disk and
receive scratch are sparse files (32 and 24 GiB logical). No physical device
is an input to these scripts.

```sh
umask 077
w=$(mktemp -d /usr/local/src/mkosi-git/var/builds/run.XXXXXX)
```

Create a separate mode-0600 YAML profile under `~/.ansible/private/`.
`prepare` links it into the archived tree. Set `SRCS_DIR` and `ETCS_DIR` to the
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
files/mkosi/seed-clean-build.sh prepare "$w" "$HOME/.ansible/private/seed-clean.yml"
sudo files/mkosi/seed-clean-build.sh build "$w" clean > "$w/logs/mkosi-desktop-tree.log" 2>&1
sudo files/mkosi/seed-clean-install.sh senders "$w"
sudo files/mkosi/seed-clean-install.sh image "$w"   # optional
sudo files/mkosi/seed-clean-install.sh verify "$w"  # optional
sudo python3 files/mkosi/seed-clean-evidence.py evidence "$w"
```

For a delta-friendly build, replace `clean` with `from-previous "$parent"`,
where `$parent` is yesterday's versioned immutable generation in another run
of the same Btrfs store. A relative pointer may be resolved once to its real
subvolume. Mkosi starts from this base; the recipe refuses if the output is not
a snapshot of that exact parent. Both modes build online with run-local APT
metadata and archives; omit `clean` to use it as the default. From-previous
does not automatically remove inherited packages outside the recipe's declared
changes. Start a fresh run when changing builder revisions; use an older run's
archived scripts to appraise its own evidence.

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
sudo python3 files/mkosi/seed-clean-evidence.py publish "$w"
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

The 2026-11-28 installed-machine scratch run passed `prepare` (204 s),
`build` (431 s), `senders` (150 s), `image` (192 s), OVMF/TCG `verify` (361 s)
and evidence (98 s). Senders needed the exact Debian-generated empty-site
`/usr/local/man` link removed before snapshotting. The boot reported the dated
image, all ten mount/automount units active, and `/usr/local` bound from the
dated machine store. This proof predates the bundle cut, so it does not prove
the new version-named loader entry, from-previous build, retirement or homed
account activation. Historical timings and relay tests are in the
[validation log](/design/seedctl/validation-log.md).
