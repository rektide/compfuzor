---
- hosts: all
  vars:
    REPO: https://github.com/rektide/tta
    RUST: True
    RUST_BIN: tta

    # tta is a Rust workspace whose root Cargo.toml path-depends on the
    # sibling checkout ../tmux-interface-control (package tmax 0.4.0): our
    # tmax rebrand of tmux-interface-rs. That stack is not pushed yet -- the
    # fork's `control` branch predates the rebrand -- so until it lands,
    # link-tmax.sh links the sibling from this machine's first-party checkout
    # (TMAX_SRC below) before the rust build runs. Not portable to machines
    # without that checkout; swap the link for a REPOS clone of the fork once
    # the rebrand is pushed.
    TMAX_SRC: /home/rektide/src/tmux-interface-control
    RUST_COMMENT:
      - workspace path-depends on ../tmux-interface-control (tmax 0.4.0);
        link-tmax.sh links it from the first-party checkout before this build
    BINS:
      - name: link-tmax.sh
        run: True
        basedir: repo
        content: |
          # cwd is the checkout (basedir: repo), and the path dependency is
          # ../tmux-interface-control relative to it -- anchor there, not on
          # DIR, since the checkout lives at DIR/repo in the git lane.
          sibling="$(dirname -- "$PWD")/tmux-interface-control"
          target="{{TMAX_SRC}}"
          # Idempotent: skip when the sibling already resolves to the target
          # (including when it IS the first-party checkout itself), fail
          # loudly rather than replace anything else that occupies the path.
          if [ "$(readlink -f -- "$sibling" 2>/dev/null || true)" = "$(readlink -f -- "$target")" ]; then
            exit 0
          fi
          if [ -e "$sibling" ]; then
            echo "refusing to replace existing $sibling" >&2
            exit 1
          fi
          ln -sv "$target" "$sibling"
  tasks:
    - import_tasks: tasks/compfuzor.includes
