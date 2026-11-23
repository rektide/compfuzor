---
- hosts: all
  vars:
    REPO: https://github.com/mikefarah/yq
    GO: True
    GO_BIN: yq
    GO_TARGET: ./yq.go
    GO_COPY: True
  tasks:
    - import_tasks: tasks/compfuzor.includes
