#!/usr/bin/env python3
"""Isolated real Ansible renders and LINKS publication; never use live udev/sudo."""

import json
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent/udev"
ENV = os.environ | {"ANSIBLE_CONFIG": str(ROOT / "ansible.cfg")}


def run(command, *, env=ENV, success=True):
    result = subprocess.run(command, cwd=ROOT, env=env, capture_output=True, text=True)
    assert (result.returncode == 0) == success, result.stdout + result.stderr
    return result


def test_consumers(tmp):
    stubs = tmp / "tripwires"
    stubs.mkdir()
    for name in ("sudo", "udevadm"):
        stub = stubs / name
        stub.write_text('#!/bin/sh\necho "unexpected privileged/live command" >&2\nexit 98\n')
        stub.chmod(0o755)
    for playbook, names, subsystem in (
        ("sensel-morph-liberation.src.pb", ["71-sensel-morph.rules"], "tty"),
        ("kfreestyle2d.src.pb", ["71-kfreestyle2d.rules"], "hidraw"),
        ("surface-dial.src.pb", ["10-surface-dial.rules", "10-uinput.rules"], "hidraw"),
    ):
        deploy = tmp / playbook
        rules_dir = tmp / f"rules-{playbook}"
        (deploy / "src").mkdir(parents=True)  # offline checkout exposure target
        extra = {
            "DIR": str(deploy), "PREFIX_DIR": str(tmp), "USER": "",
            "ETC": str(deploy / "etc"), "SRC": str(deploy / "src"),
            "BINS_DIR": str(deploy / "bin"), "UDEV_RULES_DIR": str(rules_dir),
            "REPO_BYPASS": True, "PKGS_BYPASS": True, "APT_BYPASS": True,
            "MODULES_BYPASS": True, "GLOBAL_BINS_BYPASS": True,
            "SYSTEMD_THUNK_BYPASS": True, "BINS_RUN_BYPASS": True,
            "FS_SRCS_BYPASS": True,
        }
        run(["ansible-playbook", "-i", "localhost,", "-c", "local", playbook, "-e", json.dumps(extra)])
        assert not rules_dir.exists(), "render must not publish rules"
        plan = json.loads((deploy / "links.json").read_text())
        rules = [row for row in plan["links"] if row["dest"].startswith(str(rules_dir) + "/")]
        assert {Path(row["dest"]).name for row in rules} == set(names)
        for row in rules:
            assert row["compose"] is False and row["policy"] == "replace" and row["scope"] == "system"
            assert row["src"] == str(deploy / "etc" / Path(row["dest"]).name)
            assert Path(row["src"]).stat().st_mode & 0o777 == 0o644
        for script in (deploy / "bin").glob("*.sh"):
            if script.read_text().startswith("#!/bin/bash"):
                run(["bash", "-n", str(script)])
        install = (deploy / "bin/install.sh").read_text()
        assert '"$DIR/bin/install-udev.sh"' in install
        assert '"$DIR/bin/apply-udev.sh"' not in install
        apply = (deploy / "bin/apply-udev.sh").read_text()
        assert f"--subsystem-match={subsystem}" in apply
        assert apply.index("control --reload-rules") < apply.index("trigger --action=add")
        assert '"$DIR/bin/apply-udev.sh"' in (deploy / "bin/apply.sh").read_text()

        # Ordinary LINKS status tracks rules; publication selects only these IDs,
        # not the user units or other link records also present in the deployment.
        runtime_env = ENV | {"ENV_BYPASS": "1", "DIR": "/foreign/deployment", "PATH": f'{stubs}:{ENV["PATH"]}'}
        leaf = str(deploy / "bin/install-udev.sh")
        for bypass in ("COMPFUZOR_UDEV_BYPASS", "COMPFUZOR_UDEV_INSTALL_BYPASS", "COMPFUZOR_LINK_BYPASS"):
            run([leaf], env=runtime_env | {bypass: "1"})
            assert not rules_dir.exists()
        run([leaf], env=runtime_env)
        run([leaf], env=runtime_env)  # idempotent
        for row in rules:
            assert Path(row["dest"]).is_symlink() and str(Path(row["dest"]).readlink()) == row["src"]
        for row in plan["links"]:
            if row["dest"].startswith(str(rules_dir) + "/"):
                continue
            # Do not inspect or act on live destinations. Their absence from the
            # install-udev selector is the boundary being tested.
            assert row["id"] not in (deploy / "bin/install-udev.sh").read_text()
        # Disarm apply through both broad and nested guards; no udevadm available
        # in this fixture is ever invoked.
        for bypass in ("COMPFUZOR_UDEV_BYPASS", "COMPFUZOR_UDEV_APPLY_BYPASS"):
            run([str(deploy / "bin/apply.sh")], env=runtime_env | {bypass: "1"})


def test_task_contract(tmp):
    for label, overrides in (
        ("active", {}), ("user", {"USERMODE": True}),
        ("bypass", {"UDEV_BYPASS": True, "UDEV_RULES": "invalid and intentionally bypassed"}),
        ("empty", {"UDEV_RULES": [], "UDEV_TRIGGERS": []}),
        ("invalid", {"UDEV_RULES": [{"name": "../outside.rules", "content": "bad"}]}),
    ):
        output = tmp / f"{label}.json"
        playbook = tmp / f"{label}.pb"
        variables = {
            "TYPE": "probe", "NAME": "udev-probe", "DIR": str(tmp / "deploy"),
            "ETC": str(tmp / "deploy/etc"), "ETC_FILES": [], "LINKS": [], "BINS": [],
            "probe_name": "71-probe.rules", "probe_subsystem": "tty",
            "UDEV_RULES": [{"name": "{{ probe_name }}", "content": 'SUBSYSTEM=="{{ probe_subsystem }}"\n'}],
            "UDEV_TRIGGERS": [{"subsystem": "{{ probe_subsystem }}"}],
        } | overrides
        playbook.write_text(json.dumps([{"hosts": "all", "gather_facts": False, "vars": variables, "tasks": [
            {"include_defaults": {"file": str(ROOT / "vars/common.yaml")}},
            {"import_tasks": str(ROOT / "tasks/compfuzor/gen_udev.tasks")},
            {"copy": {"dest": str(output), "content": "{{ {'files': ETC_FILES, 'links': LINKS, 'bins': BINS} | to_nice_json }}"}},
        ]}]))
        run(["ansible-playbook", "-i", "localhost,", "-c", "local", str(playbook)], success=label != "invalid")
        if label == "invalid":
            assert not output.exists()
            continue
        payload = json.loads(output.read_text())
        if label in ("bypass", "empty"):
            assert not any(payload.values())
        else:
            assert payload["files"][0]["name"] == "71-probe.rules"
            assert payload["files"][0]["content"] == 'SUBSYSTEM=="tty"\n'
            assert all(row["scope"] == "system" for row in payload["links"])
            assert all(row["run"] is False and row["origin_subsystems"] == ["udev"] for row in payload["bins"])
            assert "--subsystem-match=tty" in payload["bins"][1]["content"]


if __name__ == "__main__":
    SCRATCH.mkdir(parents=True, exist_ok=True)
    (SCRATCH / "README.md").write_text("# udev scratch\n\nIsolated renders and rules directories; never publish to /etc or run live udevadm.\n")
    with tempfile.TemporaryDirectory(prefix="render-", dir=SCRATCH) as directory:
        test_task_contract(Path(directory))
        test_consumers(Path(directory))
    print("ok: udev task-scope templates, bypass, validation, three consumer renders, and isolated LINKS installation")
