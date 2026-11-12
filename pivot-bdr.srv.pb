---
# ============================================================================
# pivot-bdr — in-place disk migration via systemd-repart BlockDeviceReplace=
#
# STATUS: SKETCH / UNVALIDATED. Needs systemd v261+ (Debian sid has it).
#         Every BIN here is destructive or near it; read before running.
#
# THE IDEA (the no-reboot, systemd-native replacement for pivot-root.opt.pb):
#   1. Build a modest Debian *btrfs* image (mkosi.src.pb) — single-device.
#   2. kexec into it so the running OS root is a btrfs on a VOLATILE block
#      device (RAM: zram/brd, or the kexec'd installer's in-memory device).
#   3. systemd-repart writes a fresh GPT onto the real disk and uses
#      BlockDeviceReplace=<source mount> to live-migrate the btrfs root via
#      the kernel BTRFS_IOC_DEV_REPLACE ioctl (== `btrfs replace`): every block
#      is copied and the device-id is atomically swapped while mounted, then
#      grown to fill. No reboot. Reverts to the source device on failure.
#   4. set default subvolume, install grub (BIOS/GPT), de-identify, reboot.
#
# MECHANISM CONSTRAINTS (confirmed in src/repart/repart.c):
#   - btrfs only; SINGLE-DEVICE only (multi-device -> EOPNOTSUPP)
#   - ONLINE only: BlockDeviceReplace= is incompatible with --offline=yes
#   - cannot combine with Format=/CopyBlocks=/CopyFiles= (the fs move IS the
#     population step)
#   - DefaultSubvolume= needs --offline=yes (btrfs-progs >=6.12), i.e. the
#     OPPOSITE of BDR -> in the online flow set the default subvol by hand
#
# Canonical `format.d` and `bdr.d` overlays cannot share a root definition:
# format is offline and creates btrfs; BDR is online and renders its source.
#
# No bios_grub type alias exists; we use the raw BIOS Boot Partition GUID
# 21686148-6449-6E6F-744E-656564454649 for grub's 1MiB embed area.
# ============================================================================
- hosts: all
  vars:
    TYPE: pivot-bdr
    INSTANCE: main
    BINS_RUN_BYPASS: True

    # --- subvolume layout -----------------------------------------------------
    # Dated subvolume scheme: the default subvol is a dated path under
    # /root/superbfowle/<arch>/, so a future install creates a NEW dated
    # subvol and flips the default (rollback = set-default back to the
    # previous date). The layout itself is declared in ONE place: the
    # canonical repart definitions under files/repart/defs/ (tokenized
    # @ARCH@/@DATE@/@SWAP@), staged into repart.opt.pb and rendered at run
    # time by `repart render`.
    BDR_FLAVOR: superbfowle
    BDR_ARCH: "{{ {'x86_64': 'amd64', 'aarch64': 'arm64'}[ansible_architecture] | default(ansible_architecture) }}"
    # Run-time date: the profile ships with a @DATE@ token; the bins stamp it
    # when formatting (env BDR_DATE, else `date +%Y%m%d` at run time), so a
    # rendered playbook never carries a stale date stamp.
    BDR_DATE_TOKEN: "@DATE@"
    BDR_DEFAULT_SUBVOL: "/root/{{ BDR_FLAVOR }}/{{ BDR_ARCH }}/{{ BDR_DATE_TOKEN }}"

    PKGS:
      - systemd        # >=261 for BlockDeviceReplace=
      - btrfs-progs    # >=6.12 for DefaultSubvolume= (offline profile)
      - grub-pc        # BIOS/GPT bootloader (no UEFI/systemd-boot here, sigh)

    ENV:
      # Target disk to (re)partition. DANGER: its current contents are wiped.
      BDR_DISK: /dev/vda
      # Mountpoint of the running, single-device, volatile btrfs root.
      BDR_SOURCE_MOUNT: /
      # Subvolume layout (BDR_DEFAULT_SUBVOL carries the @DATE@ token;
      # bdr-migrate resolves it before calling `repart btrfs-default`).
      BDR_DEFAULT_SUBVOL: "{{ BDR_DEFAULT_SUBVOL }}"
      BDR_ARCH: "{{ BDR_ARCH }}"
      BDR_DATE_TOKEN: "{{ BDR_DATE_TOKEN }}"
      BDR_FLAVOR: "{{ BDR_FLAVOR }}"
      BDR_SWAP_SIZE: 16G
      # Shared repart toolkit instance (repart.opt.pb owns scripts AND defs).
      # pivot-bdr embeds NOTHING repart-related — it points here. Install it
      # with: ansible-playbook -i 'localhost,' -c local repart.opt.pb
      REPART_DIR: /opt/repart-main

    BINS:
      # Old embedded public bins are tombstoned; repart.opt.pb owns one CLI.
      - name: stamp.sh
        state: absent
      - name: repart.sh
        state: absent
      - name: slot.sh
        state: absent

      # NOTE: no repart scripts or defs are embedded here — they live in the
      # shared instance at $REPART_DIR (default /opt/repart-main, see ENV).
      # The bdr-* bins are thin BDR-specific glue over that kit, with a single
      # source in files/pivot-bdr/bin/ — the same files ship inside the mkosi
      # desktop toolkit (mkosi.toolkit), so a live desktop can migrate itself
      # onto the internal disk. Edit the files, not rendered copies.
      - name: bdr-preflight.sh
        src: ../pivot-bdr/bin/bdr-preflight.sh
        raw: true
      - name: bdr-migrate.sh
        src: ../pivot-bdr/bin/bdr-migrate.sh
        raw: true
      - name: bdr-format.sh
        src: ../pivot-bdr/bin/bdr-format.sh
        raw: true
      - name: bdr-grub.sh
        src: ../pivot-bdr/bin/bdr-grub.sh
        raw: true

      # De-identify a clone (e.g. after btrfs send|receive of an image).
      # Now a raw copy of the canonical files/mkosi/identity.sh (whose default
      # --first-boot mode == the old clone-reset.sh behavior, plus --generate for
      # block UUID regen). Single source of truth lives in files/mkosi/.
      - name: clone-reset.sh
        src: ../mkosi/identity.sh
        raw: true

    README: |
      # pivot-bdr-main

      In-place disk migration via systemd-repart **BlockDeviceReplace=** (BDR):
      live-migrate a running single-device btrfs root onto a freshly-GPT'd
      disk (no reboot; reverts to the source device on failure). Partition
      mechanics come from the shared repart toolkit — run **repart.opt.pb
      first** so `/opt/repart-main` exists (bins point there via REPART_DIR).

      ## quick start

          ansible-playbook -i 'localhost,' -c local repart.opt.pb
          ansible-playbook -i 'localhost,' -c local pivot-bdr.srv.pb
          . /srv/pivot-bdr-main/env.export

          truncate -s 16G /var/tmp/rehearsal.img
          BDR_CONFIRM=/var/tmp/rehearsal.img \
            /srv/pivot-bdr-main/bin/bdr-format.sh /var/tmp/rehearsal.img
          mnt=$(/opt/repart-main/bin/repart loop-mount /var/tmp/rehearsal.img)
          /opt/repart-main/bin/repart btrfs-subvols "$mnt"
          /opt/repart-main/bin/repart loop-unmount "$mnt"

          # Live migration drafts first; confirmation writes that exact draft.
          BDR_CONFIRM=/dev/sda sudo -E /srv/pivot-bdr-main/bin/bdr-migrate.sh /dev/sda

      Both wrappers preview and persist a draft before writing it. Writing
      requires `BDR_CONFIRM` to equal the target argument, binding ambient
      confirmation to one disk or image. Drafts remain under
      `/opt/repart-main/var` (or `$REPART_DIR/var`) for audit.

      ### bins (`bin/`)

      Single source: [`files/pivot-bdr/bin/`](files/pivot-bdr/bin/) — the same
      files also ship inside mkosi images via the shared toolkit (see "live
      transfer from the mkosi desktop" below).

      | bin | what |
      |---|---|
      | `bdr-preflight.sh` | source is btrfs? single-device? repart >= 261? HARD-FAILS an active source swapfile (replace dies ETXTBSY) and source/target overlap; inventories remaining old-medium holders |
      | `bdr-format.sh <disk\|image>` | draft + write canonical offline format |
      | `bdr-migrate.sh [disk]` | draft + confirmed online migration + set default subvol + best-effort release pass, reporting moved/releasable/boot-ready |
      | `bdr-grub.sh [disk]` | `grub-install` BIOS/GPT into the bios_grub partition |
      | `clone-reset.sh` | `identity.sh --first-boot` (de-identify a clone) |

      ### env (`env.export`)

      `BDR_DISK` target; `BDR_SOURCE_MOUNT` running btrfs root (default /);
      `BDR_DATE` subvol stamp (default today); `BDR_ARCH`; `BDR_DEFAULT_SUBVOL`;
      `BDR_FLAVOR` (default superbfowle); `BDR_SWAP_SIZE` (default 16G);
      `REPART_DIR` (default /opt/repart-main).

      Subvol inspection is `repart btrfs-subvols MOUNT`; switching the boot
      default is `repart btrfs-default MOUNT DATE|PATH|latest`. Data is
      stdout and mutation narration is stderr.

      ### mechanism constraints (repart.c)

      btrfs-only, single-device-only, ONLINE-only; `BlockDeviceReplace=` is
      incompatible with `Format=`/`CopyBlocks=`/`CopyFiles=` (the fs move IS
      the population); `DefaultSubvolume=` needs `--offline` — the opposite of
      BDR — so bdr-migrate sets the default subvolume through
      `repart btrfs-default`.

      ## live transfer from the mkosi desktop

      The mkosi desktop image ships the same bdr-* wrappers at
      `/usr/local/bin` (via mkosi.toolkit, alongside the repart CLI). Boot the
      desktop from removable media, then move the RUNNING install onto the
      machine's internal disk:

          bdr-preflight.sh                        # running root: btrfs, single-device, repart >= 261
          BDR_CONFIRM=/dev/nvme0n1 bdr-migrate.sh /dev/nvme0n1
          # BIOS/GPT target: bdr-grub.sh /dev/nvme0n1
          # UEFI target: populate the fresh ESP (UKIs arrived in the moved
          # /boot; bootctl/kernel-install from the new root)
          reboot                                  # then remove the removable medium

      "Dropping the file handles" turns out to be mostly automatic: after
      the replace commits, the root mount and every ordinary open file
      handle live on the internal disk — they never pinned the old medium
      (kernel-level inventory:
      [`.design/pivot-bdr/handles0.gpt61s.md`](.design/pivot-bdr/handles0.gpt61s.md)).
      What does pin it: an active swapfile on the source (this HARD-FAILS
      preflight — the replace itself would die ETXTBSY), source-partition
      swap, source-backed mounts like the ESP, loop/dm stacks, and raw fds
      on the source device nodes. `bdr-migrate.sh` handles these: preflight
      inventories them up front, and a best-effort post-write release pass
      activates the fresh target swap, drains source swap, unmounts
      source-backed filesystems, and then reports **moved / releasable /
      boot-ready** separately — holders that survive are reported, never
      force-stopped. Reboot afterwards switches the boot medium; it is not
      needed to release handles. A flat root (no dated subvols) skips
      set-default harmlessly. The systemd >= 261 gate depends on the
      image's suite; preflight answers it definitively.

  tasks:
    - import_tasks: tasks/compfuzor.includes
