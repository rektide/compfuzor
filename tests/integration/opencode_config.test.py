#!/usr/bin/env python3
"""Isolated real-playbook OpenCode adoption, two-recipe assembly and apply proof."""

import json
import os
from pathlib import Path
import runpy
import shutil
import tempfile

import yaml

ROOT = Path(__file__).resolve().parents[2]
helpers = runpy.run_path(str(ROOT / "tests/integration/config_definitions.test.py"))
generate, run = helpers["generate"], helpers["run"]


def variables(primary=True):
    play = yaml.safe_load((ROOT / "opencode.src.pb").read_text())[0]["vars"]
    selected = {key: play[key] for key in (
        "CONFIGS", "CONFIG_CONTEXTS", "OPENCODE_CONFIG_CONTEXTS",
        "CONFIG_INSTALL_OWNER", "ACTION_AUDIENCES", "ETC_DIRS"
    )}
    selected["TYPE"] = "opencode"
    selected["OPENCODE_PRIMARY"] = primary
    selected["INSTANCE"] = "git" if primary else "dev"
    selected["ETC_FILES"] = [item for item in play["ETC_FILES"] if item["name"].startswith(("server/", "cli/"))]
    selected["BINS"] = [item for item in play["BINS"] if item["name"] in ("validate-config.sh", "adopt-config.ts", "config-user-publish.sh")]
    return selected


