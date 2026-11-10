---
# Hex -- anomalyco/hex, local voice dictation (hold a key, speak, it pastes).
# Rust workspace; the RUST subsystem cargo-builds --release and links the
# `hex` bin into GLOBAL_BINS_DIR. Deliberately basic first deploy: checkout,
# build, binary link. Hex's own user-local install surface (hex.service user
# unit, desktop launcher, autostart entry, first-run model download) is not
# wired here; assess from the linked binary first.
- hosts: all
  vars:
    REPO: https://github.com/anomalyco/hex
    # Upstream default branch is dev (there is no main); the jj archive lane
    # needs it named explicitly.
    GIT_VERSION: dev
    RUST: True
  tasks:
    - import_tasks: tasks/compfuzor.includes
