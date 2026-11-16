---
type: Guide
title: Surface userspace source builds and debplus patch offers
description: Portable userspace Debian package builds and declarative kernel-patch inputs, without building or installing a kernel.
resource: /files/linux-surface/README.md
status: active
modified: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-13}
sources:
  - resource: opencode://ses_e29ea7a8bffeXbpW67JklWns6i
    title: Implement userspace source builds and CONFIG patch offers; retain Surface/debplus deployment history
  - resource: https://github.com/linux-surface/linux-surface/tree/ea852b4eff5ed641571e13766bda5bd9cf121983
    title: Inspected Surface patches, BASE, configs, Debian metadata, and diagnostic script
---

# Surface userspace and debplus inputs

This is an **optional hardware layer**, not the workstation's debplus policy.
Deploying it fetches Surface patches/configs/tools into `repo/` (exposed from
`upstream/`), userspace projects into `sources/`, and copies portable helpers.
The auto-detected deployment is `/usr/local/src/linux-surface-git`.
It never touches the running kernel or `/usr/local/src/linux`.
No laptop needs the AMD power hotfix, native-CPU workstation tuning, or another
debplus deployment just to use these tools.

The kernel helpers in `tools/debplus/` are copied from compfuzor's canonical
`files/linux-config-debplus/tools/`, not separately maintained forks. Run with
Node **22.18+** (native TypeScript stripping), Git, tar, patch, bash and make;
use xz for compressed configs. No npm install or generated JS is needed.
The source play stages build-dependency scripts without installing them.

## Run locally without packages

The same pinned sources also build as run-in-place binaries — no `.deb`, no
dpkg, no root install. From this deployed bundle:

```sh
bash bin/local-userspace.sh
```

Direct invocation with the same knobs as the package lane (`--output` must again
be a fresh directory; default `local-userspace/`):

```sh
node tools/userspace.ts local --component surface-control --jobs 2 \
  --output "$HOME/surface-local-1"
```

What each component produces, and how to run it afterwards:

| Component | Binary | Local run |
|---|---|---|
| surface-control | `<out>/surface-control/src/target/release/surface` | `.../surface status`, `surface profile`, `surface --help` — plain CLI, no daemon |
| iptsd | `<out>/iptsd/src/build/src/iptsd` (+ check-device/calibrate/dump/perf) | `sudo .../iptsd /dev/hidrawN` — needs root and the touchscreen's hidraw node |
| surface-dtx-daemon | `<out>/surface-dtx-daemon/src/target/release/surface-dtx-{daemon,userd}` | Diagnostic only: the daemons expect their D-Bus policy, udev rule, and service files |

The local lane uses whatever `cargo`/`rustc`, `meson`/`ninja`, and C++ compiler
are on `PATH` — the `--external-rust` knob is Debian-profile machinery and does
not apply. For iptsd it prefers `clang`/`clang++`, matching upstream's own build:
GCC 14 with fmt 12 under LTO trips a `-Werror=stringop-overflow` false positive.
Without clang it retries with LTO and warnings-as-errors disabled, and the
receipt records which compiler was used. iptsd builds with
`--wrap-mode=forcefallback` and the plot/show visualization tools plus
service/udev install pieces disabled, so `libcairomm-1.0-dev` and SDL
development packages are **not** needed for this lane (the `.deb` lane does
declare and need `libcairomm-1.0-dev` for the packaged plot/show tools). Meson
wraps (CLI11, eigen, fmt, inih, gsl, spdlog) and Cargo crates are downloaded
during the explicit build. Each component's `local-receipt.json` records the
produced binaries and their hashes; the carried packaging patches are applied
(the `debian/` hunks are simply inert here, while the iptsd CPU-baseline fix
still matters for older laptops).

Running a local binary exercises only your current user/session: nothing is
installed, no udev rule or systemd unit appears, and iptsd keeps running only
while you leave it running.

## Build userspace packages, not a kernel

From this deployed bundle's root:

```sh
# Review this script: installs build dependencies, NOT built Surface packages.
sudo bash bin/install.sh
# Explicitly build the default iptsd + surface-control userspace packages:
bash bin/build.sh
```

