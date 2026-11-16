---
type: Research
title: Mkosi composition without discarding the Btrfs delivery base
description: Installed mkosi 27.1 source audit of cached trees, BaseTrees snapshots, runtime provisioning and extensions, with measured local baselines and conditional APT delta economics.
resource: /design/mkosi-incremental/draft0.gpt61sol.md
status: draft
generated: {by: 'model:openai/gpt-6.1-sol#high', at: '2026-11-16'}
tags: [mkosi, btrfs, incremental, apt, sysext, delivery]
sources:
  - resource: opencode://ses_e19b9b1fdffemFwswtWZWLRicU
    title: Read-only installed-source and artifact audit; composition alternatives, transfer corrections, and conditional package-update sizing
  - resource: /mkosi.src.pb
    title: Native directory profile, forced build wrapper, and separately executed provisioning lists
  - resource: /files/mkosi/target-sync.sh
    title: Retained read-only parent transport and writable active-slot activation
  - resource: /files/mkosi/machine-install.ts
    title: Existing nspawn provisioning and bind preparation
  - resource: /doc/btrfs/usb-deployment.md
    title: Full-send and metadata-only APT trial measurements
  - resource: /doc/btrfs/README.md
    title: Build, replication, installation, target identity and activation boundaries
  - resource: /doc/mkosi/toolkit.md
    title: Shared image content and reproducibility limits
  - resource: /doc/mkosi/qemu.md
    title: Existing actual-disk UEFI rehearsal versus directory VM testing
  - resource: /files/repart/README.md
    title: Snapshot/copy installation contracts and explicit activation
  - resource: /design/mkosi-usb/draft0.glm53m.md
    title: Earlier deployment proposal; superseded sizing and artifact dates distinguished from receipts
  - resource: /.test-agent/mkosi-greeter/README.md
    title: Clone provisioning, greeter transfer measurements and adopted source ancestry
  - resource: https://github.com/systemd/mkosi/blob/v27.1/mkosi/__init__.py
    title: Exact upstream source matching the installed image-building, cleanup and nspawn code
  - resource: https://github.com/systemd/mkosi/blob/v27.1/mkosi/tree.py
    title: Exact installed copy_tree snapshot and reflink implementation
  - resource: https://github.com/systemd/mkosi/blob/v27.1/mkosi/config.py
    title: Exact installed cache manifest, output enumeration and configuration surface
  - resource: https://github.com/systemd/mkosi/blob/v27.1/mkosi/qemu.py
    title: Exact installed ephemeral-copy and directory virtiofs runtime implementation
  - resource: https://github.com/systemd/mkosi/blob/v27.1/mkosi/resources/man/mkosi.1.md
    title: Installed manual, checked against matching upstream tag
  - resource: https://github.com/systemd/mkosi/commit/43e8b2d35a51a6673a1831f29317b0cca634dec0
    title: Post-27.1 custom repart definitions for extension and portable formats
  - resource: file:///home/rektide/archive/systemd/systemd/man/systemd-sysext.xml
    title: Upstream extension architecture, compatibility, mutability and scope; corroborated with installed systemd 262 manual
  - resource: file:///home/rektide/archive/systemd/systemd/docs/PORTABLE_SERVICES.md
    title: Portable service own-root and dependency model
  - resource: file:///home/rektide/archive/kdave/btrfs-progs/Documentation/btrfs-send.rst
    title: Incremental parents and protocol-v2 encoded compression, corroborated with installed btrfs send help
---

# Mkosi composition without discarding the Btrfs delivery base

## Answer and ranked shortlist

**Yes: `BaseTrees=` plus same-filesystem Btrfs snapshots is a genuine missing
composition pattern. `mkosi shell` is also an in-place runner. Neither makes
APT upgrades byte-delta-aware, and neither is inherently better transport than
our existing clone → provision → target-sync loop.** Keep that loop; trial the
small transport improvement first, then BaseTrees only if owning the mutation
inside a mkosi recipe would help.

Here, “preserve lineage” means retaining shared inodes/extents useful to an
incremental send against an immutable parent available on both ends, not keeping
the same output pathname or UUID. A new snapshot UUID is expected.

