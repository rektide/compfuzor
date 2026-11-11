---
- hosts: all
  become: True
  gather_facts: False
  tags:
  - packages
  - root
  vars_files:
  - vars/common.vars
  - vars/pkgs.vars
  become: True
  tasks:
  - apt: pkg=${item} state=${APT_INSTALL}
    with_items: ${OPENSTACK_NODE}
    only_if: not ${APT_BYPASS}
