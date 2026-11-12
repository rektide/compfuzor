#!/usr/bin/env python3
"""udev declaration validation, shell quoting, and explicit activation boundaries."""

import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from ansible.errors import AnsibleFilterError

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "library/filter_plugins"))
from udev import udev_compile

RULE = {"name": "71-probe.rules", "content": 'SUBSYSTEM=="tty", TAG+="uaccess"\n'}


def rejects(rules, triggers=None, **kwargs):
    try:
        udev_compile(rules, [] if triggers is None else triggers, kwargs.get("etc", "/fixture/etc"),
                     kwargs.get("rules_dir", "/etc/udev/rules.d"))
    except AnsibleFilterError:
        return
    raise AssertionError(f"accepted invalid declaration: {rules!r}, {triggers!r}, {kwargs!r}")


def test_validation():
    assert udev_compile([], [], "/fixture/etc") == {"files": [], "links": [], "bins": []}
    for rules in (None, False, {}, "rule", ["rule"], [RULE, RULE], [{}],
                  [RULE | {"name": "../71-probe.rules"}], [RULE | {"name": "/71-probe.rules"}],
                  [RULE | {"name": "probe"}], [RULE | {"name": "71-a,b.rules"}],
                  [RULE | {"content": ""}], [RULE | {"content": False}],
                  [RULE | {"content": "a\x00b"}], [RULE | {"src": "rules"}],
                  [RULE | {"raw": True}], [RULE | {"mode": "0666"}],
                  [{"name": "71-probe.rules", "src": ""}],
                  [{"name": "71-probe.rules", "src": "rules", "raw": "yes"}]):
        rejects(rules)
    for triggers in ("tty", {}, ["tty"], [{}], [{"action": "add"}],
                     [{"subsystem": ""}], [{"subsystem": False}],
                     [{"subsystem": "tty\n"}], [{"subsystem": "tty", "action": "typo"}],
                     [{"subsystem": "tty", "typo": True}], [{"path": "/tmp/device"}],
                     [{"path": "/sys/../tmp/device"}], [{"path": "/sys"}]):
        rejects([RULE], triggers)
    rejects([RULE], etc="relative")
    rejects([RULE], rules_dir="/etc/../etc/udev")
    compiled = udev_compile([RULE, {"name": "72-source.rules", "src": "rules", "raw": True}], [], "/fixture/etc")
    assert all(row["mode"] == "0644" for row in compiled["files"])
    assert all(row["scope"] == "system" and row["policy"] == "replace" and row["compose"] is False
               for row in compiled["links"])
    assert compiled["files"][0]["content"] == RULE["content"]
    assert all(row["run"] is False for row in compiled["bins"])
    assert "udevadm trigger" not in compiled["bins"][1]["content"]  # no declared triggers = reload only
    assert [row["name"] for row in udev_compile([], [{"subsystem": "tty"}], "/fixture/etc")["bins"]] == ["apply-udev.sh"]


def test_script_boundaries():
    with tempfile.TemporaryDirectory(prefix="udev-unit-", dir="/tmp/opencode") as directory:
        tmp = Path(directory)
        (tmp / "bin").mkdir()
        log = tmp / "calls.jsonl"
        # Stub all privileged/live commands, including id for both uid branches.
        stub = '#!/usr/bin/env python3\nimport json, os, sys\nwith open(os.environ["UDEV_LOG"], "a") as f: f.write(json.dumps(sys.argv) + "\\n")\n'
        for name in ("udevadm", "links.mjs"):
            target = tmp / "bin" / name
            target.write_text(stub)
            target.chmod(0o755)
        for uid in ("0", "1000"):
            (tmp / "bin/id").write_text(f'#!/bin/sh\necho {uid}\n')
            (tmp / "bin/id").chmod(0o755)
            (tmp / "bin/sudo").write_text('#!/bin/sh\nexec "$@"\n')
            (tmp / "bin/sudo").chmod(0o755)
            triggers = [{"subsystem": "tty", "action": "add"},
                        {"property": "NAME=with spaces;$(touch nope)", "sysname": "hidraw*", "action": "change"},
                        {"path": "/sys/devices/virtual/misc/uinput", "action": "change"}]
            compiled = udev_compile([RULE], triggers, str(tmp / "etc"))
            env = os.environ | {"DIR": str(tmp), "UDEV_LOG": str(log), "PATH": f'{tmp / "bin"}:{os.environ["PATH"]}'}
            log.unlink(missing_ok=True)
            for row in compiled["bins"]:
                script = tmp / row["name"]
                script.write_text("#!/bin/bash\nset -euo pipefail\n" + row["content"])
                subprocess.run(["bash", "-n", str(script)], check=True)
                subprocess.run(["bash", str(script)], env=env, cwd=tmp, check=True)
            calls = [json.loads(line) for line in log.read_text().splitlines()]
            assert calls[0][1:] == ["apply", "--scope", "system", "--id", "system:/etc/udev/rules.d/71-probe.rules"]
            assert calls[1][1:] == ["control", "--reload-rules"]
            assert calls[2][1:] == ["trigger", "--action=add", "--subsystem-match=tty"]
            assert calls[3][1:] == ["trigger", "--action=change", "--property-match=NAME=with spaces;$(touch nope)", "--sysname-match=hidraw*"]
            assert calls[4][1:] == ["trigger", "--action=change", "/sys/devices/virtual/misc/uinput"]
            assert not (tmp / "nope").exists()
        (tmp / "bin/links.mjs").unlink()
        result = subprocess.run(["bash", str(tmp / "install-udev.sh")], env=env, capture_output=True, text=True)
        assert result.returncode != 0 and "LINKS_BYPASS" in result.stderr


if __name__ == "__main__":
    test_validation()
    test_script_boundaries()
    print("ok: udev validation, quoting, rule publication, reload-before-trigger, and privilege branches")