| Rank | Pattern | Does it clear/replace? | Useful lineage? | Honest benefit over the existing loop |
| --- | --- | --- | --- | --- |
| 1 | Existing clone/provision/target-sync, with a separately trialled compressed transport | No base/output replacement; new snapshots and slots | Yes | Lowest-risk improvement: current transport unnecessarily expands compressed data. No mkosi migration needed. |
| 2 | `BaseTrees=<retained tip>`, `Overlay=no`, `Format=directory`, `UseSubvolumes=yes`, new output name/directory | Leaves base and old output alone **if destinations are separate**; owns/replaces its own artifacts on forced rebuild | Yes, when mkosi really snapshots the same-filesystem base | First-class declarative build-on-built-tree; same fundamental delta as clone+APT, with additional mkosi finalization churn. Worth a bounded comparison. |
| 3 | `mkosi shell` pointed at a pre-existing writable clone, `Ephemeral=no`, no `-f` | No output rebuild; command mutates that clone | Yes | Mostly replaces the nspawn launcher, not provisioning policy or delivery. Small ergonomic value; no byte saving. |
| 4 | `Incremental=yes` + stable OS cache + post-cache changes | Ordinary `-f` still replaces output; does not reuse previous final output | Shared cached OS extents can survive **between outputs made from that cache** | Good source-build acceleration. Does not recover our current post-provisioned ancestry; ordinary package-list changes invalidate cache. |
| 5 | Narrow additive sysext, optionally paired with confext | Stable base stays; extension artifact is rebuilt/replaced independently | Base remains shared; new raw extension normally transfers in full | Useful optional application/policy packaging, not general Debian upgrade replacement. Extra lifecycle and ABI burden; no immediate need. |
| 6 | UKI addon; portable services; `Format=none`/`-R`; image graphs | Can leave OS output alone; each has its own artifacts/semantics | Not a general root-lineage mechanism | Addon is useful only for boot customizations; portable for isolated services; others organize builds. None improves clone+APT delivery by itself. |

All findings below are **source-verified** unless explicitly described as an
estimate or proposed trial. No build, package operation, send, snapshot creation,
mount, activation or USB write was performed in this research. Only this document
is a commissioned repository change.

## Ground truth and version boundary

Read on November 16:

- `mkosi --version`: **27.1**. `/usr/bin/mkosi` imports
  `/usr/lib/python3/dist-packages/mkosi/`; `dpkg-query` says **27.1-1**.
  The playbook declares a Git install, but that is **not the executable currently
  found on PATH**. The kit checkout is upstream commit
  `904357aa12013e3adbb4857cc4bf8840c6c83682`, `v27.1-59-g904357aa`.
- Byte comparisons using `git show v27.1:<path>` established that installed
  `__init__.py`, `tree.py`, `config.py`, `qemu.py` and the mkosi manual exactly
  equal upstream **v27.1**. The pinned links in Sources are therefore exact
  evidence, not an assumption that current upstream equals the installed tool.
- Host packages: systemd **262-1**, btrfs-progs **7.1-1**; running host kernel
  `7.1.0-debplus.1`. The tree contains systemd 262 and the sysext/confext binaries.
