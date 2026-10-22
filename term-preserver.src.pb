---
# term-preserver.src.pb — PTY proxy + composable session launcher that keeps
# terminal titles from reverting on detach.
#
# First-party rektide project, jj-native; origin is github rektide/term-preserver
# (tngl + voodoo mirrors exist).
#
# Deployment lives at /opt/term-preserver-git (DIR override; the "-git" instance
# suffix is fixed because the playbook name carries no instance segment). The
# parent /opt is root-owned on every host, so the operator creates the directory
# once and hands it to the deploying user:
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
- hosts: all
  vars:
    REPO: https://github.com/rektide/term-preserver
    DIR: "{{OPTS_DIR}}/term-preserver-git"
    RUST: True
    RUST_BIN: term-preserver
    RUST_ALL: True
    RUST_LOCKED: True
    RUST_COPY: True
    BINS_RUN_BYPASS: True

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
