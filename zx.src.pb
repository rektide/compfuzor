---
- hosts: all
  vars:
    REPO: https://github.com/google/zx
    GIT_REMOTES:
      rektide: https://github.com/rektide/zx
    # Standalone scripts share pnpm's installed dependencies without changing
    # user manifests. Prefer our fork's feature branch; origin stays upstream.
    # Cap: at://did:plc:zjbq26wybii5ojoypkso2mso/org.v-it.cap/3my6tv5zy622b
    # https://explore.v-it.org/#cap/store-pnpm-dependencies
    GIT_VERSION: store-pnpm@rektide
    NODEJS: True
    # pnpm 12 gates dependency build scripts and fails the install outright
    # when any were skipped. esbuild's postinstall only links the binary
    # already shipped via @esbuild/linux-x64; lefthook's installs git hooks
    # into this compfuzor clone (harmless, kept upstream for CI parity).
    NODEJS_ALLOW_BUILDS:
      - esbuild
      - lefthook
    # zx's scripts/*.mjs import transitive deps (fast-glob) directly, which
    # only resolves under npm's hoisted node_modules — upstream CI builds
    # with `npm ci` + `npm run build` (package-lock.json is tracked).
    # pnpm's isolated layout breaks that, and a one-shot
    # `--public-hoist-pattern` is not persistent config: any later `pnpm
    # run` reconciles node_modules back to defaults and drops the hoist.
    # So suppress the default pnpm `build` probe and run upstream's npm
    # build verbatim (the subsystem's preceding `pnpm i --frozen-lockfile`
    # just primes the store; `npm ci` re-links the tree npm-style).
    NODEJS_BUILD_SCRIPTS: none
    NODEJS_BUILD_COMMANDS:
      - npm ci
      - npm run build
      # build/cli.js is the package bin; npm's build emits it 0664, so make
      # it executable before bins link it globally.
      - chmod 0755 build/cli.js
    BINS:
      # Global zx from the fork's own bin entry (build/cli.js), linked from
      # the jj deployment workspace at DIR/repo. Retires the 2022-era
      # /usr/local/src/zx-git deployment and the ~/.var/npm global that
      # preceded this playbook.
      - name: zx
        dest: zx
        link: ../repo/build/cli.js
        global: True
        delay: postRun
  tasks:
    - import_tasks: tasks/compfuzor.includes
