---
- hosts: all
  gather_facts: False
  vars:
    NAME: docker
    INSTANCE: main
    PKGSET: DOCKER
  tasks:
  - include_tasks: tasks/systemd.isactive.test
    vars:
      unit: "docker.service"
  - include_tasks: tasks/compfuzor.includes
