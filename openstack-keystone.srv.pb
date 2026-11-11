---
- hosts: all
  gather_facts: False
  tasks:
  - include_tasks: tasks/multifuzor/clearvars.tasks
  - set_fact:
      TYPE: openstack-keystone
      PKGSETS:
      - OPENSTACK_KEYSTONE
      - OPENSTACK_KEYSTONE_NOVA
      - OPENSTACK_KEYSTONE_CLIENT
  - include_tasks: tasks/compfuzor.includes
    vars:
      type: "srv"
