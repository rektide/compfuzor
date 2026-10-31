#!/usr/bin/env python3
"""Named MCP_SERVERS collection: rendering, validation, and migrated producers.

Covers the producer half of the portable MCP record contract only —
collection records render as mcp/<name>.json with native fields and no
client activation data, shorthand keeps mcp.json, and declarations that
confuse local/remote or mistype command/env fail the render loudly.
Consumer-side placement (mcp.servers, envsubst) lives with the clients.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent" / "mcp-servers"


def run_gen_mcp(variables: str) -> list[dict]:
    """Import gen_mcp.tasks alone; return the resulting ETC_FILES entries."""
    with tempfile.TemporaryDirectory(prefix="compfuzor-mcp-servers-") as tmp:
        playbook = Path(tmp) / "render.pb"
        result_file = Path(tmp) / "result.json"
        playbook.write_text(f"""---
- hosts: all
  gather_facts: false
  vars:
    TYPE: probe-mcp
    ETC_FILES: []
    probe_dir: /opt/probe
{variables}
  tasks:
    - ansible.builtin.import_tasks: {str(ROOT / 'tasks/compfuzor/gen_mcp.tasks')!r}
    - ansible.builtin.copy:
        dest: {str(result_file)!r}
        content: "{{{{ ETC_FILES | to_json }}}}"
""", encoding="utf-8")
        result = subprocess.run(
            ["ansible-playbook", "-i", "localhost,", "-c", "local", str(playbook)],
            cwd=ROOT,
            env={**os.environ, "ANSIBLE_CONFIG": str(ROOT / "ansible.cfg")},
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, f"{result.stdout}\n{result.stderr}"
        return json.loads(result_file.read_text())


def run_gen_mcp_fails(variables: str, message: str) -> None:
    with tempfile.TemporaryDirectory(prefix="compfuzor-mcp-invalid-") as tmp:
        playbook = Path(tmp) / "render.pb"
        playbook.write_text(f"""---
- hosts: all
  gather_facts: false
  vars:
    TYPE: probe-mcp
    ETC_FILES: []
{variables}
  tasks:
    - ansible.builtin.import_tasks: {str(ROOT / 'tasks/compfuzor/gen_mcp.tasks')!r}
""", encoding="utf-8")
        result = subprocess.run(
            ["ansible-playbook", "-i", "localhost,", "-c", "local", str(playbook)],
            cwd=ROOT,
            env={**os.environ, "ANSIBLE_CONFIG": str(ROOT / "ansible.cfg")},
            capture_output=True,
            text=True,
        )
        assert result.returncode != 0, (
            f"expected failure mentioning {message!r}, succeeded:\n{result.stdout}")
        assert message in result.stdout + result.stderr, (
            f"expected {message!r} in output:\n{result.stdout}\n{result.stderr}")


def render_playbook(playbook: str, directory: Path, **extra: object) -> Path:
    """Render a real producer playbook into an isolated tree; install nothing."""
    deployment = directory / "deployment"
    variables = {
        "DIR": str(deployment),
        "ETCS_DIR": str(directory / "etc"),
        "VARS_DIR": str(directory / "var"),
        "CACHES_DIR": str(directory / "cache"),
        "LOGS_DIR": str(directory / "log"),
        "SHARES_DIR": str(directory / "share"),
        "REPO_BYPASS": True,
        "PKGS_BYPASS": True,
        "APT_BYPASS": True,
        "MODULES_BYPASS": True,
        "SYSTEMD_INSTALL_BYPASS": True,
        "SYSTEMD_THUNK_BYPASS": True,
        "BINS_RUN_BYPASS": True,
        "GLOBAL_BINS_BYPASS": True,
        **extra,
    }
    result = subprocess.run(
        ["ansible-playbook", "-i", "localhost,", "-c", "local", playbook,
         "-e", json.dumps(variables)],
        cwd=ROOT,
        env=os.environ | {"ANSIBLE_CONFIG": str(ROOT / "ansible.cfg")},
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, f"{result.stdout}\n{result.stderr}"
    return deployment


def test_collection_renders_named_records() -> None:
    entries = run_gen_mcp("""    MCP_SERVERS:
      docs:
        type: local
        command: ["{{probe_dir}}/bin/docs-mcp", stdio]
        environment:
          DOCS_API_KEY: "${DOCS_API_KEY}"
        cwd: "{{probe_dir}}/work"
      search:
        type: remote
        url: https://example.test/mcp
        headers:
          Authorization: "Bearer ${EXAMPLE_API_KEY}"
