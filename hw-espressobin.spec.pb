---
- hosts: all
  vars:
    TYPE: hw-espressobin
    INSTANCE: main
    REPOS:
    - repo: git://git.denx.de/u-boot.git
      dest: uboot
      reference: uboot-git
    BINS:
    - name: build.sh
      exec: |
        echo try this
  tasks:
  - include_tasks: tasks/compfuzor.includes
    vars:
      type: "src"
