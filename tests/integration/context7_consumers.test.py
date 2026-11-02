#!/usr/bin/env python3
"""One real Context7 producer, two real receiver declarations, no live install."""

import json
import os
from pathlib import Path
import runpy
import tempfile

import yaml

ROOT = Path(__file__).resolve().parents[2]
producer = runpy.run_path(str(ROOT / "tests/integration/mcp_servers.test.py"))
opencode = runpy.run_path(str(ROOT / "tests/integration/opencode_config.test.py"))
generate, run = opencode["generate"], opencode["run"]


def test_context7_consumers():
    with tempfile.TemporaryDirectory(prefix="context7-consumers-", dir="/tmp/opencode") as tmp:
        root = Path(tmp)
        for name in ("producer", "opencode", "mcp-cli"):
            (root / name).mkdir()
        source = producer["render_playbook"]("context7.src.pb", root / "producer")
        record = source / "etc/mcp.json"
        plain = {"type": "remote", "url": "https://mcp.context7.com/mcp"}
        assert json.loads(record.read_text()) == plain
        server, _ = generate(root / "opencode", opencode["variables"]())
        cli_vars = yaml.safe_load((ROOT / "mcp-cli.src.pb").read_text())[0]["vars"]
        cli, _ = generate(root / "mcp-cli", {key: cli_vars[key] for key in (
            "CONFIGS", "CONFIG_CONTEXTS", "ACTION_AUDIENCES", "ETC_FILES", "ETC_DIRS"
        )})
        env = {**os.environ, "HOME": str(root / "home"), "XDG_CONFIG_HOME": str(root / "home/.config")}
        env.pop("CONTEXT7_API_KEY", None)
        for consumer in (server, cli):
            run([consumer / "bin/config-remote.mjs", "put", "mcp-portable", record, "context7.json"], consumer, env=env)
        assert (server / "etc/server/mcp/context7.json").is_symlink()
        assert (cli / "etc/mcp-portable/context7.json").is_symlink()
        # Visible-but-disconnected on OpenCode; active verbatim on mcp-cli.
        placed = json.loads((server / "etc/opencode.json").read_text())["mcp"]["servers"]["context7"]
        assert placed["disabled"] is True
        assert json.loads((cli / "etc/mcp_servers.json").read_text())["mcpServers"]["context7"] == plain
        run([server / "bin/apply-config.mjs", "--strategy", "copy", "server"], server, env=env)
        run([cli / "bin/publish-config.mjs", "--strategy", "copy"], cli, env=env)
        applied = json.loads((root / "home/.config/opencode/opencode.json").read_text())["mcp"]["servers"]["context7"]
        assert applied == placed
        assert json.loads((root / "home/.config/mcp/mcp_servers.json").read_text())["mcpServers"]["context7"] == plain
        # Refresh that same producer with optional auth. Neither client needs a
        # credential to assemble, and each receiver's placement state survives.
        producer["render_playbook"]("context7.src.pb", root / "producer", CONTEXT7_AUTHENTICATED=True)
        for consumer in (server, cli):
            run([consumer / "bin/config-remote.mjs", "put", "mcp-portable", record, "context7.json"], consumer, env=env)
        refreshed = json.loads((server / "etc/opencode.json").read_text())["mcp"]["servers"]["context7"]
        assert refreshed["disabled"] is True
        assert refreshed["headers"]["Authorization"] == "Bearer {env:CONTEXT7_API_KEY}"
        assert json.loads((cli / "etc/mcp_servers.json").read_text())["mcpServers"]["context7"]["headers"]["Authorization"] == "Bearer ${CONTEXT7_API_KEY}"
        assert json.loads(record.read_text())["headers"]["Authorization"] == "Bearer ${CONTEXT7_API_KEY}"


if __name__ == "__main__":
    test_context7_consumers()
    print("Context7 producer -> OpenCode and mcp-cli: ok")
