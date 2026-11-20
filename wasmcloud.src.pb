---
# The standalone wasmCloud/wash repository is archived. wasmCloud v2 ships
# wash from this workspace (crates/wash), not the old crates/wash-cli.
- hosts: all
  vars:
    REPO: https://github.com/wasmCloud/wasmCloud
    GIT_TAG: v2.12.2
    RUST: true
    RUST_PKG: wash
    RUST_BIN: wash
    RUST_LOCKED: true
    PKGS: [cmake]
    # Match v2.12.2's rust-toolchain.toml. An inherited RUSTUP_TOOLCHAIN
    # overrides the repo pin; the house nightly rejects the WebGPU build.
    WASH_RUST_VERSION: '1.96.0'
    TOOL_VERSIONS:
      rust: "{{ WASH_RUST_VERSION }}"
    RUST_PROFILE: release
    BINS:
      - name: build-rust.sh
        compose: false
        run: false
      - name: build-wash.sh
        basedir: repo
        bypass: [BUILD, RUST]
        run: "{{ BINS_RUN_BYPASS is not deftruthy }}"
        content: |
          rustup run {{ WASH_RUST_VERSION | quote }} cargo build --release --locked -p wash --bin wash
  tasks:
    - import_tasks: tasks/compfuzor.includes
