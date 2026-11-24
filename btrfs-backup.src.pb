---
- hosts: all
  vars:
    REPO: https://github.com/d-e-s-o/btrfs-backup
    GIT_TAG: v0.2.6
    PKGS: [btrfs-progs]
    ARCH_PKGS: [btrfs-progs]
    RUST: true
    RUST_BIN: btrfs-backup
    RUST_CARGO_ARGS: --bin btrfs-backup
    RUST_COPY: true
    # Upstream does not commit Cargo.lock; let the Rust lane detect it.
    BINS_RUN_BYPASS: true

    README: |
      ---
      type: Guide
      title: btrfs-backup deployment
      description: Build and install the CLI, then back up Btrfs subvolumes manually.
      resource: /btrfs-backup.src.pb
      status: active
      created: {by: 'model:openai/gpt-6.2-sol', at: 2026-11-25}
      sources:
        - resource: "https://github.com/d-e-s-o/btrfs-backup/blob/{{ GIT_TAG }}/README.md"
          title: Upstream installation and usage guide for the selected release
        - resource: "opencode://ses_defd949f0ffeIQkDOYYxfngZ76"
          title: Add the standalone btrfs-backup source deployment and usage guide
      ---

      # btrfs-backup

      This playbook stages [btrfs-backup][upstream] at `{{ GIT_TAG }}` and
      declares `btrfs-progs` as a runtime dependency on Debian and Arch.
      It does not build by default, configure a service or timer, or run backups.

      ## Build and install

      From the Compfuzor checkout, with a working Rust toolchain:

      ```sh
      ansible-playbook -i 'localhost,' -c local btrfs-backup.src.pb
      /usr/local/src/btrfs-backup-git/bin/build.sh
      sudo /usr/local/src/btrfs-backup-git/bin/install-rust.sh
      /usr/local/bin/btrfs-backup --version
      ```

      The installer copies the binary, so it works even if the checkout moves.
      The upstream source tag is pinned, but the first Cargo build resolves
      dependencies because upstream does not ship a lockfile in Git.

      ## Run a backup manually

      Replace the example paths with your own. Use an existing Btrfs subvolume
      as input and an existing snapshot directory on the same Btrfs filesystem
      for `--source`. Back up to a separate Btrfs filesystem, ideally on a
      different device. Nested subvolumes must be backed up separately.

      ```sh
      # Confirm /mnt/backup is the intended mounted Btrfs device before running.
      findmnt --mountpoint /mnt/backup
      mountpoint -q /mnt/backup && sudo /usr/local/bin/btrfs-backup backup \
        /path/to/subvolume --source /path/to/snapshots --destination /mnt/backup
      ```

      The CLI creates read-only snapshots and can send changes incrementally
      when the two filesystems share a suitable parent snapshot. Verify backups
      by testing a restore on a scratch filesystem. See the [upstream guide][upstream]
      for restore, SSH transport, and snapshot retention. The `purge`
      subcommand can delete snapshots on the backup when given `--destination`.

      [upstream]: https://github.com/d-e-s-o/btrfs-backup/blob/{{ GIT_TAG }}/README.md

  tasks:
    - import_tasks: tasks/compfuzor.includes
