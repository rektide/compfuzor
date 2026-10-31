---
- hosts: all
  vars:
    TYPE: otel-mcp-server
    INSTANCE: git
    REPO: https://github.com/traceloop/opentelemetry-mcp-server
    # Portable stdio record: `uv run --project <deployment>` launches the
    # server from the synced checkout (bin/build.sh runs `uv sync --frozen`).
    # Replaces the env2mcp-generated OpenCode-native config and the
    # cwd-dependent install-opencode.sh writer.
    MCP_COMMAND:
      - uv
      - run
      - --project
      - "{{DIR}}"
    # Backend selection rides the record's environment — the importing
    # client exports these when launching the server — not the deployment
    # env file (uppercased from the old otel_mcp_* env2mcp prefix vars).
    MCP_ENV:
      OTEL_MCP_BACKEND: jaeger
      OTEL_MCP_URL: 'http://localhost:16686/'
    BINS:
      - name: build.sh
        content: |
          uv sync --frozen
  tasks:
    - import_tasks: tasks/compfuzor.includes
