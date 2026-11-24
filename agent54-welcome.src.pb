---
- hosts: all
  vars_files:
    - vars/agent54-source.yaml
  vars:
    TYPE: agent54-welcome
    REPO: https://github.com/Agent54/welcome-to-docker-compose
    GIT_VERSION: d6f0a27a99e3b41786f649d5f8f88618e0ff0643
    BINS:
      - name: build.sh
        deployment_rooted: true
        env: false
        basedir: false
        content: |
          {{ AGENT54_BUILD_START | indent(0) -}}
          npm ci --ignore-scripts --no-audit --no-fund
          npm run build
          test -s build/index.html
          test -d build/static/js
    README: |
      Run `bin/build.sh` with Node 22 and npm, matching the upstream build
      stage. Serve `repo/build/` directly; neither Nginx nor an image is required.
  tasks:
    - import_tasks: tasks/compfuzor.includes
