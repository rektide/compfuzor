---
- hosts: all
  tags:
  - go
  - build
  vars:
    TYPE: etcd
    INSTANCE: git
    REPO: https://github.com/coreos/etcd
    PKGSETS:
    - GO
    BINS:
    - exec: ./build
    - global: etcd
    - global: etcdctl
    GLOBAL_BINS_BYPASS: True
  tasks:
  - include_tasks: tasks/compfuzor.includes
  - include_tasks: tasks/compfuzor/bins_link_global.tasks
