---
- hosts: all
  vars:
    TYPE: filelight
    INSTANCE: main
    ETC_FILES:
      - name: filelightrc.d/skipList/10-mnt.conf
        content: |
          # All network mounts (smb-*, nfs-*, bitblaster, exkay, src) live under /mnt.
          /mnt
      - name: filelightrc.d/scanAcrossMounts/10-cross-local-mounts.conf
        content: |
          # With /mnt on the skip list, crossing filesystem boundaries is safe and
          # counts local mounts (btrfs subvolumes, /boot, ...) when scanning /.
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
