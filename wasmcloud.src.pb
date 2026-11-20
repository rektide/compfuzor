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
    RUST_CARGO_ARGS: --bin wash
    PKGS: [cmake]
  tasks:
    - import_tasks: tasks/compfuzor.includes
