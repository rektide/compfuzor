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
# What gets built (npm run build -w @zena-lang/cli, upstream's own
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
          npm run build -w @zena-lang/cli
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
    README: |
      # zena

      Upstream [elematic/zena](https://github.com/elematic/zena): a
      statically typed programming language for WebAssembly GC with a
      self-hosted toolchain (`zena` bundles the compiler, test/bench
      runners, doc generator, LSP, fmt, and lint). Deployed checkout:
      {{REPO_DIR}}. Experimental and fast-moving upstream — expect
      breaking changes between builds.

      ## Bins

      - `bin/build.sh` — `npm ci`, then `npm run build -w @zena-lang/cli`
        (wireit: cargo host binaries + bootstrap → stage A → CLI module),
        links `target/release/{zena,zena-run}` into `bin/`, and smoke-checks
        `zena --version`. Runs during playbook runs; `-e BUILD_BYPASS=True`
        (or `BINS_RUN_BYPASS=True`) disarms. First build compiles wasmtime
        and is slow; wireit caches reruns.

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

      ## Toolchain

      Node (house pin 26; upstream wants >=25) and Rust (house nightly)
      via mise with the contrib build/install bins suppressed
      (`NODEJS_BINS`/`RUST_BINS: False`): upstream builds through
      `npm ci` + wireit (which itself runs cargo), so the stock
      pnpm-shaped nodejs lane and the single-binary rust lane do not fit;
      bin/build.sh owns install + build. Iterate without side effects:

      (before the first build exists, add `-e GLOBAL_BINS_BYPASS=True` so
      the postRun links do not fail on the still-missing binaries):

          ansible-playbook -i 'localhost,' -c local zena.src.pb \
            -e PKGS_BYPASS=True -e APT_BYPASS=True -e MODULES_BYPASS=True \
            -e SYSTEMD_THUNK_BYPASS=True -e BINS_RUN_BYPASS=True \
            -e GLOBAL_BINS_BYPASS=True
  tasks:
    - import_tasks: tasks/compfuzor.includes
