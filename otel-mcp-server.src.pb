---
- hosts: all
  vars:
    TYPE: otel-mcp-server
    INSTANCE: git
    REPO: https://github.com/traceloop/opentelemetry-mcp-server
    # Portable stdio record for the project script upstream defines in
    # pyproject.toml (`opentelemetry-mcp = opentelemetry_mcp.server:main`;
    # default transport is stdio). `uv run --project <repo>` launches it
    # from the synced checkout — bin/build.sh runs `uv sync --frozen` in the
    # repo context. Replaces the env2mcp-generated OpenCode-native config
    # and the cwd-dependent install-opencode.sh writer.
    MCP_COMMAND:
      - uv
      - run
      - --project
      - "{{REPO_DIR}}"
      - opentelemetry-mcp
    # Backend selection rides the record's environment — the importing
    # client exports these when launching the server — not the deployment
    # env file. Names follow src/opentelemetry_mcp/config.py: BACKEND_TYPE
    # and BACKEND_URL.
    MCP_ENV:
      BACKEND_TYPE: jaeger
      BACKEND_URL: 'http://localhost:16686/'
    BINS:
      - name: build.sh
        content: |
          uv sync --frozen
  tasks:
    - import_tasks: tasks/compfuzor.includes
