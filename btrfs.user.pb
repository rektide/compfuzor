---
- hosts: all
  gather_facts: False
  vars:
    TYPE: btrfs
    INSTANCE: main
    USERMODE: True
    LOCAL_DIR: "${HOME}/.local"
    MEDIAS_DIR: "{{ PREFIX_DIR+'media' if PREFIX_DIR is defined else '~/media' }}"
    # Observed XDG user dirs (vars_base resolves them via xdg-user-dir at
    # play time); XDG_BOOKS_DIR was never defined anywhere and is dropped.
    SUBVOLUMES:
    - "{{LOCAL_DIR}}"
    - "{{MEDIAS_DIR}}"
    - "{{CACHES_DIR}}"
    - "{{XDG_DOCUMENTS_DIR}}"
    - "{{XDG_DOWNLOAD_DIR}}"
    - "{{XDG_MUSIC_DIR}}"
    - "{{XDG_PICTURES_DIR}}"
    - "{{XDG_PUBLICSHARE_DIR}}"
    - "{{XDG_VIDEOS_DIR}}"
    BINS:
    - subvolumize.sh
    - rootfs.sh
    - test-subvol.sh
  tasks:
  - include_tasks: tasks/compfuzor.includes
    vars:
      type: opt
