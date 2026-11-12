---
# zooming-kittens.src.pb — zk CLI (niri/umbriel longcat window sizing, kitty
# zoomer) built from the live first-party dev checkout.
#
# afk-dim.src.pb precedent: GIT_DIR points the deployment workspace at the dev
# tree at ~/src/zooming-kittens; fs_repo symlinks DIR/repo there, so
# build-rust.sh builds the dev tree in place (shared target/). Whatever the
# developer has checked out is what gets built — unlike leafbud.src.pb, which
# builds the published line. GIT_UPDATE: false keeps the ansible git module
# off the tree entirely: a jj working copy reads as locally modified, which it
# refuses otherwise (force=no), and syncing is the developer's jj job, not
# this lane's.
#
# ARCHIVE_DOWNLOAD: false (patchance.src.pb idiom): the default jj archive
# lane wants ~/src/zooming-kittens as an archive-backed deployment workspace
# and refuses the occupied standalone dev repo. Dropping GIT_DIR instead (and
# the archive opt-out) would clone the archive and build what origin
# publishes — flip to that deliberately if the deployment should stop
# tracking the dev tree.
#
# Workspace with default-members = ["app/zk"]: RUST_PKG selects the CLI
# package zooming-kittens (app/zk); its single bin is zk. install-rust.sh
# symlinks target/release/zk into GLOBAL_BINS_DIR — RUST_BIN stays explicit
# because the default TYPE spelling would look for
# target/release/zooming-kittens. Symlink install is fine (gmellon.src.pb
# precedent): user-session CLI, not a ProtectHome daemon.
#
# Build caveat (afk-dim figment2 style): the default niri/umbriel features
# pull kubeless-work-schedule through a path dependency outside the workspace
# (~/src/kubeless/work/schedule) — that sibling checkout must exist. The
# tracked Cargo.lock gets --locked by build-rust.sh's default.
#
# MISE_VERSIONS pins rust explicitly: the rust contrib's `rust: true` resolves
# through the house RUST_VERSION (a loose `1` major stub) and renders
# `rust = 1` in mise.toml, which mise rejects as an integer. The overlay pin
# matches the house nightly (2026-10-14 line) that builds zk; build-mise.sh
# drops the excluded mise.toml symlink into the dev tree so cargo there and
# the deployment share one toolchain. JAVA_BYPASS: vars/pkgs.yaml still
# carries the legacy JAVA package list (oracle-java9), and include_defaults
# fills it whenever PKGS load, tripping `JAVA is deftruthy` and routing a
# java temurin pin into mise; the documented subsystem bypass disarms it.
#
# The play renders and builds; the install lane is deliberate (afk-dim /
# gmellon flow): `sudo /usr/local/src/zooming-kittens-git/bin/install.sh`
# symlinks target/release/zk into /usr/local/bin, and later rebuilds land in
# place through the symlink.
#
# Run: `zk longcat` (default --backend niri; --backend umbriel for the
# Umbriel IPC family), `--dry-run --limit 1` for read-only acquisition;
# `zk systemd longcat ... -o` prints a user unit without installing it.
- hosts: all
  vars:
    TYPE: zooming-kittens
    INSTANCE: git
    REPO: https://github.com/rektide/zooming-kittens
    GIT_DIR: /home/rektide/src/zooming-kittens
    ARCHIVE_DOWNLOAD: false
    GIT_UPDATE: false
    RUST: True
    RUST_PKG: zooming-kittens
    RUST_BIN: zk
    MISE_VERSIONS:
      rust: nightly-2026-10-14
    JAVA_BYPASS: true
  tasks:
    - import_tasks: tasks/compfuzor.includes
