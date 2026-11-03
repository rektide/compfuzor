---
- hosts: all
  vars:
    TYPE: compress
    INSTANCE: etc-fstab
    # compress-etc-fstab: own the zstd compression story for this machine's
    # btrfs across its two configuration surfaces, /etc/kernel/cmdline
    # (rootflags for the root mount) and /etc/fstab (every other mount).
    # Found here 2026-11-02: rootflags said compress=zstd:3 AND fstab pinned
    # zstd:3 on / and /mnt/darkstar, while /mnt/alchemical (nvme1n1p3) was
    # never compressed. All three now assert zstd:7, declared + drift-
    # reported. (alchemical: on 2026-11-02, reverted 2026-11-03, back on
    # later the same day -- the declaration file carries the history.)
    #
    # Why both surfaces: btrfs on this kernel (7.1.0-debplus.1) is built in
    # and exposes ZERO module parameters (checked: no /sys/module/btrfs/
    # parameters, no btrfs.parm in modules.builtin.modinfo) -- there is no
    # btrfs.compress=zstd:7 system-wide knob. rootflags= only reaches the
    # root mount at boot, and systemd-remount-fs re-applies fstab options
    # on / afterwards, so fstab and rootflags must AGREE or fstab wins.
    # Everything else is per-mount: fstab options are the only lever.

    ZSTD_LEVEL: "7"
    COMPRESS: "zstd:{{ZSTD_LEVEL}}"

    # Boot-time root mount. install-kernel-params.sh replaces the whole
    # rootflags token by key prefix, so rw + subvol are restated verbatim;
    # if the root subvol ever changes, this token changes with it. The token
    # lives in /etc/kernel/cmdline; KERNEL_INSTALL propagates it into the
    # systemd-boot BLS entries (default: warns, next kernel-install picks it
    # up). Effective for the root mount on the next REBOOT.
    #
    # 2026-11-03: the matching /etc/fstab line for / was repaired by hand
    # (it had never survived a remount): PARTLABEL=darkstar -> LABEL=darkstar
    # (the partition has no PARTLABEL; the fs LABEL is what the kernel boots
    # via root=LABEL=darkstar), subvolid=/root -> subvol=/root (subvolid is
    # numeric; the old spelling failed fsconfig), space_cache ->
    # space_cache=v2 (the fs runs the free-space-tree; remount refused to
    # disable it). `mount -o remount /` works now, which also means
    # systemd-remount-fs can finally apply fstab options on / at boot.
    KERNEL_PARAMS:
      - "rootflags=rw,compress={{COMPRESS}},subvol=/root"

    # Per-mount fstab declarations: assert INTO the options field (the
    # fstab-options.ts processor replaces same-key options, so the old
    # compress=zstd:3 pins are upgrades, not duplicates). add/remove mounts
    # here; install/uninstall/apply/status leaves all read this one file.
    FSTAB_OPTIONS:
      /:
        assert:
          compress: "{{COMPRESS}}"
      /mnt/darkstar:
        assert:
          compress: "{{COMPRESS}}"
      # alchemical (nvme1n1p3): never compressed before 2026-11-02, zstd:7
      # that day, reverted the next morning, back on the same day. Extents
      # written during each era keep their level; this setting governs new
      # writes only.
      /mnt/alchemical:
        assert:
          compress: "{{COMPRESS}}"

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

      zstd compression policy for this machine's btrfs, declared once and
      applied across both surfaces that actually decide it: the boot cmdline
      (`rootflags`, root mount only) and `/etc/fstab` (per mount).

      Current declaration: `compress=zstd:7` on `/`, `/mnt/darkstar`, and
      `/mnt/alchemical`, with the rootflags token
      `rootflags=rw,compress=zstd:7,subvol=/root`. (alchemical: never
      compressed before 2026-11-02, on that day, off the next morning, back
      on the same day -- extents from each era keep their level.)

      ## Why this shape

      - Kernel 7.1.0-debplus.1 builds btrfs in with ZERO module parameters:
        there is no `btrfs.compress=zstd:7` system-wide default. The only
        kernel-param lever is `rootflags=`, which reaches the root mount
        alone.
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

  tasks:
    - import_tasks: tasks/compfuzor.includes
