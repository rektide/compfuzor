---
- hosts: all
  vars:
    REPO: https://github.com/rektide/term-preserver
    RUST: True
    RUST_BIN: term-preserver
    RUST_LOCKED: True
    # Personal terminal helper; also works on SteamOS without sudo.
    USERMODE: True
    BINS:
      # Preserve build-before-install in the direct BINS run lane, too.
      - name: build-rust.sh
      - name: install-rust.sh
        run: True
  tasks:
    - import_tasks: tasks/compfuzor.includes
