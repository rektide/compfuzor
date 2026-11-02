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
      # rust-small: user-toggled light debug info for Cargo dev builds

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

      On and off (explicit user lanes, no sudo):

          bin/on.sh    # install the current seed as the active fragment, assemble
          bin/off.sh   # remove the fragment, assemble

      `on.sh` always installs the rendered seed (`{{ETC}}/dev-profile.toml.seed`)
      as `{{ETC}}/rust-small.d/dev-profile.toml`, so it also adopts seed
      changes. `off.sh` removes the fragment. Both are convergent: safe from
      any fragment state, and neither leaves an active/disabled twin pair.
      Assembly runs through the CONFIG transaction runner: the candidate is
      built and TOML-validated before any output move; a failure leaves the
      previous file in place and exits nonzero.

      State and drift:

          bin/config-inputs.sh status   # per-fragment enabled/disabled inventory
          bin/config-status.sh          # assembly/output health (0 clean, 1 drift, 2 error)
          bin/status.sh                 # aggregate deployment status

      `config-inputs.sh status` also prints alias-hazard rows for the input
      directory: expected for this canonical-only deployment (consumer and
      canonical paths are identical), not a toggle failure.

      Render behavior: the seed is re-rendered each time, but the live
      fragment in `rust-small.d/` is operator-owned -- renders never rename,
      replace, or remove it, so your on/off choice survives re-renders. Each
      render does run canonical assembly, which re-syncs the Cargo config to
      the current fragment set (a hand-edited block drifts back; a first
      render with no fragment yet creates an empty blockless config file if
      none exists). The first `bin/on.sh` is what turns this on.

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
      table (or any TOML error) outside the managed block, `on.sh` fails
      loudly and leaves the file untouched rather than breaking every cargo
      invocation with a duplicate table. Merge such content into the seed and
      re-render, or hand-edit the fragment and run `bin/config-assemble.sh`.

      Turning off leaves `{{RUST_SMALL_CARGO_DIR}}/config.toml` present but
      blockless (possibly empty) -- harmless to cargo; remove it by hand if
      unwanted.

      The CONFIG subsystem also generates `bin/uninstall.sh` (through
      `bin/uninstall-config.sh`), which removes the installed managed blocks
      transactionally without reading or changing fragments. This differs from
      `off.sh`: uninstall keeps the active fragment, so a later assembly or
      playbook re-render can restore the profile. No hand-written uninstall bin
      is necessary; the Cargo config file and all outside text are preserved.

      Assumptions: default CARGO_HOME layout (`~/.cargo`); cargo reads
      `$CARGO_HOME/config.toml` when CARGO_HOME is set, so a relocated home
      needs RUST_SMALL_CARGO_DIR at render time and matching CARGO_HOME in
      your environment. `debug = "line-tables-only"` needs cargo >= 1.71.
      The config runtime needs `node` and `jq`; the block-in-file processor
      needs `block-in-file` on PATH or CONFIG_BLOCK_IN_FILE (see
      block-in-file.src.pb); validation needs python3 >= 3.11 (tomllib).

      References: [Cargo profiles](https://doc.rust-lang.org/cargo/reference/profiles.html),
      [config consumer toolkit](/doc/config/consumer-toolkit.md),
      [compfuzor config subsystem](/doc/config/README.md),
      [block-in-file](https://github.com/jauntywunderkind/block-in-file).

    ETC_FILES:
      # Render-owned seed: the desired fragment content, refreshed every
      # render. The live input under rust-small.d/ is operator-owned (installed
      # by bin/on.sh), so runtime toggles survive re-renders and no render can
      # create an active/disabled twin pair in the input directory.
      - name: dev-profile.toml.seed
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
      # Convergent toggle lanes over the CONFIG transaction runner. The
      # fragment names below belong to this deployment's declared input glob;
      # removing both spellings keeps any starting state twin-free.
      # deployment_rooted: never inherit another deployment's DIR.
      - name: on.sh
        deployment_rooted: true
        basedir: false
        content: |
          fragment_dir="$DIR/etc/rust-small.d"
          rm -f "$fragment_dir/dev-profile.toml" "$fragment_dir/dev-profile.toml.disabled"
          install -m 0660 "$DIR/etc/dev-profile.toml.seed" "$fragment_dir/dev-profile.toml"
          exec "$DIR/bin/config-assemble.sh" rust-small
      - name: off.sh
        deployment_rooted: true
        basedir: false
        content: |
          fragment_dir="$DIR/etc/rust-small.d"
          rm -f "$fragment_dir/dev-profile.toml" "$fragment_dir/dev-profile.toml.disabled"
          exec "$DIR/bin/config-assemble.sh" rust-small

  tasks:
    - import_tasks: tasks/compfuzor.includes
