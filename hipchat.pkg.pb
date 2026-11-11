---
- hosts: all
  vars:
    NAME: hipchat
    APT_REPO: "http://downloads.hipchat.com/linux/apt"
    APT_DISTRIBUTION: stable
    #APT_TRUST: false
    PKGS:
    - hipchat
  tasks:
  - include_tasks: tasks/compfuzor.includes
  #- include: tasks/apt.list.install.tasks
