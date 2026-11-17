---
# reams — hyl.st/reams on Tangled: "Automerge backed Markdown editor for the
# Atmosphere". Obsidian-compatible Markdown editor PWA (React + CodeMirror 6
# on Vite, Automerge CRDT vault in IndexedDB) built in two editions: classic
# (local-only) and atproto (OAuth login + sync against the atmosphere).
#
# Upstream is bun-first (bun.lock tracked, `dev` runs bun scripts) while the
# build scripts chain `npm run`/`node`, so the lane provisions both tools via
# mise with the contrib build/install bins suppressed (opencode/kata
# web-toolchain model): the pnpm-shaped build-nodejs.sh would `pnpm import`
# package-lock.json and fork node_modules beside bun.lock's tree, and a
# global `bun link` of this private no-bin package is meaningless.
# bin/build-web.sh owns install + both edition builds instead.
# `build:editions` is deliberately not driven: it chains check/ratchet
# scripts that may rewrite tracked baseline files in the checkout; the
# per-edition build scripts are the clean deployment surface.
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
          # classic edition first: upstream's default `build` target.
          bun run build:classic
          # atproto edition: the atmosphere PWA build.
          bun run build:atproto
      - name: preview.sh
        # Manual only -- never auto-runs. Serves a built edition with
        # `vite preview --host` (upstream preview:<edition> scripts):
        #   preview.sh [classic|atproto]   (default classic)
        basedir: repo
        content: |
          exec bun run "preview:${1:-classic}"
    README: |
      # reams

      Upstream [hyl.st/reams](https://tangled.org/hyl.st/reams): Automerge
      backed Markdown editor for the Atmosphere -- an Obsidian-compatible
      editor PWA. Deployed checkout: {{REPO_DIR}}.

      ## Bins

      - `bin/build-web.sh` -- `bun install`, then the two edition builds:
        `bun run build:classic` and `bun run build:atproto` (each `tsc -b` +
        vite build + finalize). Output lands in `dist/classic/` and
        `dist/atproto/` (per the upstream preview scripts' `--outDir`).
        Runs during playbook runs; `-e BUILD_BYPASS=True` (or
        `BINS_RUN_BYPASS=True`) disarms.
      - `bin/preview.sh` -- serve a built edition locally, default classic:
        `preview.sh` / `preview.sh atproto` (vite preview, port 7002 unless
        `REAMS_DEV_PORT` is set). Not composed into any lane.

      The atproto edition is a client PWA: it talks to the user's PDS via
      OAuth from the browser. Standing up upstream's own server side (OAuth
      broker / HappyView nix images under `deploy/`) is out of scope here.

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
