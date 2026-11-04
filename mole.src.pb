---
# mole.src.pb -- tw93/Mole CLI (linux branch): deep clean, app uninstall,
# optimize, disk analyze, and live system status for the Linux desktop.
# https://github.com/tw93/Mole (linux branch; releases tag V<semver>-linux).
#
# Platform note: tw93/Mole is per-OS branches, not one portable tree. `main`
# is the macOS CLI; the `linux` branch is its own codebase written for Linux
# paths and tools (built first for Omarchy/Arch, covers apt + Snap). This
# deployment pins that branch via GIT_VERSION and names the deployment
# accordingly (INSTANCE: linux -> /usr/local/src/mole-linux), mirroring the
# adbfs-main branch-per-checkout precedent.
#
# Language: Go + Bash -- not Rust, not Node. The `mo` entry and every command
# are bash (bin/*.sh + lib/), and three helpers are Go (cmd/{trash,status,
# analyze} -> bin/*-go): trash routes every user-file removal through the
# freedesktop Trash, status and analyze power the dashboards. The shared
# `go` subsystem does not fit: its build-go.sh builds ONE binary
# (`go build -o $TYPE ${GO_TARGET:-./...}`), while mole needs three
# separate helpers, so the build is declared explicitly (dolt.src.pb
# precedent) and only the mise go pin is taken via TOOL_VERSIONS. go.mod
# wants >= go 1.26.0; mise satisfies it, and go's default GOTOOLCHAIN=auto
# fetches the go.mod-declared toolchain if mise's go is older.
#
# Runtime model: checkout-in-place. `mole` resolves its own SCRIPT_DIR and
# sources lib/ from the repo, so the compfuzor checkout IS the install --
# unlike upstream install.sh, which stages a pruned copy into
# ~/.local/share/mole and links mo into ~/.local/bin. Here DIR/repo holds
# the tree and the global `mo` link points straight at the repo entrypoint;
# its `readlink -f BASH_SOURCE` resolution survives being symlinked.
# Shallow clone (GIT_DEPTH: 1): ~305M of pack history, screenshot-heavy,
# and mo needs none of it (chromiumsync/bun-inspector-protocol precedent).
#
# Updates: re-run this playbook to chase the linux branch (fetch + rebuild).
# Do NOT run `mo update` -- it re-runs upstream install.sh and would create
# a second, parallel ~/.local/share/mole install beside this deployment;
# `mo remove` likewise only knows that upstream layout.
- hosts: all
  vars:
    TYPE: mole
    INSTANCE: linux
    REPO: https://github.com/tw93/Mole
    GIT_VERSION: linux
    GIT_DEPTH: 1

    BINS:
      # Build the three Go helpers upstream's install.sh builds
      # (build_helpers): pure Go, CGO_ENABLED=0, trimmed. GOTOOLCHAIN=local
      # mirrors upstream build_helpers: build with the mise-provisioned go,
      # never a surprise go.mod-toolchain download. Outputs land in the
      # repo's own bin/, where bin/status.sh and bin/analyze.sh expect
      # them ($SCRIPT_DIR/bin/status-go / analyze-go).
      - name: build-mole.sh
        bypass: [BUILD]
        run: "{{ BINS_RUN_BYPASS is not deftruthy }}"
        basedir: repo
        generated: |
          for tool in trash status analyze; do
            CGO_ENABLED=0 GOTOOLCHAIN=local go build -trimpath -ldflags "-s -w" -o "bin/${tool}-go" "./cmd/${tool}"
          done
      # `mo` on PATH: link the repo entrypoint into GLOBAL_BINS_DIR
      # (exec-all.src.pb link+global precedent). `mole` itself needs no
      # link: mo execs its sibling inside the checkout.
      - name: mo
        link: ../repo/mo
        global: True

    TOOL_VERSIONS:
      go: True

    README: |
      # mole

      tw93/Mole CLI (linux branch): deep clean, app uninstall, optimize,
      disk analyze, live status -- every removing command has --dry-run.
      Built from the checkout at {{DIR}}/repo; `mo` is linked into
      {{GLOBAL_BINS_DIR}}.

      ## Run / iterate

          # render + build (unprivileged)
          ansible-playbook -i 'localhost,' -c local mole.src.pb

          # iterate without side effects
          ansible-playbook -i 'localhost,' -c local mole.src.pb \
            -e REPO_BYPASS=True -e BINS_RUN_BYPASS=True

      ## Updating

          ansible-playbook -i 'localhost,' -c local mole.src.pb   # chase linux branch, rebuild helpers

      Do NOT run `mo update`: it re-runs upstream's install.sh and would
      create a second, parallel ~/.local/share/mole install. `mo remove`
      only knows that upstream layout; to take this deployment down, delete
      the {{DIR}} checkout and the {{GLOBAL_BINS_DIR}}/mo link.

      ## First run

          mo --version
          mo clean --dry-run     # preview what would be reclaimed
          mo analyze             # interactive disk map
          mo status              # live system dashboard

      Git helpers, pacman/apt/journalctl steps ask for sudo themselves when
      run; Mole refuses to run as root.
  tasks:
    - import_tasks: tasks/compfuzor.includes
