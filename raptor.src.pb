---
- hosts: all
  vars:
    TYPE: raptor
    INSTANCE: git
    REPO: https://github.com/gtxaspec/raptor
    # main is upstream's default branch.
    GIT_VERSION: main
    README: |
      # raptor-git — gtxaspec/raptor checkout (branch main)

      Raptor is a microservices-based streaming platform for Ingenic
      T-series based embedded IP cameras. Checkout only — no build or
      install lane is wired here; choosing services and deploying them
      stays deliberate.

      Sources: [gtxaspec/raptor](https://github.com/gtxaspec/raptor).
  tasks:
    - import_tasks: tasks/compfuzor.includes
