---
- hosts: all
  gather_facts: False
  vars:
    TYPE: dbusfs
    INSTANCE: git
    REPO: https://github.com/sidorares/dbusfs
  tasks:
  - include_tasks: tasks/compfuzor.includes
    vars:
      type: "opt"
  - include_tasks: tasks/npm.installg.tasks
