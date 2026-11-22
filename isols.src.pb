---
# Build the Linux USB inspector from Tangled. The main workspace does not
# require ALSA headers or the separate Bombshurs terminal checkout.
- hosts: all
  vars:
    REPO: https://tangled.org/jauntywunderkind.bsky.social/isols
    GIT_VERSION: main
    RUST: true
    RUST_PKG: isols
    RUST_BIN: isols
    RUST_LOCKED: true
    RUST_COPY: true
    BINS:
      - name: install-isols-aliases.sh
        phase: post
        scope: [system]
        content: |
          for view in tree explain watch; do
              dest="$GLOBAL_BINS_DIR/isols-$view"
              if [ "$(readlink -- "$dest" || :)" != isols ]; then
                  ln -s -- isols "$dest"
              fi
          done
  tasks:
    - import_tasks: tasks/compfuzor.includes