- The current output is **`mkosi-desktop-tree`**, renamed from
  `debos-desktop-tree`; the [deployment receipt](/doc/btrfs/usb-deployment.md#source-artifacts-and-retained-replication-parents)
  records the November 11 build. Current subvolume UUID is
  `04a2b9a7-3ca7-6b4b-92ab-f048b54382af`, parent UUID `f337d27a-…`, created
  November 12 when greeter-work was adopted. Its qgroup reports 10.41 GiB
  referenced and 16 KiB exclusive; these are not wire-size measurements.
- The marker in `var/replication/superbfowle-usb/.tree-sync.last` selects
  `20261112`, UUID `1893ce96-b144-dd49-9c15-039fbb299b4b`.
  Only host paths were inspected; target-device state was not revalidated.
- The current tree has **2,411 installed packages**, versus the retained base:
  **10 added, zero common-package version changes**. Thus the recorded activity
  is not evidence of a broad distribution upgrade.

The older USB design is historical evidence; its November 2 artifact date,
kernel and sizing assumptions do not override the subsequent deployment receipt.
Likewise, adding playbooks to `etc/provision/…` makes them part of a future
**build-plus-provision** workflow. Mkosi itself does not execute these lists:
`machine-install.ts` does. A fresh `image.sh desktop-tree` alone does not bake
those provisioning lanes natively into mkosi's build stages.

## 1. Incremental builds cache an OS, not the previous output

In installed `__init__.py:4062–4120`, the order is base trees → cached-tree
reuse → distribution install and prepare scripts if uncached → save/reuse cache
→ build scripts → volatile packages → extra trees/postinst → finalization.

`save_cache()` at 3321 moves the prepared root into the cache; `reuse_cache()`
at 3399 calls `copy_tree()` to obtain the working root. With suitable Btrfs
placement, **this is an installed OS subvolume snapshot**, not merely a cache of
`.deb` downloads. Build-only package overlays are cached separately. Postinst
and final-output edits are not committed back into this OS cache.

Four distinct reuse mechanisms matter:

1. `PackageCacheDirectory=` / `mkosi.pkgcache`: downloaded packages; avoids
   downloads, not unpacking or new extents.
2. `CacheDirectory=` / `mkosi.cache`: repository metadata, and, **only with
   Incremental enabled**, prepared OS/build trees.
3. `BuildDirectory=` / `mkosi.builddir`: compiler/build-system artifacts for
   participating build scripts, not the final OS tree.
4. Our APT HTTP proxy: shared download reuse outside mkosi's OS cache.

The kit has cache directories but does **not** enable `Incremental=`. Privileged
inspection of `var/cache` found metadata/depsolve state, not a desktop OS-tree
cache. Turning it on now cannot adopt the provisioned output or its extents.

### Cleanup and invalidation are consequential

Installed `run_clean()` at 4765 and `Config.outputs` at 2482 enumerate each
selected image's output prefix, split artifacts and resolved symlink targets.
It does **not recursively clear every unrelated item in `var/output`**, but it
can delete the exact lineage-bearing tree if that tree is the selected output.

| Invocation | Relevant effect |
| --- | --- |
| Existing output for a non-none final image, ordinary `build`, no force | Installed code returns without rebuilding (`run_verb:5225`), despite the manual saying it refuses. Removing `-f` does not turn a build into an update. |
| `build -f` | Removes/replaces selected output artifacts; normally retains valid OS cache and downloaded packages. Our `image.sh` always passes this. |
| `build -ff` | Also invalidates OS cache and clears configured build artifacts. |
| `build -fff` | In installed code, additionally removes cached repository metadata/keyrings for main/tools images when CacheDirectory is set; **not the downloaded-package directory**. |
| `clean` / `clean -f` / `clean -ff` | Outputs / outputs plus OS/build caches and tools / additionally repository metadata/keyrings under the same conditions. |

The manual promises package-cache removal at `-fff` / `clean -ff`, but installed
`run_clean:4834–4840` only removes `metadata_cache(config)` and
`keyring_cache(config)` under CacheDirectory. It never traverses
PackageCacheDirectory to delete downloaded `.deb` archives. Treat the broader
manual wording as a documentation/implementation discrepancy, not assurance
that package downloads were purged. Configured CleanScripts may independently
perform arbitrary cleanup; none is assumed here.

**Our graph is an exception to the no-force early return:** its final/main image
is `Format=none`. The build loop is then entered even without `-f`, builds its
selected dependencies, and `finalize_staging:3974` deletes colliding destination
artifacts before moving the new ones into place. An invalid incremental cache
can also trigger output removal in `run_clean:4782` without explicit force.
Simply dropping `-f` from current `image.sh` is therefore **not even a reliable
output-preservation guard**. Isolate the desired runtime/derived-tree config and
its destination namespace instead.

There are also **automatic cache invalidations**: package lists, build packages,
repositories, distro/release/architecture/mirror/snapshot and prepare-script
contents participate in `Config.cache_manifest():2515`. Resyncing repository
metadata invalidates cached images (v27 changed this deliberately). `strict`
fails on absent/outdated cache; it does not incrementally apply new package
requirements to an old cache. `CacheOnly=auto` can intentionally retain old
metadata and package versions while all caches remain valid: fast is not fresh.

**Important limitation:** the v27.1 cache manifest does not include BaseTrees
content/revision or skeleton-tree content. Do not combine a moving base path
with an implicitly trusted OS cache; use `Incremental=no` for the proposed
BaseTrees trial or explicitly invalidate/version the cache yourself.

If both releases derive from the same cached subvolume, unchanged cached OS
data can share extents and send cheaply, even though each output is replaced.
That is real transfer value for a future stable-base pipeline, but an ordinary
`Packages=` change can destroy it. `VolatilePackages=` avoids this invalidation
for deliberately fast-changing packages; only those packages are installed after
the cache. It does not update every installed package, and generated boot images
and postinst outputs can still be rewritten each build.

## 2. BaseTrees is the actual build-on-an-existing-tree pattern

The [v27.1 manual](https://github.com/systemd/mkosi/blob/v27.1/mkosi/resources/man/mkosi.1.md)
under `BaseTrees=` says to copy the existing distribution, then install extra
packages. The implementation is more useful than “copy” sounds:

- `install_base_trees():1234` → `install_tree():1186` →
  `tree.copy_tree():110` with `preserve=True` and configured UseSubvolumes.
- For a subvolume source and absent/empty destination on Btrfs, it calls
  `btrfs_subvol_snapshot()` at `tree.py:193`. Explicit `UseSubvolumes=yes`
  raises on failed snapshot rather than silently falling back.
- Otherwise it uses `cp --reflink=auto`. Same-filesystem reflinks can preserve
  extents but not the snapshot's inode identities; they are a weaker transport
  basis. A tar/raw input or cross-filesystem real copy must not be presumed to
  preserve the useful delivery relationship.
- The directory root is renamed to staging (`build_image:4205`) and normally
  renamed into the output (`finalize_staging:3974`). Cross-filesystem movement
  falls back to copy. Keep **base, workspace and output on the same Btrfs**.

Proposed recipe shape, **not executed**, in a separate config without our
`mkosi.images` graph or toolkit include:

```ini
[Distribution]
Distribution=debian
Release=forky

[Output]
Format=directory
Output=trial-result
OutputDirectory=/same-btrfs/trial/output
Overlay=no

[Content]
BaseTrees=/same-btrfs/retained-ro-tip
CleanPackageMetadata=no
# Packages=<only the intended additions/upgrades>
# PostInstallationScripts=<the bounded provisioning lane>

[Build]
UseSubvolumes=yes
WorkspaceDirectory=/same-btrfs/trial/workspace
Incremental=no
RepartOffline=yes
```

Existing dpkg metadata must be retained in the base; ours has it. Explicit
`CleanPackageMetadata=no` preserves it for the next generation. `Packages=`
runs APT install, **not a complete dist-upgrade**; an explicit package-manager
script is needed for the latter. Installed package-manager script helpers include
`mkosi-install`, `mkosi-upgrade` and `mkosi-reinstall`; Debian maps `mkosi-upgrade`
to `apt-get upgrade`, not `dist-upgrade` (`installer/apt.py:79–108`).

This is not “update `var/output` in place.” It produces a **new descendant
result** and leaves the immutable base intact. Reusing the old output as both
base and forced destination is unsafe: cleanup happens before installing bases.
Do not route this through current `image.sh`, whose unconditional `-f`, graph
and output names have different lifecycle assumptions.

Costs: mkosi normally runs sysusers, tmpfiles, presets, firstboot setup, depmod,
package cleanup and boot generation around this build. Re-including our toolkit
would refetch latest mise/Node; repeated postinsts or UKI generation can enlarge
a small delta. Choose boot generation deliberately; suppressing it for a
non-kernel trial is not a kernel-update solution. BaseTrees is therefore a
**candidate for declaring the mutation**, not a presumed faster/cleaner mutation.

## 3. Shell/VM, sandbox and script reruns

`run_shell():4351` passes the directory directly to nspawn through
`copy_ephemeral()` (`qemu.py:519`):

- **Ephemeral=no** (default): locks and yields the original path. Provisioning
  mutates the selected writable clone **in place**, with no prior root copy.
- **Ephemeral=yes**: snapshots/reflink-copies to a temporary sibling and deletes
  it afterward. Useful for a disposable test, **not a retained update result**.
- `mkosi boot` has the same directory handling; `mkosi vm` uses virtiofs for a
  directory root, with the same ephemeral selection. A directory VM is not a
  rehearsal of our physical GPT/ESP/default-subvolume path; retain
  [the actual-disk QEMU rehearsal](/doc/mkosi/qemu.md).

Use an isolated runtime config naming the **already-existing clone** as Output;
no `-f`, no `image.sh`, no mutating the RO send parent. Our main graph ends in
`Format=none`, so directly running `mkosi shell` against that main config fails;
it does not automatically mean “shell into the desktop-tree dependency.”

The manual overstates two constraints: it says shell builds an absent image,
but installed `run_verb:5242` refuses a missing image without force. It also
says directory runtime needs ForeignUIDRange, while `run_verb:5400` permits
**root-owned trees when invoked as root**. Foreign UID trees matter for
unprivileged operation; do not chown/shift our lineage tree to use them.

RuntimeTrees/RuntimeBuildSources supply mounts; shell accepts command arguments
and nspawn options. This can express the binds, resolver and environment we
already manage, but provides no automatic compfuzor lane selection, result
snapshot, transfer, target identity or activation. `RuntimeTrees` creates writable
binds in this version; preserve the existing read-only checkout policy via the
appropriate explicit nspawn bind options, not an assumed safe default.

`mkosi box` and the `sandbox` alias run in the **tools/host environment**, not
automatically inside the output root. `SandboxTrees=` changes build-tool
configuration, not a provisioned OS. There is no general `provision` verb in
27.1. These are not an in-place-root provisioning interface.

`--rerun-build-scripts` / `-R` requires a valid OS cache and prior output, reuses
the cache, runs build scripts and returns **before** installing volatile packages,
extra trees, postinst, boot artifacts or final output. `Format=none` is intended
to leave previous script artifacts alone but uses a build environment, not the
old final root. **It is not a safe override for our forced tree build:** with
`-f` and a colliding Output prefix, the generic cleanup path still enumerates
and removes that prefix before building. Scripts can deliberately emit external
artifacts; neither mode applies
post-provisioning to our existing OS by magic. `BuildDirectory=` is worthwhile
only if we move source-build lanes into scripts that actually consume it.

## 4. Extensions compose with a base, but change the ownership model

### Sysext and confext

Systemd merges **sysext `/usr` and `/opt`**, or **confext `/etc`**, using overlayfs.
Other paths do not appear. Base contents remain underneath; removing an
extension reveals them. A directory/Btrfs subvolume can be an extension, so
verity and a raw filesystem image are **not mandatory**. Mkosi's sysext/confext
formats, however, build new repart/EROFS images; the installed unsigned defaults
omit verity, signed defaults add verity data/hash/signature partitions.
`Verity=no/hash/signed/defer/auto` chooses the applicable integrity/signing policy.

This is compatible with a Debian host, not reserved for immutable distros, but:

- By default merging makes the affected host hierarchies **read-only**. APT
  cannot upgrade through that as though nothing changed. Unmerge for base
  maintenance, or deliberately adopt systemd's mutability model and test it.
- Systemd `Mutable=`/`--mutable=` exists from **v256**, routing writes to
  `/var/lib/extensions.mutable/…` (or configured symlink targets), not updating
  the EROFS artifact. This creates another state/rollback layer. It does not make
  extension-contained packages coherent with the base's dpkg database.
- Sysext dates to v248; confext to v254. Host/tree systemd 262 is sufficiently
  new for these primitives. Boot ordering, merged hierarchies and service state
  still need a disposable test, not just version checks.
- Package metadata in `/var/lib/dpkg`, APT marks, accounts, alternatives and
  maintainer-script state do not travel in a sysext. An APT build atop BaseTrees
  can collect new `/usr` payload, but the running base does not thereby know
  those packages are installed. Dependencies and upgrades need deliberate
  ownership, not future base APT guessing about the extension.
- Extensions have no package dependency solver. Bind dynamically linked apps to
  the base ABI or ship their dependencies. Match extension-release ID,
  SYSEXT_LEVEL/CONFEXT_LEVEL or VERSION_ID, architecture and scope. Our forky
  os-release has **no VERSION_ID or SYSEXT_LEVEL**, so generated metadata is no
  adequate guarantee of compatibility across rolling library transitions.
- Source-built additive `/usr/local` or `/opt` tools are better candidates than
  KDE/Qt/Mesa/kernel upgrades. Greeter delivery spans executable, accounts,
  `/etc`, `/var` state and DM activation: it is a poor first extension trial.

**Installed-code gotcha:** `Overlay=yes` plus BaseTrees uses a fresh overlay
upper directory, not a Btrfs snapshot (`make_rootdir:4049`). On exit,
`mount_base_trees:204–229` removes upper non-directory paths that already exist
in the lower tree (for sysext/confext within their relevant hierarchies).
This is **additions**, not a general “all replacements and deletions” patch
format. Do not use it to package arbitrary APT upgrades of existing base files.
Raw overlay directory output also is not automatically a self-contained OS.

The installed config/parser has **no mkosi `Mutable=` or `Publish=` setting**.
Mutable belongs to systemd's runtime extension manager. Publish is not a hidden
adopt-existing-output switch; mkosi finalizes its staging artifacts by replacement.

**Version difference:** current kit checkout supports custom
`RepartDirectories=` for extension/portable formats, added by commit `43e8b2d3`.
Installed v27.1's `extension_or_portable_image_repart_definitions():3885`
unconditionally chooses its bundled format definitions. Do not promise custom
extension layout/filesystem settings from newer docs on this executable.

### Portable, addon and graph mechanics

- **Portable** delivers system services with their own root and dependencies;
  `portablectl attach` exposes units with RootImage/RootDirectory and security
  profiles. It does not layer an ordinary desktop stack into the base's root.
  Mkosi rejects `Format=portable` plus Overlay. Useful for a separately owned
  daemon, not our compositor/session/tooling package updates; costs include its
  own userspace and attach/service/state lifecycle. Systemd portable support
  dates to v239.
- **Addon** is a UKI PE addon for cmdline/initrd/boot customizations, not an
  application extension. `mkosi-addon` can incorporate crypttab/cmdline and
  host-selected module/firmware additions. It could avoid regenerating a
  250 MB UKI for a *cmdline-only* customization, subject to the chosen stub's
  addon support and signing policy. It cannot replace the kernel or eliminate
  genuine new kernel/module/initrd bytes. ESP publication remains separate.
- **Include/profiles** merge declarations; **mkosi.images/Dependencies** order
  separately built images. A subimage can explicitly consume another's output
  as BaseTrees, or packages exported through the shared package directory.
  Dependencies alone do not share a root. Cleanup of all selected artifacts is
  done before builds (`run_verb:5288`); a forced graph containing both producer
  and consumer can remove/rebuild the producer you meant to keep stable.
- **burn** writes a disk image to a block device and fixes GPT sizing. It is
  not a tree merge and would replace disk contents. **sysupdate** hands off
  artifact publication to configured systemd-sysupdate definitions, not Btrfs
  incremental lineage. **genkey**, documentation/completion/summary/cat-config
  are useful supporting operations, not mutation strategies. The documentation
  verb displays/builds a manpage representation, not a new OS image.

## 5. APT delta math: replacement does not erase the unchanged majority

The operator's hypothesis is substantially right: dpkg commonly unpacks
replacement files into new inodes/extents, so changing one function can resend
the **whole new file**, not a binary patch. Byte-identical rewritten data is not
automatically content-deduplicated. Merely changing metadata or deleting a file
does not require sending all its old file data. Unchanged packages **are not
reinstalled by an ordinary targeted install/upgrade**, so their extents survive.

For one update, use:

```text
Dlogical ≈ sum(new data extents of added/replaced files)
         + rebuilt indexes/caches, dpkg state and trigger output
         + new kernel/module/initrd/UKI artifacts
         + unrelated writes accidentally captured
         − data clonable from the retained parent/declared clone sources

Dwire = encode/compress(Dlogical + send metadata)
saving fraction = 1 − Dwire/Fwire
```

It is a **changed-file/extents** delta, not “size of the source-code change”,
not `.deb` download size, and not the sum of every file in the final tree.
Installed-Size is a planning proxy, not an exact stream prediction: unpacked
payload, hardlinks, sparse data, compression, changed inode identities and
maintainer scripts differ. Kernel/initrd/firmware formats often already contain
compressed data and resist further compression.

### Measurements we actually have

| Evidence | Measurement and interpretation |
| --- | --- |
| Initial full send in deployment receipt | **20,628,783,355 B = 19.21 GiB**, plain stream; target then used about 12 GiB compressed. “~11G reseed” describes storage/compressed scale, not the recorded wire bytes. |
| APT metadata-only trial | **279,366,491 B = 266.4 MiB raw**; stored zstd file is **82,448,498 B = 78.63 MiB**. Only 446 kB downloaded using pdiffs; installed-package status unchanged. This is **not an apt-install/security-update benchmark**. |
| Greeter addition receipt | **60,605,203 B raw**, **16,977,453 B zstd**. Small additive provisioning is a demonstrated win. No claim this covers a general distro upgrade. |
| Current tree, read-only inspection | Apparent size `du -sx --apparent-size -B1`: **20,336,850,537 B**. Package Installed-Size sum **6,619 MiB ≈ 6.46 GiB**; much content is outside that accounting, so even broad APT replacement need not rewrite the whole provisioned tree. |
| Current boot payload | UKI **250,805,760 B = 239.19 MiB**; all `/boot` unique-inode file data **253.34 MiB**; `/usr/lib/modules` **124.18 MiB**; `/usr/lib/firmware` **516.27 MiB**. These are logical file sizes, not incremental or compressed measurements. |

**Transport correction:** `target-sync.sh:121` invokes plain
`btrfs send -p … | btrfs receive …`. Installed help and upstream documentation
say its default is protocol **1**. It **decompresses filesystem-compressed
extents** into the send stream. The greeter scratch statement that plain send
“carries the host's compressed extents” is incorrect. Smaller on-disk Btrfs
usage does not establish a smaller pipe.

Two possible trial transports: protocol v2 `--compressed-data` (send compressed
extents directly; supported by the inspected host kernel/tools), or explicit
stream compression/decompression. Encoded receive needs receiver support for
direct encoded writes; otherwise receive decompresses. Verify both endpoints
and error propagation in a disposable test before changing target-sync. Wire
savings and destination compression policy are separate properties. Compressed
transport cannot avoid writing the newly changed data on the USB.

### Conditional planning ranges, not measurements

These estimates assume a quiescent clone, no large source rebuild, no repeated
rewrites of unchanged packages, and compressed transport. Add up to the observed
**266 MiB raw / 79 MiB zstd index-refresh overhead** when comparable indexes are
rewritten; it is not a fixed fee or a universal maximum.

| Update scenario | Plausible new file data before transport compression | Plausible compressed transfer, excluding a separate index-refresh allowance |
| --- | --- | --- |
| Small package, dependencies already present | 1–20 MiB payload plus roughly 1–10 MiB database/trigger churn | Roughly 1–20 MiB; an index refresh can dominate. Local greetd Installed-Size is 1.20 MiB, curl 0.51 MiB. |
| One application with missing dependencies | 50–500 MiB, occasionally much more | Roughly 20–300 MiB; choose the dependency closure, not just the named package. |
| Moderate security-style batch, e.g. 20–100 changed packages | 0.1–1 GiB | Roughly 0.05–0.6 GiB; browser/Qt/Mesa/toolchains and trigger regeneration can exceed this. |
| Broad rolling desktop refresh / “forky point release” | Roughly 1–6 GiB of changed installed payload, plus kernel/firmware if included | Roughly 0.5–4 GiB, strongly workload-dependent; not an upper bound. For testing/unstable there is no fixed stable-style point-release package set. |
| Kernel + modules + a regenerated UKI/initrd | Roughly 0.4–0.8 GiB including ordinary headers/metadata headroom | Roughly 0.3–0.7 GiB; full firmware refresh, DKMS or multiple separately stored initrds can push beyond 1 GiB. |

The kernel estimate uses the observed 239 MiB UKI + 124 MiB modules as its
starting point; kernel metapackage Installed-Size would badly undercount it.
If both a standalone initrd and a UKI are rewritten, count both unless the
actual send can clone shared extents. Already-compressed initrds can be almost
entirely new even when only a few inputs changed.

Using a **hypothetical comparable 11 GiB compressed full seed**, a 0.1 GiB
delta saves 99.1%, 0.5 GiB saves 95.5%, 2 GiB saves 81.8%, and 4 GiB saves
63.6%. A 250 MB UKI alone is only about 2.1% of that full seed. Against the
**observed plain 19.21 GiB full stream**, the metadata-only 266.4 MiB delta is
about 1.35% as large. Do not divide a compressed delta by an uncompressed seed
and advertise that as a codec-neutral saving.

The gap becomes small only when most **bytes**, not most package names, are
replaced: wide library/application churn, firmware/toolchains, rebuilding large
source trees, or repeated boot/cache regeneration. If a measured compressed
delta approaches, say, 60–80% of an equivalently encoded clean seed, a clean
reseed becomes a reasonable policy choice rather than preserving ancestry at all
costs. That is a proposed decision band, not a measured break-even threshold.
Include build/provision cost, reliability, target capacity, and confidence in a
clean state—not transport size alone.

There is no requirement for the send parent to be the child's literal UUID
ancestor; unrelated trees can still produce an incremental stream, generally
near-full if inode/extents cannot be reused. Conversely, a new BaseTrees-built
snapshot can retain useful sharing even though its output name is different.
The **immediate parent** must remain available unchanged at sender/receiver;
additional declared `-c` clone sources must too. All historical ancestors are
not technically required for the next `-p` receive. Current tooling deliberately
retains the whole chain as a stronger operational policy.

### Kernel delivery is a separate correctness boundary

`target-sync.sh` intentionally **does not update the ESP**. Copying a new root
with only new kernel modules while the ESP still boots the old UKI may fail or
boot a kernel inconsistent with the root. Kernel trial acceptance must include
boot-artifact publication, preservation of a bootable rollback combination,
space on the 1 GiB ESP, and actual UEFI rehearsal. Root default-subvolume flip
alone is not an atomic kernel/root update. The existing 239 MiB UKI makes ESP
retention a real capacity issue even when root deltas are cheap.

## 6. Cleanliness, reproducibility and the next useful trial

Long-lived clones accumulate residual conffiles, automatic/manual APT marks,
old kernels, source/build directories, package caches, root runtime state and
ad-hoc repairs. Old retained RO snapshots also retain removed extents. Deletes
are cheap to transmit, but disk space is not reclaimed while snapshots still
reference them. Neither BaseTrees nor Incremental alone solves this.

Fresh builds make undeclared state easier to discover, but **fresh is not
reproducible**: moving forky mirrors, latest mise/Node, moving Git refs and the
separate provisioning lanes remain nondeterministic. Reproducible clone updates
need a pinned parent revision/UUID, explicit package/repository snapshot and
version inputs, source revisions, lane order and manifests. Do not mistake
retaining a dirty parent for pinning an intentional base.

Recommended trial order, requiring separate authorization for writes:

1. **Keep the current loop. Compare encoded/compressed transport on disposable
   snapshots**, not the USB: original v1, v2 compressed-data, and optionally
   external zstd. Check received content, UUID/read-only semantics and pipeline
   failure propagation, then decide whether to change target-sync. This offers
   a concrete saving without relocating package ownership.
2. **One BaseTrees parity trial** on the same Btrfs: immutable retained tip →
   separate mkosi directory result, `Incremental=no`, no existing output names.
   Compare the same bounded non-kernel package/config lane against direct
   clone+nspawn. Inspect the snapshot parent and shared data; measure actual
   raw/compressed sends and extra finalization writes. Accept only if declaration
   and repeatability gains outweigh duplicated runner machinery/churn.
3. **Only if source-build iteration is a real bottleneck**, trial a fresh stable
   OS cache with Incremental + BuildPackages/BuildDirectory and bounded volatile
   payloads. Treat it as a new lineage; do not overwrite/adopt the current one
   implicitly. `mkosi shell` can be part of either trial, but is not itself an
   improvement worth a migration.
4. **Defer extension architecture** unless optional independent application
   enable/disable is wanted. If commissioned, start with a static additive tool
   in `/usr/local`, no dpkg ownership, no DM or kernel changes; verify ABI
   metadata and mutable-base APT interaction. Confext, portable and addons should
   follow specific configuration/service/boot needs, not be introduced to chase
   savings already achieved by snapshots.

Record before/after package versions, installed-size closure, changed generated
files, raw/encoded/externally compressed stream sizes, source/receiver checks,
and boot results separately. Periodic clean build-plus-provision comparison can
check drift without prematurely replacing the active delivery lineage. Cleanup,
snapshot retirement and reseeding remain deliberate operator decisions.

## Connections and verification limits

- [Btrfs delivery](/doc/btrfs/README.md) supplies the architectural boundary:
  a portable tree, send parent and writable deployment slot are different things.
  BaseTrees can change the producer without taking over activation.
- [USB deployment evidence](/doc/btrfs/usb-deployment.md#apt-trial-source-side-verified)
  provides measured metadata churn, not a general package-upgrade benchmark.
- [Shared toolkit](/doc/mkosi/toolkit.md#runtime-handling) explains why rerunning
  postinsts can refetch/rewrite runtime content independently of APT changes.
- [Mounted-slot toolkit](/files/repart/README.md#transfer-methods) distinguishes
  same-filesystem snapshots from cross-filesystem copies; this distinction also
  determines whether the proposed BaseTrees path preserves useful sharing.
- [QEMU guide](/doc/mkosi/qemu.md) covers the boot-verification instrument that
  mkosi's directory-root VM convenience does not replace.

This wave used source inspection, existing receipts, read-only package-status
parsing, file-size walks, and host subvolume/marker inspection. Estimates were
not validated by package installation or upgrade; receiver capabilities and USB
state were not tested. No claim here establishes clean-build reproducibility,
extension rollout safety or kernel-update activation correctness.
