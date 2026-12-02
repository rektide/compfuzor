---
type: Guide
title: Build versioned desktop seed generations
description: Prepare verified Debian and machine-toolkit inputs, build a clean or inherited OS tree, and optionally provision and qualify an isolated golden image.
resource: /doc/mkosi/seedctl-clean-build.md
status: active
generated: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-22}
modified: {by: 'model:openai/gpt-6.2-sol', at: 2026-12-01}
sources:
  - {resource: 'opencode://ses_dcc6264b5ffete2WcjHDNS9H6h', title: 'Point workstation provisioning at the shared post-boot baseline without changing the clean seed'}
  - {resource: 'opencode://ses_ddea3ac5cffeN381JlPS7Zb1qE', title: 'Run the rendered seedbuild entry under the clean run’s existing private namespace and Node PATH'}
  - {resource: 'opencode://ses_ddeb2e429ffe9bW9f2CgmrbyEi', title: 'Remove the external APT cache replay lane and check command refusal before path access'}
  - {resource: 'opencode://ses_ddf08c533ffeBT6OrxMSo2mLVD', title: 'Bind runs to one source, split out the sibling-kernel test, and audit inherited packages against their verified parent'}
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

The recipe builds a writable Debian Forky `desktop-tree` on Btrfs. Stop there
to inspect it, or seal it separately as one read-only generation. Neither is a
deployed disk. The [second-kernel transfer test](/tests/integration/seedctl-clean-sibling.md)
is separate and isn't required to seal, appraise, or publish a build.
First install makes the writable slot alongside its immutable receive, installs
the machine seed separately, and writes a version-named ESP entry from the
generation's own `/boot`. There is no separate boot bundle.

After the target boots, use the [workstation baseline](/doc/mkosi/workstation-baseline.md)
for scheduler and compression policy. Those host choices are separate from the
clean seed and its first-install Btrfs defaults.

## Inputs and scope

- The first `prepare` archives the checkout's committed `HEAD` into `RUN/tree`.
  Commit source changes first; uncommitted changes are not included. The run
  uses the same tree for renders and for the seedctl that installs the image.
  It chooses inputs from the rolling Debian mirror and uses the UTC day, the
  newest Node LTS and the latest mise release.
- `prepare` records resolved inputs in `inputs/resolved.json`, exports the shell
  view `inputs/resolved.txt`.
  Repeating it checks the recorded archives and restores `resolved.txt` without
  deriving inputs again or moving to a newer checkout. Start a fresh run to
  use a different source revision or input set.
  The recipe assigns the generation the UTC minute of resolution.
- A private profile can set `APT_PROXY: 'http://127.0.0.1:3142/'`. The build uses
  plain HTTP through the cacher, or HTTPS without it. The image has Debian's own
  APT sources, a commented-out proxy snippet and locked root. No builder account,
  private keys or workstation provisioning chain are included.
- Mkosi's APT transaction authenticates Debian packages. Prepare checks Node's
  signed checksums and the mise digest. [`seed-machine.opt.pb`](/seed-machine.opt.pb) renders the
  toolkit, repart and mount-options packages and public entry points separately.
  It produces `inputs/machine-seed.tar`, a trusted offline install input. The
  OS ships no toolkit files under any machine mount. The homed storage default
  is configured as `subvolume`; this does not install homed or enroll a user.

## Reproduce in a fresh Btrfs directory

Run the scripts directly from the checkout. Prepare uses Python 3, `curl`,
`gpg` and `gpgv`. No host Node is required to
start; `prepare` extracts verified Node into `RUN/host-node/` for toolkit calls.
The `build` stage puts that Node first on its explicit `PATH` and calls the
rendered `bin/seedbuild.ts build desktop-tree` in the private mount namespace.
Use a fresh run for the cutover; a previously generated `bin/image.sh` in an
older kit is not an alias and is not removed by rerendering.

Use mkosi 27.1 or a compatible build, native root for build/installation,
ordinary user for rendering, and at least 80 GiB free. The optional golden
disk is a sparse file (32 GiB logical). No physical device is an input.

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
a=$w/tree/files/mkosi
sudo "$a/seed-clean-build.sh" build "$w" clean > "$w/logs/mkosi-desktop-tree.log" 2>&1
# Stop here to inspect the writable tree before sealing it.
sudo "$a/seed-clean-install.sh" senders "$w"
sudo "$a/seed-clean-install.sh" image "$w"   # optional
sudo "$a/seed-clean-install.sh" verify "$w"  # optional
sudo python3 "$a/seed-clean-evidence.py" evidence "$w"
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

Appraisal checks new or changed packages against exact archives and the
authenticated indexes retained by the current mkosi run. It can check an
unchanged package's file modes against yesterday's read-only parent without
yesterday's `.deb`, but only if that exact parent has a passing file-mode audit
with archive coverage for the package. If the comparison cannot establish
coverage, the exact authenticated archive is required; missing coverage refuses
appraisal. Use a fresh build for the first baseline under this audit if you no
longer have the necessary archives. This checks file modes, not file contents.

## Steps

Each command takes an explicit `RUN` and runs only the named stage. There is no
`all` command and no implicit build or publication.

| Step | Output |
|---|---|
| `prepare` | Resolved inputs and archives, isolated mkosi configuration, machine seed archive |
| `build` | Writable mkosi desktop tree; build log must go to `logs/mkosi-desktop-tree.log` |
| `senders` | Seals the existing writable tree as one `sender/<version>-ro`. Checks its boot closure, portable initrds and package inventory; does not run mkosi or create a scratch receiver. |
| `image` | Optional cold golden `A.raw`, partitioned with its own random seed and provisioned by seedctl |
| `verify` | Optional OVMF check on a cold copy of `A.raw`, or a disposable image when `image` was skipped |
| `evidence` | `handoff.json` after the file metadata and APT source checks; optional image/boot fields are null when not run |
| `publish` | Explicitly advance the builder pointers to an already appraised run |

An interrupted seal leaves its snapshot for inspection; don't delete the receipt
to force a rerun. Do not boot or modify `A.raw` in place. A retained
generation is an incremental parent only for the same sender UUID and send
transaction; a relay must supply its own delta, or the target needs a full
receive. See the [toolkit](/doc/mkosi/toolkit.md) for deployment.

## Publish on the builder

```sh
sudo python3 "$a/seed-clean-evidence.py" publish "$w"
```

Publish uses the existing `handoff.json` and checks it against the primary
sender evidence and the sender's read-only property. It does not repeat the
appraisal. Rerun `evidence` first if the handoff should include later `image`
or `verify` results. Only `publish` advances the pointers in
`var/builds/desktop/amd64/`. It holds two relative symlinks: the primary's
`<version>-ro` and `handoff.json`. The real subvolume stays under its run;
an optional golden disk stays under its run.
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
