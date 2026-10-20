---
type: Operations
title: term-preserver source deployment
description: User-scoped installation here and on Deck, with a native SteamOS build and an optional binary-delivery follow-on.
resource: /doc/term-preserver/README.md
status: active
generated: {by: 'model:openai/gpt-6.1-sol#high', at: 2026-10-20}
sources:
  - resource: opencode://ses_ea4f8ada0ffewNWIOJfvKurc66
    title: tidy-tiger — publish term-preserver, deploy here and on Deck, and verify installed PTY retry/quit behavior
  - resource: /term-preserver.src.pb
    title: User-scoped source playbook with locked build and automatic installation
  - resource: /vars/common.yaml
    title: Rust build and install implementation; RUST_COPY installs a real file
  - resource: /doc/subsys.md#build-time-version-manager-pins
    title: Mise setup is a build action, not part of an inert render
  - resource: https://github.com/rektide/term-preserver/blob/db6895517d2b3be4527095a7fd9c03f5a8cd4e6f/README.md
    title: Published CLI behavior and optional shell/ssh/mosh/tmux launchers
---

# term-preserver

[`term-preserver.src.pb`](/term-preserver.src.pb) uses the shared Rust subsystem.
It defaults to user scope, builds release with `--locked`, then installs the
single `term-preserver` executable. It does not modify terminal settings or
enable a service. Shell/SSH/mosh/tmux are external runtime tools, not bundled.

The source checkout's `main` was fast-forwarded to
`db6895517d2b3be4527095a7fd9c03f5a8cd4e6f` on both
[GitHub](https://github.com/rektide/term-preserver) and
[Tangled](https://tangled.org/jauntywunderkind.bsky.social/term-preserver).
The compfuzor playbook downloads from GitHub over HTTPS.

## Local deployment

```sh
ansible-playbook -i 'localhost,' -c local term-preserver.src.pb
```

Default layout:

- `~/src/term-preserver-git`: generated deployment and build/install scripts.
- `~/src/term-preserver-git/repo`: dedicated jj deployment workspace, backed by
  `~/archive/rektide/term-preserver`; not the original `~/src/term-preserver`.
- `~/.local/bin/term-preserver`: installed executable (symlink by default).

For a real executable independent of `target/`, pass typed extra-vars:

```sh
ansible-playbook -i 'localhost,' -c local term-preserver.src.pb \
  -e '{"RUST_COPY":true}'
```

Both forms were deployed locally. The final local install uses the copy form.
`RUST_COPY` is a **local install representation**, not a remote-transfer mode.

## Deck deployment

Deck's interactive shell already finds `~/.cargo/bin/term-preserver`. Install
there to replace that existing binary rather than leave a newer executable in
an unsearched `~/.local/bin`. The old developer checkout `~/src/term-preserver`
is left alone; deployment uses a separate clone.

This commissioning uses a plain Git archive because Deck does not have the
controller's jj/Node repository runner at the controller's absolute path.
Keep the actual Git checkout separate from the deployment's `repo` exposure.
Do not set `REPO_DIR` to `DIR/repo` in this legacy non-archive lane: its exposure
task would try to replace the directory with a self-link.

```sh
ssh deck 'mkdir -p ~/.local/opt ~/.local/bin'
ansible-playbook -i ~/.ansible/deck term-preserver.src.pb -e '{
  "ARCHIVE_DOWNLOAD":false,
  "BINS_RUN_BYPASS":true,
  "BECOME":false,
  "USER":false,
  "OWNER":"deck",
  "GROUP":"deck",
  "HOMEDIR":"/home/deck",
  "REPO_DIR":"/home/deck/archive/rektide/term-preserver",
  "GLOBAL_BINS_DIR":"/home/deck/.cargo/bin",
  "RUST_COPY":true
}'
```

`BECOME=false` avoids the shared controller-side permission heuristic's sudo
selection for remote home paths. `USER=false` disables account management;
explicit `HOMEDIR` keeps user-mode paths correct. JSON booleans matter:
`-e ARCHIVE_DOWNLOAD=False` supplies a truthy string to the shared custom test.
Rendering is separated from building so the compiler environment is explicit.

### Native build without SteamOS development packages

Observed host: SteamOS 3.9.3, x86-64, glibc 2.43; no system C compiler or C
development headers, and no passwordless sudo. Existing user tools include
Rust 1.89.0 and Zig 0.14.1. Use Zig's C driver as the native GNU target linker;
there is no system package install or read-only-root change.

The commissioning scratch linker at
`~/src/compfuzor/.test-agent/term-preserver/zig-cc` is executable and contains:

```sh
#!/bin/sh
exec "$HOME/.local/share/mise/installs/zig/0.14.1/bin/zig" cc -target x86_64-linux-gnu "$@"
```

This wrapper is commissioning scratch, not a new shared subsystem. Recreate it
at that path if repeating the commands on a fresh host. On Deck:

```sh
cd ~/archive/rektide/term-preserver
env PATH="$HOME/.cargo/bin:$PATH" \
  RUSTUP_TOOLCHAIN=1.89.0 \
  CARGO_TARGET_X86_64_UNKNOWN_LINUX_GNU_LINKER="$HOME/src/compfuzor/.test-agent/term-preserver/zig-cc" \
  cargo build --release --locked
~/src/term-preserver-git/bin/install-rust.sh
```

The generated `bin/build-rust.sh` was also run successfully with that same
environment. The installed file's SHA-256 matched Deck's release output:
`3256e6c468bf5e408adb978bdfa76c4e7c9bb534ae67a3e477b3d0d8b51843a0`.

No `target-cpu=native` flag is used. This still builds **on Deck**; Zig supplies
the linker/libc development environment, not a prebuilt `term-preserver`.

## Verification and follow-on

- Source: 179 nextest tests passed locally. The current relay harness needs
  `CARGO_BIN_EXE_term-preserver` set to the absolute debug executable under
  nextest; without it, eight relay tests fail before exercising the program.
- `cargo clippy --locked --all-targets` passed with existing warnings about
  `eyre::bail!`'s macro semicolon and an unused `serde_json` dependency.
- Local Ansible deployment passed in symlink and copy modes; installed binary
  passed a real-PTY smoke test of relay, OSC title passthrough, retry, and quit.
- Deck Ansible rendering, native locked release build, generated build/install
  scripts, `--help`, and that same real-PTY smoke test passed. The interactive
  shell resolves the updated `~/.cargo/bin/term-preserver`. `ldd` resolves its
  loader/libc/pthread/dl dependencies; it is not a fully static executable.
- Deck's original developer checkout was not modified. Its separate deployment
  clone has untracked `target/` build output (the upstream `.gitignore` does not
  exclude it); no cleanup or ignore-policy change was made.

The [optional Rust artifact-delivery seed](/design/rust-delivery/seed0.gpt61s.md)
proposes a small explicit transfer/install lane, separate from source builds.
It is not implemented by this playbook. The
[Rust storage guide](/doc/rust-storage/README.md) covers the distinct cache and
target-reclamation concerns; copying an installed executable severs its runtime
dependence on a source tree but does not establish cross-host compatibility.
