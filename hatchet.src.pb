---
# hatchet: orchestration engine for background tasks, AI agents, durable
# workflows. The CLI is cmd/hatchet-cli (Go), but the release binary embeds
# the Next.js dashboard: hack/build/embedded-ui.sh (python3 + pnpm, repo pins
# node via .nvmrc) must run before the go lane builds, mirroring upstream
# `task build-cli` = embed-cli-ui + `go build -o bin/hatchet ./cmd/hatchet-cli`.
- hosts: all
  vars:
    REPO: https://github.com/hatchet-dev/hatchet
    GO: True
    GO_BIN: bin/hatchet
    GO_TARGET: ./cmd/hatchet-cli
    PKGS:
      - python3
    TOOL_VERSIONS:
      go: true
      nodejs: true
      pnpm: true
    BINS:
      - name: build.sh
        basedir: repo
        content: |
          bash ./hack/build/embedded-ui.sh
  tasks:
    - import_tasks: tasks/compfuzor.includes
