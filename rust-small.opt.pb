---
- hosts: all
  vars:
    TYPE: rust-small
    INSTANCE: main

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

      Rendering (scope-neutral playbook -- pick your scope at the command
      line):

          # local user install (no sudo): ~/.local/opt/rust-small-main,
          # ~/.config/rust-small-main, ~/.cargo/config.toml
          ansible-playbook -i 'localhost,' -c local rust-small.opt.pb -e USERMODE=True

          # system-wide: /opt/rust-small-main (sudo; only coherent with an
          # overridden RUST_SMALL_CARGO_DIR pointing at a shared CARGO_HOME)
          ansible-playbook -i 'localhost,' -c local rust-small.opt.pb

      The block always lands in the *rendering user's* `~/.cargo` unless
      `RUST_SMALL_CARGO_DIR` is overridden, so the user-mode invocation is
      the ordinary one.

      Install and uninstall (generated CONFIG lanes, no sudo):

          bin/install.sh     # write the rendered profile into the managed block
          bin/uninstall.sh   # strip the managed block; input and file remain

      Both are the CONFIG subsystem's composed leaves (`install-config.sh`,
      `uninstall-config.sh`) over the shared transaction runner: the
      candidate is built and TOML-validated before any output move; a
      failure leaves the previous file in place and exits nonzero. The
      input is one fixed file -- `{{ETC}}/dev-profile.toml`, rewritten by
      each render -- so there is no input directory to manage. Neither lane
      deletes the config file, the input, or anything outside the managed
      block. Running the playbook again re-applies the block after an
      uninstall -- that is intended: the playbook declares the desired
      state, install/uninstall apply or retract it now.

      State and drift:

          bin/config-status.sh          # assembly/output health (0 clean, 1 drift, 2 error)
          bin/status.sh                 # aggregate deployment status

      Render behavior: each render rewrites the input and runs canonical
      assembly -- a plain playbook run converges the Cargo config to the
      declared profile. Hand edits to the input are overwritten by the next
      render; put changes in this playbook instead. A hand-edited managed
      block drifts back on the next assembly.

      Uninstall is not a remembered-off state: the input stays, so a later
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
      duplicate table. Merge such content into this playbook's input and
      re-render.

      Uninstalling leaves `{{RUST_SMALL_CARGO_DIR}}/config.toml` present but
      blockless (possibly empty) -- harmless to cargo; remove it by hand if
      unwanted. Install/uninstall never delete `{{ETC}}/dev-profile.toml`.

      Assumptions: default CARGO_HOME layout (`~/.cargo`); cargo reads
      `$CARGO_HOME/config.toml` when CARGO_HOME is set, so a relocated home
      needs RUST_SMALL_CARGO_DIR at render time and matching CARGO_HOME in
      your environment. `debug = "line-tables-only"` needs cargo >= 1.71.
      The config runtime needs `node` and `jq`; the block-in-file processor
      needs `block-in-file` on PATH or CONFIG_BLOCK_IN_FILE (see
      block-in-file.src.pb); validation needs python3 >= 3.11 (tomllib).

      Migration note: the retired `bin/on.sh`/`bin/off.sh` are removed by
      tombstones on the next render; the superseded `{{ETC}}/dev-profile.toml.seed`
      and the `{{ETC}}/rust-small.d/` directory are no longer rendered --
      delete them by hand once. The managed block marker renames to
      `rust-small/profile`; the next assembly migrates it in place.

      References: [Cargo profiles](https://doc.rust-lang.org/cargo/reference/profiles.html),
      [config consumer toolkit](/doc/config/consumer-toolkit.md),
      [compfuzor config subsystem](/doc/config/README.md),
      [block-in-file](https://github.com/jauntywunderkind/block-in-file).

    ETC_FILES:
      # Playbook-owned input, rewritten by every render and assembled into
      # the Cargo config's managed block. One fixed file input: no drop-in
      # directory, no glob, nothing mutable at runtime.
      - name: dev-profile.toml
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
          # One explicit file input with a stable block id: the managed
          # marker is rust-small/profile regardless of file naming.
          - file: dev-profile.toml
            dir: "{{ETC}}"
            block:
              id: profile

    BINS:
      # One-shot migration tombstones: remove the superseded toggle lanes
      # rendered by earlier revisions. Drop these entries after migrating.
      - name: on.sh
        state: absent
      - name: off.sh
        state: absent

  tasks:
    - import_tasks: tasks/compfuzor.includes
