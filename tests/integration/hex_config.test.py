#!/usr/bin/env python3
"""Render Hex's config declarations without touching the running app or its data."""

import json
import os
from pathlib import Path
import runpy
import subprocess
import tempfile

import yaml


ROOT = Path(__file__).resolve().parents[2]
generate = runpy.run_path(str(Path(__file__).with_name("config_definitions.test.py")))["generate"]
FAKE_HEX = '''#!/usr/bin/env python3
import json, os, sys
from pathlib import Path

state = Path(os.environ["HEX_FIXTURE"])
live = json.loads(state.read_text())
args = sys.argv[1:]
assert "--json" in args
match args[:2]:
    case ["settings", "list"]:
        print(json.dumps({"settings": live["settings"]}))
    case ["settings", "apply"]:
        assert args[2] == "-"
        patch = json.load(sys.stdin)
        assert not patch.keys() & {"labs.subtitle_export", "labs.movable_meeting_capsules"}
        for row in live["settings"]:
            if row["key"] in patch:
                row["value"] = patch[row["key"]]
        live["patches"].append(patch)
        state.write_text(json.dumps(live))
        print("{}")
    case ["vocabulary", "list"]:
        print(json.dumps({"entries": live["vocabulary"]}))
    case ["vocabulary", "add"]:
        assert args[-2] == "--" and args[-1] == "rektide"
        assert args[2] == "--sounds-like=wreck tide"
        live["vocabulary"][0]["sounds_like"].append("wreck tide")
        state.write_text(json.dumps(live))
        print("{}")
    case _:
        sys.exit(1)
'''


def test_hex_config():
    scratch = Path(os.environ.get("TMPDIR") or Path.home() / ".cache/opencode/tmp")
    with tempfile.TemporaryDirectory(prefix="hex-config-", dir=scratch) as path:
        base = Path(path)
        environment = {**os.environ, "ANSIBLE_CONFIG": str(ROOT / "ansible.cfg"), "TMPDIR": str(scratch),
                       "HEX_FIXTURE": str(base / "state.json")}

        def run(*argv, code=0):
            result = subprocess.run(argv, cwd=ROOT, env=environment, capture_output=True, text=True)
            assert result.returncode == code, (argv, result.returncode, result.stdout, result.stderr)
            return result.stdout

        fake_bin = base / "commands"
        fake_bin.mkdir()
        hex_bin = fake_bin / "hex"
        hex_bin.write_text(FAKE_HEX)
        hex_bin.chmod(0o755)
        environment["PATH"] = f"{fake_bin}:{environment['PATH']}"
        environment["GLOBAL_BINS_DIR"] = str(fake_bin)
        documents = base / "a documents folder $literal"
        xdg = fake_bin / "xdg-user-dir"
        xdg.write_text(f"#!/bin/sh\nprintf '%s\\n' '{documents}'\n")
        xdg.chmod(0o755)
        authored = yaml.safe_load((ROOT / "hex.src.pb").read_text())[0]["vars"]
        variables = {key: authored[key] for key in (
            "CONFIGS", "CONFIG_INSTALL_OWNER", "ETC_DIRS", "STATUSES", "HEX_VOCABULARY_FILE", "HEX_SETTINGS_DEFERRED_KEYS",
        )}
        variables.update(TYPE="hex", ansible_system="Linux", GLOBAL_BINS_DIR=str(fake_bin),
                         ETC_FILES=[item for item in authored["ETC_FILES"] if "json" in item])
        # Resolve the BINS templates after the fixture facts override common.yaml.
        leaves = [item for item in authored["BINS"]
                  if item["name"].startswith(("config_live", "hex-config", "status-hex", "apply-"))]
        leaves.append({"name": "status.sh", "src": "../status/status.sh", "deployment_rooted": True})
        root, _ = generate(base, variables, preliminary_tasks=[{"set_fact": {"BINS": leaves}}])
        bins = root / "bin"
        facets = root / "etc/settings-facets"
        staged = root / "etc/settings.json"
        assemble = (bins / "config-assemble.sh", "--context", "canonical")
        declared = json.loads(run(*assemble, "--stdout", "settings"))
        assert declared["history_retention"] == "forever" and declared["labs.keep_recordings"] is True
        assert declared["capture.media_days"] is None  # .json.example is inactive
        run(*assemble, "settings")
        before = staged.read_bytes()

        # Cover nested merge, literal shell-like data, desired null, and motion
        # of the desired hash between status and an explicit, selected apply.
        marker = base / "executed"
        override = facets / "99-local.json"
        prompt = f"Do not execute $(touch {marker}).\nUse $literal."
        override.write_text(json.dumps({"dictation_processing.default_mode": {
            "post_processing": {"prompt": prompt}}, "capture.media_days": 0}))
        desired = json.loads(run(*assemble, "--stdout", "settings"))
        assert desired["dictation_processing.default_mode"]["name"] == "Global"
        actual = {**declared, "history_retention": "week", "labs.subtitle_export": False,
                  "capture.media_days": False, "capture.bundle_days": 14, "unowned": True}
        state = Path(environment["HEX_FIXTURE"])
        state.write_text(json.dumps({"settings": [
            {"key": key, "value": value, "available": True, "writable": True,
             "kind": "path" if key.endswith("folder") else "test"}
            for key, value in actual.items()
        ], "patches": [], "vocabulary": [
            {"term": "Rektide", "sounds_like": ["reck tide", "preserve me"]},
            {"term": "unmanaged", "sounds_like": []},
        ]}))
        initial = state.read_bytes()
        status = bins / "status-hex-config.sh"
        apply = bins / "apply-settings.sh"
        assert f"--hex {hex_bin}" in status.read_text()
        audit = json.loads(run(status, "--json", "--unmanaged", code=1))
        items = {row["key"]: row for row in audit["items"]}
        assert items["capture.folder"]["desired"] == str(documents / "hex")
        assert items["history_retention"]["status"] == "drift", audit
        assert items["capture.media_days"]["status"] == "drift"  # false != 0
        assert items["labs.subtitle_export"]["status"] == "deferred"
        assert items["rektide"]["missing_spellings"] == ["wreck tide"]
        assert audit["unmanaged_settings"] == ["unowned"]
        assert state.read_bytes() == initial and staged.read_bytes() == before and not marker.exists()

        typo = facets / "98-typo.json"
        typo.write_text('{"history_retenton":"forever"}')
        assert "history_retenton" in run(apply, code=2)
        assert state.read_bytes() == initial
        run(apply, "history_retention")
        assert json.loads(state.read_text())["patches"] == [{"history_retention": "forever"}]
        typo.unlink()
        run(bins / "apply.sh")
        run(bins / "apply.sh")
        after = json.loads(state.read_text())
        assert len(after["patches"]) == 2  # repeated apply did not write
        patch = after["patches"][1]
        assert patch["capture.bundle_days"] is None
        assert patch["dictation_processing.default_mode"]["post_processing"]["prompt"] == prompt
        assert patch["capture.folder"] == str(documents / "hex")
        assert after["vocabulary"][0]["sounds_like"] == ["reck tide", "preserve me", "wreck tide"]
        assert after["vocabulary"][1]["term"] == "unmanaged"
        assert not marker.exists()
        run(status)
        run(*assemble, "settings")
        aggregate = run(bins / "status.sh")
        assert "=== status-hex-config.sh ===" in aggregate


if __name__ == "__main__":
    test_hex_config()
    print("ok: Hex facet assembly, live drift, selected and idempotent apply")
