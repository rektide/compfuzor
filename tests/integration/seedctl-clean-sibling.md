---
type: TestGuide
title: Qualify a synthetic second kernel on a disposable Btrfs receiver
description: Opt-in check of a signed Trixie kernel, a synthetic sibling and its full and incremental transfers from a sealed seed run.
resource: /tests/integration/seedctl-clean-sibling.md
status: active
generated: {by: 'model:openai/gpt-6.2-sol', at: '2026-11-28'}
sources:
  - {resource: 'opencode://ses_ddf08c533ffeBT6OrxMSo2mLVD', title: 'Move the second kernel off the ordinary seed path'}
  - {resource: /design/seedctl/seedbuild-implementation0.gpt62ast.md, title: 'Single production sender and test-only sibling cutover'}
---

# Qualify a synthetic second kernel

This is a privileged integration test, **not** a normal build or publish step.
It uses the sealed primary and original, quiescent mkosi working subvolume from
a [clean run](/doc/mkosi/seedctl-clean-build.md). Provide a private scratch
parent outside the run on the same Btrfs filesystem with room for a disposable
24 GiB sparse receiver and the sibling. The test attaches only its own raw file.

Use an isolated directory or throwaway Debian environment to collect matching
Debian Trixie `InRelease`, `main/binary-amd64/Packages.xz`, and the concrete
`linux-image-…+deb13-amd64` `.deb` named by that index. Do not add Trixie to
the builder's APT sources. Obtain the index and release from the same Debian
mirror state (or archive snapshot); the package must be the exact listed bytes.
The test verifies the release with the host Debian archive keyring, then the
index digest and the selected package tuple and digest. It does not pick or
download a kernel.

```sh
sudo bash "$run/tree/tests/integration/seedctl-clean-sibling.sh" \
  "$run" "$scratch_parent" "$inrelease" "$packages_xz" "$kernel_deb"
```

The fixture keeps the original writable tree and primary unchanged. It checks
the common parent, the old kernel, modules and EFI loaders, the new boot entry
and portable initrds, the exact package difference and kernel archive metadata,
the protocol-2 full/incremental receipt relationship, and module bytes on the
actual receiver. It retains diagnostic files under the scratch path it prints;
no artifacts are published. If teardown can't verify its attachment, inspect
the leftover scratch state rather than detaching devices by guesswork.

This is **not** boot evidence. The separate
[update OVMF harness](/tests/integration/seedctl-update-ovmf.sh) still exercises
the bridge and rollback with its own fixture; it does not boot this signed
Trixie sibling.
