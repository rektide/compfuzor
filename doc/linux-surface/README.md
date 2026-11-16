---
type: Guide
title: Linux Surface as an optional debplus hardware layer
description: Userspace source-package builds, CONFIG patch offers for debplus, per-laptop components, and activation boundaries.
resource: /doc/linux-surface/README.md
status: active
modified: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-13}
sources:
  - resource: opencode://ses_e29ea7a8bffeXbpW67JklWns6i
    title: Implement userspace source-package builds, inferred playbook identity, and CONFIG patch offers consumed by debplus; retain original deployment research
  - resource: https://github.com/linux-surface/iptsd/tree/9c7a55462f2bcf3268689e314dfcaaef884e16e6
    title: Inspected Debian metadata/rules, Meson dependencies and CPU baseline
  - resource: https://github.com/linux-surface/surface-control/tree/95b8059910d31c111ef8f2bec6b0878c141fa16f
    title: Inspected upstream Debian packaging, locked Cargo build, and RAPL service payload
  - resource: https://github.com/linux-surface/surface-dtx-daemon/tree/d285aef672dce347856921c323594111c8fbe46b
    title: Inspected workspace, Debian packaging, D-Bus dependency, and service/udev payload
  - resource: https://github.com/linux-surface/linux-surface/tree/ea852b4eff5ed641571e13766bda5bd9cf121983
    title: Inspected patches/7.3/BASE, Surface config, package version, key, contrib and diagnostics
  - resource: https://github.com/linux-surface/linux-surface/wiki/Installation-and-Setup
    title: Read package instructions, libwacom warning, device caveats and activation requirements
  - resource: https://github.com/linux-surface/linux-surface/wiki/Compiling-the-Kernel-from-Source
    title: Read patch ordering and base-plus-Surface-fragment workflow
  - resource: https://github.com/linux-surface/linux-surface/wiki/Utilities-and-Packages
    title: Read control, libwacom, and detachment component roles
  - resource: https://github.com/linux-surface/iptsd
    title: Read userspace touch processing and udev-triggered daemon lifecycle
  - resource: https://github.com/linux-surface/surface-control
    title: Read CLI operations and source-build prerequisites
---

# Linux Surface / debplus

**Debplus owns the overall custom-kernel effort; Surface is an optional hardware
layer for selected systems.** Stock distro kernels remain the first option.
Neither Surface deployment imports the workstation's AMDGPU hotfix or tuning.
The actual Surface models and distributions have not yet been selected, so no
machine-specific module, firmware, initramfs, or camera policy is guessed.

## Two independent playbooks

| Entry | What rendering does | Explicit next action |
|---|---|---|
| [linux-surface.src.pb](/linux-surface.src.pb) | Fetch pinned Surface and userspace sources, stage userspace build/dependency scripts and a patch offer | Explicitly build userspace `.deb` packages |
| [linux-surface.repo.pb](/linux-surface.repo.pb) | Stage scoped APT source and selected package install scripts | Publish repository / install chosen packages |
| [linux-config-debplus.src.pb](/linux-config-debplus.src.pb) | Preserve existing workstation material plus reusable helpers | Existing pinned recipe, or new generic preparation |

There is no umbrella play that silently runs all three. The custom and prebuilt
kernel routes are alternatives; locally built userspace packages can accompany either.
The source play fetches **linux-surface**, not the multi-gigabyte Linux kernel.

```sh
ansible-playbook -i 'localhost,' -c local linux-surface.src.pb
```

The playbooks declare no `NAME`, `TYPE` or `INSTANCE`: source auto-detects
`linux-surface-git`, while the optional repository play auto-detects
`linux-surface-main`. Default source bundle: `/usr/local/src/linux-surface-git`;
upstream checkout via
the standard deployment-local Git lane appears at `repo/`. This play selects
that lane because the archive/jj lane accepts branches/tags, not this immutable
commit ID; it does not change the global repository defaults. Userspace projects
are independently pinned under `sources/`. The
[portable bundle guide](/files/linux-surface/README.md) has full source/config,
prepare, audit, build and diagnostic commands. For staging with no fetch:

