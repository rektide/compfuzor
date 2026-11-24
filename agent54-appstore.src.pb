---
- hosts: all
  vars_files:
    - vars/agent54-source.yaml
  vars:
    TYPE: agent54-appstore
    REPO: https://github.com/Agent54/xe-appstore
    GIT_VERSION: 9e225802786180d69e81265224b563f1fa0bd9df
    BINS:
      - name: build.sh
        deployment_rooted: true
        env: false
        basedir: false
        content: |
          {{ AGENT54_BUILD_START | indent(0) -}}
          export DENO_FROZEN=1
          deno task check
          mkdir -p "$DIR/out"
          git archive --format=tar.gz --output="$DIR/out/xe-appstore.tar.gz" \
            "$pin" catalog.schema.json catalog assets
    README: |
      Run `bin/build.sh` with Deno 2.7.x to validate and package the catalog
      in `out/xe-appstore.tar.gz`. This is data, not the Darc GitHub catalog API.
  tasks:
    - import_tasks: tasks/compfuzor.includes