""")
    assert entries == [
        {"name": "mcp/docs.json", "json": {
            "type": "local",
            # nested templates materialize at the generator's scope
            "command": ["/opt/probe/bin/docs-mcp", "stdio"],
            "environment": {"DOCS_API_KEY": "${DOCS_API_KEY}"},
            "cwd": "/opt/probe/work",
        }},
        {"name": "mcp/search.json", "json": {
            "type": "remote",
            "url": "https://example.test/mcp",
            "headers": {"Authorization": "Bearer ${EXAMPLE_API_KEY}"},
        }},
    ]


def test_collection_coexists_with_shorthand() -> None:
    # Empty-string argv is legal past the executable word.
    entries = run_gen_mcp("""    MCP_COMMAND: [main-mcp]
    MCP_SERVERS:
      extra:
        type: local
        command: [extra-mcp, ""]
""")
    assert entries == [
        {"name": "mcp.json", "json": {"type": "local", "command": ["main-mcp"]}},
        {"name": "mcp/extra.json",
         "json": {"type": "local", "command": ["extra-mcp", ""]}},
    ]


def test_mcp_arg_values_render_literally() -> None:
    # Declared mcp_arg_* values are connection data rendered from ENV, not
    # synthesized ${MCP_ARG_*} references — the OpenCode consumer no longer
    # sources producer env.export, so synthesized refs would dangle. An
    # explicit ${VAR} value stays a runtime reference; empty omits the flag.
    entries = run_gen_mcp("""    MCP_COMMAND: [probe-mcp]
    ENV:
      mcp_arg_channel: "dev"
      mcp_arg_user_data_dir: "{{probe_dir}}/var/profile"
      mcp_arg_headless: ""
      mcp_arg_token: "${MCP_TOKEN}"
""")
    assert entries == [{
        "name": "mcp.json",
        "json": {"type": "local", "command": [
            "probe-mcp",
            "--channel=dev",
            "--user-data-dir=/opt/probe/var/profile",
            "--token=${MCP_TOKEN}",
        ]},
    }]


def test_chrome_devtools_materialization() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="render-cdt-", dir=SCRATCH) as tmp:
        directory = Path(tmp)
        deployment = render_playbook("chrome-devtools-mcp.src.pb", directory)
        record = json.loads((deployment / "etc/mcp.json").read_text())
        assert record.pop("type") == "local"
        command = record["command"]
        assert command[0] == "chrome-devtools-mcp"
        # Static channel/profile/log/viewport args arrive as literals.
        assert "--channel=dev" in command
        assert f"--user-data-dir={deployment}/var/profile" in command
        assert f"--log-file={directory}/log/chrome-devtools-mcp-git/chrome-devtools.log" in command
        assert "--viewport=1024x1356" in command
        assert "--category-performance=true" in command
        assert "--category-network=true" in command
        # Empty-value flags are omitted; no synthesized env references remain.
        assert "--headless" not in command and "--isolated" not in command
        assert "--proxy-server" not in command
        assert "${MCP_ARG_" not in json.dumps(record)


def test_boolean_env_with_local_command() -> None:
    # beads-style `ENV: True` must not crash mcp_arg_* synthesis (the ENV
    # mapping walk guarded only undefined ENV before).
    entries = run_gen_mcp("""    MCP_COMMAND: [probe-mcp]
    ENV: True
""")
    assert entries == [
        {"name": "mcp.json", "json": {"type": "local", "command": ["probe-mcp"]}},
    ]


def test_empty_headers_are_dropped() -> None:
    entries = run_gen_mcp("""    MCP_URL: https://example.test/mcp
    MCP_HEADERS: {}
