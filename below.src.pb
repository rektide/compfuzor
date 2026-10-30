# below -- Facebook's time-travelling resource monitor
# https://developers.facebook.com/blog/post/2021/09/21/below-time-travelling-resource-monitoring-tool/
#
# 2026-10-30 overhaul. The old style hand-rolled install.sh: symlinked the
# binary to /usr/bin/below ("so we don't have to reconfigure below.service")
# and hard-linked upstream's in-tree etc/below.service into
# $SYSTEMD_UNIT_DIR -- unit config lived in the upstream tree, and raw
# systemctl calls bypassed compfuzor's systemd lane. Now the deployment is
# compfuzor-owned end to end:
#
#   - RUST: True builds below and links it into GLOBAL_BINS_DIR; ExecStart
#     points there. No /usr/bin/below hack.
#   - The unit is declared below and rendered by compfuzor. Unit name is the
#     NAME default (below-git) ON PURPOSE: ETC == DIR/etc here is the
#     upstream tree's own etc/ dir, so rendering a same-named below.service
#     would clobber the tracked upstream file. Alias=below.service keeps the
#     well-known name linkable and operable after enable.
#   - Store caps, declared (native below flags; no timer/service needed).
#     below writes 24h shards; at ~600M/day on this host the 2025-03 unit's
#     7d --retain-for-s already stacked 4.4G in /var/log/below/store. We keep
#     a generous 90d time window but bind the store at 8GiB:
#     --store-size-limit deletes oldest shards whenever a new daily shard
#     starts, so the store can never grow past the cap regardless of rate
#     (~13 days of history at the observed rate). Upstream's own unit remains
#     uncapped-by-default; the cap is our opt-in, and the knobs live here.
---
- hosts: all
  vars:
    TYPE: below
    INSTANCE: git
    REPO: https://github.com/facebookincubator/below

    RUST: True
    RUST_BIN: below

    PKGS:
      - zlib1g-dev
      - libelf-dev
      - libncurses-dev
      - libssl-dev

    # ENV lands in {{DIR}}/env; SYSTEMD_SERVICES_DEFAULT injects it into the
    # unit as EnvironmentFile=-{{DIR}}/env, so daemon env is declared once.
    # CLANG: below's bpf build compiles exitstat.bpf.c via libbpf-cargo, which
    # reads $CLANG for the compiler binary. Hardcoding clang-18 broke hosts
    # whose default clang is newer (n: clang 19) -- default to plain clang and
    # let a host override via CLANG_NAME. RUST_LIB_BACKTRACE: ported from
    # upstream's unit (backtraces on error).
    ENV:
      CLANG: "{{ CLANG_NAME|default('clang') }}"
      RUST_LIB_BACKTRACE: "1"

    SYSTEMD_UNITS:
      Description: below system monitor recording daemon
      Documentation: https://github.com/facebookincubator/below
      After: time-sync.target
    SYSTEMD_SERVICES:
      # 7776000 == 90d retention (time backstop); 8589934592 == 8GiB size
      # ceiling (the binding cap; enforced on daily shard creation).
      ExecStart: "{{GLOBAL_BINS_DIR}}/below record --retain-for-s 7776000 --store-size-limit 8589934592 --compress"
      Restart: always
      RestartSec: "3"
      # /var/log/below -- below's default store root when run as root.
      LogsDirectory: below
    SYSTEMD_INSTALLS:
      WantedBy: multi-user.target
      # systemctl enable below-git creates this alias, so `systemctl status
      # below` and every old habit keep working against the new unit.
      Alias: below.service

    README: |
      # below

      Facebook's time-travelling resource monitor, built from source and run
      as a system recorder. Data lives in 24h shards under
      /var/log/below/store; replay with `below replay` (as root).

      ## Run / iterate

          # render + build (unprivileged)
          ansible-playbook -i 'localhost,' -c local {{NAME}}.src.pb

          # privileged install: binary link + unit link + enable
          sudo bash {{DIR}}/bin/install.sh

          # iterate without side effects
          ansible-playbook -i 'localhost,' -c local {{NAME}}.src.pb \
            -e PKGS_BYPASS=True -e APT_BYPASS=True -e REPO_BYPASS=True \
            -e BINS_RUN_BYPASS=True -e SYSTEMD_THUNK_BYPASS=True

      ## Migrating from the pre-2026-10-30 deployment

      The old style linked upstream's in-tree unit as the live unit and
      hacked the binary into /usr/bin. Remove those BEFORE the first
      privileged install -- `systemctl enable` must be free to create the
      below.service alias:

          sudo rm /etc/systemd/system/below.service   # symlink into the git tree
          sudo rm -rf /etc/systemd/system/below.service.d  # one-off manual drop-in, if applied
          sudo rm -f /usr/bin/below                   # old binary symlink hack

      Then `sudo bash {{DIR}}/bin/install.sh`. Afterwards:

          systemctl status below        # alias; unit is below-git.service
          systemctl cat below-git       # the compfuzor-rendered unit

      ## Retention tuning

      Two native caps, both declared in SYSTEMD_SERVICES.ExecStart:

      - `--retain-for-s 7776000` -- time window (90d). Whole 24h shards are
        culled once entirely outside the window.
      - `--store-size-limit 8589934592` -- 8GiB hard ceiling. Oldest shards
        are deleted whenever a new daily shard starts, so the store can
        never exceed the cap no matter the recording rate. At this host's
        observed ~600M/day, the size cap binds first (~13 days of history);
        raise it if you want longer reach and have the disk.

      To change: edit ExecStart above, re-render, redeploy. For a one-off,
      drop `/etc/systemd/system/below-git.service.d/*.conf` and
      `systemctl daemon-reload && systemctl restart below-git`.
  tasks:
    - import_tasks: tasks/compfuzor.includes
      vars:
        type: src
