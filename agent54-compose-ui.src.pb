---
- hosts: all
  vars_files:
    - vars/agent54-source.yaml
  vars:
    TYPE: agent54-compose-ui
    REPO: https://github.com/Agent54/compose-ui
    GIT_VERSION: 7bdb126b6d62a69dfbaae499c4e3397c4837f85f # int-48-7bdb126
    BINS:
      - name: build.sh
        deployment_rooted: true
        env: false
        basedir: false
        content: |
          {{ AGENT54_BUILD_START | indent(0) -}}
          export DENO_FROZEN=1
          deno install --frozen --allow-scripts=npm:esbuild
          deno task check
          deno task test
          deno task build
          test -s build/index.html
          test -s build/shell/index.html
          test -d build/_app/immutable
    README: |
      Run `bin/build.sh` with Deno 2.7.x to check, test and build the SvelteKit
      site. `repo/build/` is static output; the demo needs no API or JS server.
  tasks:
    - import_tasks: tasks/compfuzor.includes
