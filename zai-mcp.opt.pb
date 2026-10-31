---
- hosts: all
  vars:
    NPM: '@z_ai/mcp-server'
    # Named portable records rendered as mcp/<name>.json — connection data
    # only, no client activation fields. ${Z_AI_API_KEY} stays a literal
    # runtime reference (consumers substitute ${VAR} themselves); the key
    # itself is never stored or expanded here. Replaces the OpenCode-native
    # .envsubst fragments and the cwd-dependent install-opencode.sh
    # envsubst/link writer.
    MCP_SERVERS:
      z-vision:
        type: local
        command: [zai-mcp-server]
        environment:
          Z_AI_API_KEY: "${Z_AI_API_KEY}"
          Z_AI_MODE: "ZAI"
      z-search:
        type: remote
        url: "https://api.z.ai/api/mcp/web_search_prime/mcp"
        headers:
          Authorization: "Bearer ${Z_AI_API_KEY}"
      z-reader:
        type: remote
        url: "https://api.z.ai/api/mcp/web_reader/mcp"
        headers:
          Authorization: "Bearer ${Z_AI_API_KEY}"
      z-read:
        type: remote
        url: "https://api.z.ai/api/mcp/zread/mcp"
        headers:
          Authorization: "Bearer ${Z_AI_API_KEY}"
    #ENV:
    #  Z_AI_API_KEY: ""
  tasks:
    - import_tasks: tasks/compfuzor.includes
