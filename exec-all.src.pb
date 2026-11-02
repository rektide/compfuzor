---
- hosts: all
  vars:
    TYPE: exec-all
    INSTANCE: git
    # Global commands must be reachable by fresh accounts, not only members
    # of the deployment owner's group (same rationale as block-in-file.src.pb).
    DIRMODE: "0755"
    REPO: https://github.com/rektide/exec-all
    NODEJS: True
    # No transpile step: node >= 23.6 runs the committed .ts entrypoints
    # directly (type stripping; #!/usr/bin/env node shebang, mode 0755), so
    # bins link the sources in place and no artifact is promoted out of the
    # checkout. The package `build` script (tsc) fails on the committed
    # tsconfig (TS5097, allowImportingTsExtensions) until that fix lands, so
    # suppress the default script probe; the nodejs lane only materializes
    # node_modules (pnpm-lock.yaml is committed). pnpm arrives as a mise tool
    # on the host: the lane's corepack bootstrap cannot shim into /usr/bin
    # when the active node install is user-owned under mise.
    NODEJS_BUILD_SCRIPTS: none
    # pnpm 12 gates dependency build scripts and fails the install outright
    # when any were skipped (ERR_PNPM_IGNORED_BUILDS). esbuild rides in via
    # vitest's dev tree; its postinstall only links the binary that
    # @esbuild/linux-x64 already ships (same rationale as zx.src.pb).
    NODEJS_ALLOW_BUILDS:
      - esbuild
    BINS:
      # Deployment bins are plain links into the repo checkout, so exposure
      # never again depends on a package manager's per-version global prefix
      # (the asdf->mise->mise2 churn that repeatedly unlinked exec-all).
      # The source clone lives at DIR/repo (basedir: repo convention); bins
      # link the .ts entrypoints in place, node_modules beside them.
      # delay: postRun links only after build-nodejs.sh installed deps.
      - name: exec-all
        dest: exec-all
        link: ../repo/exec-all.ts
        global: True
        delay: postRun
      - name: ls-and-fd
        dest: ls-and-fd
        link: ../repo/ls-and-fd.ts
        global: True
        delay: postRun
  tasks:
    - import_tasks: tasks/compfuzor.includes
