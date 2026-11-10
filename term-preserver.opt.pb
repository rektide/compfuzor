---
# term-preserver.opt.pb — PTY proxy + composable session launcher that keeps
# terminal titles from reverting on detach.
#
# First-party rektide project, jj-native; origin is github rektide/term-preserver
# (tngl + voodoo mirrors exist).
#
# Deployment lives at /opt/term-preserver-git by pure convention: the .opt
# carrier derives DIR from OPTS_DIR/NAME, and INSTANCE: git marks the live git
# checkout (same shape as ghost/aurora/android .opt playbooks) — no DIR
# override. The parent /opt is root-owned on every host, so the operator
# creates the directory once and hands it to the deploying user:
#   sudo mkdir -p /opt/term-preserver-git && sudo chown <user> /opt/term-preserver-git
#
# RUST_COPY installs a real 0755 file into GLOBAL_BINS_DIR (not a DIR-relative
# symlink), so the deployed CLI survives dev-tree moves. RUST_ALL widens the
# same copy policy to every [[bin]] target: the package installs two names from
# one source — term-preserver (original) and tper (everyday short invocation;
# src/bin/tper.rs). Both are byte-identical entry points; completion and docs
# prefer tper.
#
# BINS_RUN_BYPASS: hosts without a system C compiler (SteamOS) must build with
# an explicitly supplied target linker — run bin/build.sh by hand with that
# environment instead of failing mid-render:
#   CARGO_TARGET_X86_64_UNKNOWN_LINUX_GNU_LINKER=... bin/build.sh
# On hosts WITH a system C compiler, invoke with `-e BINS_RUN_BYPASS=False`:
# the bypass also skips link-siblings.sh and build-rust.sh, so with the
# default nothing would link siblings or build at all.
- hosts: all
  vars:
    REPO: https://github.com/rektide/term-preserver
    # Deploy main. origin is first-party: while unpublished work sits only in
    # the first-party checkout, the operator fast-forwards the archive's main
    # bookmark to that tip and the deployment runs ahead of origin until the
    # push lands (the next fetch then reconciles without divergence).
    GIT_VERSION: main
    # .opt carrier + REPO would derive INSTANCE main (an /opt/<name>-main
    # deployment); pin git to keep the live-checkout name and the existing
    # /opt/term-preserver-git tree.
    INSTANCE: git
    RUST: True
    RUST_BIN: term-preserver
    RUST_ALL: True
    RUST_LOCKED: True
    RUST_COPY: True
    BINS_RUN_BYPASS: True

    # term-preserver's Cargo.toml path-depends on sibling checkouts even for
    # plain `cargo metadata`: ../tta/session/launcher, ../tta/session/runner,
    # and ../tta/shell/command (tta crates pinned =0.8.0), plus
    # ../tmux-interface-control (tmax 0.7.0). The git lane clones only the
    # repo into DIR/repo, so link-siblings.sh (run before the rust build)
    # links both siblings from this machine's first-party checkouts below,
    # anchored beside the checkout. Not portable to machines without those
    # checkouts; swap the links for REPOS clones once the forks are pushed
    # (same coupling as tta's TMAX_SRC).
    TTA_SRC: /home/rektide/src/tta
    TMAX_SRC: /home/rektide/src/tmux-interface-control
    RUST_COMMENT:
      - workspace path-depends on ../tta and ../tmux-interface-control;
        link-siblings.sh links them from the first-party checkouts before
        this build
    BINS:
      - name: link-siblings.sh
        run: True
        basedir: repo
        content: |
          # cwd is the checkout (basedir: repo); its path dependencies live in
          # sibling directories ../tta and ../tmux-interface-control -- anchor
          # on the checkout's actual working directory (pwd, not a possibly
          # stale inherited $PWD), since the checkout lives at DIR/repo in the
          # git lane (and is the first-party checkout itself in a source run,
          # where the siblings already sit beside it).
          anchor="$(dirname -- "$(pwd)")"
          link_sibling() {
            name="$1"
            source="$2"
            [ -n "$source" ] || { echo "link-siblings: no source configured for $name" >&2; exit 1; }
            target="$(readlink -f -- "$source" 2>/dev/null)" || target=""
            if [ -z "$target" ] || [ ! -d "$target" ]; then
              echo "link-siblings: source $source for $name is missing or not a directory" >&2
              exit 1
            fi
            sibling="$anchor/$name"
            # Idempotent: skip when the sibling already resolves to the
            # target, including when it is a real checkout rather than a link.
            if [ "$(readlink -f -- "$sibling" 2>/dev/null)" = "$target" ]; then
              return 0
            fi
            # Preserve whatever already occupies the path -- real content or a
            # dangling symlink -- and fail loudly rather than replace it.
            if [ -e "$sibling" ] || [ -L "$sibling" ]; then
              echo "refusing to replace existing $sibling" >&2
              exit 1
            fi
            ln -sv "$target" "$sibling"
          }
          link_sibling tta "{{TTA_SRC}}"
          link_sibling tmux-interface-control "{{TMAX_SRC}}"

    # Keep completion and binary on the same checkout. REPO_DIR is DIR/repo
    # in the default archive/git lane, not DIR itself. An absolute source is
    # an externally installed Zim module: no second clone or startup generation.
    # Providers must precede the host's phase-70 completion/compinit module.
    ZIM_MODULES:
      - name: tper
        source: "{{ (REPO_DIR ~ '/shell/zsh') | quote }}"
        phase: tools
        comment: >-
          Live tper option/session/project completion for term-preserver:
          compiled backends, scaffold generators, and wildcard Tab matching
          through the binary's read-only candidate protocol. Uses the same
          root/socket/program settings as launch; never creates or attaches
          a session. Import through install-zim-user.sh after checkout/build.
  tasks:
    - import_tasks: tasks/compfuzor.includes
