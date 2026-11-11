---
- hosts: all
  become: True
  tags:
  - packages
  - root
  gather_facts: False
  vars:
    NAME: x2go
    APT_REPO: http://packages.x2go.org/debian
  vars_files:
  - vars/common.vars
  tasks:
  - include_tasks: tasks/cfvar_includes.tasks
  - include_tasks: tasks/apt.key.install.tasks
    vars:
      name: "$NAME.seed"
  - include_tasks: tasks/apt.list.install.tasks
    vars:
      name: "$NAME.unstable"
  #- include: tasks/apt.srclist.install.tasks name=$NAME.unstable
  - apt: state=${APT_INSTALL} pkg=x2go-keyring,x2goserver,x2godesktopsharing,x2goserver-extensions,x2goclient
