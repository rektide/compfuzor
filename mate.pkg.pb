---
- hosts: all
  become: True
  tags:
  - packages
  - root
  gather_facts: False
  vars:
    NAME: mate
    APT_REPO: http://repo.mate-desktop.org/debian
    APT_DISTRIBUTION: jessie
    APT_COMPONENT: main
  vars_files:
  - vars/common.vars
  - vars/pkgs.vars
  tasks:
  - include_tasks: tasks/cfvar_includes.tasks
  - include_tasks: tasks/apt.key.install.tasks
    vars:
      name: "{{NAME}}"
  - include_tasks: tasks/apt.list.install.tasks
    vars:
      name: "{{NAME}}-{{APT_DISTRIBUTION}}"
  #- include: tasks/apt.srclist.install.tasks name={{NAME}}
  - apt: state={{APT_INSTALL}} pkg={{item}}
    with_items: WORKSTATION_MATE
