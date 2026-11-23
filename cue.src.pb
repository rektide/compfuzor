---
- hosts: all
  vars:
    REPO: https://github.com/cue-lang/cue
    GO: True
    # The upstream checkout already contains a top-level cue/ package.
    GO_BUILD_OUTPUTS:
      .compfuzor-bin/cue: ./cmd/cue
    GO_INSTALL_BINS: [.compfuzor-bin/cue]
    GO_COPY: True
  tasks:
    - import_tasks: tasks/compfuzor.includes
