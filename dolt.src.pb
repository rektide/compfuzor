---
# dolt -- DoltHub's version-controlled SQL database, built from source.
# https://github.com/dolthub/dolt (module at repo/go:
# github.com/dolthub/dolt/go).
#
# 2026-11-05: adopted the go subsystem. The old shape hand-rolled
# build-dolt.sh with basedir: repo/go because the stock bins hardcoded
# basedir: repo and install-go.sh would have repointed /usr/local/bin/dolt
# at repo/dolt instead of repo/go/dolt. GO_BASEDIR (go subsystem v2) fixes
# both: build-go.sh and install-go.sh now run from the module root, so the
# deployment is subsystem-owned end to end and the pre-existing manual
# /usr/local/bin/dolt link (already pointing at repo/go/dolt) is simply
# managed from now on. INSTANCE: git converges on the existing
# dolt-git deployment dir; the superseded hand-rolled build-dolt.sh was
# pruned from bin/ at adoption time.
- hosts: all
  vars:
    TYPE: dolt
    INSTANCE: git
    REPO: https://github.com/dolthub/dolt
    GO: True
    GO_BASEDIR: repo/go
    GO_BIN: dolt
    GO_TARGET: ./cmd/dolt
  tasks:
    - import_tasks: tasks/compfuzor.includes