All three projects are source-pinned in the rendered `userspace.json`. The
Book-specific `surface-dtx-daemon` is available but not built by default.
`SURFACE_COMPONENTS`, `SURFACE_BUILD_JOBS`, and `SURFACE_EXTERNAL_RUST` select the
generated build command when rendering. Build jobs default to one for laptops.
`SURFACE_BUILD_OUTPUT` overrides its output at runtime; the destination must not
exist (default `build-userspace/`). Never rerun into a failed/partial output.

Direct invocation for a selected component, including rustup/mise support:

```sh
node tools/userspace.ts build --component surface-control --external-rust \
  --jobs 2 --output "$HOME/surface-userspace-1"
```

The builder exports **committed** donor bytes, applies hashed packaging patches
under `packaging/`, and runs upstream debhelper rules with
`dpkg-buildpackage -b -us -uc`. It never runs upstream CI environment setup,
installation, signing or release scripts. Cargo/Meson may download dependencies
at this explicit build step. `--external-rust` uses a selective build profile
for the existing toolchain; all other Debian build dependencies remain checked.

Packages receive `+compfuzor.<commit12>` versions. Each component's output keeps
`src/`, `.deb` files, build metadata, `inputs.json`, and successful `receipt.json`
with source/patch/artifact hashes. Partial results survive. No receipt means
that component did not finish; nothing retries, cleans, or installs automatically.

Carried adaptations use current Clang names, generated runtime dependencies
instead of obsolete `libgcc1`, the actual D-Bus development dependency, and an
x86-64 baseline for IPTSD so older laptops are not forced to support x86-64-v3.
The upstream service/udev/config payload is preserved, including surface-control's
RAPL resume service. **Installing packages can activate hardware policy.** Review
and transfer/install chosen `.deb` files separately on a matching amd64 distro.

## Declarative patches for debplus

The source play emits `etc/debplus/linux-surface.patchset.json`, advertised by
the passive CONFIG offer `linux-surface.patches` (`debplus.kernel.patchset/v1`).
It lists a source directory/repository/full revision, expected kernel version,
ordered patches, and config fragments. Rendering neither registers the offer nor
delivers/applies it. Debplus keeps overall configuration/build ownership.

Export the selected committed inputs only, **without configuring or building a
kernel**, using the canonical debplus tool (or its identical bundled copy):

```sh
node tools/debplus/kernel.ts patches \
  --manifest etc/debplus/linux-surface.patchset.json \
  --output "$HOME/surface-patches-1"
```

Optional registration: `bin/register-file-provider-linux-surface.patches.sh`.
An eventual debplus `prepare --patchset FILE` can consume that same declaration;
it enforces the target version and audits requested config values. No automatic
registry collector or fictional CONFIG receiver is added. The inspected Surface
snapshot in [upstream.json](upstream.json) targets **v7.3.4**, despite package
metadata saying 7.3.3; do not combine it silently with debplus's older rc pin.
The older explicit `tools/surface.ts prepare` adapter remains available, but is
not a userspace build step. Receipts record provenance, not signed integrity of
every subsequently edited export. Kernel signing/installation/boot stay with
debplus and the operator, not this userspace workflow.

## Laptop tools without building a kernel

Upstream's diagnostic collector is available without compiling:

```sh
bash repo/scripts/diagnostics.sh --help
# After reviewing it and choosing a private output location:
bash repo/scripts/diagnostics.sh --output "$HOME/surface-diagnostics.tar.gz" full
```

The collector invokes sudo for privileged probes and may need `acpica-tools`,
`dmidecode`, `pciutils`, `usbutils`, and `tree`; nothing installs them here.
Diagnostics can contain serial numbers, DMI, device identifiers, and logs.
Review/redact before sharing. Diagnostics run on the **target laptop**, not a
builder standing in for it.

The independent `linux-surface.repo.pb` remains an optional **prebuilt** route;
it is not required to build our userspace packages. The maintained
[compfuzor guide](https://github.com/rektide/compfuzor/blob/main/doc/linux-surface/README.md)
maps components, activation boundaries, encrypted-root and Secure Boot cautions.
This is unrelated to the Bluetooth Surface Dial playbook.
