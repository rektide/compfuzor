---
# txcript.src.pb — txcript CLI (skillsynchq/txcript): "Pandoc for AI chats".
# Converts coding-agent session transcripts between harnesses (claude_code,
# codex, opencode, cursor, ...) with list/view/crop/export/query/continue.
#
# Repo lane: default jj-archive deployment. The existing jj-colocated
# ~/archive/skillsynchq/txcript backs a dedicated workspace at {{DIR}}/repo;
# the archive's own detached working copy is untouched (deploy.ts refreshes
# the workspace, never the archive checkout).
#
# Fork line (remote model: GIT_REMOTES + rev@remote selection, the
# working@rektide idiom): the deployment builds Akagi201's akfork/txcript
# branch fix/claude2opencode — skillsynchq/txcript PR #106, "feat(opencode):
# support OpenCode 2.x". The stock store only knows the 1.x tables, so
# discovery finds nothing against this host's 2.x opencode channel DB; the
# PR reads session_v2/session_message and writes through
# `opencode session import --directory`. akfork is declared as an additional
# remote on the same archive/workspace (fetched with the default all-scope);
# GIT_VERSION selects its branch and the empty @ advances to its tip. Flip
# back to the published line by dropping GIT_VERSION (origin main); the
# akfork remote declaration can stay or go with it.
#
# Rust workspace: lib at the root, CLI in cli/ (package txcript-cli, [[bin]]
# txcript). Root default-members = ["cli"], so build-rust.sh's bare
# `cargo build --release` builds exactly the CLI against the tracked
# Cargo.lock (--locked auto-detected); no RUST_PKG needed. MSRV 1.96 —
# the house nightly (RUST_VERSION) covers it via the rust contrib's
# TOOL_VERSIONS pin.
#
# install-rust.sh symlinks target/release/txcript into GLOBAL_BINS_DIR.
# RUST_BIN is explicit only to document that the [[bin]] name matches TYPE;
# symlink install, no RUST_COPY — user-session CLI, not a ProtectHome
# daemon (gmellon.src.pb precedent).
#
# MCP: `txcript mcp` is a read-only stdio server (list_sessions,
# search_sessions, read_session) over the local session stores. MCP_COMMAND
# renders the portable record {{ETC}}/mcp.json; import into a consumer:
#   /usr/local/src/opencode-git/bin/config-remote.mjs put mcp-portable \
#     /etc/opt/txcript-git/mcp.json txcript.json
# Registration lands visible-but-disconnected (opencode /mcps); enabling
# auto-connect is the receiver's overrides lever, not this producer's.
#
# Run: `txcript list [--from <harness>]`, `txcript continue <id> --with
# codex`, `txcript query "pattern"`, `txcript view <id>`, `txcript crop
# <id>`. Shell integration (completions + picker binding) is opt-in per
# user via `eval "$(txcript init zsh)"`, not a deployment concern.
- hosts: all
  vars:
    REPO: https://github.com/skillsynchq/txcript
    GIT_REMOTES:
      akfork: https://github.com/akfork/txcript
    GIT_VERSION: fix/claude2opencode@akfork
    RUST: True
    RUST_BIN: txcript
    MCP_COMMAND:
      - txcript
      - mcp
  tasks:
    - import_tasks: tasks/compfuzor.includes
