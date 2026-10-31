---
- hosts: all
  vars:
    TYPE: rustdocs-mcp-server
    INSTANCE: git
    REPO: https://github.com/Govcraft/rust-docs-mcp-server
    TOOL_VERSIONS:
      rust: True
    # Tracked crates drive both etc/crates.txt (build-cache input) and one
    # portable record per crate: mcp/rustdocs-<crate>.json with the crate
    # baked literally into the command. Entries are plain crate names or
    # mappings with optional features. Replaces the OpenCode-native
    # ${CRATE} envsubst template, its config.sh writer, and the
    # cwd-dependent install-opencode.sh installer.
    CRATES:
      - name: pipewire
      - name: fuser
    MCP_SERVERS: >-
      {%- set servers = {} -%}
      {%- for entry in CRATES -%}
      {%- set crate = entry.name if entry is mapping else entry -%}
      {%- set command = ['rustdocs_mcp_server', crate] -%}
      {%- if entry is mapping and entry.features is defined -%}
      {%- set _ = command.extend(['--features', entry.features|string]) -%}
      {%- endif -%}
      {%- set _ = servers.update({'rustdocs-' ~ crate: {'type': 'local', 'command': command}}) -%}
      {%- endfor -%}
      {{ servers }}
    ENV:
      CRATES_FILE: etc/crates.txt
    ETC_FILES:
      - name: crates.txt
        content: |
          {%- for entry in CRATES -%}
          {{ entry.name if entry is mapping else entry }}{{ ' ' ~ entry.features if entry is mapping and entry.features is defined else '' }}
          {% endfor %}
    BINS:
      - name: build.sh
        # slow
        #run: True
        content: |
          cargo build --release
      - name: build-cache.sh
        content: |
          # no way to cache only, fails after building
          set +e

          while IFS= read -r line
          do
            [ -z "$line" ] && continue
            [[ "$line" =~ ^[[:space:]]*# ]] && continue

            # Parse crate name (first column) and optional features (second column)
            crate=$(echo "$line" | awk '{print $1}')
            features=$(echo "$line" | awk '{$1=""; print $0}' | xargs)

            if [ -n "$features" ]; then
              ./target/release/rustdocs_mcp_server "$crate" --features "$features" </dev/null
            else
              ./target/release/rustdocs_mcp_server "$crate" </dev/null
            fi
            echo
          done < "$CRATES_FILE"
      - name: install-user.sh
        content: |
          cargo install --path .
      - name: install.sh
        content: |
          ln -sfv "$(pwd)/target/release/rustdocs_mcp_server" $GLOBAL_BINS_DIR
  tasks:
    - import_tasks: tasks/compfuzor.includes
