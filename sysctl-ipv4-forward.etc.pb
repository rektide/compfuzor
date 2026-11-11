---
- hosts: all
  vars:
    TYPE: net-ipv4-forward
    SYSCTL:
      net.ipv4.ip_forward: 1
  tasks:
  - include_tasks: tasks/compfuzor.includes
    vars:
      type: etc
