---
- hosts: all
  vars:
    TYPE: ffuf
    INSTANCE: git
    REPO_GO: https://github.com/ffuf/ffuf
  tasks:
    - include: tasks/compfuzor.includes types=src
