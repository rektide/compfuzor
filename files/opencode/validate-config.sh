#!/bin/bash
# Bounded migration-shape validation, not a replacement for OpenCode's schema.
set -euo pipefail
kind=${1:?expected server or cli}
candidate=${CONFIG_CANDIDATE:?CONFIG_CANDIDATE is required}
case "$kind" in
  server)
    jq -e '
      type == "object" and
      (["autoupdate","permission","provider","plugin","server","keybinds","cors"] - keys | length == 7) and
      ((.providers // {}) | type == "object") and
      ((.plugins // []) | type == "array") and
      ((.permissions // []) | type == "array") and
      ((.mcp // {}) | type == "object" and (keys - ["servers","timeout"] | length == 0)) and
      ((.mcp.servers // {}) | type == "object" and all(.[];
        type == "object" and (has("enabled") | not) and
        (if .type == "local" then
          (.command | type == "array" and length > 0 and all(.[]; type == "string")) and (has("url") | not)
         elif .type == "remote" then (.url | type == "string") and (has("command") | not)
         else false end)))
    ' "$candidate" >/dev/null
    ;;
  cli)
    jq -e '
      type == "object" and
      (["mcp","providers","provider","permission","permissions","plugin","server"] - keys | length == 7) and
      ((.plugins // []) | type == "array") and
      ((.keybinds // {}) | type == "object" and
        (has("session_tab_previous") | not) and (has("session_tab_next") | not))
    ' "$candidate" >/dev/null
    ;;
  *) echo "unknown config kind: $kind" >&2; exit 2 ;;
esac