""")
    assert entries == [
        {"name": "mcp.json", "json": {"type": "remote", "url": "https://example.test/mcp"}},
    ]


def test_shorthand_validation() -> None:
    run_gen_mcp_fails(
        "    MCP_COMMAND: [probe-mcp]\n    MCP_URL: https://example.test/mcp\n",
        "MCP_COMMAND and MCP_URL are both defined")
    run_gen_mcp_fails(
        "    MCP_COMMAND: probe-mcp\n", "MCP_COMMAND must be a list of argv strings")
    run_gen_mcp_fails(
        '    MCP_COMMAND: [probe-mcp, 42]\n', "MCP_COMMAND entries must be strings")
    run_gen_mcp_fails(
        '    MCP_COMMAND: ["", arg]\n', "MCP_COMMAND executable (first entry) must not be empty")
    run_gen_mcp_fails(
        "    MCP_COMMAND: [probe-mcp]\n    MCP_HEADERS: {X: y}\n",
        "MCP_HEADERS is remote-connection data")
    run_gen_mcp_fails(
        "    MCP_URL: https://example.test/mcp\n    MCP_ENV: [A]\n",
        "MCP_ENV is local-connection data")
    run_gen_mcp_fails(
        "    MCP_URL: https://example.test/mcp\n    MCP_HEADERS: {X: 42}\n",
        "MCP_HEADERS values must be strings")
    run_gen_mcp_fails(
        "    MCP_COMMAND: [probe-mcp]\n    MCP_ENV: {A: 42}\n",
        "MCP_ENV mapping values must be strings")


def test_collection_validation() -> None:
    run_gen_mcp_fails(
        "    MCP_SERVERS: [probe]\n", "MCP_SERVERS must be a mapping")
    run_gen_mcp_fails("""    MCP_SERVERS:
      probe:
        type: local
        command: [probe-mcp]
        url: https://example.test/mcp
""", "command and url are mutually exclusive")
    run_gen_mcp_fails("""    MCP_SERVERS:
      probe:
        command: [probe-mcp]
""", "type is required")
    run_gen_mcp_fails("""    MCP_SERVERS:
      probe:
        type: remote
        url: https://example.test/mcp
        enabled: true
""", "type and connection data only")
    run_gen_mcp_fails("""    MCP_SERVERS:
      probe:
        type: local
        url: https://example.test/mcp
""", "local records need command")
    run_gen_mcp_fails("""    MCP_SERVERS:
      probe:
        type: remote
        command: [probe-mcp]
""", "remote records need url")
    run_gen_mcp_fails("""    MCP_SERVERS:
      probe:
        type: local
        command: [probe-mcp]
        headers: {X: y}
""", "headers are remote-connection data")
    run_gen_mcp_fails("""    MCP_SERVERS:
      probe:
        type: remote
        url: https://example.test/mcp
        environment: {A: b}
""", "environment is local-connection data")
    run_gen_mcp_fails("""    MCP_SERVERS:
      probe:
        type: remote
        url: https://example.test/mcp
        cwd: /tmp
""", "cwd is local-connection data")
    run_gen_mcp_fails("""    MCP_SERVERS:
      probe:
        type: local
        command: probe-mcp
""", "command must be a list of argv strings")
    run_gen_mcp_fails("""    MCP_SERVERS:
      probe:
        type: local
        command: [probe-mcp, 42]
""", "command entries must be strings")
    run_gen_mcp_fails("""    MCP_SERVERS:
      probe:
        type: local
        command: ["", arg]
""", "command executable (first entry) must not be empty")
    run_gen_mcp_fails("""    MCP_SERVERS:
      probe:
        type: local
        command: [probe-mcp]
        environment: [A]
""", "environment must be a mapping")
    run_gen_mcp_fails("""    MCP_SERVERS:
      probe:
        type: local
        command: [probe-mcp]
        environment: {A: 42}
""", "environment values must be strings")
    run_gen_mcp_fails("""    MCP_SERVERS:
      probe:
        type: remote
        url: https://example.test/mcp
        headers: {Authorization: 42}
""", "headers values must be strings")
    run_gen_mcp_fails("""    MCP_SERVERS:
      bad/name:
        type: local
        command: [probe-mcp]
