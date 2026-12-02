---
type: Report
title: A received seedctl runs from an immutable toolkit without a checkout
description: Headless Btrfs toolkit experiment, runnable receiver and evidence, with suggested boundaries for packaging, transfer, admission, and activation.
resource: /design/seedctl/toolkit-playground0.gpt62solxh.md
status: draft
generated: {by: 'model:openai/gpt-6.2-sol#xhigh', at: '2026-12-02'}
sources:
  - {resource: 'opencode://ses_dc775caa5ffe9ZBmqu0r3Cvx1b', title: 'Build, full and incremental replication, and checkout-free headless runs'}
  - {resource: /design/seedctl/baseline-build0.glm53m.md, title: 'G’s immutable headless OS tree and package inventory'}
  - {resource: /design/seedctl/unified-seedctl0.gem4.md, title: 'Single offline CLI and typed Btrfs artifacts'}
  - {resource: /seed-machine.opt.pb, title: 'Existing offline archive staging recipe'}
  - {resource: /tasks/mkosi/toolkit-files.yml, title: 'Shared legacy staging paths and copied slot libraries'}
  - {resource: /files/seedctl/replicate.ts, title: 'Existing native transport and verified receipt'}
---

# Toolkit playground: receive first, then run

**Keep one runnable subvolume; build successors from their retained parent.** The experiment sent a 151 MB toolkit to a blank, independent Btrfs filesystem, then the received `seedctl` sent a successor with the same runtime in **864 bytes**. Both ran in G’s read-only `systemd-nspawn` baseline with no Node on its `PATH`, no checkout bind and no external network. The successor only changes release metadata: this shows that a private runtime need not make every update large, not that a real code or Node upgrade is 864 bytes.

## Play it

On the current amd64 Btrfs host, from the checkout. This **replays the retained receiver**, requiring neither the donor subvolumes nor the Node input archive. The harness attaches the image read-only, enters G’s RO tree directly (no boot, login, or writable OS clone), and detaches on exit.

```sh
S="$PWD/.test-agent/seedctl-toolkit0"
sudo unshare --mount --propagation private bash tests/integration/seedctl-toolkit-play.sh \
  replay "$S/run.IhN6oe" 20261202-2056
# Use 20261202-2055 for the previous generation.
```

To build and transfer again, using the retained archive: the [assembler](/files/seedctl-toolkit/assemble.sh) makes ordinary files, and the [harness](/tests/integration/seedctl-toolkit-play.sh) seals and transfers them. It prints a new run path; no old output is overwritten. It uses `btrfs`, `mkfs.btrfs`, `losetup`, `udevadm`, `jq` and `systemd-nspawn` from the host. G’s baseline in `.test-agent/seedctl-baseline0/baseline/20261202-ro` is the only other scratch input. Use trusted staged files and receiver images only.

```sh
S="$PWD/.test-agent/seedctl-toolkit0"
stage=$(mktemp -d "$S/stage.XXXXXX")
files/seedctl-toolkit/assemble.sh "$stage" 20261202-2055 \
  ed9b1fd52f171282a987034465234eca7a08237b \
  "$S/inputs/node-v26.13.1-linux-x64.tar.xz" \
  5c063e46bab0fbc1c17cc445d7ff129cbdcd0471be6ed83b6ab864f8143bc864
sudo unshare --mount --propagation private bash tests/integration/seedctl-toolkit-play.sh \
  run "$stage" 20261202-2056
```