```sh
mkdir -p "$PWD/.test-agent/linux-surface/source/upstream"
ansible-playbook -i 'localhost,' -c local linux-surface.src.pb \
  -e REPO_BYPASS=True -e DIR="$PWD/.test-agent/linux-surface/source" \
  -e ETCS_DIR="$PWD/.test-agent/linux-surface/etc"
```

Without `REPO_BYPASS`, the normal repository lane may fetch/update the selected
Surface checkout. `DIR` alone does not redirect the framework's `/etc/opt`
furniture; override `ETCS_DIR` too. Neither playbook creates kernel boot arguments
or runs its generated bins by default. No new general kernel subsystem was
introduced just for this hardware family.

### Run locally without packages

Not every use needs a `.deb`. The same pinned sources also build as run-in-place
binaries — no package, no dpkg, no install — via the `local` lane:

```sh
bash /usr/local/src/linux-surface-git/bin/local-userspace.sh
# or directly:
node /usr/local/src/linux-surface-git/tools/userspace.ts local \
  --component surface-control --jobs 2 --output "$HOME/surface-local-1"
```

- `surface-control` → `<out>/surface-control/src/target/release/surface`, a plain
  CLI: `.../surface status`, `surface profile`, `surface --help`.
- `iptsd` → `<out>/iptsd/src/build/src/iptsd` plus check-device/calibrate/dump/perf.
  Local run needs root and the touchscreen's hidraw node
  (`sudo .../iptsd /dev/hidrawN`); it keeps running only while you leave it
  running.
- `surface-dtx-daemon` → `surface-dtx-daemon` and `surface-dtx-userd` binaries;
  diagnostic-only outside their D-Bus/udev/service environment.

The lane uses whatever `cargo`/`rustc`, `meson`/`ninja`, and C++ compiler are on
`PATH`; `--external-rust` does not apply here. For iptsd it prefers
`clang`/`clang++` (matching upstream; GCC 14 + fmt 12 under LTO trips a
`-Werror=stringop-overflow` false positive) and otherwise disables LTO/werror,
recording the choice in `local-receipt.json`. The iptsd configuration drops the
plot/show visualization tools and service/udev install pieces and force-fetches
meson wraps, so **no `libcairomm-1.0-dev` or SDL dev packages are needed** — this
lane works on machines where the `.deb` lane is still dependency-blocked. As
everywhere: fresh output directory, committed donor bytes only, hashes in the
receipt, nothing installed or activated.

## Build our userspace packages

