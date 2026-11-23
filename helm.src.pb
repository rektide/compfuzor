---
- hosts: all
  vars:
    REPO: https://github.com/helm/helm
    TOOL_VERSIONS:
      go: True
    ENV: True
    BINS:
      - name: build.sh
        basedir: repo
        content: |
          make build
      - name: install.sh
        content: |
          install -m 0755 "$(pwd)/repo/bin/helm" "$GLOBAL_BINS_DIR/.helm.new"
          mv -fT "$GLOBAL_BINS_DIR/.helm.new" "$GLOBAL_BINS_DIR/helm"
  tasks:
    - import_tasks: tasks/compfuzor.includes
