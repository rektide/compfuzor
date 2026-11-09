# NOT PREFERRED: atgc (atgc.src.pb) is the currently adopted Tangled client.
# This is a second instance (main) of the same tangled-cli repo tracked by
# tangled-cli.src.pb; legacy sh.tangled.* API, stalled 2026-06.
# See design/tangled-clients/compare0.glm53m.md.
---
- hosts: all
  vars:
    TYPE: tangled-cli
    INSTANCE: main
    REPO: https://tangled.org/markbennett.ca/tangled-cli
    NODEJS: True
  tasks:
    - import_tasks: tasks/compfuzor.includes
