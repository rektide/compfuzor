#!/usr/bin/env python3
"""Real task-scope compilation, merge_subsys wiring, and user-lane composition."""

import json
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent/environment-d"


def test_environment_d_generation():
    SCRATCH.mkdir(parents=True, exist_ok=True)
    (SCRATCH / "README.md").write_text("# environment.d scratch\n\nIsolated staging, homes, and Ansible fixtures; never the live account's config.\n")
    with tempfile.TemporaryDirectory(prefix="ansible-", dir=SCRATCH) as directory:
        tmp = Path(directory)
        for bypass in (False, True):
            output = tmp / f"result-{bypass}.json"
            playbook = tmp / "probe.pb"
            play = [{"hosts": "all", "gather_facts": False, "vars": {
                "TYPE": "probe", "NAME": "environment-d-probe", "DIR": str(tmp / "deploy"),
                "ETC": str(tmp / "deploy/etc"), "ENVIRONMENT_D_BYPASS": bypass,
                "ETC_FILES": [], "ETC_DIRS": [], "BINS": [],
                "probe_value": "resolved nested value",
                "ENVIRONMENT_D": {"60-probe.conf": {"env": {"CF_ENV_PROBE": "{{ probe_value }}"}}},
            }, "tasks": [
                {"include_defaults": {"file": str(ROOT / "vars/common.yaml")}},
                {"import_tasks": str(ROOT / "tasks/compfuzor/gen_environment_d.tasks")},
                {"copy": {"dest": str(output), "content": "{{ {'files': ETC_FILES, 'dirs': ETC_DIRS, 'bins': BINS, 'composers': BINS | bin_composers} | to_nice_json }}"}},
            ]}]
            playbook.write_text(json.dumps(play))
            result = subprocess.run(["ansible-playbook", "-i", "localhost,", "-c", "local", str(playbook)],
                                    cwd=ROOT, env=os.environ | {"ANSIBLE_CONFIG": str(ROOT / "ansible.cfg")}, capture_output=True, text=True)
            assert result.returncode == 0, result.stdout + result.stderr
            payload = json.loads(output.read_text())
            if bypass:
                assert not any(payload.values()), payload
            else:
                assert 'CF_ENV_PROBE="resolved nested value"' in payload["files"][0]["content"]
                assert payload["dirs"] == ["environment.d"]
                assert len(payload["bins"]) == 2
                for action in ("install", "uninstall"):
                    compositor = next(item for item in payload["composers"] if item["name"] == f"{action}-user.sh")
                    assert compositor["run_all"] == [f"{action}-environment-d.sh"]
                assert not (tmp / "deploy/etc/environment.d").exists()  # generator is pure


def test_observed_xdg_inheritance():
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="observed-", dir=SCRATCH) as directory:
        tmp = Path(directory)
        output = tmp / "observed.json"
        inherited = str(tmp / "inherited-data")
        (tmp / "vars").symlink_to(ROOT / "vars", target_is_directory=True)
        playbook = tmp / "observed.pb"
        playbook.write_text(json.dumps([{
            "hosts": "all", "gather_facts": True,
            "vars": {"TYPE": "probe", "NAME": "probe", "type": "etc", "DIR": str(tmp / "deploy"), "USERMODE": False},
            "tasks": [
                {"import_tasks": str(ROOT / "tasks/compfuzor/vars_base.tasks")},
                {"copy": {"dest": str(output), "content": "{{ {'data': XDG_DATA_HOME} | to_nice_json }}"}},
            ],
        }]))
        result = subprocess.run(["ansible-playbook", "-i", "localhost,", "-c", "local", str(playbook)],
                                cwd=ROOT, env=os.environ | {"ANSIBLE_CONFIG": str(ROOT / "ansible.cfg"), "XDG_DATA_HOME": inherited},
                                capture_output=True, text=True)
        assert result.returncode == 0, result.stdout + result.stderr
        assert json.loads(output.read_text())["data"] == inherited


if __name__ == "__main__":
    test_environment_d_generation()
    test_observed_xdg_inheritance()
    print("ok: environment.d nested rendering, subsystem bypass, and user-only install/uninstall composition")
    print("ok: vars_base observes inherited XDG_DATA_HOME without deployment")
