---
- hosts: all
  vars:
    REPO: https://github.com/Ephemeral-AI-Lab/layerfs

    # LayerFS: ephemeral FUSE Workspaces over one shared SQLite Store, for
    # agents (v1.0.0, MIT). Two Linux artifacts, both built from core/ -- the
    # repo has NO root Cargo.toml; the workspace manifest is core/Cargo.toml
    # and the JS SDK's napi binding (sdk/js/native) is a workspace member.
    # Upstream's recipe (dsh/README.md step 1, sdk/js build-native.mjs) always
    # runs from the repo root with --manifest-path so cargo also picks up the
    # root .cargo/config.toml: on aarch64 layerfs-bridge refuses to compile
    # without its target cfgs, and LIBSQLITE3_FLAGS reaches libsqlite3-sys.
    # build-rust.sh's cwd is the checkout root (basedir: repo), so this is
    # exactly that shape. --target-dir target redirects artifacts from
    # core/target to <repo>/target, where install-rust.sh looks for them.
    RUST: True
    RUST_LOCKED: True        # lockfile is core/Cargo.lock; root autodetect misses it
    RUST_BIN: layerfs-daemon
    RUST_CARGO_ARGS: >-
      --manifest-path core/Cargo.toml --target-dir target
      -p layerfs-node --lib -p layerfs-daemon --bins
    RUST_VERSION: 1.85.1     # upstream pin (MSRV 1.85); any >=1.85 toolchain works
    RUST_COMMENT:
      - workspace manifest is core/Cargo.toml (no root Cargo.toml); building
        from the repo root keeps the root .cargo/config.toml in effect
        (required on aarch64; LIBSQLITE3_FLAGS for bundled sqlite)
    RUST_COMMENT_INSTALL:
      - RUST_CARGO_ARGS redirected the build to <repo>/target; layerfs-daemon
        is there, and install-layerfs-native.sh stages the napi addon

    # rusqlite is bundled on Linux (libsqlite3-sys compiles sqlite3.c via cc);
    # zstd-sys also builds C. pkg-config is fuser's build-dep (unused with the
    # pure-rust mount, cheap insurance). No libfuse / libsqlite3 headers:
    # fuser 0.18.0 is vendored under core/vendor with default-features off.
    PKGS:
      - build-essential
      - pkg-config

    BINS:
      # Stage the built napi addon where @layerfs/sdk loads it by default
      # (sdk/js/native/layerfs.node, per sdk/js/src/native.js), plus a stable
      # copy under the deployment DIR. Same move upstream's build-native.mjs
      # makes (liblayerfs_node.so -> layerfs.node); runs after build-rust.sh
      # and again idempotently in the install lane.
      - name: install-layerfs-native.sh
        basedir: repo
        run: "{{ BINS_RUN_BYPASS is not deftruthy }}"
        bypass: ["BUILD", "RUST"]
        generated: |
          set -e
          src="target/release/liblayerfs_node.so"
          if [ ! -f "$src" ]; then
              echo "missing $src; run bin/build-rust.sh first" >&2
              exit 1
          fi
          install -D -m 0755 "$src" sdk/js/native/layerfs.node
          install -D -m 0755 "$src" "{{DIR}}/layerfs.node"
          # Smoke: a plain node require() dlopens the addon and runs its
          # napi registration; absent node, say so and move on. (node >= 20
          # needs the explicit ./ prefix for relative requires.)
          if command -v node >/dev/null 2>&1; then
              node -e 'require(process.argv[1])' ./sdk/js/native/layerfs.node
              echo "addon loads: sdk/js/native/layerfs.node"
          else
              echo "node not on PATH; skipped addon load check" >&2
          fi
      # Operator action: build the Sandbox/Store runtime image (Node on
      # Debian bookworm + corepack pnpm/yarn + git/python3/gcc/make, per
      # dsh/tools/history/runtime/Dockerfile) and print the exact sha256
      # digest LAYERFS_IMAGE wants. Not part of build/install lanes.
      - name: image.sh
        basedir: repo
        generated: |
          set -e
          tag="${LAYERFS_IMAGE_TAG:-layerfs-runtime:node24}"
          docker build -t "$tag" dsh/tools/history/runtime
          echo "# set LAYERFS_IMAGE (exact digest; LayerFS never pulls):"
          docker image inspect --format "{{'{{.Id}}'}}" "$tag"

    # Turnkey defaults for SDK consumers; env files never stomp values already
    # set in the calling environment. LAYERFS_IMAGE / LAYERFS_VOLUME /
    # LAYERFS_STORE_PATH are per-project operator choices -- see README.
    ENV:
      LAYERFS_HOME: "{{DIR}}/home"
      LAYERFS_DAEMON: "{{DIR}}/repo/target/release/layerfs-daemon"
      LAYERFS_NATIVE: "{{DIR}}/repo/sdk/js/native/layerfs.node"

    README: |
      # layerfs

      LayerFS — ephemeral agent workspaces over durable shared history
      ({{REPO}}, v1.0.0, MIT). Each agent mounts a complete writable FUSE
      Workspace over committed history in one SQLite Store, runs commands in
      a Docker "Sandbox" container, commits what changed, and goes away.

      This deployment builds the two Linux artifacts from source:

      | artifact | what it is | where |
      |---|---|---|
      | `layerfs-daemon` | sandbox daemon binary; the SDK streams it into each Sandbox container it creates | `repo/target/release/`, linked to `/usr/local/bin/` by `install.sh` |
      | `layerfs.node` | Node (napi) addon `@layerfs/sdk` loads in-process for Store calls | `repo/sdk/js/native/layerfs.node` (the SDK's default search path) and `{{DIR}}/layerfs.node` |

      There is **no host service**: nothing listens and no unit exists until an
      SDK process makes a call. See "Operational model" below before running.

      ## Run / iterate

          # render + build (jj workspace from ~/archive, cargo build, stage addon)
          ansible-playbook -i 'localhost,' -c local {{NAME}}.src.pb

          # iterate without side effects (no apt, no clone, no build, no runs)
          ansible-playbook -i 'localhost,' -c local {{NAME}}.src.pb \
            -e PKGS_BYPASS=True -e APT_BYPASS=True -e REPO_BYPASS=True \
            -e BINS_RUN_BYPASS=True

          # link the daemon into /usr/local/bin (plus the install lane)
          sudo bash {{DIR}}/bin/install.sh

      Build requirements: Rust >= 1.85 (pinned 1.85.1 via `.tool-versions`;
      mise resolves it), a C compiler and pkg-config (bundled SQLite and
      zstd-sys build C). **No libfuse, no libsqlite3 headers needed**: fuser
      0.18.0 is vendored (`core/vendor/`) with its pure-Rust mount, and
      rusqlite bundles SQLite. On aarch64 the build *must* run from the repo
      root (build-rust.sh does) so `.cargo/config.toml` supplies the AES/PMULL
      target cfgs — `layerfs-bridge` refuses to compile without them.

      Quick verification after a build:

          ls -l {{DIR}}/repo/target/release/layerfs-daemon
          node -e 'require("{{DIR}}/repo/sdk/js/native/layerfs.node")' && echo addon ok

      ## Operational model

      - **Your Node process is the Store client.** `@layerfs/sdk` (plain JS,
        no dependencies, node >= 20) opens the project's SQLite Store file
        in-process — Linux only, on a local filesystem (ext4/xfs/btrfs). fs /
        branch / project calls never touch a container.
      - **Sandboxes are Docker containers the SDK creates.** Each runs one
        `layerfs-daemon`, serving Workspace mounts (`/workspaces/N`) and
        exec/commit calls over an authenticated channel. Containers are
        created unprivileged with `CAP_SYS_ADMIN` + `/dev/fuse` +
        `no-new-privileges` — no manual container configuration; the host
        just needs Docker and `/dev/fuse`.
      - **Lifecycle.** A Sandbox is reused for up to 16 Workspaces; a daemon
        ends itself after 2 minutes with no Workspace and no call, and the
        next mount reclaims stopped sandboxes. Containers are named
        `<prefix><project>-<n>` (`layerfs-` prefix by default).
      - **Durability is deliberately disposable.** The Store runs WAL with
        `synchronous=OFF`: no crash or power-loss durability. Use LayerFS for
        agent work and its history, not as the only copy of data you cannot
        rebuild. Store schema versions are not migrated — select a fresh
        project/Store when upgrading across format changes.

      ## Using it

      Source the deployment env for the preset artifact paths (never
      overriding values you already set):

          . {{DIR}}/env.export

      | env | meaning | default here |
      |---|---|---|
      | `LAYERFS_HOME` | private 0700 state dir the SDK owns (created as needed) | `{{DIR}}/home` |
      | `LAYERFS_DAEMON` | host path to the daemon binary (read and streamed into sandboxes) | `{{DIR}}/repo/target/release/layerfs-daemon` |
      | `LAYERFS_NATIVE` | addon path; unset means `sdk/js/native/layerfs.node` | `{{DIR}}/repo/sdk/js/native/layerfs.node` |
      | `LAYERFS_IMAGE` | **required for mounts**: exact `sha256:...` digest of the local runtime image; never pulled | set after `bin/image.sh` |
      | `LAYERFS_VOLUME` | **required for mounts**: named Docker volume holding the project's Store, shared by its sandboxes | `docker volume create` one per project |
      | `LAYERFS_STORE_PATH` | the Store file this client opens (usually `<volume>/_data/global/store.sqlite` on the host) | per project |
      | `LAYERFS_DOCKER` | engine socket | `/var/run/docker.sock` |
      | `LAYERFS_CONTAINER_PREFIX` | container name prefix (set one per LayerFS home on a shared engine) | `layerfs-` |
      | `LAYERFS_TRACE` (+`_STEP`, `_START`) | per-call JSONL trace; join daemon observations via `tools/decode_observations.py` | unset |

      A minimal Live session from the checkout:

          . {{DIR}}/env.export
          export LAYERFS_IMAGE=sha256:...      # bin/image.sh
          export LAYERFS_VOLUME=myproject      # docker volume create myproject
          export LAYERFS_STORE_PATH=/var/lib/docker/volumes/myproject/_data/global/store.sqlite
          cd {{DIR}}/repo
          node --input-type=module -e '
          import { LayerFS } from "./sdk/js/src/index.js";
          const fs = new LayerFS("demo");
          await fs.project.init("./dsh/demo-workspace");
          await fs.branch.fork("try-1");
          const ws = await fs.workspace.mount("try-1");
          await fs.workspace.exec(ws, "ls /workspaces/1", "look");
          await fs.workspace.commit(ws, "first commit");
          await fs.workspace.unmount(ws);'

      Notes for host-direct usage (the DSH host does this for you): the
      calling user needs write access to Docker's volumes directory (root, or
      a `volumes` data-root the user can write) for Init to install the Store
      into the volume; run as root or arrange that path. On macOS the DSH
      host instead funnels every Store call through one Linux "Store
      container" — that is a dsh-layerfs feature, not part of the SDK.

      ### LayerFS x DSH

      The supported harness integration is `dsh-layerfs` (plugin for DeepSeek
      Harness): Work/History tabs, per-agent Branches, live sandboxes.
      Follow `dsh/README.md` "Install step by step" in the checkout — this
      deployment covers its step 1 (daemon + addon + runtime image via
      `bin/image.sh`); the remaining steps are dsh-side (pnpm build with
      `DSH_SOURCE`, profile + `cordis.patch.yml` with the image digest and
      daemon path, `dsh web`, `pnpm test`).

      ## Maintenance

      - Re-run the playbook to refresh the checkout and rebuild; artifacts and
        the staged addon update in place. A rebuild under a live project is
        fine — running sandboxes keep their daemon; new mounts use the new one.
      - Runtime images are pinned by digest and never pulled; rebuild with
        `bin/image.sh` and update `LAYERFS_IMAGE` to roll toolchains forward.
      - Daemon observations: `docker logs $(cat $LAYERFS_HOME/<project>/sandboxes/<n>/container)`;
        decode with `tools/decode_observations.py --trace <trace.jsonl>`.

      ## Troubleshooting

      | refusal | meaning / fix |
      |---|---|
      | `InvalidInput` (missing `deploy.*`) | unset required env — usually `LAYERFS_IMAGE` or `LAYERFS_VOLUME` |
      | `Unsupported` | Store call from non-Linux, or Store not on a local fs |
      | `Exists` | project name already initialized under `LAYERFS_HOME`; pick another |
      | `Conflict` | concurrent writers changed the same path; add a `.lww` rule or re-fork |
      | `NoSuchSandbox` (`detail.containerGone`/`containerStopped`) | Docker restarted or removed a sandbox; the next mount reclaims it |
      | `Unknown` (create intent) | interrupted sandbox create: remove any leftover (`docker ps -a --filter volume=<volume>`) then delete `$LAYERFS_HOME/<project>/create.intent` |
      | `Busy` | another process holds a discovery lock (up to 60 s); retry |
      | host-access on Init | calling user cannot write Docker's volumes directory; see notes above |

      Locations: checkout `{{DIR}}/repo`, build bins `{{DIR}}/bin`, staged
      addon `{{DIR}}/layerfs.node`, env `{{DIR}}/env[.export]`, SDK state
      `{{DIR}}/home` (`LAYERFS_HOME`), daemon `/usr/local/bin/layerfs-daemon`
      (after `install.sh`).
  tasks:
    - import_tasks: tasks/compfuzor.includes
