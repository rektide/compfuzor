---
# HyperDbg — hypervisor-assisted debugger for Windows (Intel VT-x/EPT).
# Since v0.25 (2026-11) the user-mode CLI builds on Linux and is the supported
# HOST side of remote debugging: the Windows guest runs the vmm/hyperhv
# drivers, this host runs the CLI and connects over serial (termios device or
# UNIX socket; '.debug' accepts device and socket paths). Local Linux
# debugging through the in-tree kernel module is an incomplete upstream port
# (hyperdbg/linux/README.md: "not yet ready") — exposed as opt-in
# vmm-module.sh below, never built or loaded by default.
#
# Repo lane: ARCHIVE_DOWNLOAD: false (patchance/zooming-kittens idiom) — the
# jj archive lane needs jj on the target, and the git lane clones straight
# into DIR with fs_repo exposing DIR/repo. Submodules are deliberately NOT
# tracked: the Linux user build links the SYSTEM Zydis/Zycore (the -dev
# packages below; the bundled dependencies/zydis headers are for the Windows
# kernel targets and fail the ZYDIS_VERSION runtime check), and its compiled
# units otherwise reference only in-tree dependencies/{phnt,keystone}.
#
# Build: cmake subsystem (cmake + ninja-build arrive via its PKGS contrib),
# source dir hyperdbg/ — the repo root has no CMakeLists.txt; the LINUX
# branch of hyperdbg/CMakeLists.txt builds libscript-engine.so +
# liblibhyperdbg.so + hyperdbg-cli. C++23: fine on trixie gcc-14, verified
# with gcc-16. The dep set is small, not "a ton": toolchain + the two
# Zydis/Zycore -dev packages (both in trixie main); threads/dl resolve from
# modern glibc.
#
# Install is operator-run (vibepollo idiom): upstream CMake ships no
# install() rules, so the cmake subsystem's `cmake --install` lane is a
# deliberate no-op inside bin/install.sh; install-hyperdbg.sh does the real
# work — hyperdbg-cli -> /usr/local/bin/hyperdbg, and the two private shared
# libs -> /usr/local/lib + ldconfig (no rpath upstream; without the lib copy
# the CLI only runs from the build tree via LD_LIBRARY_PATH):
#   sudo bin/install.sh
#
# Serial runtime (host-admin concern, not this playbook's): /dev/ttyS*/
# /dev/ttyUSB* access needs dialout membership or root on this host.
- hosts: all
  vars:
    TYPE: hyperdbg
    INSTANCE: git
    REPO: https://github.com/hyperdbg/hyperdbg
    ARCHIVE_DOWNLOAD: false
    CMAKE: True
    CMAKE_SOURCE_DIR: hyperdbg
    CMAKE_ARGS:
      # CMake bakes an absolute build-tree RUNPATH into hyperdbg-cli; with
      # origin-relative rpaths the installed copy skips the (nonexistent)
      # relative entries and resolves the /usr/local/lib copies instead of
      # silently binding to the build tree.
      - "-DCMAKE_BUILD_RPATH_USE_ORIGIN=ON"
    # No install() rules upstream: cmake --install is a no-op today and starts
    # meaning something if upstream adds rules. Real install: install-hyperdbg.sh.
    CMAKE_INSTALL: True
    PKGS:
      - build-essential
      - libzydis-dev  # system Zydis 4.1 — libhyperdbg links it on Linux
      - libzycore-dev # Zydis dependency (Zycore 1.5)
    BINS:
      # Composes into bin/install.sh after the no-op cmake --install lane.
      # NOT run during the render: bins run in BINS order and this playbook's
      # entries precede the generated build-cmake.sh, so a run:true here would
      # install stale/no artifacts. Operator-run once per refresh.
      - name: install-hyperdbg.sh
        bypass: ["LINK", "CMAKE"]
        exec: |
          BUILD_DIR="{{BUILD_DIR}}"
          CLI="$BUILD_DIR/hyperdbg-cli/hyperdbg-cli"
          LIB_HYPERDBG="$BUILD_DIR/libhyperdbg/liblibhyperdbg.so"
          LIB_SCRIPT_ENGINE="$BUILD_DIR/script-engine/libscript-engine.so"
          for artifact in "$CLI" "$LIB_HYPERDBG" "$LIB_SCRIPT_ENGINE"; do
            [ -f "$artifact" ] || { echo "missing $artifact; run bin/build-cmake.sh first" >&2; exit 1; }
          done
          sudo install -m 0755 "$CLI" /usr/local/bin/hyperdbg
          sudo install -m 0644 "$LIB_HYPERDBG" "$LIB_SCRIPT_ENGINE" /usr/local/lib/
          sudo ldconfig
      # Opt-in experimental kernel module (HyperDbg.ko lands at
      # hyperdbg/HyperDbg.ko, the Kbuild root). Loading is a separate
      # deliberate operator decision (sudo insmod) — upstream's Linux port
      # is incomplete; do not automate.
      # linux-headers-$(uname -r) is NOT in PKGS: a -meta metapackage would
      # chase the distro kernel, which is wrong whenever the running kernel
      # comes from another suite (sunstripe: 6.11~exp1).
      - name: vmm-module.sh
        exec: |
          KDIR="${KDIR:-/lib/modules/$(uname -r)/build}"
          if [ ! -d "$KDIR" ]; then
            echo "no kernel headers at $KDIR; install linux-headers-$(uname -r) first" >&2
            exit 1
          fi
          make -C "{{DIR}}/hyperdbg/linux/kernel" KDIR="$KDIR"
  tasks:
    - import_tasks: tasks/compfuzor.includes
