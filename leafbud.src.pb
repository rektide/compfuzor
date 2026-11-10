---
# leafbud — leaflet.pub MDX authoring client (Rust). First-party development
# stays at ~/src/leafbud; this deployment builds what origin publishes.
- hosts: all
  vars:
    REPO: https://github.com/rektide/leafbud
    # The jj archive lane needs a named branch (hex.src.pb precedent). main is
    # the published line, so the lane fast-forwards ~/archive/rektide/leafbud
    # and the DIR/repo workspace builds exactly what origin publishes.
    GIT_VERSION: main
    RUST: True
    # Virtual workspace (crates/* members): select only the CLI package
    # leafbud (crates/cli). RUST_BIN stays explicit for readability; it is
    # the workspace's only bin, and the default TYPE spelling matches.
    RUST_PKG: leafbud
    RUST_BIN: leafbud
    # Cargo.lock is tracked on main and pins the yrs git rev: build the
    # published dependency graph exactly, no silent re-resolution.
    RUST_LOCKED: True
  tasks:
    - import_tasks: tasks/compfuzor.includes
