---
- hosts: all
  vars:
    TYPE: compress
    INSTANCE: etc-fstab
    # compress-etc-fstab: own the btrfs compression story for the fleet's
    # machines across every surface that decides it, /etc/kernel/cmdline
    # (rootflags for the root mount, where the loader reads it) and /etc/fstab
    # (per mount). Workhorse history: found 2026-11-02 with rootflags AND
    # fstab pins at zstd:3 on / and /mnt/darkstar, /mnt/alchemical never
    # compressed; all three now assert zstd:7, declared + drift-reported.
    # (alchemical: on 2026-11-02, reverted 2026-11-03, back on later the
    # same day -- the declaration file carries the history.) Nanomachine
    # joined 2026-11-03 at zstd:5 over its ancient compress=lzo root.
    #
    # Why both surfaces: btrfs on this kernel (7.1.0-debplus.1) is built in
    # and exposes ZERO module parameters (checked: no /sys/module/btrfs/
    # parameters, no btrfs.parm in modules.builtin.modinfo) -- there is no
    # btrfs.compress=zstd:7 system-wide knob. rootflags= only reaches the
    # root mount at boot, and systemd-remount-fs re-applies fstab options
    # on / afterwards, so fstab and rootflags must AGREE or fstab wins.
    # Everything else is per-mount: fstab options are the only lever.

    # ---- policy knobs -----------------------------------------------------
    # COMPRESS_ALGO: zstd | lzo | zlib (btrfs compress= syntax; only zstd
    # takes a level, 1..15). The level lives in a per-host table so one
    # playbook serves the fleet; `ansible-playbook -e ZSTD_LEVEL=9` overrides
    # any host for a one-off render.
    COMPRESS_ALGO: zstd
    ZSTD_LEVELS:
      default: "7"
      workhorse: "7"
      # media-heavy NAS: gerbera library, torrents. zstd:5 over the old lzo:
      # the compress= heuristic bails early on incompressible media anyway,
      # and everything that IS compressible (sqlite, documents, VM images)
      # gets a far better ratio than lzo at comparable modern-CPU cost.
      nanomachine: "5"
    ZSTD_LEVEL: "{{ ZSTD_LEVELS[ansible_hostname] | default(ZSTD_LEVELS.default) }}"
    COMPRESS: "{{ (COMPRESS_ALGO ~ ':' ~ ZSTD_LEVEL) if COMPRESS_ALGO == 'zstd' else COMPRESS_ALGO }}"

    # Boot-time root mount -- ONLY for hosts whose loader consumes
    # /etc/kernel/cmdline (systemd-boot BLS via kernel-install). install-
    # kernel-params.sh replaces the whole rootflags token by key prefix, so
    # rw + subvol are restated verbatim; KERNEL_INSTALL propagates the token
    # into the BLS entries (default: warns; next kernel-install picks it up).
    # Effective for the root mount on the next REBOOT.
    #
    # nanomachine is deliberately ABSENT: it boots GRUB, which reads
    # /etc/default/grub, not /etc/kernel/cmdline -- a rootflags token there
    # would be inert noise -- and its root subvol comes from the filesystem's
    # DEFAULT SUBVOLUME (subvol=/root/default/voodoowarez/amd64 set with
    # `btrfs subvolume set-default`), so nano's fstab line is the only
    # effective compression surface that exists.
    #
    # 2026-11-03: workhorse's matching /etc/fstab line for / was repaired by
    # hand (it had never survived a remount): PARTLABEL=darkstar ->
    # LABEL=darkstar (the partition has no PARTLABEL; the fs LABEL is what
    # the kernel boots via root=LABEL=darkstar), subvolid=/root ->
    # subvol=/root (subvolid is numeric; the old spelling failed fsconfig),
    # space_cache -> space_cache=v2 (the fs runs the free-space-tree;
    # remount refused to disable it). `mount -o remount /` works now, which
    # also means systemd-remount-fs can finally apply fstab options on / at
    # boot.
    ROOTFLAGS_HOSTS: [workhorse]
    ROOTFLAGS_TOKENS:
      workhorse: "rootflags=rw,compress={{COMPRESS}},subvol=/root"
    KERNEL_PARAMS: "{{ [ROOTFLAGS_TOKENS[ansible_hostname]] if ansible_hostname in ROOTFLAGS_HOSTS else [] }}"

    # Per-mount fstab declarations, per host: assert INTO the options field
    # (the fstab-options.ts processor replaces same-key options, so old
    # compress pins -- zstd:3 on workhorse, lzo on nano -- are upgrades, not
    # duplicates). add/remove mounts per host here; the install/uninstall/
    # apply/status leaves all read the one rendered declaration file.
    FSTAB_HOST_OPTIONS:
      workhorse:
        /:
          assert:
            compress: "{{COMPRESS}}"
        /mnt/darkstar:
          assert:
            compress: "{{COMPRESS}}"
        # alchemical (nvme1n1p3): never compressed before 2026-11-02, zstd:7
        # that day, reverted the next morning, back on the same day. Extents
        # written during each era keep their level; the setting governs new
        # writes only.
        /mnt/alchemical:
          assert:
            compress: "{{COMPRESS}}"
      # nanomachine: / was compress=lzo, bitblaster/keepstar never compressed.
      # All three btrfs mounts, one policy. (nanoshakes is ntfs-3g -- out of
      # scope; compress= is a btrfs option.)
      nanomachine:
        /:
          assert:
            compress: "{{COMPRESS}}"
        /mnt/bitblaster:
          assert:
            compress: "{{COMPRESS}}"
        /mnt/keepstar:
          assert:
            compress: "{{COMPRESS}}"
    FSTAB_OPTIONS: "{{ FSTAB_HOST_OPTIONS[ansible_hostname] | mandatory }}"

    ETC_FILES:
      - name: fstab.options.json
        content: "{{ FSTAB_OPTIONS | to_nice_json }}"

    ENV:
      FSTAB_OPTIONS_JSON: "{{ DIR }}/etc/fstab.options.json"
    ENV_LIST: [FSTAB_OPTIONS_JSON]

    # Drop-in processors (TS + parse-args) and their action leaves. The
    # shell leaves are wrapped bins with auto bypass scope COMPRESS
    # (COMPRESS_BYPASS skips them; the TS files are raw, verbatim copies).
    # Nothing auto-runs at generation: install/apply run via the canonical
    # compositors (`sudo bash bin/install.sh`, `bin/apply.sh`, ...), which
    # also carry the kernel_params children (install-kernel-params.sh,
    # install-kernel-bls.sh) contributed by KERNEL_PARAMS above.
    BINS:
      - name: fstab-options.ts
        src: fstab-options.ts
        raw: True
      - name: status-fstab-options.ts
        src: status-fstab-options.ts
        raw: True
      - name: install-fstab-options.sh
        src: install-fstab-options.sh
      - name: uninstall-fstab-options.sh
        src: uninstall-fstab-options.sh
      - name: apply-fstab-options.sh
        src: apply-fstab-options.sh

    # Drift: fstab options (status-fstab-options.ts) + the rootflags token
    # (status-cmdline.ts, appended by the kernel_params subsystem against
    # desired/deployed/live -- it will read DRIFT vs /proc/cmdline until the
    # next reboot, by design).
    STATUSES:
      - status-fstab-options.ts

    # jq drives the shell leaves; already contributed by kernel_params, but
    # declared here so the leaves stand alone if KERNEL_PARAMS ever moves.
    PKGS: [jq]

    README: |
      # compress-etc-fstab

      btrfs compression policy per machine, declared once and applied across
      every surface that actually decides it: the boot cmdline (`rootflags`,
      root mount only, hosts whose loader reads /etc/kernel/cmdline) and
      `/etc/fstab` (per mount, always).

      ## Machines

      | host | algo | mounts | rootflags |
      | --- | --- | --- | --- |
      | workhorse | zstd:7 | /, /mnt/darkstar, /mnt/alchemical | yes (systemd-boot BLS) |
      | nanomachine | zstd:5 | /, /mnt/bitblaster, /mnt/keepstar | no (GRUB; fstab only) |

      Level is a per-host knob (`ZSTD_LEVELS` in the playbook; `-e
      ZSTD_LEVEL=9` overrides for a one-off render); the algorithm is
      `COMPRESS_ALGO` (zstd | lzo | zlib -- only zstd takes a `:N` level).

      ### lzo vs zstd on a media-heavy box (the nanomachine call)

      nanomachine's root ran `compress=lzo` for years; zstd:5 replaces it.
      `compress=` (not `-force`) applies the kernel heuristic: files whose
      leading extent looks incompressible -- already-compressed video/audio,
      the bulk of a media library -- are stored raw after a cheap probe, so
      neither algorithm wastes real CPU on media. What the heuristic passes
      through is everything else: gerbera's sqlite, logs, documents,
      tarballs, VM images -- and there zstd:5 beats lzo decisively on ratio
      at comparable speed on any modern CPU. lzo's remaining edge is latency
      on very weak cores, which nano is not. Media-heavy is an argument FOR
      the heuristic, not for lzo.

      ## Why this shape

      - Kernel 7.1.0-debplus.1 (workhorse) builds btrfs in with ZERO module
        parameters: there is no `btrfs.compress=zstd:7` system-wide default.
        The only kernel-param lever is `rootflags=`, which reaches the root
        mount alone.
      - `systemd-remount-fs` re-applies fstab options on `/` at boot, so an
        fstab `compress=` pin would override rootflags anyway -- the two
        surfaces must agree, which is why one playbook owns both.
      - Everything landed 2026-11-02 from zstd:3 (/ and /mnt/darkstar) and
        no compression at all (/mnt/alchemical); alchemical reverted to
        uncompressed 2026-11-03.
      - 2026-11-03: the `/` fstab line itself was repaired by hand -- it
        had three defects and had never survived a remount:
        `PARTLABEL=darkstar` -> `LABEL=darkstar` (no such PARTLABEL; the fs
        LABEL is what the kernel boots), `subvolid=/root` -> `subvol=/root`
        (subvolid is numeric), `space_cache` -> `space_cache=v2` (remount
        cannot disable the free-space-tree). `mount -o remount /` works now.

      ## Driving it

          sudo bash bin/install.sh      # fstab assert + cmdline write (+BLS warn)
          sudo bash bin/apply.sh        # live remounts: zstd:7 now, no reboot
          bash bin/status.sh            # fstab drift + cmdline drift reporters
          sudo bash bin/uninstall.sh    # strip the declared options back out

      Single-shot drop-ins (the processor is the point):

          sudo bin/fstab-options.ts --mount /mnt/newer --assert compress=zstd:7
          sudo bin/fstab-options.ts --mount / --remove compress

      ## What to expect

      - New WRITES compress at zstd:7 after apply; existing extents keep
        whatever level wrote them (btrfs never rewrites on remount). A
        later `btrfs filesystem defragment -r -czstd /path` rewrites if the
        ratio matters more than the IO.
      - `rootflags` boots with zstd:7 only after reboot, and only after
        kernel-install regenerates the BLS entries (install.sh warns until
        then; `KERNEL_INSTALL=1 sudo bash bin/install-kernel-bls.sh` does it
        on demand).
      - status.sh's cmdline row reads DRIFT against /proc/cmdline until that
        reboot -- desired vs deployed vs live is exactly the point.

      ## nanomachine deployment notes

      - Sync: workhorse's compfuzor remote `n` points at nano's checkout;
        push a side bookmark, ff-merge on nano (nano's `main` tracks origin).
      - Runtime: Debian's /usr/bin/node there is v24 and CANNOT run
        TypeScript (gerbera-import's README documents ERR_NO_TYPESCRIPT).
        The leaves resolve node as the invoking user and pass NODE_BIN
        through the sudo boundary; driven as root directly, export
        NODE_BIN=/home/rektide/.local/share/mise/installs/node/26.13.0/bin/node
        (the absolute install, not the shim -- mise resolves per-HOME).
      - No passwordless sudo on nano: the leaves' sudo -n re-exec needs a
        password there, so install/apply run interactively:
          ssh -t nanomachine
          cd ~/src/compfuzor && ansible-playbook -i 'localhost,' -c local compress-etc-fstab.etc.pb -e PKGS_BYPASS=True -e APT_BYPASS=True
          sudo bash /etc/opt/compress-etc-fstab/bin/install.sh
          sudo bash /etc/opt/compress-etc-fstab/bin/apply.sh
      - GRUB does not read /etc/kernel/cmdline: no rootflags on nano (see
        ROOTFLAGS_HOSTS above), so no BLS/kernel-install step exists there --
        install.sh's kernel lane is simply inactive.

  tasks:
    - import_tasks: tasks/compfuzor.includes
