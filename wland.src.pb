---
# WLAN controller CLI only; see doc/wland/README.md for build and smoke checks.
- hosts: all
  vars:
    USERMODE: true
    REPO: https://github.com/cosbit/wland
    GIT_VERSION: f43c170ee26ea711f89b816226985210b5c710a4
    # The archive/jj lane selects branches or tags, not immutable commit IDs.
    ARCHIVE_DOWNLOAD: false
    GIT_DIR: "{{ DIR }}/upstream"
    FS_SRCS_BYPASS: true
    PKGS_BYPASS: true
    BINS_RUN_BYPASS: true
    RUST: true
    RUST_BIN: wland
    RUST_CARGO_ARGS: --bin wland
    RUST_LOCKED: true
    RUST_COPY: true
  tasks:
    - import_tasks: tasks/compfuzor.includes
