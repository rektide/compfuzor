---
- hosts: all
  vars:
    TYPE: rust-small
    INSTANCE: main
    USERMODE: true

    # User-level Cargo config directory (rustup's default CARGO_HOME layout).
    # Override at render time for a relocated CARGO_HOME.
    RUST_SMALL_CARGO_DIR: "{{HOMEDIR}}/.cargo"

    README: |
      # rust-small: light debug info for Cargo dev builds

      Manages one namespaced block in the user-level Cargo config,
      `{{RUST_SMALL_CARGO_DIR}}/config.toml`:

          [profile.dev]
          debug = "line-tables-only"

          [profile.dev.package."*"]
          debug = false

      Workspace code keeps line tables (backtraces still carry file:line);
      dependencies compile with no debug info. Against Cargo's dev default
      (full debug info everywhere) this builds faster and leaves much smaller
      target trees; the cost is debugger variable/parameter inspection --
      minimal for your crates, none for dependencies.

      Install and uninstall (generated CONFIG lanes, no sudo):

          bin/install.sh     # assemble the rendered drop-in into the managed block
          bin/uninstall.sh   # strip the managed block; fragment and file remain

      Both are the CONFIG subsystem's composed leaves (`install-config.sh`,
      `uninstall-config.sh`) over the shared transaction runner: the
      candidate is built and TOML-validated before any output move; a
      failure leaves the previous file in place and exits nonzero. Neither
      deletes the config file, the drop-in, or anything outside the managed
      block. Running the playbook again re-applies the block after an
      uninstall -- that is intended: the playbook declares the desired
      state, install/uninstall apply or retract it now.

      State and drift:

          bin/config-status.sh          # assembly/output health (0 clean, 1 drift, 2 error)
          bin/status.sh                 # aggregate deployment status

      Render behavior: the drop-in `{{ETC}}/rust-small.d/dev-profile.toml`
      is playbook-owned and rewritten by each render, and each render runs
      canonical assembly -- so a plain playbook run converges the Cargo
      config to the declared profile. Hand edits to the drop-in are
      overwritten by the next render; put changes in this playbook instead.
      A hand-edited managed block drifts back on the next assembly.

      Uninstall is not a remembered-off state: the drop-in stays, so a later
      `install.sh` (or the next playbook run) restores the block. To stop
      applying the profile entirely, remove this deployment or comment out
      the CONFIGS block.

      Precedence, verified on cargo 1.101.0-nightly: profile keys in a config
      file override the same keys from the workspace `Cargo.toml` -- including
      a manifest that sets `debug = true` -- while unrelated manifest keys
      (for example `opt-level`) still apply. `profile.dev.package."*"` governs
      all non-workspace-member packages; named package overrides beat `*`.
      Cargo hashes profile settings into crate metadata, so toggling
      recompiles affected crates on the next build (reclaimed later by
      cargo-sweep, not here).

      Guardrail: assembly validates the resulting file with Python's
      `tomllib`. If the Cargo config already holds its own `[profile.dev]`
      table (or any TOML error) outside the managed block, assembly --
      render, `install.sh`, or `uninstall.sh` -- fails loudly and leaves the
      file untouched rather than breaking every cargo invocation with a
      duplicate table. Merge such content into this playbook's drop-in and
      re-render.

      Uninstalling leaves `{{RUST_SMALL_CARGO_DIR}}/config.toml` present but
      blockless (possibly empty) -- harmless to cargo; remove it by hand if
      unwanted. Install/uninstall never delete the drop-in under
      `{{ETC}}/rust-small.d/`.

      Assumptions: default CARGO_HOME layout (`~/.cargo`); cargo reads
      `$CARGO_HOME/config.toml` when CARGO_HOME is set, so a relocated home
      needs RUST_SMALL_CARGO_DIR at render time and matching CARGO_HOME in
      your environment. `debug = "line-tables-only"` needs cargo >= 1.71.
      The config runtime needs `node` and `jq`; the block-in-file processor
      needs `block-in-file` on PATH or CONFIG_BLOCK_IN_FILE (see
      block-in-file.src.pb); validation needs python3 >= 3.11 (tomllib).

      Migration note: the retired `bin/on.sh`/`bin/off.sh` are removed by
      tombstones on the next render; the superseded
      `{{ETC}}/dev-profile.toml.seed` is no longer rendered -- delete it by
      hand once.

      References: [Cargo profiles](https://doc.rust-lang.org/cargo/reference/profiles.html),
      [config consumer toolkit](/doc/config/consumer-toolkit.md),
      [compfuzor config subsystem](/doc/config/README.md),
      [block-in-file](https://github.com/jauntywunderkind/block-in-file).

    ETC_FILES:
      # Playbook-owned drop-in, rewritten by every render and assembled into
      # the Cargo config's managed block. Nothing renames or disables it, so
      # no active/disabled twin can appear in the input directory.
      - name: rust-small.d/dev-profile.toml
        content: |
          [profile.dev]
          debug = "line-tables-only"

          [profile.dev.package."*"]
          debug = false

    CONFIGS:
      config.toml:
        name: rust-small
        dir: "{{RUST_SMALL_CARGO_DIR}}"
        processor: block-in-file
        # Fail assembly (output untouched) instead of writing a config.toml
        # cargo cannot parse -- e.g. a duplicate [profile.dev] table outside
        # the managed block.
        validate: >-
          python3 -c 'import sys, tomllib; tomllib.load(open(sys.argv[1], "rb"))' "$CONFIG_CANDIDATE"
        inputs:
          - glob: rust-small.d/*.toml
            dir: "{{ETC}}"
            name: profile

    BINS:
      # One-shot migration tombstones: remove the superseded toggle lanes
      # rendered by earlier revisions. Drop these entries after migrating.
      - name: on.sh
        state: absent
      - name: off.sh
        state: absent

  tasks:
    - import_tasks: tasks/compfuzor.includes
