---
- hosts: all
  gather_facts: False
  tasks:
  - set_facts:
      INSTANCE: main
  - include_tasks: tasks/multifuzor/persist.tasks
  - include_tasks: openstack-keystone.pb
