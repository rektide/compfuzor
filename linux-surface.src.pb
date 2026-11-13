---
# Surface is an optional debplus hardware layer, not a replacement base policy.
# Fetch only the patch/config/tool repository (NOT a complete Linux tree).
# No packages, kernel parameters, patch application, builds, or service actions.
- hosts: all
  gather_facts: False
  vars:
    TYPE: linux-surface
    NAME: linux-surface
    REPO: https://github.com/linux-surface/linux-surface
    GIT_VERSION: ea852b4eff5ed641571e13766bda5bd9cf121983
    # The archive/jj lane selects remote branches or release tags, not raw
    # commit IDs. Use the standard deployment-local Git lane for this pin;
    # keep the checkout separate from our portable bundle files.
    ARCHIVE_DOWNLOAD: False
    REPO_DIR: "{{DIR}}/upstream"
    SRC: "{{DIR}}/upstream"
    BINS_RUN_BYPASS: True
    FS_SRCS_BYPASS: True
    FS_BACKUP: True
    FILES:
      - name: README.md
        copyDir: True
        mode: "0644"
      - name: upstream.json
        copyDir: True
        mode: "0644"
      - name: tools/surface.ts
        copyDir: True
        mode: "0755"
      # One maintained source, two self-contained deployable bundles. A laptop
      # does not need a second debplus deployment or the workstation's config.
      - name: tools/debplus/kernel.ts
        src: "{{playbook_dir}}/files/linux-config-debplus/tools/kernel.ts"
        copyDir: True
        mode: "0755"
      - name: tools/debplus/diff-configs.ts
        src: "{{playbook_dir}}/files/linux-config-debplus/tools/diff-configs.ts"
        copyDir: True
        mode: "0755"
  tasks:
    - import_tasks: tasks/compfuzor.includes
