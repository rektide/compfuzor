---
# Source deployment; keep the installed CLI independent of target/ and dev-tree
# moves, as with term-preserver. Completion still comes from this checkout.
- hosts: all
  vars:
    REPO: https://github.com/rektide/tta
    # Deploy the published main line: the archive lane fast-forwards its main
    # bookmark from origin on every run, so the workspace builds exactly what
    # origin publishes (0.8.0: app/cli, session launcher+runner, shell
    # command, scaffolds, verification).
    GIT_VERSION: main
    RUST: True
    RUST_BIN: tta
    # Select only the CLI package (app/cli, package `tta`) from the 0.8.0
    # virtual workspace, not tta-verify or the other members.
    RUST_PKG: tta
    RUST_LOCKED: True
    RUST_COPY: True

    # Keep completion and binary on the same checkout. REPO_DIR is DIR/repo
    # in the default archive/git lane, not DIR itself. An absolute source is
    # an externally installed Zim module: no second clone or startup generation.
    # Providers must precede the host's phase-70 completion/compinit module.
    ZIM_MODULES:
      - name: tta
        source: "{{ (REPO_DIR ~ '/shell/zsh') | quote }}"
        phase: tools
        comment: >-
          Live tta project/session completion with substring and wildcard Tab
          matching. Uses tta's root/endpoint settings; never creates or attaches
          a session. Import through install-zim-user.sh after checkout/build.

    # tta is a Rust workspace whose root Cargo.toml path-depends on the
    # sibling checkout ../tmux-interface-control (package tmax, pinned =0.7.0
    # by the 0.8.0 workspace). The repo lane only prepares tta, so
    # link-tmax.sh links the sibling from this machine's first-party checkout
    # before the rust build runs. Not portable to machines without that
    # checkout; override TMAX_SRC there or use a REPOS clone once a suitable
    # revision is available remotely.
    TMAX_SRC: /home/rektide/src/tmux-interface-control
    RUST_COMMENT:
      - workspace path-depends on ../tmux-interface-control (tmax =0.7.0);
        link-tmax.sh links it from the first-party checkout before this build
      - edition-2024 workspace needing Rust >= 1.99; the rust TOOL_VERSIONS
        slice (rust 1 -> mise 1.99.0) supplies it for the build lane
    BINS:
      - name: link-tmax.sh
        run: True
        basedir: repo
        content: |
          # cwd is the checkout (basedir: repo), and the path dependency is
          # ../tmux-interface-control relative to it -- anchor there, not on
          # DIR, since the checkout lives at DIR/repo in the git lane. Use
          # the actual cwd rather than a possibly stale inherited $PWD.
          sibling="$(dirname -- "$(pwd)")/tmux-interface-control"
          source={{ TMAX_SRC | quote }}
          [ -n "$source" ] || { echo "link-tmax: no source configured" >&2; exit 1; }
          target="$(readlink -f -- "$source" 2>/dev/null)" || target=""
          if [ -z "$target" ] || [ ! -d "$target" ]; then
            echo "link-tmax: source $source is missing or not a directory" >&2
            exit 1
          fi
          # Idempotent: skip when the sibling already resolves to the target
          # (including when it IS the first-party checkout itself), fail
          # loudly rather than replace anything else that occupies the path.
          if [ "$(readlink -f -- "$sibling" 2>/dev/null)" = "$target" ]; then
            exit 0
          fi
          if [ -e "$sibling" ] || [ -L "$sibling" ]; then
            echo "refusing to replace existing $sibling" >&2
            exit 1
          fi
          ln -sv "$target" "$sibling"
  tasks:
    - import_tasks: tasks/compfuzor.includes
