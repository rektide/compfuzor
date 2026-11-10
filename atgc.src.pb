---
# atgc — ATproto Git Client: "A CLI for Tangled repos and pull requests"
# (the crate's own description; keywords: atproto, tangled, git, cli,
# pull-request). The project is alive on Tangled again: main runs hundreds
# of commits past the v1.0.0 release tag.
- hosts: all
  vars:
    REPO: https://tangled.org/permadeath.com/atgc
    # The pre-existing ~/archive/permadeath.com/atgc checkout cloned origin
    # over authenticated SSH (ssh://did:plc:...@tangled.org/permadeath.com/
    # atgc); the first run needs -e GIT_REMOTE_FIX=True to reconcile origin
    # to this anonymous declaration. The operator's push remotes (`fork`,
    # `tngl`, both under jauntywunderkind.bsky.social) are undeclared and
    # left untouched by the lane.
    # The jj archive lane needs a named branch (hex.src.pb precedent), so the
    # release tags (v0.1.0..v1.0.0) cannot be pinned here: track main, which
    # carries everything published past v1.0.0; refresh re-runs fast-forward
    # the existing ~/archive/permadeath.com/atgc checkout.
    GIT_VERSION: main
    RUST: True
    # Single-package crate (root [package] atgc, one bin): no RUST_PKG
    # needed, and build-rust.sh adds --locked automatically from the tracked
    # Cargo.lock. Some deps are vendored as in-repo path deps
    # (vendor/tangled-lexicon, [patch.crates-io] jacquard-oauth), so the
    # build is self-contained for those. Upstream pins rust-toolchain 1.97.1
    # for CI lint consistency (MSRV 1.89); the deployment builds with the
    # ambient mise-resolved toolchain, which satisfies the floor.
    RUST_BIN: atgc
  tasks:
    - import_tasks: tasks/compfuzor.includes
