---
- hosts: all
  vars:
    REPO: https://github.com/bytecodealliance/wrpc
    GIT_VERSION: main
    RUST: true
    RUST_PKG: wrpc
    RUST_CARGO_ARGS: --bins
    RUST_LOCKED: true
    BINS:
      # The Rust installer's RUST_ALL would also enumerate workspace examples.
      - name: install-rust.sh
        compose: false
      - name: install-wrpc.sh
        basedir: repo
        bypass: [LINK, RUST]
        content: |
          profile=${RUST_PROFILE:-release}
          if [[ -z ${RUST_PROFILE:-} && ${RELEASE:-} == debug ]]; then profile=debug; fi
          for bin in wrpc-wasmtime wit-bindgen-wrpc; do
            test -x "$PWD/target/$profile/$bin"
          done
          for bin in wrpc-wasmtime wit-bindgen-wrpc; do
            ln -sfnT -- "$PWD/target/$profile/$bin" "$GLOBAL_BINS_DIR/$bin"
          done
  tasks:
    - import_tasks: tasks/compfuzor.includes
