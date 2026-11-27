---
# lance-tools.src.pb -- the `lance-tools` CLI from the lance-format/lance
# monorepo (rust/lance-tools): inspects Lance data files, table manifests and
# datasets, and repairs a dataset whose data files are missing or damaged.
# https://github.com/lance-format/lance/tree/main/rust/lance-tools
#
# Repo lane: the stock rust deployment of https://github.com/lance-format/lance
# -- exactly what a lance-format source playbook declares, nothing else. The
# archive lives at ~/archive/lance-format/lance and backs the deployment
# workspace at DIR/repo (DIR = /usr/local/src/lance-tools-git). No subsystem of
# its own, no service, no config.
#
# Bin selection: the monorepo is a large workspace, and its `lance` member
# alone declares three [[bin]] targets. RUST_PKG selects the one package to
# link (`cargo build --release -p lance-tools --locked`). That still compiles
# the `lance` table library, because lance-tools depends on it, and skips the
# members only other crates need: datagen, testing, the test macros, the
# examples, protos, geo and the namespace implementations. RUST_BIN is explicit
# only to state that the [[bin]] name matches TYPE.
#
# Features: none, which is how upstream builds the crate -- local datasets
# only. lance-tools forwards aws/azure/gcp/tos to the `lance` crate and the
# workspace turns lance's own defaults off, so a dataset on object storage
# needs its provider at render time (-e RUST_FEATURES=aws; see README).
#
# Build prerequisites: none beyond the rust contrib's build-essential and
# pkg-config. Main checks in the generated Rust protobuf sources, so no build
# script in the closure runs protoc, and the native crates (ring, zstd-sys,
# lz4-sys) compile with cc. No aws-lc-sys, so no cmake either.
#
# RUST_COPY: True installs a real 0755 file, not a symlink into target/. The
# reason here is the checkout itself: this deployment wants exactly one
# artifact from a monorepo whose workspace and fat-LTO release tree are large.
# With the binary copied out, the whole checkout can be removed after the
# install and the installed command keeps working (README: Remove the
# checkout). A symlink install would dangle.
#
# Toolchain and profile: the rust contrib's house pin (nightly, through mise)
# compiles this, as with every rust deployment; upstream's
# rust-toolchain.toml (1.98.1) is not what the lane selects. The release
# profile is upstream's own .cargo/config.toml -- fat LTO, one codegen unit,
# target-cpu=haswell -- so the final link is slow and the binary needs AVX2,
# FMA and F16C.
- hosts: all
  vars:
    REPO: https://github.com/lance-format/lance
    GIT_VERSION: main
    RUST: True
    RUST_PKG: lance-tools
    RUST_BIN: lance-tools
    RUST_LOCKED: True
    RUST_COPY: True

    README: |
      ---
      type: Guide
      title: lance-tools deployment
      description: Build and install the lance-tools CLI from the lance monorepo, inspect files, manifests and datasets with it, and remove the checkout afterwards.
      resource: /lance-tools.src.pb
      status: active
      created: {by: 'model:zai-coding-plan/glm-5.4', at: 2026-11-26}
      sources:
        - resource: "https://github.com/lance-format/lance/blob/main/rust/lance-tools/README.md"
          title: Upstream command reference and storage-provider build notes
        - resource: "https://github.com/lance-format/lance/blob/main/rust/lance-tools/src/cli.rs"
          title: Upstream subcommand and flag definitions
        - resource: "https://github.com/lance-format/lance/blob/main/CONTRIBUTING.md"
          title: Upstream statement that normal Rust builds do not require protoc
        - resource: "opencode://ses_de8f7bb4effeGJ4b7RHTB4FsNK"
          title: Add the lance-tools source playbook, install the copied binary and remove the checkout
      ---

      # lance-tools

      `lance-tools` is the Lance format's command-line inspector for Lance
      data files, table manifests and datasets. It also carries the repair
      commands for a dataset whose data files are missing or damaged. It lives
      in the [`lance-format/lance`][repo] monorepo at `rust/lance-tools`.

      The playbook checks out the monorepo, builds the `lance-tools` package
      against the tracked `Cargo.lock`, and installs one real file,
      `/usr/local/bin/lance-tools`. Nothing else is installed: no service,
      no config, no shell integration.

      ## Build and install

      From the Compfuzor checkout:

      ```sh
      ansible-playbook -i 'localhost,' -c local lance-tools.src.pb
      sudo {{DIR}}/bin/install.sh
      /usr/local/bin/lance-tools --version
      ```

      The render refreshes `~/archive/lance-format/lance`, keeps the
      deployment workspace at `repo/` and runs the release build there.
      `bin/install.sh` installs any missing build dependencies, then copies
      the binary to `/usr/local/bin/lance-tools`. The installer copies rather
      than links, so the command keeps working without the checkout.

      Add `-e BINS_RUN_BYPASS=True` to render without building.

      Two properties of the build:

      - **Local datasets by default.** As upstream builds the crate,
        `lance-tools` reads datasets on the local filesystem. For a dataset on
        object storage, render with its provider feature, for example
        `-e RUST_FEATURES=aws` (also `azure`, `gcp`, `tos`); the lane passes it
        to `cargo build --features`.
      - **Upstream's release profile.** Fat LTO, one codegen unit and
        `target-cpu=haswell`, from the monorepo's `.cargo/config.toml`. The
        final link is slow, and the binary needs a CPU with AVX2, FMA and
        F16C.

      ## Commands

      | Command | Does | Changes the dataset |
      | --- | --- | --- |
      | `file meta --source FILE` | Prints one data file's footer: format version, row count, section sizes, schema. | No |
      | `table manifest --source MANIFEST` | Prints one table manifest: summary, schema, fragments with their files, indices, transaction. | No |
      | `dataset verify-data-files -s DATASET` | Checks every data file a version references, by size. `--deep` also reads file metadata and row counts; `--fail` exits nonzero on any bad file. | No |
      | `dataset locate-data-file -s DATASET --data-file FILE` | Finds the earliest retained version that references a file. | No |
      | `dataset repair-manifest -s DATASET --remove-data-files FILES` | Commits a version without every fragment that references the selected files. `--dry-run` only lists them. | Yes: a new version |
      | `dataset restore -s DATASET --version N` | Commits version N again as the newest version. | Yes: a new version |

      The dataset commands take a dataset URI or local directory as `-s` /
      `--source`. This deployment has only exercised local directories.

      ```sh
      lance-tools file meta --source path/to/table/data/example.lance
      lance-tools table manifest --source path/to/table/_versions/1.manifest
      lance-tools dataset verify-data-files -s /path/to/table.lance --deep --fail
      lance-tools dataset repair-manifest -s /path/to/table.lance \
        --remove-data-files example.lance --dry-run
      ```

      Before running a command that writes:

      - `repair-manifest` removes whole fragments, so the rows are gone from
        the new version together with the other column files of those
        fragments. Preview with `--dry-run`. Every selection has to match, or
        nothing is committed. It never deletes stored objects.
      - `restore` needs the files of the restored version to still exist. It
        does not reconstruct missing objects.

      Neither command rewrites earlier versions, so those keep referencing the
      damaged files. The [upstream README][upstream] documents the flags and
        the output fields.

      ## Remove the checkout

      The workspace and its `target/` tree are large (1.8 GB after the first
      build, nearly all of it `target/`), and the installed binary does not
      depend on them. Reclaim the space once `lance-tools` is installed:

      ```sh
      jj -R ~/archive/lance-format/lance workspace list    # compfuzor-lance-tools-git-<suffix>
      jj -R ~/archive/lance-format/lance workspace forget compfuzor-lance-tools-git-<suffix>
      rm -rf {{DIR}}/repo
      /usr/local/bin/lance-tools --version                 # still runs
      ```

      `workspace forget` also removes the workspace's Git worktree from the
      archive, so nothing is left to prune. The deployment's own files stay
      (`bin/`, `env`, this README).

      The playbook re-creates the workspace on its next run. To re-render
      without one, add `-e REPO_BYPASS=True`. The archive at
      `~/archive/lance-format/lance` stays as well: it is the shared
      checkout, not part of this deployment.

      [repo]: https://github.com/lance-format/lance
      [upstream]: https://github.com/lance-format/lance/blob/main/rust/lance-tools/README.md
  tasks:
    - import_tasks: tasks/compfuzor.includes
