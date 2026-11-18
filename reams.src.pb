---
# reams — hyl.st/reams on Tangled: "Automerge backed Markdown editor for the
# Atmosphere". Web-only client: a mobile-first, offline-first PWA (React +
# CodeMirror 6 on Vite, Automerge CRDT vault in IndexedDB) — no Tauri/
# Electron/native packaging anywhere in the tree. One codebase, two build
# editions: atproto (OAuth login + sync against the atmosphere) and classic
# (local-only). This lane builds atproto only: that is where development
# happens and what production runs — the newest main commit is "docs(deploy):
# record sustainable sync production cutover", the recent month is atproto
# lifecycle/OAuth/sync work, and deploy/ packages fly-web + auth broker +
# HappyView (sync server) images for it. Classic stays buildable upstream
# (`bun run build:classic`) but is not deployed here.
#
# Upstream is bun-first (bun.lock tracked, `dev` runs bun scripts) while the
# build scripts chain `npm run`/`node`, so the lane provisions both tools via
# mise with the contrib build/install bins suppressed (opencode/kata
# web-toolchain model): the pnpm-shaped build-nodejs.sh would `pnpm import`
# package-lock.json and fork node_modules beside bun.lock's tree, and a
# global `bun link` of this private no-bin package is meaningless.
# bin/build-web.sh owns install + the edition build instead.
# `build:editions` is deliberately not driven: it chains check/ratchet
# scripts that may rewrite tracked baseline files in the checkout, and would
# also build classic; build:atproto is the clean deployment surface.
- hosts: all
  vars:
    REPO: https://tangled.org/hyl.st/reams
    GIT_VERSION: main
    BUN: True
    BUN_BINS: False
    NODEJS: True
    NODEJS_BINS: False
    # node 24 LTS, not the house 26: reams depends on
    # @atproto-labs/fetch-node 0.4.0, whose SSRF wrapper breaks on node 26's
    # undici (vit.src.pb precedent); upstream's @types/node ^25 sits above
    # the 24 floor. bun keeps the house loose-major pin against bun.lock.
    NODEJS_VERSION: 24
    BINS:
      - name: build-web.sh
        # Runs during playbook runs like other lanes' subsystem build bins;
        # BUILD_BYPASS/BUN_BYPASS/BINS_RUN_BYPASS disarm it.
        run: "{{ BUILD_RUN_BYPASS is not deftruthy and BINS_RUN_BYPASS is not deftruthy }}"
        basedir: repo
        bypass: [BUILD, BUN]
        content: |
          bun install
          # atproto edition: the actively developed, production one
          # (sustainable sync + confidential OAuth broker client).
          bun run build:atproto
      - name: preview.sh
        # Manual only -- never auto-runs. Serves the built atproto edition
        # with `vite preview --host` (upstream preview:atproto):
        #   preview.sh    (port 7002 unless REAMS_DEV_PORT is set)
        basedir: repo
        content: |
          exec bun run preview:atproto
    # Always-on local serve of the built atproto edition via upstream's
    # production-shaped server (scripts/serve-atproto.mjs): static dist with
    # no-cache revalidation, /healthz, graceful SIGTERM request drain. No
    # OAuth env is set, so the confidential broker stays off: this serves
    # the logged-out local-first vault. Upstream refuses the atproto
    # localhost OAuth exception by design -- createOAuthClientMetadata()
    # requires an absolute HTTPS client id (http://localhost rejected), and
    # a remote PDS cannot fetch loopback metadata anyway -- so account login
    # from a local serve is not a thing this codebase supports; use
    # https://reams.ink for account sync or the dev:atproto-local disposable
    # harness for full-local integration testing.
    SYSTEMD_SERVICE: True
    SYSTEMD_SCOPE: user
    SYSTEMD_INSTALL: user
    # kata model: the render is inert; bin/install-service-user.sh is the
    # deliberate link + enable --now path.
    SYSTEMD_LINK: False
    SYSTEMD_UNITS:
      Description: Reams local serve (atproto edition build)
      Documentation: https://tangled.org/hyl.st/reams
    SYSTEMD_SERVICES:
      # ssh-sleep-lock.etc.pb precedent: the mise shim resolves the
      # deployment's node pin (24) through WorkingDirectory's .tool-versions
      # link into the repo. NOTE: {{REPO_DIR}} is NOT usable here -- unit
      # ETC_FILES render in vars_systemd_unit, before vars_src promotes
      # SRC/REPO_DIR to DIR/repo, so it freezes to DIR (kata's unit shares
      # the latent trap). DIR/REPO_LINK_DIR is stable at render time.
      ExecStart: "%h/.local/share/mise/shims/node scripts/serve-atproto.mjs"
      WorkingDirectory: "{{DIR}}/{{REPO_LINK_DIR}}"
      # Fail the start loudly when the edition build is missing (the server
      # would otherwise exit on its own "build the atproto edition first").
      ExecStartPre: /bin/sh -c 'test -f "{{DIR}}/{{REPO_LINK_DIR}}/dist/atproto/index.html"'
      Environment:
        # Loopback-only personal serve, matching preview.sh's port so the
        # two are interchangeable (do not run both at once).
        - HOST=127.0.0.1
        - PORT=7002
      Restart: on-failure
      RestartSec: 2
    SYSTEMD_INSTALLS:
      WantedBy: default.target
    README: |
      # reams

      Upstream [hyl.st/reams](https://tangled.org/hyl.st/reams): Automerge
      backed Markdown editor for the Atmosphere -- an Obsidian-compatible
      editor PWA. Deployed checkout: {{REPO_DIR}}.

      ## Bins

      - `bin/build-web.sh` -- `bun install`, then `bun run build:atproto`
        (`tsc -b` + vite build + finalize). Output lands in `dist/atproto/`
        (per the upstream preview script's `--outDir`). Runs during playbook
        runs; `-e BUILD_BYPASS=True` (or `BINS_RUN_BYPASS=True`) disarms.
      - `bin/preview.sh` -- serve the built atproto edition locally (vite
        preview, port 7002 unless `REAMS_DEV_PORT` is set). Not composed
        into any lane.

      atproto only: it is the actively developed, production edition (the
      sustainable-sync production cutover is main's newest commit; deploy/
      packages fly-web + auth broker + HappyView images for it). classic
      (local-only) remains buildable upstream via `bun run build:classic`
      if ever wanted.

      The atproto edition is a client PWA: it talks to the user's PDS via
      OAuth from the browser. Standing up upstream's own server side (OAuth
      broker / HappyView nix images under `deploy/`) is out of scope here.

      ## Service

      `reams-git.service` (user scope) serves the built atproto edition at
      http://127.0.0.1:7002 through upstream's `scripts/serve-atproto.mjs`:
      static dist with no-cache revalidation (rebuilds are picked up on the
      next page load -- no restart needed), `/healthz`, graceful drain on
      stop. The render is inert; install and start deliberately:

          {{DIR}}/bin/install-service-user.sh
          systemctl --user status reams-git.service
          curl -fsS http://127.0.0.1:7002/healthz

      Login does not work from a local serve: upstream's confidential OAuth
      client requires an HTTPS client id (`createOAuthClientMetadata()`
      rejects `http://localhost` -- no atproto localhost exception here),
      and a remote PDS could not fetch loopback client metadata anyway.
      The service serves the logged-out local-first vault (anonymous
      onboarding; notes adopt into the account vault when you later log in
      on the hosted app). Account sync: https://reams.ink; full-local
      integration testing: upstream's `dev:atproto-local` disposable
      harness (local PLC + PDS + HappyView; needs the automerge-atproto
      and HappyView checkouts).

      ## Toolchain

      Bun-first repo (bun.lock; `dev` runs bun), but build scripts chain
      `npm run`/`node`, so both are provisioned via mise with the contrib
      build/install bins suppressed (`BUN_BINS`/`NODEJS_BINS: False`):
      pnpm-import would fork node_modules beside bun.lock's tree and a
      global link of this private no-bin package is meaningless. Node is
      pinned to 24 LTS (node 26's undici breaks @atproto-labs/fetch-node's
      SSRF wrapper; vit.src.pb precedent). Iterate without side effects:

          ansible-playbook -i 'localhost,' -c local reams.src.pb \
            -e PKGS_BYPASS=True -e APT_BYPASS=True -e MODULES_BYPASS=True \
            -e SYSTEMD_THUNK_BYPASS=True -e BINS_RUN_BYPASS=True
  tasks:
    - import_tasks: tasks/compfuzor.includes