""", "filename-safe")


def test_stale_collection_fact_does_not_reemit() -> None:
    # _mcp_servers is a set_fact that survives later generator invocations
    # (multi-subsystem materialization). A shorthand-only follow-up must not
    # reemit the prior producer's collection: the named tasks gate on the
    # authored MCP_SERVERS as well as the fact.
    with tempfile.TemporaryDirectory(prefix="compfuzor-mcp-stale-") as tmp:
        playbook = Path(tmp) / "render.pb"
        result_file = Path(tmp) / "result.json"
        playbook.write_text(f"""---
- hosts: all
  gather_facts: false
  vars:
    TYPE: probe-mcp
    ETC_FILES: []
  tasks:
    - ansible.builtin.import_tasks: {str(ROOT / 'tasks/compfuzor/gen_mcp.tasks')!r}
      vars:
        MCP_SERVERS:
          stale:
            type: local
            command: [stale-mcp]
    - ansible.builtin.import_tasks: {str(ROOT / 'tasks/compfuzor/gen_mcp.tasks')!r}
      vars:
        MCP_COMMAND: [probe-mcp]
    - ansible.builtin.copy:
        dest: {str(result_file)!r}
        content: "{{{{ ETC_FILES | to_json }}}}"
""", encoding="utf-8")
        result = subprocess.run(
            ["ansible-playbook", "-i", "localhost,", "-c", "local", str(playbook)],
            cwd=ROOT,
            env={**os.environ, "ANSIBLE_CONFIG": str(ROOT / "ansible.cfg")},
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, f"{result.stdout}\n{result.stderr}"
        # Import 1 legitimately emits its collection; import 2 (shorthand
        # only, MCP_SERVERS not authored there) must not reemit it — the
        # shorthand build prepends its record to the surviving ETC_FILES.
        assert json.loads(result_file.read_text()) == [
            {"name": "mcp.json", "json": {"type": "local", "command": ["probe-mcp"]}},
            {"name": "mcp/stale.json",
             "json": {"type": "local", "command": ["stale-mcp"]}},
        ]


def test_zai_producer() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="render-zai-", dir=SCRATCH) as tmp:
        deployment = render_playbook("zai-mcp.opt.pb", Path(tmp))
        assert (deployment / "etc/npm.txt").read_text().strip() == "@z_ai/mcp-server"
        vision = json.loads((deployment / "etc/mcp/z-vision.json").read_text())
        assert vision == {
            "type": "local", "command": ["zai-mcp-server"],
            "environment": {"Z_AI_API_KEY": "${Z_AI_API_KEY}", "Z_AI_MODE": "ZAI"},
        }
        for name, path in (
            ("z-search", "web_search_prime"),
            ("z-reader", "web_reader"),
            ("z-read", "zread"),
        ):
            record = json.loads((deployment / f"etc/mcp/{name}.json").read_text())
            assert record == {
                "type": "remote",
                "url": f"https://api.z.ai/api/mcp/{path}/mcp",
                "headers": {"Authorization": "Bearer ${Z_AI_API_KEY}"},
            }
        # No OpenCode-native activation fields, no envsubst writer leftovers.
        for record_file in (deployment / "etc/mcp").glob("*.json"):
            assert "enabled" not in record_file.read_text()
        assert not list((deployment / "etc").glob("*.json.envsubst"))
        assert not (deployment / "bin/install-opencode.sh").exists()


def test_otel_producer() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="render-otel-", dir=SCRATCH) as tmp:
        directory = Path(tmp)
        deployment = render_playbook("otel-mcp-server.src.pb", directory)
        # Invokes the project script upstream defines (pyproject.toml:
        # opentelemetry-mcp = opentelemetry_mcp.server:main, stdio default)
        # against the checked-out repo, not the deployment root; env names
        # follow src/opentelemetry_mcp/config.py (BACKEND_TYPE/BACKEND_URL).
        assert json.loads((deployment / "etc/mcp.json").read_text()) == {
            "type": "local",
            "command": ["uv", "run", "--project", str(deployment / "repo"),
                        "opentelemetry-mcp"],
            "environment": {
                "BACKEND_TYPE": "jaeger",
                "BACKEND_URL": "http://localhost:16686/",
            },
        }
        # uv sync and the cwd-dependent installer leftovers are gone.
        assert "uv sync --frozen" in (deployment / "bin/build.sh").read_text()
        assert not (deployment / "bin/config.sh").exists()
        assert not (deployment / "bin/install-opencode.sh").exists()
        assert not (deployment / "bin/env2mcp").exists()
        assert not (deployment / "etc/mcp/opencode-otel.json").exists()


def test_rustdocs_producer() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="render-rustdocs-", dir=SCRATCH) as tmp:
        directory = Path(tmp)
        deployment = render_playbook("rustdocs-mcp-server.src.pb", directory)
        assert json.loads(
            (deployment / "etc/mcp/rustdocs-pipewire.json").read_text()) == {
            "type": "local", "command": ["rustdocs_mcp_server", "pipewire"],
        }
        assert json.loads(
            (deployment / "etc/mcp/rustdocs-fuser.json").read_text()) == {
            "type": "local", "command": ["rustdocs_mcp_server", "fuser"],
        }
        assert (deployment / "etc/crates.txt").read_text() == "pipewire\nfuser\n"
        # OpenCode-native template machinery and installers are gone.
        assert not list((deployment / "etc").glob("opencode-*"))
        assert not (deployment / "bin/config.sh").exists()
        assert not (deployment / "bin/install-opencode.sh").exists()
        # install.sh links the binary the package actually builds
        # (Cargo.toml: package rustdocs_mcp_server, no custom bin), and
        # build-cache.sh passes parsed features safely as --features with a
        # quoted value (the old ${feature:+...} expanded an unset variable).
        install = (deployment / "bin/install.sh").read_text()
        assert "target/release/rustdocs_mcp_server" in install
        assert "cratedocs" not in install
        cache = (deployment / "bin/build-cache.sh").read_text()
        assert '--features "$features"' in cache
        assert "${feature" not in cache
        for script in (deployment / "bin").glob("*.sh"):
            assert subprocess.run(
                ["bash", "-n", str(script)]).returncode == 0, script

        # Features ride the record argv and the crates.txt second column
        # (fresh tree: renders never prune previously written artifacts).
        with tempfile.TemporaryDirectory(prefix="render-rustdocs-feat-", dir=SCRATCH) as tmp2:
            deployment = render_playbook("rustdocs-mcp-server.src.pb", Path(tmp2),
                                         CRATES=[{"name": "tokio", "features": "runtime,fs"}])
            assert json.loads(
                (deployment / "etc/mcp/rustdocs-tokio.json").read_text()) == {
                "type": "local",
                "command": ["rustdocs_mcp_server", "tokio", "--features", "runtime,fs"],
            }
            assert (deployment / "etc/crates.txt").read_text() == "tokio runtime,fs\n"
            assert not (deployment / "etc/mcp/rustdocs-pipewire.json").exists()


def test_context7_producer() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="render-context7-", dir=SCRATCH) as tmp:
        directory = Path(tmp)
        deployment = render_playbook("context7.src.pb", directory)
        # Credential-free default: bare remote record, no auth header.
        assert json.loads((deployment / "etc/mcp.json").read_text()) == {
            "type": "remote", "url": "https://mcp.context7.com/mcp",
        }
        # The hosted endpoint needs no local npm install.
        assert not (deployment / "bin/install.sh").exists()

        render_playbook("context7.src.pb", directory, CONTEXT7_AUTHENTICATED=True)
        record = json.loads((deployment / "etc/mcp.json").read_text())
        assert record == {
            "type": "remote", "url": "https://mcp.context7.com/mcp",
            "headers": {"Authorization": "Bearer ${CONTEXT7_API_KEY}"},
        }
        # The key reference stays a literal for runtime expansion.
        assert "${CONTEXT7_API_KEY}" in (deployment / "etc/mcp.json").read_text()


if __name__ == "__main__":
    test_collection_renders_named_records()
    test_collection_coexists_with_shorthand()
    test_mcp_arg_values_render_literally()
    test_boolean_env_with_local_command()
    test_empty_headers_are_dropped()
    test_shorthand_validation()
    test_collection_validation()
    test_stale_collection_fact_does_not_reemit()
    test_chrome_devtools_materialization()
    test_zai_producer()
    test_otel_producer()
    test_rustdocs_producer()
    test_context7_producer()
    print("ok: MCP_SERVERS collection, validation, and migrated producers")
