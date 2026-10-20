---
- hosts: all
  vars:
    NAME: term-preserver
    DIR: "{{OPTS_DIR}}/{{NAME}}"
    REPO: https://github.com/rektide/term-preserver
    RUST: True
    RUST_BIN: term-preserver
    RUST_LOCKED: True
    RUST_COPY: True
    USERMODE: False
    DIRMODE: '0755'
    BINMODE: '0755'
    # Build as the operator; run bin/install.sh explicitly with sudo.
    BINS_RUN_BYPASS: True
    BINS:
      - name: install-rust.sh
        early: |
          # Keep the actual executable under /opt, not in the source target/.
          GLOBAL_BINS_DIR="$DIR/bin"
      - name: install-path.sh
        basedir: False
        content: |
          ln -sfnT "$DIR/bin/term-preserver" "$GLOBAL_BINS_DIR/term-preserver"
  tasks:
    - import_tasks: tasks/compfuzor.includes