The assembler rechecks that digest. I copied the archive from the prior clean-build cache, fetched the pinned release’s [`SHASUMS256.txt`](https://nodejs.org/dist/v26.13.1/SHASUMS256.txt) and detached signature, and verified them with `gpgv` using the [existing recipe keyring material](/files/mkosi/seed-clean.node-release-keys.asc). `inputs/signature.log` records the signer (`5BE8A3F6C8A5C01D106C0AD820B1A390B168D356`). If the scratch archive is lost, fetch the same basename from that release directory and use the same pinned digest. No network is needed after obtaining inputs.

## What landed and what was proven

| Retained under `$S` | Observation |
|---|---|
| `run.IhN6oe/sender/toolkit/amd64/{20261202-2055,20261202-2056}-ro` | Two flat, root-owned RO snapshots, each 150,938,409 apparent bytes (144 MiB); the private Node ELF alone is 150,348,872 bytes (99.6%). The second is derived from the first, sharing its runtime extents. |
| `run.IhN6oe/receiver.btrfs` | Btrfs FS `88a89a14-b8fe-47c7-a407-c674fb43ae9c` (distinct from the sender), 512 MiB logical / 78.0 MiB allocated on host. Both RO receives are present under `toolkit/amd64/`; image is detached. |
| `run.IhN6oe/full.json`, `delta.json`, `full-plan.json` | Existing `seedctl replicate` preview left no output or record on the receiver. Apply verified both plain proto-2 streams against the receiver RO flag, stream UUID and transaction. A repeat to the occupied destination was refused. `diff -qr` matched each source and receive. |
| `run.IhN6oe/guest.log`, `replay-K1.log`, `replay-K2.log` | Both received releases ran via a simulated public symlink in `/run`. Writing the toolkit was refused. `firstboot plan` reported `would-remove` and `firstboot reset` actually removed a fixture hostname in guest tmpfs. The baseline remained `ro=true` with `machine-id` still `uninitialized`. |
| `inputs/`, `stage.jmW6jm/` | Signed checksum inputs, 34,093,052-byte Node archive, and unprivileged file staging tree (144 MiB apparent; reflinked into the donor). |

K1 stream `(1a9762c7-5dfe-4745-b669-25ab71d0f7e1, 1350659)` was 151,007,074 bytes. K2 stream `(983e17e4-48e3-2e42-9667-708da38e289e, 1350661)` was 864 bytes, naming K1’s exact stream identity as its parent. Both transactions matched the receivers’ `Send transid`; their received UUIDs match the stream UUIDs, not the new local subvolume UUIDs. Receipts live on the receiver under `.seedctl/replicate/` and are copied out for inspection; paths inside the receipts refer to the transient mount.

The payload is committed `seedctl` sources, four `seedctl layout` repart definitions, a private Node executable plus license, and one launcher. No npm, mise, standalone `repart` or `mount-options`, authoring inputs or machine store were required for this demo. It is **checkout-free, not OS-independent**: Node is dynamically linked; Debian supplies its loader/libraries and shell, and storage operations still need native tools and privileges. The actual transfer ran on the host, not in the guest. No systemd mount unit, selector switch, independent guest kernel, in-guest privileged storage, far-peer relay, unsupported OS/arch, installation, capture, spawn or release qualification was tested.

## Where I would cut it next

| Responsibility | Boundary and replacement |
|---|---|
| **Resolve assets → assemble files** | Split the Node verification in [`seed-clean-resolve.py`](/files/mkosi/seed-clean-resolve.py) from its Debian/APT profile and “newest LTS” policy. Consume pinned inputs offline. Replace seed-specific branches of `seed-machine.opt.pb`/`toolkit-files.yml` with a single file recipe that names entrypoints and their actual closure. The assembler should not need root, mkosi or a Btrfs mount. Keep tools such as mise in authoring/site packages until an offline job demonstrably needs them. |
| **Seal/revise → transmit** | Keep a flat executable unit, not another `runtime/current` selector. Revise a private RW snapshot and replace only changed files; blindly re-extracting Node can lose incremental savings even when its hash matches. Keep `replicate.ts` generic: it owns filesystem/parent rechecks, lock, flush and receipts, not toolkit interpretation. Measure a real code edit and a Node change before considering a separate runtime volume. |
| **Admit → select → observe running** | A valid receive is not approval to run its code as root. Read candidate metadata with the *known-good* tool and review provenance, platform, entrypoints and supported on-disk record versions before selection; the release label alone establishes none of these. Keep the selected-for-next-mount UUID distinct from the mounted UUID; test “selected K2, still executing K1,” then remount and retain K1 for recovery. Do not remount underneath an active tool or roll back its binary across state it can no longer read. Keep an explicit known-good recovery path that does not require executing the candidate. |
| **Locate immutable files → place mutable work** | The test launcher resolves its own path and uses Node beside it. One OS-owned public link into `/run/seed-toolkit` is enough; no `/usr/local` shim, host-node bind, or global runtime for deployment. `repart` currently infers code *and* `DIR/var` from its installed executable path. Give its renderer explicit input/output roots (mkosi’s token stamping does not need disk tooling); give disk drafts/mount records an explicit state root. Share the source modules/defs directly, not the installed `etc/slot-lib` copies. Test both standalone repart consumers and the rehearsal service/script before removing their old paths. |

These boundaries fit one CLI but avoid coupling all of its jobs to one environment. Keep the current archive production/reader/rotation untouched until a production consumer is ready to replace that chain. For the next toolkit-only proof I would use a tiny actual `seedctl` code change, exercise a rejected candidate and selected-versus-mounted state, then show remount and recovery on this same fixture before involving an OS generation or an install target.
