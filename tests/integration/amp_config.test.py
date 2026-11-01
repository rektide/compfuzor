#!/usr/bin/env python3
"""Render the real amp receiver and exercise its shared CONFIG actions."""

import json
import os
from pathlib import Path
import runpy
import tempfile

import yaml

ROOT = Path(__file__).resolve().parents[2]
helpers = runpy.run_path(str(ROOT / "tests/integration/config_definitions.test.py"))
generate, run = helpers["generate"], helpers["run"]


def test_receiver():
    play = yaml.safe_load((ROOT / "amp.opt.pb").read_text())[0]["vars"]
    with tempfile.TemporaryDirectory(prefix="amp-receiver-", dir="/tmp/opencode") as tmp:
        temporary = Path(tmp)
        variables = {key: play[key] for key in (
            "CONFIGS", "CONFIG_CONTEXTS", "ACTION_AUDIENCES", "ETC_FILES", "ETC_DIRS"
        )}
        deployment, _ = generate(temporary, variables)
        env = {**os.environ, "HOME": str(temporary / "home"),
               "XDG_CONFIG_HOME": str(temporary / "home/.config")}
        producer = temporary / "context7.json"
        producer.write_text(json.dumps({"type": "remote", "url": "https://mcp.context7.com/mcp",
                                        "headers": {"Authorization": "Bearer ${CONTEXT7_API_KEY}"}}))
        run([deployment / "bin/config-remote.mjs", "put", "mcp-portable", producer], deployment, env=env)
        source = deployment / "etc/settings.json"
        run([deployment / "bin/config-assemble.sh", "--context", "canonical"], deployment, env=env)
        assembled = json.loads(source.read_text())
        # amp keeps one literal "amp.mcpServers" root key; nesting would be ignored.
        assert "amp.mcpServers" in assembled and "amp" not in assembled
        assert assembled["amp.dangerouslyAllowAll"] is True
        assert assembled["amp.mcpServers"]["context7"]["headers"]["Authorization"] == "Bearer ${CONTEXT7_API_KEY}"
        # Active by default: the other consumer's initial-disabled preference must not leak here.
        assert (deployment / "etc/mcp-portable/context7.json").is_symlink()
        assert not (deployment / "etc/mcp-portable/context7.json.disabled").exists()
        legacy = deployment / "etc/mcp"
        legacy.mkdir()
        (legacy / "stale.json").write_text('{"amp.mcpServers":{"stale":{"url":"https://invalid.test"}}}')
        run([deployment / "bin/config-assemble.sh", "--context", "canonical"], deployment, env=env)
        assert "stale" not in json.loads(source.read_text())["amp.mcpServers"]
        run([deployment / "bin/publish.mjs", "--strategy", "copy"], deployment, env=env)
        output = temporary / "home/.config/amp/settings.json"
        assert output.read_bytes() == source.read_bytes() and not output.is_symlink()
        (output.parent / "secrets.txt").write_text("operator-owned\n")
        local = temporary / "playwright.json"
        local.write_text(json.dumps({"type": "local", "command": ["node", "/producer/cli.js", "--config", "/producer/playwright.json"],
                                     "environment": {"DISPLAY": ":0"}}))
        run([deployment / "bin/config-remote.mjs", "put", "mcp-portable", local], deployment, env=env)
        before = output.read_bytes()
        check = run([deployment / "bin/assemble.mjs", "--check", "--quiet"], deployment, env=env, check=False)
        assert check.returncode != 0 and output.read_bytes() == before
        run([deployment / "bin/assemble.mjs"], deployment, env=env)
        record = json.loads(output.read_text())["amp.mcpServers"]["playwright"]
        assert record["command"] == "node" and record["args"] == ["/producer/cli.js", "--config", "/producer/playwright.json"]
        assert record["env"] == {"DISPLAY": ":0"} and "environment" not in record
        assert (legacy / "stale.json").exists()
        assert (output.parent / "secrets.txt").read_text() == "operator-owned\n"


if __name__ == "__main__":
    test_receiver()
    print("amp CONFIG receiver: ok")
