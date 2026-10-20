---
type: Design
title: Optional Rust binary delivery — a small first slice
description: Separate where a Rust executable is built from how it is installed, starting with term-preserver and Deck.
resource: /design/rust-delivery/seed0.gpt61s.md
status: proposal
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-10-20}
sources:
  - resource: opencode://ses_ea4f8ada0ffewNWIOJfvKurc66
    title: tidy-tiger — source deployment on Deck and initial optional binary-transfer direction
  - resource: /vars/common.yaml
    title: Existing Rust build, install, and RUST_COPY behavior
  - resource: /tests/integration/rust_bins.test.py
    title: Copy installation tests, including replacing an existing symlink
  - resource: /doc/config/zimtest-native-stack.md
    title: Precedent for a target-only standalone executable copy without production bookmark promotion
  - resource: /doc/rust-storage/README.md
    title: Cache and source-target reclamation are separate from executable delivery
  - resource: /doc/subsys.md#declared-links-and-shared-link-delivery
    title: Existing declared link/copy publication, atomic mutation, and status contracts
---

# Optional Rust binary delivery

## Situation

The current commission is to publish and deploy `term-preserver`, **building on
Deck first**. Binary transfer is a follow-on direction, not authorization for a
new release service or automatic fallback. See the
[deployment account](/doc/term-preserver/README.md) for commands and results.

Compfuzor already has `RUST_COPY=true`: `install-rust.sh` copies a locally built
executable into `GLOBAL_BINS_DIR` instead of symlinking it through the checkout.
It does **not** transfer a controller executable to another host or skip builds.
The [Rust bin tests](/tests/integration/rust_bins.test.py) cover this distinction's
local install side, including conversion from an existing symlink.

## First useful slice

Offer an explicit choice between **source on target** and **supplied artifact**.
Keep source builds as the current default. The smallest artifact lane could:

1. Accept one controller-local executable and its declared binary name, target
   triple, source revision, enabled features, and SHA-256. These are provenance
   and compatibility inputs, not a new package registry.
2. Transfer it with Ansible's copy transport into a target-side candidate file;
   never leave a symlink pointing into the controller's checkout.
3. Verify its digest and run a declared smoke check on the target, then replace
   the installed file by a same-filesystem rename. A failure leaves the previous
   executable in place. Never silently switch to a source build.
4. Skip checkout/toolchain/build actions for that selected delivery mode, while
   retaining ordinary config/service installation. Status should distinguish an
   intentionally absent checkout from a broken source deployment.

An explicit controller path is enough to try this. A revision-addressed GitHub
release download with a pinned digest is another plausible source later; do not
require a release pipeline just to copy between two personal machines.

Reuse existing publication machinery where it fits:
[declared LINKS already supports link/copy representations, atomic publication,
and status](/doc/subsys.md#declared-links-and-shared-link-delivery). The new concern
is artifact selection and cross-host transport, not inventing another generic
destination manager. Decide how the staged artifact enters that contract before
choosing new variables or adding another installer.

## Compatibility is the main boundary

Matching `x86_64` alone is insufficient. Record OS/ABI, CPU baseline (avoid
`target-cpu=native` for shared artifacts), dynamic loader, libc requirements,
and other shared-library dependencies. `term-preserver` launches external
shell/ssh/mosh/tmux programs as selected; transferring its executable does not
install those tools or user configuration.

Two build strategies are worth testing rather than assuming:

- **GNU/Linux baseline build:** build against a deliberately chosen older glibc
  baseline; inspect the actual ELF dependencies and smoke-test each recipient.
- **Static musl:** potentially simpler single-file delivery, but first verify
  this crate's PTY, signals, terminal restoration, and launcher behavior on that
  target. A successful static link alone does not verify runtime behavior.

The Deck build's Zig linker is a way to avoid SteamOS system development
packages; it is not itself a cross-host delivery implementation or proof that
arbitrary artifacts are portable.

## Related boundaries

- [Target-only executable precedent](/doc/config/zimtest-native-stack.md): a
  copied binary need not advance a production bookmark or replace another
  account's executable.
- [Rust storage](/doc/rust-storage/README.md): compiler caching and target
  sweeping solve different problems. A real installed copy avoids runtime
  dependence on `target/`, but neither caching nor copying defines an artifact's
  provenance or compatibility.
- [Compile/apply seam](/doc/arch.md#1-system-shape): delivery selection belongs
  in explicit compiled intent, not an opportunistic build-script side effect.
