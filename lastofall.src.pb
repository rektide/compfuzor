---
- hosts: all
  vars:
    # Tangled's HTTPS Git endpoint for this repository requires .git.
    REPO: https://tangled.org/jauntywunderkind.bsky.social/lastofall.git
    GIT_VERSION: main
    # The root crate uses bundled SQLite and an in-tree starstriker dependency.
    RUST: true
    RUST_BIN: lastofall
    RUST_LOCKED: true
    RUST_COPY: true
  tasks:
    - import_tasks: tasks/compfuzor.includes
