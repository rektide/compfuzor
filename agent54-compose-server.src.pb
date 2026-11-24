---
- hosts: all
  vars_files:
    - vars/agent54-source.yaml
  vars:
    TYPE: agent54-compose-server
    REPO: https://github.com/Agent54/compose-server
    GIT_VERSION: 0549ead759cf8d25659f30a036469d9e35606d0b # v5.1.3-int.29, paired with the UI pin
    BINS:
      - name: build.sh
        deployment_rooted: true
        env: false
        basedir: false
        content: |
          {{ AGENT54_BUILD_START | indent(0) -}}
          # Upstream's Go entrypoint, not its Docker Buildx 'binary' target.
          mkdir -p "$DIR/out/bin"
          GOTOOLCHAIN=local GOWORK=off CGO_ENABLED=0 go build -mod=readonly -trimpath -tags e2e \
            -ldflags "-w -X github.com/docker/compose/v5/internal.Version=v5.1.3-int.29+source.${pin:0:12}" \
            -o "$DIR/out/bin/docker-compose" ./cmd
          "$DIR/out/bin/docker-compose" version
    README: |
      Build the Agent54 Compose fork with Go 1.26.3 or later: `bin/build.sh`.
      The standalone binary lands at `out/bin/docker-compose`. It is not installed
      as a Docker CLI plugin. An engine is only needed for container operations.
  tasks:
    - import_tasks: tasks/compfuzor.includes
