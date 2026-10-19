---
- hosts: all
  vars:
    TYPE: uv
    INSTANCE: main
    # Deploys under /opt/uv-main (vars/types/opt.yaml via the .opt.pb
    # suffix). uv.src.pb (INSTANCE git) builds uv itself from source —
    # a different deployment with no overlap.

    README: |
      # uv: cache where-used reporter

      Read-only visibility into uv's local cache, born 2026-10-19 in the
      root-filesystem-at-100% session: after `uv cache prune` reclaimed
      1.2 GiB / 104,498 files and left 59,887 files of which exactly 0
      were hardlinked anywhere, the operator asked WHERE a cache entry
      is used. Neither `uv cache prune` nor `uv cache clean` reports
      that, and the obvious per-entry `find -samefile` is
      O(entries × filesystem) — unusable at this host's scale.

      `uv-cache-usage.ts` inverts the question: one `find` pass over
      the cache builds inode→entry, one `find` pass per root (worker
      pool, `--concurrency 3` by default) yields only nlink>1 files,
      and an in-memory join attributes each shared inode to its
      top-level cache entry — two linear scans instead of N searches.
      Measured 2026-10-19 on the full default root set (~/src ~/archive
      ~/Projects): 508s, dominated by ~/src (2.7M shared-inode files —
      pnpm hardlink trees). `.git`/`.jj` are pruned from the walk;
      concurrency parallelizes roots, so one huge root stays serial.

      Entries are `<subcache>/<first-dir>` (archive-v0/<cache-key> per
      unpacked distribution on this host's uv 0.12.1 cache; older
      bucketed layouts would roll up per bucket — coarser, never
      wrong). Hardlinks cannot cross filesystems: both passes run
      `find -xdev`, and roots on a different device than the cache are
      skipped and reported (this also keeps the walk out of NFS
      mounts). Cache-internal links are not usage. Bytes are apparent
      sizes (st_size sums), not block usage. find read errors surface
      as samples and make the report a lower bound. NO DELETION PATH
      exists in the tool: `uv cache prune` (dangling reconcile) and
      `uv cache clean` (full reset) stay the mutators — this tool
      exists to make those calls informed.

      First full run's finding, for the record: 234 of 235 entries
      (2.6 GiB) dangling — the post-prune cache was referenced by
      nothing (the five surviving venvs predate it), so the full
      reclaim was a plain `uv cache clean`.

      Usage sketches:

          bin/uv-cache-usage.ts                     # default roots
          bin/uv-cache-usage.ts ~/src/one           # explicit roots
          bin/uv-cache-usage.ts --dangling          # prune candidates only
          bin/uv-cache-usage.ts --all --consumers   # everything, full attribution

      Render is inert (`BINS_RUN_BYPASS: True`): generation only writes
      this deployment tree; the tool runs when the operator runs it.
      The bin deploys raw (verbatim, no templating) from files/uv/ —
      the disk-cleanup pattern (see its files/disk-cleanup/ bins and
      lib.ts conventions this tool mirrors: stdlib-only TypeScript,
      node type stripping, exit 0 ok / 1 runtime / 2 usage).

      Siblings: disk-cleanup's pnpm-prune (the same hardlink-store
      story for JS — the store is where the bytes live, trees are
      links), mise.opt.pb's cache inventory (uv gc/clear registration),
      and doc/mise/cache.md.

    BINS:
      - name: uv-cache-usage.ts
        src: uv-cache-usage.ts
        raw: True

    BINS_RUN_BYPASS: True

  tasks:
    - import_tasks: tasks/compfuzor.includes