No kernel is built by this workflow. Source declarations and defaults live in
[vars/linux-surface-userspace.yaml](/vars/linux-surface-userspace.yaml).
All three source repositories are fetched; default builds select `iptsd` and
`surface-control`. Add `surface-dtx-daemon` only when needed for the target Book.
A run-in-place `local` lane (no `.deb`) is documented in the deployed bundle's
[local-run guide](/files/linux-surface/README.md#run-locally-without-packages).

```sh
ansible-playbook -i 'localhost,' -c local linux-surface.src.pb
bundle=/usr/local/src/linux-surface-git
# Review first: install.sh installs build dependencies, NOT our produced .debs.
sudo bash "$bundle/bin/install.sh"
# Explicit unsigned userspace package build; one job by default:
bash "$bundle/bin/build.sh"
```

`SURFACE_COMPONENTS`, `SURFACE_BUILD_JOBS`, and `SURFACE_EXTERNAL_RUST` are render
knobs. `SURFACE_BUILD_OUTPUT` selects a **new** output at runtime (default
`$bundle/build-userspace`); failed/completed work is never cleaned or overwritten.
For an existing rustup/mise toolchain without Debian `cargo`/`rustc` packages,
pass `--external-rust` to the tool or render `SURFACE_EXTERNAL_RUST=True`. This
selects a carried Debian build profile that excludes **only** those two package
identities; it still probes both tools and checks all other build dependencies.

Direct invocation, also useful on the laptop or a separate amd64 builder:

```sh
node "$bundle/tools/userspace.ts" build --component surface-control \
  --external-rust --jobs 2 --output "$HOME/surface-userspace-build-1"
```

Each component is exported from its full commit pin, ignoring dirty donor files.
Upstream `debian/` (or `pkg/deb/debian`) is used with reviewed, hashed
[packaging patches](/files/linux-surface/packaging): current Clang command names,
`shlibs`-generated dependencies instead of obsolete `libgcc1`, the actual D-Bus
development dependency, and an x86-64 IPTSD baseline instead of x86-64-v3 for
older Surface CPUs. No daemon logic is replaced by an ad-hoc installer.

The builder uses `dpkg-buildpackage -b -us -uc`, never the CI scripts that edit
APT configuration, sign, publish or install. Rust's locked dependencies and
Meson wraps may be downloaded during this explicit build. Packages use a local
`+compfuzor.<commit12>` version suffix; `.deb` hashes and source/packaging inputs
are recorded in each component's `receipt.json`. No receipt means that component
did not complete. Partial multi-component results remain inspectable.

**Nothing installs the produced packages.** Review their contents/dependencies
and explicitly transfer/install chosen `.deb` files on a matching target distro.
In particular, upstream `surface-control` includes a RAPL resume service and
wants links; IPTSD/DTX include udev and daemon configuration. Those payloads can
affect a laptop after installation/boot even though a source build activates none
of them. Build on the target distro (or a matching builder), not a newer host and
assume glibc dependencies will work on an older laptop.

## Declare patches for debplus, without building a kernel

The source play emits `etc/debplus/linux-surface.patchset.json` and a native
`CONFIG_OFFERS` descriptor named `linux-surface.patches`, with contract
`debplus.kernel.patchset/v1`. This uses
[CONFIG's existing file-offer mechanism](/doc/config/file-contracts.md), not a new
patching subsystem or automatic collector. The manifest lists the exact pinned
repository, expected kernel version, ordered patch paths, and config fragments.

Debplus owns consumption. Its generic helper can export **only those declared
committed bytes**, without applying patches or configuring/building Linux:

```sh
node /usr/local/src/linux-config-debplus/tools/kernel.ts patches \
  --manifest "$bundle/etc/debplus/linux-surface.patchset.json" \
  --output "$HOME/surface-patches-1"
```

Optional passive registration is explicit:
`$bundle/bin/register-file-provider-linux-surface.patches.sh`. Rendering does not
register, discover other deployments, deliver into debplus, or mutate a Linux
tree. There is no invented CONFIG receiver for a command that consumes a file:
the explicit manifest path is the current integration. Later, an intentional
debplus `prepare --patchset FILE` consumes the same contract and refuses a
different kernel version. No such real kernel preparation/build is performed
for the userspace work here.

## What belongs on the laptop?

Consult the upstream [device/feature matrix](https://github.com/linux-surface/linux-surface/wiki/Supported-Devices-and-Features)
and that model's page, rather than treating “Surface” as one hardware target.

| Component | Role / applicability | Support in this change |
|---|---|---|
| Kernel patches + Surface fragment | SAM, keyboard/battery/thermal devices, IPTS/ITHC, camera drivers, model fixes | Pinned source checkout and explicit custom preparation |
| `linux-surface` | Upstream prebuilt Debian kernel metapackage | Opt-in package route, not needed for custom debplus packages |
| `iptsd` | Userspace capacitive touch/pen processing for supported IPTS/ITHC devices; not all Go/older models need it | Default source package build; installation is separate |
| `surface-control` (`surface`) | Query/control platform profile, supported dGPU and detach interfaces | Default source package build; `surface status` / `surface --help` on laptop |
| `surface-dtx-daemon` | Detachment coordination and user notifications; upstream guide documents Book 2 | Selectable source package build, only after checking actual model support |
| `libwacom-surface` | Patched device identification / desktop rotation integration | **Excluded**: upstream warns of desktop removal on Ubuntu 26.04 and Debian testing/sid ([#2076](https://github.com/linux-surface/linux-surface/issues/2076)) |
| `linux-surface-secureboot-mok` | Enroll upstream prebuilt kernel's signing key | Separately opt-in; not a signing solution for custom debplus |
| Camera userspace / firmware | Model-dependent libcamera/IPU processing, sensor calibration/firmware | Guidance only; no blanket firmware extraction or camera installation |
| Diagnostic collector | DMI, ACPI, SAM, config and device probes | Available in source checkout; explicit laptop-side run |
| `contrib/` tweaks | Model-specific thermald/udev/power configuration | Preserved upstream, not installed wholesale |

The existing [libcamera.src.pb](/libcamera.src.pb) selects Raspberry Pi pipelines;
it is **not** a ready-made Surface camera recipe. Read upstream's
[camera guide](https://github.com/linux-surface/linux-surface/wiki/Camera-Support)
before choosing IPU generation, firmware and userspace. This change also does
not install obsolete external SAM/IPTS module trees over current kernel drivers.
[surface-dial.src.pb](/surface-dial.src.pb) is an unrelated Bluetooth accessory.

## Package route: explicit, system-wide, amd64

For Debian / Ubuntu amd64 only. No Arch/Fedora package support is implied.
The helpers themselves are portable, but the patch bundle is not a claim of
ARM/Surface RT/Qualcomm support. Do not use `USERMODE` to pretend system packages
or device daemons are per-user.

By default `SURFACE_PACKAGES` is empty: rendering stages repository setup only.
Choose an allowlisted package list on the target laptop, for example:

```sh
ansible-playbook -i 'localhost,' -c local linux-surface.repo.pb \
  -e '{"SURFACE_PACKAGES":["iptsd","surface-control"]}'
# Review before running; package hooks may immediately start device daemons:
sudo bash /etc/opt/linux-surface-main/bin/install.sh
```

To use upstream's prebuilt kernel instead of a custom debplus package, explicitly
include `linux-surface`. Add `surface-dtx-daemon` only for an applicable Book.
For upstream Secure Boot enrollment, separately render/install with
`SURFACE_PACKAGES: [linux-surface-secureboot-mok]` after reviewing the firmware
and bootloader setup. That package can prompt and requires interactive
MokManager confirmation on reboot. Its key does not sign our custom builds.
The allowlist prevents accidentally applying upstream's hazardous libwacom
recommendation; it does not guarantee package availability/dependencies on every
distribution release. Review APT's proposed transaction before accepting it.

The source is `https://pkg.surfacelinux.com/debian`, suite `release`, component
`main`, architecture `amd64`. It uses the standard deb822 source subsystem and
an immutable key URL; **Signed-By scopes trust to this source**, not global
`trusted.gpg.d`. The inspected primary key fingerprint is
`87DEFA4AB94A99A4C8C3112556C464BAAC421453`. Key rotation requires a deliberate
pin update; this is not an automatically refreshed trust bootstrap. The source
provides rolling candidates; packages themselves are not content-pinned here.

For offline staging, override `DIR` and `ETCS_DIR` as above; `APT_BYPASS`,
`PKGS_BYPASS`, and `BINS_RUN_BYPASS` already default true in the package play.
Installation later uses the staged script's system paths; **scratch rendering
is not a sandbox for running install.sh**. No install script was executed during
implementation verification.

## Shared tooling and policy boundaries

[debplus tools/kernel.ts](/files/linux-config-debplus/tools/kernel.ts) implements
immutable-source export, ordered patching, config layering/evaluation, required
fragment audit, receipts and explicit `bindeb-pkg` builds. It reuses the existing
[config parser/diff library](/files/linux-config-debplus/tools/diff-configs.ts).
Both deployment bundles receive exactly those maintained files through FILES;
there are no cross-machine absolute import paths or npm dependencies.

The [Surface adapter](/files/linux-surface/tools/surface.ts) only selects and
exports the pinned Surface stack and adds its fragment last. It checks
`patches/<series>/BASE`, **not** Debian package-version metadata: this inspected
snapshot's BASE is v7.3.4 while its packaging metadata says 7.3.3. It refuses to
apply that stack to the workstation's older 7.3-rc5 source. Same-version checks
are necessary, not proof all hunks apply; actual sequential application is the
next gate. No claimed build or boot verification follows from a clean render.

The existing workstation `MAKE.ts` remains unchanged: its 7.3-rc5 pin, AMDGPU
dirty-file allowance, package identity, LLVM and workstation settings are not
generalized into laptop defaults. The generic builder requires an explicit
package version and local flavor, defaults to one build job, and records the
chosen toolchain. Deployment of debplus still does not run either recipe.

## Before installing or booting

- Preserve a known-good distro kernel, external keyboard, and recovery route.
- For encrypted root, read upstream's [disk encryption guidance](https://github.com/linux-surface/linux-surface/wiki/Disk-Encryption):
  the exact model's keyboard/SAM modules must be in the **target initramfs**,
  not merely available after root mounts. No universal module list is guessed.
- Keep Secure Boot / BitLocker recovery keys and understand firmware changes.
  Custom packages need your own signing chain; no private key is copied here.
- Check DKMS modules, microcode and device firmware against the selected kernel.
- Review package maintainer hooks: installation may update initramfs, boot menus
  and daemon state, even though these playbooks do not invoke reboot/update-grub.
- After a deliberate boot, verify `uname -r`, keyboard at unlock, battery/AC,
  touch/pen, suspend/resume, thermal control, Wi-Fi, and any camera/detach needs.
  A generic laptop or this development host cannot establish those results.

## Verification

Run the shared helper regression suite without compiling Linux:

```sh
pnpm check:surface
pnpm test:surface
```

It uses tiny local Git, patch and Make fixtures: immutable revisions, donor
preservation, patch ordering/failure, Kconfig request loss, tampering guards,
compressed configs, toolchain and explicit package arguments. Surface integration
and isolated deployment tests are under `tests/linux-surface/`. These checks
are **not a real Surface kernel build or laptop hardware test**.

Initial deployment verification on 2026-11-13 (before the userspace extension):

- All three playbooks pass Ansible syntax checking; the real source play fetches
  `ea852b4eff5ed641571e13766bda5bd9cf121983` into an isolated deployment.
- Nine Node fixture tests pass; the seven shared-helper tests also pass from
  a deployed debplus copy launched outside the compfuzor checkout.
- The real Ansible integration test passes with a local Git remote: pinned
  checkout and `repo/` exposure, byte-identical shared helpers, idempotent source
  rerender, scoped APT payload, shell syntax, and pre-effect package rejection.
- Formatting, type-aware lint and scoped TypeScript checking pass.
- The existing debplus config-diff fixtures and 25 pinned `MAKE.ts` guard checks
  pass. Its full staged-bundle verifier passes declared bytes/modes, stored
  artifact hashes and links. The old recipe's behavior was not changed.
- Knowledge-document links and session provenance pass `rkt check --okf`.

No package install, real Linux compilation, full upstream patch applicability
test, boot, device-daemon activation, firmware extraction, or laptop hardware
verification was performed. The local Linux donor does not contain the selected
v7.3.4 revision; fetching/building that large tree and choosing target-machine
policy remain explicit follow-up work, not an inferred deployment side effect.

### Userspace source-build follow-up

The same session subsequently verified the new source workflow:

- Auto-detected `linux-surface-git` / `linux-surface-main` identities, independent
  pinned supplemental repositories, CONFIG offer payload, and inert/idempotent
  rendering pass the real Ansible integration test. One legacy `.keys()` loop
  was corrected to admit the Git lane's existing list-form REPOS contract.
- Eleven Node fixture tests pass, including declared patchset export/target
  guards, a real fixture `.deb`, donor preservation, source-build arguments,
  and propagation of the build directory as `PWD`. Formatting, lint and scoped
  type checking pass.
- The deployed debplus helper exports all 15 declared Surface patches and its
  config fragment from the real pin, without applying patches, running Kconfig,
  or building Linux.
- A real unsigned `surface-control` **0.5.1-1+compfuzor.95b8059910d3** package and
  matching debug-symbol package were built successfully with the local Rust
  toolchain. Outputs/receipt are in
  `.test-agent/linux-surface/control-build2/surface-control/`.
- A real unsigned `surface-dtx-daemon` **0.3.12-1+compfuzor.d285aef672dc** package
  and matching debug-symbol package were built successfully. The carried patch
  also corrects upstream's historical `Arp` → `Apr` changelog typo, which current
  debhelper rejects. Outputs/receipt are in
  `.test-agent/linux-surface/dtx-build3/surface-dtx-daemon/`.
- IPTSD's source/packaging patches apply, but its actual package build was
  initially **blocked by missing `libcairomm-1.0-dev` on this host**. Dependency
  checking correctly stopped before compilation; no success receipt was claimed.
  The failed attempt is retained at `.test-agent/linux-surface/iptsd-build/`.
  Resolved 2026-11-16: `libcairomm-1.0-dev` (1.14.6-1) was installed locally —
  it had been declared in the playbook's `SURFACE_BUILD_DEPENDENCIES` and the
  staged `install-apt.sh` all along — and a fresh
  **`iptsd_3.1.1-1+compfuzor.9c7a55462f2b_amd64.deb`** built successfully
  (`.test-agent/linux-surface/iptsd-build2/iptsd/`). All three components now
  have real source-built packages. The extracted package's `iptsd --help` runs
  without installation; it also carries the full upstream payload (udev rules,
  systemd units, plot/show tools). An interactive root aptitude session held the
  apt lock during the first attempt; it was left untouched and was gone after
  the restart.
+- A `local` run-in-place lane was added after that: `userspace.ts local` exports
+  the same pinned sources and builds native binaries (cargo for the Rust tools,
+  meson/ninja for iptsd with visualization tools and service/udev install pieces
+  disabled) with no `.deb` and no dpkg involvement. Real local builds of all
+  three components were run; their outputs and `local-receipt.json` files are
+  under `.test-agent/linux-surface/local-*/`. This lane needed no
+  `libcairomm-1.0-dev`, so iptsd built locally even while its Debian packaging
+  lane was dependency-blocked (both lanes are unblocked now). The first iptsd
+  local attempt (`local-iptsd/`) recorded a real GCC 14 + fmt 12 + LTO
+  `-Werror=stringop-overflow` failure; the lane now prefers clang like
+  upstream's own build, and the clang attempt (`local-iptsd-clang/`) is the
+  current verification. Binaries were smoke-run with `--help` only; no daemon
+  was started and no hidraw device was touched.
- Extracted `surface` and `surface-dtx-daemon` binaries both pass `--help`
  without package installation or starting a daemon. All three upstream donor
  checkouts remain clean. The refreshed full debplus staged-bundle verifier
  also passes declared bytes/modes, stored hashes, and links.

No build dependencies or produced packages were installed, no service/udev
policy was activated, and **no real kernel was configured or built**. The
workstation's pinned debplus `MAKE.ts`, restore identity, and saved config remain
unchanged. Scratch package artifacts are verification outputs, not published
releases or evidence of hardware functionality on a laptop.
