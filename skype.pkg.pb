---
- hosts: all
  vars:
    TYPE: skype
    DIR_BYPASS: True
    PKGS:
    - libasound2-plugins
    - libqtwebkit4
    - libqt4-dbus
    deb: http://www.skype.com/go/getskype-linux-deb
  tasks:
  - include_tasks: tasks/compfuzor.includes
  - get_url: url="{{deb}}" dest="/tmp/skype.deb"
  - shell: dpkg -i --force-architecture /tmp/skype.deb
    become: True
  - file: path="/tmp/skype.deb" state=absent
