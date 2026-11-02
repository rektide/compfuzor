---
- hosts: all
  vars:
    REPO: https://github.com/philschmid/mcp-cli
    BUN: True
    ACTION_AUDIENCES: {default: user, available: [user, system]}
    ETC_DIRS:
      - mcp-portable
    ETC_FILES:
      - name: mcp-base.json
        json: {mcpServers: {}}
    CONFIG_CONTEXTS:
      user:
        scope: user
        root: config
        subpath: mcp
        install: copy
        configs:
          mcp-cli:
            # One selected input inventory, whether assembling canonically or
            # at the receiver. Copy publication does not seed another input tree.
            inputs:
              0: "{{ETC}}/mcp-base.json"
              mcp-portable: "{{ETC}}/mcp-portable"
    CONFIGS:
      mcp_servers.json:
        name: mcp-cli
        processor: json-deep-merge
        inputs:
          - file: mcp-base.json
          # Portable producer records (etc/mcp.json). mcp-cli's own schema
          # wants `command` as a string with separate `args` and names the
          # environment map `env` (src/config.ts: StdioServerConfig), so the
          # placement splits the record's command array and renames the key.
          # No envsubst: mcp-cli substitutes ${VAR} itself at runtime
          # (strict by default; MCP_STRICT_ENV=false downgrades to a warning),
          # so secrets stay out of the assembled file.
          - glob: mcp-portable/*.json
            name: mcp-portable
            remote: true
            place:
              at: mcpServers
              as: object
              command_args: true
              rename:
                environment: env
    BINS:
      - name: build-mcp-cli.sh
        subsystem: mcp-cli
        content: |
          bun run build
      - link: ../dist/mcp-cli
        phase: postRun
        global: True
    README: |
      # MCP CLI receiver

      This is philschmid/mcp-cli, not mcp2cli. Producers offer portable JSON
      records through gen_mcp; register a chosen record explicitly:

          bin/config-remote.mjs put mcp-portable /producer/etc/mcp.json context7.json
          bin/config-assemble.sh --context canonical
          bin/publish.mjs --strategy copy

      The user receiver is ~/.config/mcp/mcp_servers.json. Native action aliases
      also expose bin/assemble.mjs --check and bin/assemble.mjs for checking or
      committing directly at that receiver. All paths use the same registered
      inputs; bin/install-user.mjs copies the canonical result.

      New registrations are active here. OpenCode's initial-disabled selection
      policy is specific to its own receiver. ${VAR} remains a runtime reference
      for mcp-cli; no producer env file or secret expansion occurs at assembly.
      Old pre-wrapped mcp/*.json inputs are retired from this recipe; harvest
      wanted entries as portable records before explicitly archiving old files.
  tasks:
    - import_tasks: tasks/compfuzor.includes
