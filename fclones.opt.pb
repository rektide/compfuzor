---
- hosts: all
  vars:
    TYPE: fclones
    INSTANCE: main
    BINS_RUN_BYPASS: true
    FCLONES_VERSION: 0.35.0
    FCLONES_TOOL: "cargo:fclones@{{FCLONES_VERSION}}"
    # Shared mise installer input; override for another mise location.
    RUST_STORAGE_MISE_BIN: /usr/bin/mise

    README: |
      # fclones and offline backup maps

      Rendering stages tools only; it never scans, installs packages, or
      changes photographs. Requires Node with native TypeScript stripping
      (22.18+, 24+, or newer). The map helper has no npm dependencies.

          node bin/backup-index.ts update /mnt/photos ~/maps/photos.json
          node bin/backup-index.ts check-tree ~/maps/photos.json ~/Pictures/incoming
          node bin/backup-index.ts update /mnt/photos ~/maps/photos.json --subdir 2025
          node bin/backup-index.ts check-tree ~/maps/photos.json ~/Pictures/incoming --index ~/maps/other.json

      Keep maps outside the indexed tree; their parent directory must exist.
      Checks need only the maps, not mounted destinations. PRESENT means
      matching bytes were indexed, not that a backup is currently accessible.
      Full guide: ~/src/compfuzor/doc/fclones/README.md.

      Optional live duplicate finder: run bin/build.sh explicitly to install
      {{FCLONES_TOOL}} through mise, then bin/fclones group --help.
      Unlike a backup map, fclones can skip full hashing of unique files.
      No duplicate removal/linking command runs automatically.

    BINS:
      - name: backup-index.ts
        raw: true
      - name: backup-map.ts
        raw: true
        mode: "0644"
      - name: build-fclones.sh
        src: ../rust-storage/build-mise-tool.sh
        deployment_rooted: true
        env: false
        basedir: false
        phase: packages
        tool: "{{FCLONES_TOOL}}"
        executable: fclones

  tasks:
    - import_tasks: tasks/compfuzor.includes
