---
- hosts: all
  vars:
    TYPE: filelight
    INSTANCE: main
    ETC_FILES:
      - name: filelightrc.d/skipList/10-mnt.conf.disabled
        content: |
          # Turned off 2026-10-19: /mnt no longer excluded (operator call).
          # Rename back to 10-mnt.conf to re-enable the network-drive skip.
          /mnt
      - name: filelightrc.d/scanAcrossMounts/10-cross-local-mounts.conf
        content: |
          # With /mnt on the skip list, crossing filesystem boundaries is safe and
          # counts local mounts (btrfs subvolumes, /boot, ...) when scanning /.
          # /mnt is no longer skipped; revisit if network scans get slow again.
          true
    CONFIGS:
      filelightrc:
        dir: "{{ lookup('env', 'HOME') }}/.config"
        name: filelightrc
        processor: ini-upsert
        ini:
          group: filelight_part
          targets:
            skipList:
              separator: ','
              flags: '[$e]'
            scanAcrossMounts: {}
        inputs:
          - glob: filelightrc.d/skipList/*.conf
            dir: "{{ ETC }}"
          - glob: filelightrc.d/scanAcrossMounts/*.conf
            dir: "{{ ETC }}"
  tasks:
    - import_tasks: tasks/compfuzor.includes
