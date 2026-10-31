---
- hosts: all
  vars:
    TYPE: context7
    INSTANCE: git
    REPO: https://github.com/upstash/context7
    # Hosted Context7 MCP; the checkout is reference source only (no local
    # build or install is needed for the hosted connection).
    MCP_URL: "https://mcp.context7.com/mcp"
    # Credential-free by default. Upstream's manual auth is a standard
    # Authorization: Bearer header now; with CONTEXT7_AUTHENTICATED=true the
    # record carries it as a literal runtime ${CONTEXT7_API_KEY} reference.
    # The key itself is never stored or expanded at render time — consumers
    # handle ${VAR} themselves (OpenCode's importer translates ${VAR} to its
    # native {env:VAR} reference; mcp-cli substitutes at runtime).
    CONTEXT7_AUTHENTICATED: false
    MCP_HEADERS: >-
      {{ {'Authorization': 'Bearer ${CONTEXT7_API_KEY}'} if CONTEXT7_AUTHENTICATED|bool else {} }}
  tasks:
    - import_tasks: tasks/compfuzor.includes
