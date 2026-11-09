# NOT PREFERRED: atgc (atgc.src.pb) is the currently adopted Tangled client.
# tangled-cli speaks the legacy sh.tangled.* API and stalled 2026-06; tracked
# for reference only. See design/tangled-clients/compare0.glm53m.md.
---
- hosts: all
  vars:
    REPO: https://tangled.org/markbennett.ca/tangled-cli
    NODEJS: True
  tasks:
    - import_tasks: tasks/compfuzor.includes