def test_primary():
    with tempfile.TemporaryDirectory(prefix="opencode-config-", dir="/tmp/opencode") as tmp:
        temporary = Path(tmp)
        deployment, _ = generate(temporary, variables())
        etc, bins = deployment / "etc", deployment / "bin"
        home = temporary / "home"
        user = home / ".config/opencode"
        user.mkdir(parents=True)
        env = {**os.environ, "HOME": str(home), "XDG_CONFIG_HOME": str(home / ".config")}
        env.pop("CONTEXT7_API_KEY", None)
        providers = {"openai": {"models": {"custom": {"limit": {"context": 990000}}}}}
        plugins = ["file:///personal/plugin", {"package": "another", "options": {"slots": ["sidebar", "prompt"]}}]
        server = {"providers": providers, "plugins": plugins, "model": "openai/custom",
                  "autoupdate": False, "permission": {"*": "allow", "doom_loop": "ask"},
                  "server": {"mdns": True}, "mcp": {
                      "old": {"type": "remote", "url": "https://old.test", "enabled": False},
                      "tombstone": {"enabled": False}}}
        cli = {"theme": {"name": "aura", "mode": "dark"}, "plugins": plugins,
               "keybinds": {"session.tab.next": "alt+l", "session.tab.previous": ["alt+h", "alt+up"]}}
        (user / "opencode.json").write_text(json.dumps(server))
        (user / "cli.json").write_text(json.dumps(cli))
        (user / "unrelated.txt").write_text("keep")
        before_server, before_cli = (user / "opencode.json").read_bytes(), (user / "cli.json").read_bytes()
        capture = temporary / "capture"
        run(["node", bins / "adopt-config.ts", "--server", user / "opencode.json", "--cli", user / "cli.json", "--destination", capture], deployment, env=env)
        for group in ("facets", "providers", "permissions", "plugins"):
            shutil.copytree(capture / "server" / group, etc / "server" / group, dirs_exist_ok=True)
        shutil.copytree(capture / "cli", etc / "cli", dirs_exist_ok=True)
        run([bins / "config-remote.mjs", "put", "mcp-portable", capture / "server/mcp/old.json.disabled", "old.json"], deployment, env=env)
        assert (etc / "server/mcp/old.json.disabled").is_symlink()
        for retired in ("etc_d", "mcp", "mcp-portable"):
            (etc / retired).mkdir()
            (etc / retired / "stale.json").write_text('{"plugin":["obsolete"],"mcp":{"stale":{"enabled":true}}}')
        run([bins / "config-assemble.sh", "--context", "canonical", "server", "cli"], deployment, env=env)
        staged = json.loads((etc / "opencode.json").read_text())
        assert staged["providers"]["openai"] == providers["openai"] and staged["plugins"] == plugins
        assert staged["model"] == "openai/custom" and staged["update"] == "disable"
        assert staged["mcp"]["servers"] == {} and "server" not in staged and "permission" not in staged
        assert json.loads((etc / "cli.json").read_text())["keybinds"] == cli["keybinds"]
        assert (user / "opencode.json").read_bytes() == before_server and (user / "cli.json").read_bytes() == before_cli
        check = run([bins / "assemble-config.mjs", "--check", "--quiet", "server", "cli"], deployment, env=env, check=False)
        assert check.returncode != 0 and (user / "opencode.json").read_bytes() == before_server
        # A new portable server is selected independently from the other client.
        producer = temporary / "context7.json"
        producer.write_text(json.dumps({"type": "remote", "url": "https://mcp.context7.com/mcp",
                                       "headers": {"Authorization": "Bearer ${CONTEXT7_API_KEY}"}}))
        run([bins / "config-remote.mjs", "put", "mcp-portable", producer, "old.json"], deployment, env=env)
        assert (etc / "server/mcp/old.json.disabled").resolve() == producer
        run([bins / "config-remote.mjs", "put", "mcp-portable", producer], deployment, env=env)
        assert (etc / "server/mcp/context7.json.disabled").is_symlink()
        assert "context7" not in json.loads((etc / "opencode.json").read_text())["mcp"]["servers"]
        run([bins / "config-remote.mjs", "enable", "mcp-portable", "context7.json"], deployment, env=env)
        record = json.loads((etc / "opencode.json").read_text())["mcp"]["servers"]["context7"]
        assert record["headers"]["Authorization"] == "Bearer {env:CONTEXT7_API_KEY}"
        run([bins / "apply-config.mjs", "--strategy", "copy", "server"], deployment, env=env)
        assert (user / "opencode.json").read_bytes() == (etc / "opencode.json").read_bytes()
        assert (user / "cli.json").read_bytes() == before_cli
        run([bins / "apply-config.mjs", "--strategy", "copy", "cli"], deployment, env=env)
        assert not user.is_symlink() and not (user / "cli.json").is_symlink()
        assert (user / "unrelated.txt").read_text() == "keep"
        run([bins / "assemble-config.mjs", "--check", "--quiet", "server", "cli"], deployment, env=env)
        # Combined assembly rolls back both outputs when either validator fails.
        before = {name: (user / name).read_bytes() for name in ("opencode.json", "cli.json")}
        (etc / "server/facets/99-new.json").write_text('{"model":"changed/model"}')
        (etc / "cli/facets/99-invalid.json").write_text('{"mcp":{}}')
        failure = run([bins / "assemble-config.mjs", "server", "cli"], deployment, env=env, check=False)
        assert failure.returncode != 0
        assert all((user / name).read_bytes() == value for name, value in before.items())
        (etc / "cli/facets/99-invalid.json").unlink()
        (etc / "server/facets/99-invalid.json").write_text('{"mcp":{"servers":{"leak":{"type":"remote","url":"https://example.test","enabled":false}}}}')
        failure = run([bins / "config-assemble.sh", "--context", "canonical", "server"], deployment, env=env, check=False)
        assert failure.returncode != 0
        assert (etc / "mcp/stale.json").exists()


def test_secondary():
    with tempfile.TemporaryDirectory(prefix="opencode-secondary-config-", dir="/tmp/opencode") as tmp:
        deployment, plan = generate(Path(tmp), variables(False))
        spec = plan["subsystem"]["config"]["spec"]
        assert set(spec["contexts"]) == {"canonical"}
        assert not (deployment / "bin/apply-config.mjs").exists()


if __name__ == "__main__":
    test_primary()
    test_secondary()
    print("OpenCode server/CLI CONFIG: ok")
