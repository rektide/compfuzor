---
- hosts: all
  vars:
    TYPE: ceph
    APT_KEY_URL: 'https://ceph.com/git/?p=ceph.git;a=blob_plain;f=keys/release.asc'
    APT_REPOS: 
    - 'http://ceph.com/debian-firefly/'
    - 'http://ceph.com/packages/ceph-extras/debian'
    APT_DISTRIBUTION: wheezy
    PKGSET: CEPH
  tasks:
  - include_tasks: tasks/compfuzor.includes
