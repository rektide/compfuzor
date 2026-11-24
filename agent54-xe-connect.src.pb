---
- hosts: all
  vars_files:
    - vars/agent54-source.yaml
  vars:
    TYPE: agent54-xe-connect
    REPO: https://github.com/Agent54/xe-connect
    GIT_VERSION: 1d5bf501f349b7cf8c4d82d98d8f0c1c0705a8f2
    BINS:
      - name: build.sh
        deployment_rooted: true
        env: false
        basedir: false
        content: |
          {{ AGENT54_BUILD_START | indent(0) -}}
          cargo build --locked --release --bin xe-connect --target-dir "$DIR/target"
          install -Dm0755 "$DIR/target/release/xe-connect" "$DIR/out/bin/xe-connect"
          "$DIR/out/bin/xe-connect" --version
    README: |
      Run `bin/build.sh` with Rust 1.91 or later and a C toolchain. The result
      is `out/bin/xe-connect`. The recipe does not start the bridge or pair peers.
  tasks:
    - import_tasks: tasks/compfuzor.includes
