---
# wasm-tools -- Bytecode Alliance's WebAssembly tooling CLI, companion to
# wasmtime: print/validate/strip/demangle/mutate/smith/compose plus the
# component-model and WIT lanes (component new/join, wit2wasm, wit
# parse/...). Build shape mirrors wasmtime.src.pb:
#
#  - the repo-root Cargo.toml is BOTH the workspace manifest and the CLI
#    package (name `wasm-tools`, single bin), so the default
#    `cargo build --release` at the repo root scopes to the CLI and its
#    dependency tree; the side members (fuzz, c-api, fuzz-stats,
#    playground) never compile. No RUST_PKG.
#  - upstream commits the root Cargo.lock: build-rust.sh's autodetect adds
#    --locked. No RUST_LOCKED.
#  - edition 2024, rust-version 1.88.0 (upstream policy: stable minus ten,
#    looser than wasmtime's minus two): the house nightly toolchain
#    (contrib TOOL_VERSIONS rust: true) clears MSRV.
#  - tracks main (1.263.0, same as the latest release tag) for current
#    tooling; for a pinned release tree instead drop GIT_VERSION and set
#    GIT_TAG (latest today v1.263.0 -- GIT_TAG excludes GIT_VERSION).
- hosts: all
  vars:
    REPO: https://github.com/bytecodealliance/wasm-tools
    GIT_VERSION: main
    RUST: True
    RUST_BIN: wasm-tools
    RUST_COMMENT:
      - repo-root Cargo.toml is the wasm-tools CLI package AND the
        workspace manifest, so a plain release build covers the CLI only
        and never the fuzz/c-api/playground members
      - upstream-committed root Cargo.lock autodetects --locked
    RUST_COMMENT_INSTALL:
      - single deliverable; links target/release/wasm-tools into GLOBAL_BINS_DIR
  tasks:
    - import_tasks: tasks/compfuzor.includes
