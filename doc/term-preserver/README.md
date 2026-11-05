---
type: Operations
title: term-preserver deployment
description: Standard rust-subsystem deployment at /opt/term-preserver-git; native SteamOS build via a Zig target linker; binary installed to /usr/local/bin.
resource: /doc/term-preserver/README.md
status: active
generated: {by: 'model:glm-5.3', at: 2026-11-03}
sources:
  - resource: opencode://ses_ea4f8ada0ffewNWIOJfvKurc66
    title: tidy-tiger — publish term-preserver and settle the /opt deployment after repeated layout corrections
  - resource: opencode://ses_e5f869de1ffeVuxGIMaXT4Z6IN
    title: shiny-cactus — verify the live deck deployment, confirm the sudo precondition already done, push the embedded-SSH series
  - resource: /term-preserver.opt.pb
    title: "The playbook: conventional .opt carrier with INSTANCE git, RUST_COPY, explicit build"
  - resource: /afk-dim.src.pb
    title: RUST_COPY precedent for a real installed file
  - resource: /doc/subsys.md#build-time-version-manager-pins
    title: build-mise.sh pin behavior in the build lane
---

# term-preserver

[`term-preserver.opt.pb`](/term-preserver.opt.pb) is a stock `RUST: True`
deployment at **`/opt/term-preserver-git`** — the `.opt` carrier plus
`INSTANCE: git` (the ghost/aurora/android shape; no bespoke `DIR`): `bin/` carries the generated
build/install utilities (`build-mise.sh`, `build-rust.sh`, `build.sh`,
`install-rust.sh`, `install.sh`, plus the `clean-rust.sh` /
`build-cleanup.sh` post-build reclaim pair and the Nov 5 refresh's zim-lane
and runtime bins), `repo` is the source workspace, `etc → /etc/opt/term-preserver-git`.
`RUST_COPY` installs a real 0755 `term-preserver` into `GLOBAL_BINS_DIR`
(`/usr/local/bin`), not a symlink into `target/`.

`BINS_RUN_BYPASS` keeps rendering inert: build and install are explicit
operator actions (`bin/build.sh`, then `sudo bin/install.sh` where
`GLOBAL_BINS_DIR` is root-managed).

Source `main` is `72a373a4` on [GitHub](https://github.com/rektide/term-preserver)
(the 13-commit embedded-SSH series, verified and pushed 2026-11-03; the Tangled
mirror trails at `57990f7d`); the playbook clones GitHub over HTTPS.

## Provisioning

`/opt` is root-owned everywhere. Create the deployment directory once, owned by
the deploying user; the render itself then needs no privileges beyond that:

```sh
sudo mkdir -p /opt/term-preserver-git && sudo chown "$USER": /opt/term-preserver-git
ansible-playbook -i 'localhost,' -c local term-preserver.opt.pb   # local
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

- **Local (2026-11-05): refreshed; target trimmed.** A clean-lane render
  refreshed `bin/` to current repo state (zim-lane bins, compfuzor-runtime,
  catalog, `clean-rust.sh` + `build-cleanup.sh`) and the first real
  keep-bins reclaim removed the target bulk (~190M: deps, build scripts,
  fingerprints, debug tree) while keeping `target/release/term-preserver`
  and the installed binaries; the next `bin/build.sh` is a cold full build.
  Earlier (2026-10-21): rendered, built, installed; a real-PTY smoke test
  (relay, OSC passthrough, space-retry, q-quit) passed against
  `/usr/local/bin/term-preserver`. The earlier improvisations
  (`/opt/term-preserver` bare binary, `~/.cache/compfuzor/term-preserver`
  staging) are removed.
- **Deck (2026-11-03): deployed and verified.** The one-time
  `sudo mkdir/chown` of `/opt/term-preserver-git` was already done (deck-owned
  since Oct 21); the Oct 21 render lives there with
  `repo → ~/archive/rektide/term-preserver` and
  `etc → /etc/opt/term-preserver-git`. `/usr/local/bin/term-preserver` (real
  file, Oct 27 build) and `tper` (symlink to it) are installed and answer
  `--help`; a real-PTY smoke (relay, OSC passthrough, retry, quit) passed
  against the installed binary. The deck clone is still `db689551` (no
  `shell/`, no `tper.rs`), behind upstream: uplifting it needs the tta/tmax
  sibling checkouts on deck (post-`90dc1b4a` path deps — `link-siblings.sh`
  defaults to controller paths) and a re-render that includes the Zim lane,
  since the Oct 21 render predates the playbook's `ZIM_MODULES` entry (no
  `zim/` fragments in `etc/`, no `install-zim-user.sh` in `bin/`).

Verification history: 243 nextest tests and clippy pass at `72a373a4`
(2026-11-03; the sole clippy warning is in the sibling `tmux-interface-control`
dependency); 179 at the `db689551` era (2026-10-21). Relay tests need
`CARGO_BIN_EXE_term-preserver` under nextest.

The [optional Rust artifact-delivery seed](/design/rust-delivery/seed0.gpt61s.md)
sketches copying binaries to other systems instead of building there; it is not
implemented by this playbook.
