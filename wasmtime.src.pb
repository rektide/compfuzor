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
#  - retain defaults (including the component model), embed the GDB stub,
#    and enable only Cranelift's AArch64 and RISC-V 64 backends in addition
#    to the host backend. These are dependency feature flags, not Wasmtime
#    CLI flags; recheck them on upstream changes. No all-arch.
#    For scalar riscv64gc AOT, pass `-W simd=n,relaxed-simd=n`. Keep SIMD
#    only when compiling for a CPU with the required vector extension.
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
    RUST_FEATURES: gdbstub,profile-pulley,cranelift-codegen/arm64,cranelift-codegen/riscv64
    README: |
      # Wasmtime

      This build includes the component model, the built-in GDB stub, and
      Cranelift backends for the host, AArch64, and RISC-V 64.

      ## Pulley profiling

      Run `wasmtime run --target pulley64 --profile=pulley guest.wasm` to
      sample the Pulley interpreter. The profiler reports instruction self
      time, not call stacks. With `profile-pulley` compiled in, the interpreter
      records its program counter with a relaxed atomic store before each
      instruction, even when sampling is off. We accept that cost for the
      ability to profile on demand; native JIT execution does not use this
      instrumented loop. Actual interpreter overhead is workload-dependent.
    BINS:
      - name: build-wasip2.sh
        basedir: repo
        phase: packages
        bypass: [BUILD, RUST]
        run: "{{ BINS_RUN_BYPASS is not deftruthy }}"
        content: |
          # The embedded GDB stub is itself a wasm32-wasip2 component.
          rustup target add wasm32-wasip2
    RUST_COMMENT:
      - repo-root Cargo.toml is the wasmtime-cli package AND the workspace
        manifest, so a plain release build covers the CLI only and never
        the fuzz/veri/test-program members
      - upstream-committed root Cargo.lock autodetects --locked; add the
        GDB stub, Pulley profiling, and two Cranelift cross-target backends
        to the defaults
    RUST_COMMENT_INSTALL:
      - single deliverable; links target/release/wasmtime into GLOBAL_BINS_DIR
  tasks:
    - import_tasks: tasks/compfuzor.includes
