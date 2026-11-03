---
- hosts: all
  # benchfmt.rs -- golang.org/x/perf/benchfmt for Rust (bwplotka): the
  # `benchfmt` CLI converts Criterion/libtest benchmark output to Go's
  # benchmark data format so `benchstat` can compare Rust benchmarks.
  # Crate/binary is `benchfmt`; filename TYPE provides the RUST_BIN default.
  # Edition 2024, rust-version 1.88 (mise rust pin rides the subsystem
  # TOOL_VERSIONS slice); default features are zero-dep (`pprof` off).
  vars:
    REPO: https://github.com/bwplotka/benchfmt.rs
    RUST: True
    RUST_BIN: benchfmt
  tasks:
    - import_tasks: tasks/compfuzor.includes
