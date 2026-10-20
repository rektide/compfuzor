---
type: Operations
title: term-preserver deployment
description: Standard rust-subsystem deployment at /opt/term-preserver-git; native SteamOS build via a Zig target linker; binary installed to /usr/local/bin.
resource: /doc/term-preserver/README.md
status: active
generated: {by: 'model:glm-5.3', at: 2026-10-21}
sources:
  - resource: opencode://ses_ea4f8ada0ffewNWIOJfvKurc66
    title: tidy-tiger — publish term-preserver and settle the /opt deployment after repeated layout corrections
  - resource: /term-preserver.src.pb
    title: The settled playbook: fixed /opt prefix, RUST_COPY, explicit build
  - resource: /afk-dim.src.pb
    title: RUST_COPY precedent for a real installed file
  - resource: /doc/subsys.md#build-time-version-manager-pins
    title: build-mise.sh pin behavior in the build lane
---

# term-preserver

[`term-preserver.src.pb`](/term-preserver.src.pb) is a stock `RUST: True`
deployment at **`/opt/term-preserver-git`**: `bin/` carries the generated
`build-mise.sh`, `build-rust.sh`, `build.sh`, `install-rust.sh`, `install.sh`
utilities, `repo` is the source workspace, `etc → /etc/opt/term-preserver-git`.
`RUST_COPY` installs a real 0755 `term-preserver` into `GLOBAL_BINS_DIR`
(`/usr/local/bin`), not a symlink into `target/`.

`BINS_RUN_BYPASS` keeps rendering inert: build and install are explicit
operator actions (`bin/build.sh`, then `sudo bin/install.sh` where
`GLOBAL_BINS_DIR` is root-managed).

Source `main` is `db689551` on [GitHub](https://github.com/rektide/term-preserver)
(and Tangled); the playbook clones GitHub over HTTPS.

## Provisioning

`/opt` is root-owned everywhere. Create the deployment directory once, owned by
the deploying user; the render itself then needs no privileges beyond that:

```sh
sudo mkdir -p /opt/term-preserver-git && sudo chown "$USER": /opt/term-preserver-git
ansible-playbook -i 'localhost,' -c local term-preserver.src.pb   # local
```

SteamOS has no system C compiler, so build there with an explicit target linker
(wrapper kept at `~/.local/share/compfuzor/zig-cc`, using mise's Zig):

```sh
env PATH="$HOME/.cargo/bin:$PATH" \
  CARGO_TARGET_X86_64_UNKNOWN_LINUX_GNU_LINKER="$HOME/.local/share/compfuzor/zig-cc" \
  /opt/term-preserver-git/bin/build.sh
```

`/usr/local` on Deck is the steamos-offload bind mount; its `bin` is
user-writable, so `bin/install.sh` needs no sudo there (it does locally).

## State

- **Local (2026-10-21): complete.** Rendered, built, installed; a real-PTY
  smoke test (relay, OSC passthrough, space-retry, q-quit) passed against
  `/usr/local/bin/term-preserver`. The earlier improvisations (`/opt/term-preserver`
  bare binary, `~/.cache/compfuzor/term-preserver` staging) are removed.
- **Deck: staged.** Source clone built at `~/archive/rektide/term-preserver`
  (SHA-256 `3256e6c4…`, PTY-smoke-tested), zig-cc + smoke.py at
  `~/.local/share/compfuzor/`, `/etc/opt/term-preserver-git` created. Pending
  only the one-time `sudo mkdir/chown` of `/opt/term-preserver-git`, then the
  same render/build/install sequence (no further sudo).

Verification history: 179 nextest tests and clippy pass in the source checkout
(relay tests need `CARGO_BIN_EXE_term-preserver` under nextest).

The [optional Rust artifact-delivery seed](/design/rust-delivery/seed0.gpt61s.md)
sketches copying binaries to other systems instead of building there; it is not
implemented by this playbook.
