---
# Debian counterpart to steamdeck-rw's wheel helper and the older fsh-perms.pb.
# staff is Debian's local-administration group. Provision membership separately;
# this playbook renders commands and does not change group membership or sudoers.
- hosts: all
  vars:
    TYPE: debian-permissions
    INSTANCE: main
    debian_write_group: staff
    # Directory roots only: contents, owners, and other mode bits stay intact.
    # System configuration directories can be passed explicitly to the helper.
    debian_write_dirs:
      - /etc/opt
      - /opt
      - /srv
      - /usr/local/src
      - /usr/local/bin
    BINS:
      - name: install-permissions.sh
        src: ../debian-permissions.sh
        basedir: False
        run: false
      - name: status-permissions.sh
        basedir: False
        content: |
          exec "{{DIR}}/bin/install-permissions.sh" --check "$@"
    STATUSES:
      - status-permissions.sh
  tasks:
    - import_tasks: tasks/compfuzor.includes
