---
type: Guide
title: Portable Surface hardware layer for debplus
description: Deployed tools, explicit custom-kernel preparation, and laptop package-route pointers.
resource: /files/linux-surface/README.md
status: active
modified: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-11-13}
sources:
  - resource: opencode://ses_e29ea7a8bffeXbpW67JklWns6i
    title: Implement Surface deployment and portable debplus kernel preparation
  - resource: https://github.com/linux-surface/linux-surface/tree/ea852b4eff5ed641571e13766bda5bd9cf121983
    title: Inspected Surface patches, BASE, configs, Debian metadata, and diagnostic script
---

# Surface hardware layer for debplus

This is an **optional hardware layer**, not the workstation's debplus policy.
Deploying it fetches Surface patches/configs/tools into `repo/` and copies
portable helpers. It never touches the running kernel or `/usr/local/src/linux`.
No laptop needs the AMD power hotfix, native-CPU workstation tuning, or another
debplus deployment just to use these tools.

The kernel helpers in `tools/debplus/` are copied from compfuzor's canonical
`files/linux-config-debplus/tools/`, not separately maintained forks. Run with
Node **22.18+** (native TypeScript stripping), Git, tar, patch, bash and make;
use xz for compressed configs. No npm install or generated JS is needed.
Kernel configuration additionally needs the selected source's build dependencies.

## Custom kernel, explicit steps

Use a complete **local stable Linux Git repository** and a full immutable commit
ID. This bundle does not download that large tree. The pinned Surface snapshot
is recorded in [upstream.json](upstream.json): its 7.3 patches say **v7.3.4** in
`patches/7.3/BASE`, despite Debian packaging metadata still saying 7.3.3.
Preparation follows BASE and refuses another source version, notably debplus's
older 7.3-rc5 pin. This is not evidence that an arbitrary 7.3 patch stack fits.

From this bundle's root (replace the source/config paths with laptop inputs):

```sh
linux="$HOME/src/linux-stable"
revision=$(git -C "$linux" rev-parse 'v7.3.4^{commit}')
node tools/surface.ts prepare --source "$linux" --revision "$revision" \
  --config "/boot/config-$(uname -r)" --output "$HOME/surface-work-7.3.4"
```

`--surface-repo /path/to/linux-surface` supports a local checkout instead of
`repo/`. `--surface-revision FULL-SHA` explicitly selects newer inputs; their
own BASE and matching config must exist. Working-tree edits in either donor
are **not** used: only committed bytes are exported. No fetch or ref switch
happens during preparation.

Preparation requires a **nonexistent output** and leaves failed attempts intact:

1. Export pinned Surface inputs under `surface/` and Linux under `kernel/src/`.
2. Apply every numbered patch in lexical order with no fuzz, to the export only.
3. Merge the chosen base, explicit `--fragment FILE` policies, and Surface's
   fragment **last**. No machine-specific debplus overrides are imported.
4. Evaluate Kconfig in `kernel/build/`; record `config.diff`, `unfulfilled.diff`,
   input hashes and source identity in `kernel/receipt.json`.

Any unfulfilled fragment request blocks building. Review dependency changes,
choose appropriate input policies, then use a new output. No automatic removal
or retry in a possibly half-patched tree. Absence of a receipt means preparation
did not finish. `source.tar` files are intentionally retained as export evidence
and consume additional disk space.

GCC is the default. Pass `--llvm` to select LLVM consistently for preparation
and later building. Optional debplus fragments are explicit policy decisions;
the workstation's native-CPU, Rust, debug, and signing assumptions may not suit
the laptop. An exported Debian config may also need reviewed standalone signing
settings; none are silently disabled here.

Inspect the diff and receipt, then explicitly build with a **distinct** local
and Debian package identity. One job is the laptop-safe default:

```sh
node tools/debplus/kernel.ts build --work "$HOME/surface-work-7.3.4/kernel" \
  --localversion=-debplus-surface.1 --package-version=7.3.4-1+debplus.surface.1 \
  --jobs 2
```

The builder checks the recorded config and input hashes and source version.
The receipt is provenance, **not a signature or integrity proof for every
exported source file**; subsequent source edits are not audited. Keep the
workspace private. Building produces packages but never installs them. This
workflow does not reuse the workstation-pinned `MAKE.ts` recipe or its AMD
hotfix allowance. Signing, key enrollment, boot entries, initramfs, package
installation and reboot remain separate operator decisions.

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

For `iptsd`, the `surface` control CLI, detachment, or the prebuilt kernel,
use the independent `linux-surface.repo.pb` package route. The maintained
[compfuzor guide](https://github.com/rektide/compfuzor/blob/main/doc/linux-surface/README.md)
maps components, activation boundaries, encrypted-root and Secure Boot cautions.
This is unrelated to the Bluetooth Surface Dial playbook.
