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

      Use `bin/fclones` to find duplicates on connected drives. Use
      `bin/backup-index.ts` to save a destination's content map and check later
      collections against it, even after disconnecting the destination. fclones
      walks and hashes the files; the TypeScript helper stores and compares its
      results. The map commands never copy, delete, or deduplicate photos.

      ## Set up the tools

      From the Compfuzor checkout, deploy as your user and build explicitly:

      ```sh
      ansible-playbook -i 'localhost,' -c local fclones.src.pb -e USERMODE=True
      cd ~/src/fclones-git
      bin/build.sh
      bin/fclones --version
      bin/backup-index.ts --help
      ```

      Without `USERMODE=True`, the default deployment directory is
      `/usr/local/src/fclones-git`. The playbook checks out the pinned upstream
      tag and installs the helper and this README. It does not build or scan.
      `bin/build.sh` runs a locked Cargo release build. The helper uses the
      adjacent `bin/fclones` by default; set `FCLONES_BIN` to use another
      compatible executable. It requires Node.js 22.18+ or 24+ and no npm packages.

      ## Make a map and check an incoming collection

      Create the map's parent directory first. Keep the map **outside the
      destination tree**, preferably on local storage so it is available offline.

      ```sh
      mkdir -p ~/maps
      bin/backup-index.ts update /mnt/nas/photos ~/maps/nas-photos.json

      # The NAS can now be disconnected. Only the incoming files and saved
      # map are needed for the check.
      bin/backup-index.ts check-tree ~/maps/nas-photos.json ~/Pictures/incoming
      bin/backup-index.ts check ~/maps/nas-photos.json ~/Downloads/photo.jpg

      # A match in either destination counts. Repeat --index for more maps.
      bin/backup-index.ts check-tree ~/maps/nas-photos.json ~/Pictures/old-card \
        --index ~/maps/usb-photos.json --all
      ```

      Checks compare **file size and full-content BLAKE3**, not names, so moved
      and renamed files still match. `check` reports every requested file;
      `check-tree` lists `ABSENT` files by default. Add `--all` to see present
      files and their saved destination paths. `--json` emits one JSON object
      per reported file; scan diagnostics and totals go to stderr.

      | Exit | Meaning |
      | --- | --- |
      | `0` | Update published, or all scanned files matched. Check the tally: an empty source tree can return zero. |
      | `1` | One or more source files had no saved match. |
      | `2` | Usage, filesystem, scan, lock, or map error. Not a clean comparison. |

      **`PRESENT` means those bytes were recorded in a map.** It does not prove
      the destination is currently readable or the copy is recoverable. Verify
      the live backup before relying on it to delete originals.

      ## Refresh a whole map or one subdirectory

      ```sh
      # Refresh the entire destination.
      bin/backup-index.ts update /mnt/nas/photos ~/maps/nas-photos.json

      # Only rescan 2025/holidays and replace its entries in the existing map.
      bin/backup-index.ts update /mnt/nas/photos ~/maps/nas-photos.json \
        --subdir 2025/holidays
      ```

      A refresh removes vanished entries only in the scanned scope. `--subdir`
      requires an existing map and a real directory beneath its original root,
      with no symlink, `.` or `..` components. If the directory itself was deleted,
      refresh an existing parent or the whole tree. The map is bound to the
      canonical destination path; use a separate map for a different root.

      Confirm the intended drive is mounted before updating. An empty scan will
      not erase a previously populated scope unless you pass `--allow-empty`;
      this cannot detect a wrong drive that happens to contain files. Updates
      read fresh content by default. `--cache` opts into fclones' metadata-based
      hash cache; omit it for a reread. A cached entry's scan time tells you when
      it was reported, not when its content was read. Checks do not use the cache.

      ## Scan coverage and failure handling

      - Tree scans include hidden and empty files and retain each hard-link path.
        They skip symlinks and special files; an explicitly supplied check input
        must be a regular file (`check`) or a real directory (`check-tree`).
      - Ordinary `fclones group` may skip full hashing of unique files. The map
        helper uses `--rf-over 0 --min 0 --hash-fn blake3 --transform /bin/cat`
        to use the [full-stream grouping pipeline][pipeline] for all files, not
        just duplicates. The identity transform starts one `cat` process per
        uncached file identity. Node keeps the report and map in memory.
      - The helper refuses to publish a failed or incomplete scan. It locks the
        map and atomically replaces it after a successful scan, so readers see
        the old map or the new one. After an interruption, check for another
        writer before removing a stale adjacent `.lock` file. Use quiet trees or
        filesystem snapshots: a map scan is not itself a snapshot. The map file
        is synced before rename, but the parent directory is not; atomic
        publication is not a power-loss guarantee.
      - If fclones hangs at startup, check for a stale or unresponsive mount
        anywhere on the host. The pinned fclones probes mounted filesystems, even
        ones outside the scan. A cleanly unmounted destination does not need to
        be mounted again for a comparison.
      - Maps are private JSON files with root-relative paths, sizes, hashes, and
        scan times. Non-UTF-8 Unix filenames are unsupported. The original
        `~/.local/bin/backup-index` and its TSV indexes are untouched; those
        indexes and the earlier SHA-256 JSON maps are incompatible. Use a new map
        path rather than overwriting an old index.

      From the Compfuzor checkout, `pnpm test:fclones` tests the helper and the
      rendered deployment with temporary files. Put the pinned fclones on
      `PATH` or point `FCLONES_BIN` at it.

      [pipeline]: https://github.com/pkolaczk/fclones/blob/{{ GIT_TAG }}/fclones/src/group.rs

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
