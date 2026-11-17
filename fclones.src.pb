---
- hosts: all
  vars:
    TYPE: fclones
    INSTANCE: git
    REPO: https://github.com/pkolaczk/fclones
    GIT_TAG: v0.35.0
    RUST: true
    RUST_PKG: fclones
    RUST_BIN: fclones
    RUST_LOCKED: true
    BINS_RUN_BYPASS: true

    README: |
      # fclones — source build and saved destination maps

      Run bin/build.sh to build fclones from the pinned upstream checkout.
      bin/fclones is the resulting upstream CLI. Rendering does not build
      or scan photos. The map helper requires Node 22.18+ or 24+.

          bin/backup-index.ts update /mnt/photos ~/maps/photos.json
          bin/backup-index.ts check-tree ~/maps/photos.json ~/Pictures/incoming
          bin/backup-index.ts update /mnt/photos ~/maps/photos.json --subdir 2025

      Keep maps outside the indexed tree. fclones scans and hashes the
      files; the TypeScript tool saves maps and compares them. Checks do
      not read the destination tree. Optional --cache uses fclones' native
      cache during updates. No photo files are copied or removed.

    BINS:
      - name: fclones
        link: ../repo/target/release/fclones
        force: true
        src: false
      - name: backup-index.ts
        raw: true
      - name: backup-map.ts
        raw: true
        mode: "0644"

  tasks:
    - import_tasks: tasks/compfuzor.includes
