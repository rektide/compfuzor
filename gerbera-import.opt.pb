---
- hosts: all
  vars:
    TYPE: gerbera
    INSTANCE: import
    # Renders under /opt/gerbera-import (vars/types/opt.yaml via the
    # .opt.pb suffix). Deliberately NOT folded into gerbera.src.pb: that
    # playbook owns the from-source BUILD (DIR /usr/local/src/gerbera-git,
    # deleted on nanomachine after its `sudo make install`; re-running it
    # means a full repo clone). Importing is an operator tool against the
    # RUNNING server — web API only, no build artifacts — so it gets its
    # own instance of the gerbera type.

    README: |
      # gerbera-import

      > Targeted PC-directory imports into the running Gerbera on
      > nanomachine — newest /mnt/bitblaster/torrent drops without a
      > whole-library scan. Captured 2026-11-02 from a live session that
      > added 16 entries (~500 files) this way.

      ## Why this shape

      Gerbera's web `add` action runs `ImportService::doImport` on exactly
      one path: recursive, incremental, bounded by that path (existing
      items untouched, missing added). It never walks the rest of the
      library. A directory add walks the subtree and queues per-FILE
      tasks (metadata + ffmpegthumbnailer), so a big season import shows
      up as a shrinking queue of file tasks, not one long stall.

      What `add` never does: prune. Deleted files stay in the DB until a
      rescan of that subtree (UI scan trigger / `as_run`). Re-adding is
      always safe — incremental sync, never duplicates.

      Context on nanomachine's gerbera (v2.5.0-45, built by
      gerbera.src.pb): sqlite DB at /srv/media/.gerbera.db (~324k objects
      over three PC-directory roots: bitblaster, nanoshakes, keepstar),
      web API on the v6 loopback `[::1]:49152`, two MANUAL autoscan rows
      and no timed scans — updates only happen when triggered, which is
      exactly what this tool triggers.

      ## bin/gerbera-import.ts

      DRY-RUN BY DEFAULT; `--apply` is required to talk to the server
      (house rule: schedules and units are the sanction, interactive runs
      stay dry).

          bin/gerbera-import.ts --since 7d            # show selection
          bin/gerbera-import.ts --since 7d --apply    # queue + wait
          bin/gerbera-import.ts --name "star trek" --apply
          bin/gerbera-import.ts --apply               # since last-run marker

      Selection: `--name` (explicit entries) > `--since` (mtime cutoff,
      `Nd`/`Nh`/date) > marker (`state/last-run`, stamped with each
      successful --apply's START time, so files landing mid-run are
      re-considered next run).

      Auth is the browser handshake replayed: get_sid -> get_token ->
      login(md5(token+password)) with the account from
      /etc/gerbera/config.xml (world-readable there). Credentials are
      never printed.

      Runtime: Debian's /usr/bin/node has NO TypeScript support
      (ERR_NO_TYPESCRIPT; v24.21.0 on nanomachine fails on `const x: n`).
      The mise node (v26.13.0) runs erasable .ts natively and its shim
      resolves under a bare environment (verified with env -i) — run the
      bin via mise node; the unit pins the shim explicitly.

      ## systemd --user oneshot

      `gerbera-import.service` (user scope, never auto-enabled) runs the
      bin with --apply:

          systemctl --user start gerbera-import.service
          journalctl --user -u gerbera-import.service

      A timer is a one-line SYSTEMD_ROOTS addition away if a cadence is
      ever wanted; until then starting the unit IS the operator's
      approval, matching the dry-run-default posture.

      ## Operational notes (2026-11-02 session)

      - A pathological file pins only ITS OWN file task: a 2GB AV1 mkv
        held its thumbnail task 30+ min at 100% CPU while the rest of the
        batch imported around it. `--timeout` bounds waiting; cancel the
        stuck task via the web UI or
        `req_type=tasks&action=cancel&task_id=<id>`, then re-run.
      - User units cannot order against the system gerbera.service; the
        bin fails fast with a clear message if the API is unreachable.
      - Marker lives in DIR/state (created by DIRS); writable by the
        deploying user, same user the unit runs as.

    DIRS:
      - state

    # Deployed raw (verbatim, no templating) from files/gerbera/ into
    # {{BINS_DIR}}/ — same pattern as disk-cleanup's TS bins.
    BINS:
      - name: gerbera-import.ts
        src: gerbera-import.ts
        raw: True

    # Operator tool; nothing to execute during generation (install.sh
    # lanes still link the unit on demand).
    BINS_RUN_BYPASS: True

    # ---- oneshot: systemd USER unit ----
    # User scope because the capable node runtime is user-scoped (mise).
    # ExecStart pins the mise shim: the user manager PATH is
    # /usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin (no mise shims),
    # and /usr/bin/node cannot run TypeScript at all.
    SYSTEMD_SCOPE: user
    SYSTEMD_INSTALL: user
    SYSTEMD_ROOTS:
      - importService
    importService:
      SYSTEMD_SERVICE: gerbera-import
      # gerbera.service is the SYSTEM unit for the server; never alias
      # this user oneshot onto that name.
      SYSTEMD_ALIAS: false
      # oneshot, operator-started; linking only, no enable, no timer
      SYSTEMD_ENABLE: false
      SYSTEMD_UNITS:
        Description: "Gerbera targeted media import (PC-directory adds)"
      SYSTEMD_SERVICES:
        Type: oneshot
        # required override: section defaults inject Restart: on-failure,
        # which systemd rejects for Type=oneshot
        Restart: "no"
        ExecStart: "%h/.local/share/mise/shims/node {{BINS_DIR}}/gerbera-import.ts --apply"

  tasks:
    - import_tasks: tasks/compfuzor.includes
