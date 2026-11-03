#!/usr/bin/env python3
"""Render the actual manager/child playbooks and exercise the CONFIG receiver."""

from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import tempfile
import uuid


ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent" / "sidepkg"


def run(argv: list[str], *, cwd: Path = ROOT, check: bool = True) -> subprocess.CompletedProcess[str]:
    env = os.environ.copy()
    env["ANSIBLE_CONFIG"] = str(ROOT / "ansible.cfg")
    # A calling deployment must not re-root either of these deployments.
    env.pop("DIR", None)
    result = subprocess.run(argv, cwd=cwd, env=env, text=True, capture_output=True)
    if check and result.returncode:
        raise AssertionError(f"{argv}\n{result.stdout}\n{result.stderr}")
    return result


def render(playbook: str, options: dict[str, object]) -> None:
    variables = {
        "BECOME": False,
        "PKGS_BYPASS": True,
        "APT_BYPASS": True,
        "SYSTEMD_THUNK_BYPASS": True,
        "BINS_RUN_BYPASS": True,
        "GLOBAL_BINS_BYPASS": True,
        "LINKS_BYPASS": True,
        **options,
    }
    run(["ansible-playbook", "-i", "localhost,", "-c", "local", playbook,
         "-e", json.dumps(variables)])


def test_standalone_default_preflight() -> None:
    # Run the actual early base initialization and collision preflight only.
    # No deployment tasks execute, and neither test creates anything under /opt.
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="preflight-", dir=SCRATCH) as tmp:
        instance = f"preflight-{uuid.uuid4().hex}"
        for options, prefix in (
            ({}, Path("/opt")),
            ({"USERMODE": True, "HOMEDIR": tmp}, Path(tmp) / ".local/opt"),
        ):
            variables = {"INSTANCE": instance, "BECOME": False, **options}
            result = run([
                "ansible-playbook", "-i", "localhost,", "-c", "local", "sysext.opt.pb",
                "-e", json.dumps(variables), "--check", "--tags", "sidepkg-preflight",
                "--skip-tags", "always", "-v",
            ])
            expected = prefix / "sidepkg-main/var" / f"sysext-{instance}"
            assert f'"DIR": "{expected}"' in result.stdout, result.stdout
            assert "TASK [Inspect standalone exposure]" in result.stdout
            assert "TASK [Refuse a foreign standalone exposure]" in result.stdout
            assert "TASK [Expose standalone instance]" not in result.stdout


def test_sidepkg_render() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="render-", dir=SCRATCH) as tmp:
        scratch = Path(tmp)
        prefix = scratch / "opt space"
        manager = prefix / "sidepkg-main"
        child = manager / "var/sysext-ttf-hack-nerd"
        options = {
            "OPTS_DIR": str(prefix),
            "SIDEPKG_PACKAGES": ["extra-3.9/ttf-hack-nerd"],
            "SIDEPKG_COMPFUZOR_ROOT": str(ROOT),
        }
        render("sidepkg.opt.pb", options)
        assert (manager / "etc").is_dir() and not (manager / "etc").is_symlink()
        assert (manager / "var").is_dir()
        config = json.loads((manager / "etc/sidepkg.json").read_text())
        assert config == {"instancesRoot": str(manager / "var"), "exposureRoot": str(prefix), "compfuzor": str(ROOT)}
        for name in ("assemble-sysext", "assemble-sysext.ts", "package.py", "config-assemble.sh"):
            assert os.access(manager / "bin" / name, os.X_OK), name
        run([str(manager / "bin/assemble-sysext"), "--help"], cwd=scratch)

        # An independently maintained ask joins playbook asks through CONFIG.
        contributed = manager / "etc/packages.d/60-extra.conf"
        contributed.write_text("# another declared instance\nttf-nerd-fonts-symbols\n")
        assemble = [str(manager / "bin/config-assemble.sh"), "--context", "canonical", "packages"]
        run(assemble, cwd=scratch)
        asks = [line.strip() for line in (manager / "etc/packages.txt").read_text().splitlines()
                if line.strip() and not line.lstrip().startswith("#")]
        assert asks == ["extra-3.9/ttf-hack-nerd", "ttf-nerd-fonts-symbols"], asks

        # A re-render updates only the declared seed, preserving other asks.
        render("sidepkg.opt.pb", {**options, "SIDEPKG_PACKAGES": ["ttf-hack-nerd"]})
        assert contributed.read_text().endswith("ttf-nerd-fonts-symbols\n")
        run(assemble, cwd=scratch)
        assert "extra-3.9/" not in (manager / "etc/packages.txt").read_text()

        child_options = {
            "OPTS_DIR": str(prefix),
            "INSTANCE": "ttf-hack-nerd",
            "SIDEPKG_MANAGER_DIR": str(manager),
            "SIDEPKG_PACKAGE": "extra-3.9/ttf-hack-nerd",
        }
        render("sysext.opt.pb", child_options)
        assert (child / "var").is_dir()
        assert (prefix / "sysext-ttf-hack-nerd").resolve() == child
        run([str(prefix / "sysext-ttf-hack-nerd/bin/assemble-sysext"), "--help"], cwd=scratch)
        render("sysext.opt.pb", child_options)  # existing correct link is idempotent
        assert not (child / "var/current").exists(), "render must not build or activate a package"
        assert json.loads((child / "etc/package.json").read_text()) == {
            "package": "extra-3.9/ttf-hack-nerd",
            "instance": "ttf-hack-nerd",
            "manager": str(manager),
        }
        wrapper = (child / "bin/assemble-sysext").read_text()
        assert str(manager / "bin/assemble-sysext") in wrapper
        assert "extra-3.9/ttf-hack-nerd" in wrapper


if __name__ == "__main__":
    test_standalone_default_preflight()
    test_sidepkg_render()
    print("sidepkg manager/config/child render passed")
