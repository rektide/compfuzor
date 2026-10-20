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
# symlink), so the deployed CLI survives dev-tree moves.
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
    RUST_LOCKED: True
    RUST_COPY: True
    BINS_RUN_BYPASS: True
  tasks:
    - import_tasks: tasks/compfuzor.includes
