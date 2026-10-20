---
type: Operations
title: term-preserver source deployment
description: System installation under /opt, cleanup of the rejected user deployment, and Deck's pending sudo installation.
resource: /doc/term-preserver/README.md
status: active
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-10-20}
sources:
  - resource: opencode://ses_ea4f8ada0ffewNWIOJfvKurc66
    title: tidy-tiger — publish and build term-preserver, then honor the human correction to /opt and remove the rejected user layout
  - resource: /term-preserver.src.pb
    title: System-prefix source playbook with a copied executable and explicit sudo installation
  - resource: /vars/common.yaml
    title: Rust build and install implementation; RUST_COPY installs a real file
  - resource: /doc/subsys.md#build-time-version-manager-pins
    title: Mise setup is a build action, not part of an inert render
  - resource: https://github.com/rektide/term-preserver/blob/db6895517d2b3be4527095a7fd9c03f5a8cd4e6f/README.md
    title: Published CLI behavior and optional shell/ssh/mosh/tmux launchers
---

# term-preserver

[`term-preserver.src.pb`](/term-preserver.src.pb) uses the shared Rust subsystem.
The operator rejected the initial user-scoped layout. **The intended install is
`/opt/term-preserver/bin/term-preserver`, exposed through
`/usr/local/bin/term-preserver`.** Do not recreate a deployment in `~/src` or
`~/.local/opt` to avoid asking for sudo.

The playbook sets a fixed `NAME`, puts `DIR` under `OPTS_DIR` (`/opt` by default),
and disables `USERMODE`. It builds with `--locked`, copies the executable into
the prefix's `bin`, then links that installed copy into the command path. It
does not leave the runtime executable pointing into a source `target/` directory.
`BINS_RUN_BYPASS=true` makes rendering separate from building and installation;
generated `bin/build.sh` is an operator action and `bin/install.sh` is the final
sudo action. Provision the system deployment with appropriate administrator
permissions; home-directory installation is not an implicit fallback.

No terminal settings or service are installed. Shell/SSH/mosh/tmux remain
external runtime tools, not bundled dependencies.

The source checkout's `main` was fast-forwarded to
`db6895517d2b3be4527095a7fd9c03f5a8cd4e6f` on both
[GitHub](https://github.com/rektide/term-preserver) and
[Tangled](https://tangled.org/jauntywunderkind.bsky.social/term-preserver).
The compfuzor playbook downloads from GitHub over HTTPS.

## Current installation and cleanup

The local machine now has the real executable in `/opt/term-preserver/bin`, with
the `/usr/local/bin` symlink. Its PTY relay/retry/quit smoke test passed after
this correction.

On **both machines**, the rejected generated `~/src/term-preserver-git` directory,
`~/.local/opt/term-preserver-git` link, and
`~/.config/term-preserver-git` generated catalog were removed. The local jj
deployment workspace was clean and was forgotten before its files were removed.
The extra `~/src/compfuzor/.test-agent/term-preserver` commissioning helpers were
moved out of `~/src` into the cache handoff directory. The standalone user-bin
copies from the initial deployment were removed so they cannot shadow the new
system install. No existing `~/src/term-preserver` developer checkout was changed.
The source archives under `~/archive/rektide/term-preserver` remain.

## Deck: final sudo step

The **already built and PTY-tested Deck binary** is staged at:

```text
/home/deck/.cache/compfuzor/term-preserver/term-preserver
```

This is temporary installation staging, not an alternative runtime prefix.
Deck's `/opt` installation is **pending the operator's sudo step**. On Deck:

```sh
sudo /home/deck/.cache/compfuzor/term-preserver/install.sh
```

The staged script checks `term-preserver.sha256`, copies the real file with
mode `0755` to `/opt/term-preserver/bin/term-preserver`, links
`/usr/local/bin/term-preserver` to it, checks the installed bytes, and runs
`--help`. Its essential install operations are:

```sh
sudo install -D -m 0755 \
  /home/deck/.cache/compfuzor/term-preserver/term-preserver \
  /opt/term-preserver/bin/term-preserver
sudo ln -sfnT /opt/term-preserver/bin/term-preserver /usr/local/bin/term-preserver
```

The old `~/.cargo/bin/term-preserver` copy is gone. The pre-existing mise shim
was retained; its fallback to an executable later in PATH was tested. After
installation, a new shell can find the system command. To check unambiguously:

```sh
/usr/local/bin/term-preserver --help
readlink -f /usr/local/bin/term-preserver
```

## Native Deck build

Observed host: SteamOS 3.9.3, x86-64, glibc 2.43; no system C compiler or C
development headers, and no passwordless sudo. Existing user tools include
Rust 1.89.0 and Zig 0.14.1. Use Zig's C driver as the native GNU target linker;
there is no system package install or read-only-root change.

The retained commissioning linker at
`~/.cache/compfuzor/term-preserver/zig-cc` is executable and contains:

```sh
#!/bin/sh
exec "$HOME/.local/share/mise/installs/zig/0.14.1/bin/zig" cc -target x86_64-linux-gnu "$@"
```

This wrapper is commissioning support, not a shared subsystem. To build again
on Deck without installing system development packages:

```sh
cd ~/archive/rektide/term-preserver
env PATH="$HOME/.cargo/bin:$PATH" \
  RUSTUP_TOOLCHAIN=1.89.0 \
  CARGO_TARGET_X86_64_UNKNOWN_LINUX_GNU_LINKER="$HOME/.cache/compfuzor/term-preserver/zig-cc" \
  cargo build --release --locked
```

Refresh the staged binary and its checksum deliberately before installing a
different build; the staged installer does not fetch or build automatically.
The current staged file's SHA-256 matches Deck's verified release output:
`3256e6c468bf5e408adb978bdfa76c4e7c9bb534ae67a3e477b3d0d8b51843a0`.

No `target-cpu=native` flag is used. This still builds **on Deck**; Zig supplies
the linker/libc development environment, not a prebuilt `term-preserver`.

## Verification and follow-on

- Source: 179 nextest tests passed locally. The current relay harness needs
  `CARGO_BIN_EXE_term-preserver` set to the absolute debug executable under
  nextest; without it, eight relay tests fail before exercising the program.
- `cargo clippy --locked --all-targets` passed with existing warnings about
  `eyre::bail!`'s macro semicolon and an unused `serde_json` dependency.
- The earlier Ansible deployments and native Deck locked release build passed,
  but their user-scoped install location was subsequently rejected and removed.
- The local `/opt` binary and the staged Deck binary passed a real-PTY smoke
  test of relay, OSC title passthrough, retry, and quit. Deck's `ldd` resolves
  loader/libc/pthread/dl dependencies; it is not a fully static executable.
- The new prefix-install regression and existing Rust-bin tests passed (three
  tests): rendering does not install, explicit installation creates a real
  prefix binary and command symlink, and the command still runs after the test
  source artifact is removed.
- Deck's original developer checkout was not modified. Its separate deployment
  clone has untracked `target/` build output (the upstream `.gitignore` does not
  exclude it); no build-output cleanup or ignore-policy change was made.

The [optional Rust artifact-delivery seed](/design/rust-delivery/seed0.gpt61s.md)
proposes a small explicit transfer/install lane, separate from source builds.
It is not implemented by this playbook. The
[Rust storage guide](/doc/rust-storage/README.md) covers the distinct cache and
target-reclamation concerns; copying an installed executable severs its runtime
dependence on a source tree but does not establish cross-host compatibility.
