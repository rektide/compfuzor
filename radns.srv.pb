---
- hosts: all
  vars:
    TYPE: radns
    INSTANCE: main
    VAR_DIR: True
    SYSTEMD_EXEC: "/usr/bin/env radns -f {{VAR}}/resolv.conf -v"
  tasks:
  - include_tasks: tasks/compfuzor.includes
    vars:
      type: "opt"
