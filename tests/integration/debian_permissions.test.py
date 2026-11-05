#!/usr/bin/env python3
"""Render and exercise Debian root-directory permissions only in scratch."""

from __future__ import annotations

import grp
import json
import os
from pathlib import Path
import stat
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]


def test_permissions() -> None:
    scratch = ROOT / ".test-agent/debian-permissions"
    scratch.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=scratch) as temporary:
        root = Path(temporary)
        deployment = root / "deploy"
        existing = root / "existing directory"
        missing = root / "new directory"
        existing.mkdir(mode=0o750)
        existing.chmod(0o2750)
        child = existing / "untouched"
        child.write_text("preserved\n")
        child.chmod(0o640)
        before = existing.stat()
        child_before = child.stat()
        group = grp.getgrgid(os.getgid()).gr_name
        extra = {
            "DIR": str(deployment), "ETC": str(deployment / "etc"),
            "BINS_DIR": str(deployment / "bin"),
            "debian_write_group": group,
            "debian_write_dirs": [str(existing), str(missing)],
            "BINS_RUN_BYPASS": True, "PKGS_BYPASS": True,
            "APT_BYPASS": True, "GLOBAL_BINS_BYPASS": True,
        }
        env = os.environ | {"ANSIBLE_CONFIG": str(ROOT / "ansible.cfg")}
        rendered = subprocess.run(
            ["ansible-playbook", "-i", "localhost,", "-c", "local", "debian-permissions.opt.pb", "-e", json.dumps(extra)],
            cwd=ROOT, env=env, text=True, capture_output=True,
        )
        assert rendered.returncode == 0, rendered.stdout + rendered.stderr
        shim = root / "shim"
        shim.mkdir()
        (shim / "sudo").write_text(
            '#!/bin/bash\nset -eu\n'
            'case "${@: -1}" in "$PERMS_TEST_ROOT"/*) ;; *) exit 99 ;; esac\n'
            'printf "called\\n" >> "$PERMS_TEST_ROOT/sudo.log"\n'
            'exec "$@"\n'
        )
        (shim / "sudo").chmod(0o755)
        env |= {"PATH": f"{shim}:{env['PATH']}", "PERMS_TEST_ROOT": str(root), "ENV_BYPASS": "1"}
        helper = deployment / "bin/install-permissions.sh"

        def run(*args: str) -> subprocess.CompletedProcess[str]:
            return subprocess.run([str(helper), *args], cwd=ROOT, env=env, text=True, capture_output=True)

        dry = run("--dry-run")
        assert dry.returncode == 0 and "would run: install" in dry.stdout, dry.stderr
        assert not missing.exists() and not (root / "sudo.log").exists()
        assert existing.stat().st_mode == before.st_mode
        assert run("--check").returncode == 1
        assert run("--group", "compfuzor-nonexistent-test-group", "--dry-run").returncode == 2
        assert run("--dry-run", "relative/path").returncode == 2
        # Validate all arguments before applying even the first directory.
        assert run(str(missing), str(child)).returncode == 2
        assert not missing.exists()
        applied = run()
        assert applied.returncode == 0, applied.stderr
        assert run("--check").returncode == 0
        assert stat.S_IMODE(existing.stat().st_mode) == stat.S_IMODE(before.st_mode) | stat.S_IWGRP
        assert existing.stat().st_uid == before.st_uid
        assert existing.stat().st_gid == os.getgid()
        assert child.stat().st_mode == child_before.st_mode
        assert child.read_text() == "preserved\n"
        # A repeat is a no-op, including no additional privilege requests.
        log = root / "sudo.log"
        calls = log.read_bytes() if log.exists() else b""
        assert run().returncode == 0
        assert (log.read_bytes() if log.exists() else b"") == calls
        link = root / "directory link"
        link.symlink_to(existing, target_is_directory=True)
        assert run("--check", str(link)).returncode == 0


if __name__ == "__main__":
    test_permissions()
    print("ok: Debian permissions helper")
