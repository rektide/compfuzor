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
    CONFIGS:
      filelightrc:
        dir: "{{ lookup('env', 'HOME') }}/.config"
        name: filelightrc
        processor: ini-upsert
        ini:
          group: filelight_part
          key: skipList
          separator: ','
          flags: '[$e]'
        inputs:
          - glob: filelightrc.d/skipList/*.conf
            dir: "{{ ETC }}"
  tasks:
    - import_tasks: tasks/compfuzor.includes
