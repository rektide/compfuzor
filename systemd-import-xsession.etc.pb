---
- hosts: all
  vars:
    NAME: systemd-import-xsession
    ETC_FILES:
    - 96systemd-import
    LINKS:
      "{{ETC}}/96systemd-import": "/etc/X11/Xsession.d/96systemd-import"
  tasks:
  - include_tasks: tasks/compfuzor.includes
    vars:
      type: "etc"
