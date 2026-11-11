- hosts: all
  vars:
    TYPE: hw-heartypatch
    INSTANCE: git
    REPO: https://github.com/Protocentral/protocentral_heartypatch
  tasks:
  - include_tasks: tasks/compfuzor.includes
    vars:
      type: "src"
