---
# zena — the Zena programming language (github.com/elematic/zena): a
# statically typed, TypeScript-syntax language compiling to WebAssembly GC
# with a self-hosted toolchain. Under active development upstream ("not
# ready for production use; breaking changes occur frequently"), so this
# deployment tracks origin HEAD and rebuilds on demand rather than pinning
# releases.
#
# Build model (opencode/reams web-toolchain lane): upstream drives
# everything through npm + wireit ("Always drive builds and tests through
# npm run" — DEVELOPMENT.md), with cargo invoked BY wireit for the Rust
# hosts. Both toolchains are provisioned via mise with the contrib
# build/install bins suppressed (`NODEJS_BINS`/`RUST_BINS: False`): the
# stock build-nodejs.sh would `pnpm import` package-lock.json and fork
# node_modules beside npm's tree (upstream CI is `npm ci`; zx.src.pb
# precedent), and build/install-rust.sh's single RUST_BIN link cannot
# express the two host binaries this repo produces. bin/build.sh owns the
# build instead.
#
# What gets built (npm run build --workspace ./packages/cli — path
# selector because workspace names drift upstream; upstream's own
# "change to the CLI module needs a rebuild" invocation):
#   cargo build --release -p zena      → target/release/zena
#   cargo build --release -p zena-run  → target/release/zena-run (via
#                                        cli's wireit deps)
#   bootstrap → stage A compiler → packages/cli/out/zena.wasm (CLI module)
# The repository (non-bundled) `zena` binary reads the CLI module and
# stdlib from the checkout it was built in (source_root, packages/cli
# CONTEXT.md) when run outside a Zena workspace, so the global links stay
# functional from any directory. Root `npm run build` is deliberately NOT
# driven: it also builds the website, playground, VS Code extension, and
# CodeMirror packages — irrelevant to a local toolchain. The experimental
# `zfx` graphics runtime is likewise not built; `npm run build -w
# ./packages/zenafx` in the checkout covers it if ever wanted.
#
# Second mode — the bootstrapped self-hosting chain (docs/design/
# bootstrapping.md): bootstrap (checked in) → stage A `out/cli.wasm`
# (build:cli, what everything compiles with) → stage B
# `out/cli-self.wasm` (build:self-hosted, the compiler compiled BY stage
# A — the re-baseline candidate; nothing in-repo uses it) → stage C
# (`out/cli-self2.wasm`, fixpoint subject; B ≡ C is the invariant).
# `bin/build-self-hosted.sh` builds stage B on demand (never auto-runs;
# `--fixpoint` additionally runs the upstream gate, which also builds C
# and the execution suite), and the global `zena-self` command runs the
# deployed `zena` with `ZENA_COMPILER_WASM` pointed at stage B, so any
# build/run/test compiles through the self-hosted compiler.
- hosts: all
  vars:
    TYPE: zena
    INSTANCE: git
    REPO: https://github.com/elematic/zena
    NODEJS: True
    NODEJS_BINS: False
    # engines: node >=25; the house loose-major pin (26) satisfies it.
    RUST: True
    RUST_BINS: False
    BINS:
      - name: build.sh
        # Runs during playbook runs like other lanes' subsystem build bins;
        # BUILD_BYPASS/NODEJS_BYPASS/RUST_BYPASS/BINS_RUN_BYPASS disarm it.
        run: "{{ BUILD_RUN_BYPASS is not deftruthy and BINS_RUN_BYPASS is not deftruthy }}"
        basedir: repo
        bypass: [BUILD, NODEJS, RUST]
        content: |
          # npm ci per upstream (package-lock.json tracked; no pnpm-lock).
          # Root "prepare" sets git core.hooksPath=scripts/git-hooks in this
          # compfuzor clone — harmless, kept upstream for CI parity
          # (zx/lefthook precedent).
          npm ci
          # Host binary + zena-run + self-hosted CLI module (see header).
          # wireit caches into .wireit, so reruns rebuild only what changed.
          # --workspace by path: workspace names drift upstream
          # (packages/compiler-js claimed @zena-lang/compiler at HEAD).
          npm run build --workspace ./packages/cli
          # Expose the two host binaries as deployment bins; the global
          # links below pick them up postRun. $(pwd) (not $DIR) so a custom
          # jj-workspace GIT_DIR shape links just as correctly as the
          # plain-checkout one.
          ln -sfn "$(pwd)/target/release/zena" "${DIR}/bin/zena"
          ln -sfn "$(pwd)/target/release/zena-run" "${DIR}/bin/zena-run"
          # Smoke check: runs the fresh CLI module through the fresh host.
          "${DIR}/bin/zena" --version
      # Real files placed by build.sh, not generated scripts (deno model);
      # linked into GLOBAL_BINS_DIR only after the build lane has run.
      - name: zena
        global: True
        src: False
        delay: postRun
      - name: zena-run
        global: True
        src: False
        delay: postRun
      # --- self-hosted (stage B) lane: manual, never auto-runs ---
      - name: build-self-hosted.sh
        # Stage B: the compiler compiled by stage A (out/cli-self.wasm).
        # Re-baseline candidate per bootstrapping.md — nothing in the
        # upstream build uses it, so this lane is deliberate, not part of
        # build.sh's every-run surface. compose: False keeps the
        # build.sh orchestrator from adopting this bin into its run_all
        # (status-apt.sh precedent); no `run:` keeps it manual.
        basedir: repo
        compose: False
        content: |
          # -w by path, not @zena-lang/compiler: packages/compiler-js also
          # claims that name at HEAD (the Zena compiler is
          # @zena-lang/compiler-zena), and npm resolves the name to the
          # wrong workspace.
          npm run build:self-hosted --workspace ./packages/compiler
          if [ "${1:-}" = "--fixpoint" ]; then
            # Upstream's own gate: builds stage C and asserts B == C
            # byte-for-byte. Also runs the execution suite
            # (test:execution:o2 dep) and needs several GiB — deliberate
            # opt-in, mirroring how CI separates the lanes.
            npm run test:fixpoint --workspace ./packages/compiler
          fi
      - name: zena-self
        # Run the deployed zena with the stage-B self-hosted compiler:
        # ZENA_COMPILER_WASM names the compiler module (cli/zena/
        # compile.zena resolves it as a user path — absolute here, so it
        # works from any cwd) and, with it set, nothing compiles
        # in-process (and the compile cache is bypassed). basedir False:
        # user-relative paths must resolve against the invoking cwd
        # (ZENA_CWD), not the deployment.
        global: True
        basedir: False
        content: |
          _cf_stage_b="${DIR}/repo/packages/compiler/out/cli-self.wasm"
          _cf_zena="${DIR}/bin/zena"
          if [ ! -f "${_cf_stage_b}" ]; then
            echo "zena-self: stage B compiler missing: ${_cf_stage_b}" >&2
            echo "zena-self: build it first: ${DIR}/bin/build-self-hosted.sh" >&2
            exit 1
          fi
          if [ ! -x "${_cf_zena}" ]; then
            echo "zena-self: deployed zena missing: ${_cf_zena}" >&2
            echo "zena-self: run the playbook build lane first (bin/build.sh)" >&2
            exit 1
          fi
          export ZENA_COMPILER_WASM="${_cf_stage_b}"
          exec "${_cf_zena}" "$@"
    README: |
      # zena

      Upstream [elematic/zena](https://github.com/elematic/zena): a
      statically typed programming language for WebAssembly GC with a
      self-hosted toolchain (`zena` bundles the compiler, test/bench
      runners, doc generator, LSP, fmt, and lint). Deployed checkout:
      {{REPO_DIR}}. Experimental and fast-moving upstream — expect
      breaking changes between builds.

      ## Bins

      - `bin/build.sh` — `npm ci`, then `npm run build --workspace
        ./packages/cli` (wireit: cargo host binaries + bootstrap → stage
        A → CLI module), links `target/release/{zena,zena-run}` into
        `bin/`, and smoke-checks `zena --version`. Runs during playbook
        runs; `-e BUILD_BYPASS=True` (or `BINS_RUN_BYPASS=True`)
        disarms. First build compiles wasmtime and is slow; wireit
        caches reruns.

      Global commands after a build: `zena`, `zena-run`. Outside a Zena
      workspace the `zena` host loads its CLI module and stdlib from this
      checkout; inside one it walks up from the cwd like npm/cargo and
      prefers the workspace's own.

      Not built: the website/playground/VS Code extension (root
      `npm run build`), and the experimental `zfx` graphics runtime —
      `npm run build -w ./packages/zenafx` in the checkout covers it.
      `wasmtime` itself is not a dependency (the hosts embed it); the
      wasmtime.src.pb deployment exists for running produced modules
      standalone.

      ## Self-hosted (stage B)

      Upstream bootstraps in stages (docs/design/bootstrapping.md): the
      checked-in bootstrap builds stage A (`packages/compiler/out/
      cli.wasm`) — what everything normally compiles with — stage A
      builds stage B (`out/cli-self.wasm`, the compiler compiled by the
      self-hosted compiler; the re-baseline candidate, unused by the
      normal build), and the fixpoint invariant is stage B ≡ stage C
      (what B builds of itself).

      - `bin/build-self-hosted.sh` — builds stage B on demand (manual
        lane; wireit caches reruns). `--fixpoint` additionally runs
        upstream's `test:fixpoint` gate (builds stage C, byte-compares
        B ≡ C, and runs the execution suite; needs several GiB).
      - `zena-self` — global command running the deployed `zena` with
        `ZENA_COMPILER_WASM` aimed at stage B, so `zena-self build|
        run|test ...` compiles through the self-hosted compiler instead
        of the in-module one (in-process compilation off, compile cache
        bypassed). Fails with a pointer to `build-self-hosted.sh` until
        stage B exists.

      Upstream's own guidance (bootstrapping.md, "Which stage to use"):
      stage A already implements exactly what the current source says,
      so prefer plain `zena`; reach for `zena-self` when being built by
      the current implementation is itself the point. Self-compiling
      the compiler (`zena-self build` on `packages/compiler/src/cli/
      main.zena`) is memory-hungry upstream (ZENA_GC_RESERVE_MB=1536).

      ## Toolchain

      Node (house pin 26; upstream wants >=25) and Rust (house nightly)
      via mise with the contrib build/install bins suppressed
      (`NODEJS_BINS`/`RUST_BINS: False`): upstream builds through
      `npm ci` + wireit (which itself runs cargo), so the stock
      pnpm-shaped nodejs lane and the single-binary rust lane do not fit;
      bin/build.sh owns install + build. Iterate without side effects
      (before the first build exists, also add `-e
      GLOBAL_BINS_BYPASS=True` so the postRun links do not fail on the
      still-missing binaries):

          ansible-playbook -i 'localhost,' -c local zena.src.pb \
            -e PKGS_BYPASS=True -e APT_BYPASS=True -e MODULES_BYPASS=True \
            -e SYSTEMD_THUNK_BYPASS=True -e BINS_RUN_BYPASS=True \
            -e GLOBAL_BINS_BYPASS=True
  tasks:
    - import_tasks: tasks/compfuzor.includes
