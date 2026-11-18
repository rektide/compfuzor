---
# wisp.place-monorepo — ptr.pet's fork of nekomimi.pet/wisp.place-monorepo on
# Tangled: "Monorepo for Wisp.place. A static site hosting service built on
# top of the AT Protocol." Bun-first monorepo (bun.lock, bunfig.toml): src/
# is the main backend, hosting-service/ serves on-disk caches of sites pulled
# from the firehose/PDSes, cli/ is wisp-cli for uploading sites straight to a
# PDS. testDeploy/ carries a jacquard submodule for local builds (until
# jacquard 0.9), so submodules are tracked.
- hosts: all
  vars:
    REPO: https://tangled.org/ptr.pet/wisp.place-monorepo
    BUN: True
    GIT_SUBMODULES: True
  tasks:
    - import_tasks: tasks/compfuzor.includes
