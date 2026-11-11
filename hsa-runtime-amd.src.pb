---
- hosts: all
  vars:
    TYPE: hsa-runtime-amd
    INSTANCE: git
    REPO: https://github.com/HSAFoundation/HSA-Runtime-AMD
    LINK:
      "/opt/hsa": "{{DIR}}"
  tasks:
  - include_tasks: tasks/compfuzor.includes
    vars:
      type: "src"
