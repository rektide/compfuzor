---
# wasmtime -- Bytecode Alliance's WebAssembly runtime and CLI: cranelift and
# winch JITs, the pulley interpreter, WASI p1/p2, component-model (incl.
# async), and subcommands run/compile/serve/explore/wast/objdump/config/
# completion/hot-blocks/wizer. Build shape:
#
#  - the repo-root Cargo.toml is BOTH the workspace manifest and the CLI
#    package (`wasmtime-cli`, bin `wasmtime`), so the default
#    `cargo build --release` at the repo root already scopes to the CLI and
#    its dependency tree; the heavy side members (fuzz, cranelift isle/veri,
#    test programs, examples) never compile. No RUST_PKG.
#  - upstream commits the root Cargo.lock: build-rust.sh's autodetect adds
#    --locked. No RUST_LOCKED.
#  - default features are upstream's full release CLI: every subcommand,
#    wasi-{nn,http,config,keyvalue,tls} (host TLS is rustls, so no
#    libssl-dev), gc drc/copying/null, threads, stack-switching, winch,
#    pulley, component-model-async, debug. No RUST_FEATURES; the rust
#    contrib's [build-essential, pkg-config] covers the system side.
#  - edition 2024, rust-version 1.98.0 (upstream policy: stable minus two):
#    the house nightly toolchain (contrib TOOL_VERSIONS rust: true) clears
#    MSRV.
#  - tracks main (52.0.0-dev, cranelift 0.139-dev) for current codegen; for
#    a release tree instead drop GIT_VERSION and set GIT_TAG (latest today
#    v50.0.3 -- GIT_TAG excludes GIT_VERSION). The upstream
#    `fastest-runtime` profile (lto, codegen-units=1) exists for
#    benchmarking; not worth its multi-hour builds here -- plain release.
- hosts: all
  vars:
    REPO: https://github.com/bytecodealliance/wasmtime
    GIT_VERSION: main
    RUST: True
    RUST_BIN: wasmtime
    RUST_COMMENT:
      - repo-root Cargo.toml is the wasmtime-cli package AND the workspace
        manifest, so a plain release build covers the CLI only and never
        the fuzz/veri/test-program members
      - upstream-committed root Cargo.lock autodetects --locked; default
        features already equal upstream's full release CLI (rustls, no
        system TLS deps)
    RUST_COMMENT_INSTALL:
      - single deliverable; links target/release/wasmtime into GLOBAL_BINS_DIR
  tasks:
    - import_tasks: tasks/compfuzor.includes
