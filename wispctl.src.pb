---
# wispctl — wisp.place's Rust CLI, built from the wisp.place-monorepo on
# Tangled: decentralized static-site hosting on the AT Protocol (sites as
# place.wisp.fs records in your repo; hosting services index and serve
# them). Named for the deliverable, not the repo — playbook filenames must
# stay dot-free (the cmdline type regex anchors on the last two dot
# segments, so a wisp.place-monorepo.src.pb spelling silently parses as
# TYPE=place-monorepo and drops the wisp qualifier). Upstream is
# nekomimi.pet (700+ commits, releasing weekly — v1.3.x); ptr.pet is a
# year-stale v1.0.0 fork, kept as a supplemental jj remote (GIT_REMOTES)
# rather than the default: origin tracks upstream main, and the fork stays
# reachable for comparison via the ptr.pet remote.
#
# wispctl (cli-rs/) is the Rust CLI that bundles a directory into a wisp
# site (gzip+base64 place.wisp.fs records, .wispignore filtering,
# _redirects support, local serve) and uploads it straight to a PDS over
# OAuth. jacquard arrives as a cargo git dep (okami.mom/jacquard), so no
# submodules and no bun: the TS monorepo half (apps/*, Elysia/Hono
# services) is deliberately not provisioned — the published npm wispctl is
# the same tool if the JS side is ever needed.
#
# layerfs.src.pb shape: the cargo workspace manifest is cli-rs/Cargo.toml
# (no root Cargo.toml), so RUST_CARGO_ARGS builds from the repo root with
# --manifest-path and redirects artifacts to <repo>/target where
# install-rust.sh links them. Cargo.lock is cli-rs/Cargo.lock; root
# autodetect would miss it, so RUST_LOCKED supplies --locked explicitly.
- hosts: all
  vars:
    REPO: https://tangled.org/nekomimi.pet/wisp.place-monorepo
    GIT_REMOTES:
      ptr.pet: https://tangled.org/ptr.pet/wisp.place-monorepo
    GIT_VERSION: main
    RUST: True
    RUST_PKG: wispctl
    RUST_BIN: wispctl
    RUST_LOCKED: True
    RUST_CARGO_ARGS: --manifest-path cli-rs/Cargo.toml --target-dir target
    RUST_COMMENT:
      - workspace manifest is cli-rs/Cargo.toml (no root Cargo.toml);
        -p wispctl builds only the CLI and its wispplace-* deps
    RUST_COMMENT_INSTALL:
      - RUST_CARGO_ARGS redirected artifacts to <repo>/target; wispctl is
        there after the release build (opt-level z + fat LTO means a slow
        first build and a small binary)
  tasks:
    - import_tasks: tasks/compfuzor.includes
