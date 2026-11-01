---
- hosts: all
  vars:
    NPM: '@sourcegraph/amp@latest'
    ACTION_AUDIENCES: {available: [user]}
    ETC_DIRS:
      - config.d
      - mcp-portable
    ETC_FILES:
      - name: config.d/base.json
        json:
          "amp.dangerouslyAllowAll": true
      - name: mcp-base.json
        json:
          "amp.mcpServers": {}
    # amp's global settings live at ~/.config/amp/settings.json
    # (XDG_CONFIG_HOME default in the CLI). File delivery keeps that
    # receiver; publication is explicit and never replaces ~/.config/amp.
    CONFIG_CONTEXTS:
      user:
        scope: user
        root: config
        subpath: amp
        install: copy
        configs:
          amp:
            # One selected input inventory, whether assembling canonically or
            # at the receiver. Copy publication does not seed another input tree.
            inputs:
              0: "{{ETC}}/mcp-base.json"
              amp-core: "{{ETC}}/config.d"
              mcp-portable: "{{ETC}}/mcp-portable"
    CONFIGS:
      settings.json:
        name: amp
        processor: json-deep-merge
        inputs:
          - file: mcp-base.json
          - glob: config.d/*.json
            name: amp-core
          # Portable producer records (etc/mcp.json). amp stores one literal
          # "amp.mcpServers" root settings key (the CLI's own `amp mcp add`
          # writes there and its loader reads root keys starting "amp."),
          # so placement addresses that key verbatim as a segment list. amp's
          # record shape is `command` as a string with separate `args` and the
          # environment map named `env`; the installed CLI ignores an
          # `environment` key, so records are adapted on placement. No
          # envsubst: amp passes env/header values through verbatim without
          # expanding ${VAR} itself.
          - glob: mcp-portable/*.json
            name: mcp-portable
            remote: true
            place:
              at: ["amp.mcpServers"]
              as: object
              command_args: true
              rename:
                environment: env
    README: |
      # Amp MCP receiver

      Sourcegraph Amp CLI (npm @sourcegraph/amp). Producers offer portable
      JSON records through gen_mcp; register a chosen record explicitly:

          bin/config-remote.mjs put mcp-portable /producer/etc/mcp.json context7.json
          bin/config-assemble.sh --context canonical
          bin/publish.mjs --strategy copy

      The user receiver is ~/.config/amp/settings.json. Native action aliases
      also expose bin/assemble.mjs --check and bin/assemble.mjs for checking or
      committing directly at that receiver. All paths use the same registered
      inputs; copy publication never seeds a second input tree.

      New registrations are active here. OpenCode's initial-disabled selection
      policy is specific to its own receiver. ${VAR} stays literal: amp expands
      nothing at launch, so referenced credentials must reach the server by
      another mechanism or be materialized deliberately. Records are placed at
      the literal root key amp.mcpServers with command split into command plus
      args and environment renamed to env, the shape the installed CLI reads;
      the older mcp/*.json pre-wrapped inputs (whose `environment` spelling the
      current CLI silently drops) are retired from this recipe. Harvest wanted
      entries as portable records before explicitly archiving old files.
  tasks:
    - import_tasks: tasks/compfuzor.includes
