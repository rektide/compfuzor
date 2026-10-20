#!/usr/bin/env python3
"""Render the Wuuk helpers and exercise them with fake DFU, never a camera.

Run: python3 tests/integration/wuuk_y0510.test.py
"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile

import yaml

ROOT = Path(__file__).resolve().parents[2]
FLASH_SIZE = 16 * 1024 * 1024


def test_workflow(tmp: Path) -> None:
    play = yaml.safe_load((ROOT / "wuuk-y0510.opt.pb").read_text())[0]
    for action in play["vars"]["BINS"]:
        assert not any(action.get(key) for key in ("run", "args", "become", "sudo"))
    deploy = tmp / "payload"
    variables = {
        "DIR": str(deploy), "ETC": str(deploy / "etc"),
        "BINS_DIR": str(deploy / "bin"), "USER": "",
        "PKGS_BYPASS": True, "APT_BYPASS": True,
        "MODULES_BYPASS": True, "BINS_RUN_BYPASS": True,
        "SYSTEMD_INSTALL_BYPASS": True, "SYSTEMD_THUNK_BYPASS": True,
        "GLOBAL_BINS_BYPASS": True, "LINKS_BYPASS": True,
    }
    result = subprocess.run(
        ["ansible-playbook", "-i", "localhost,", "-c", "local",
         "wuuk-y0510.opt.pb", "-e", json.dumps(variables)],
        cwd=ROOT, env=os.environ | {"ANSIBLE_CONFIG": str(ROOT / "ansible.cfg")},
        capture_output=True, text=True,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    for script in (deploy / "bin").glob("*.sh"):
        subprocess.run(["bash", "-n", str(script)], check=True)

    tool = tmp / "fake-dfu"
    log = tmp / "dfu.log"
    tool.write_text('''#!/usr/bin/env python3
import json, os, sys
from pathlib import Path
with open(os.environ["DFU_LOG"], "a") as stream:
    stream.write(json.dumps(sys.argv[1:]) + "\\n")
if "-r" in sys.argv:
    with open(sys.argv[sys.argv.index("-r") + 1], "wb") as stream:
        stream.truncate(int(os.environ.get("DFU_SIZE", "16777216")))
''')
    tool.chmod(0o755)
    environment = os.environ | {
        # A different deployment's inherited DIR must not redirect image staging.
        "DIR": str(tmp / "foreign-deployment"), "ENV_BYPASS": "1",
        "WUUK_DFU_BIN": str(tool),
        "WUUK_DFU_DEVICE": "2", "DFU_LOG": str(log),
    }

    def run(script: str, *args: str | Path, success: bool = True, **extra: str):
        result = subprocess.run(
            [str(deploy / "bin" / script), *map(str, args)], cwd=tmp,
            env=environment | extra, capture_output=True, text=True,
        )
        assert (result.returncode == 0) == success, result.stdout + result.stderr
        return result

    def calls() -> list[list[str]]:
        if not log.exists():
            return []
        return [json.loads(row) for row in log.read_text().splitlines()]

    image = tmp / "supplied aperto.bin"
    with image.open("wb") as stream:
        stream.truncate(FLASH_SIZE)
    digest = hashlib.sha256(image.read_bytes()).hexdigest()
    backup = tmp / "private stock.bin"

    run("prepare-image.sh", "unknown", image, digest, success=False)
    run("prepare-image.sh", "sc401ai", image, "bad", success=False)
    run(
        "prepare-image.sh", "sc401ai", "http://example.test/image", digest,
        success=False,
    )
    run("prepare-image.sh", "sc401ai", image, "1" * 64, success=False)
    small = tmp / "partition.bin"
    small.write_bytes(b"partition, not full firmware")
    run(
        "prepare-image.sh", "sc401ai", small,
        hashlib.sha256(small.read_bytes()).hexdigest(), success=False,
    )
    assert calls() == [], "preparation must not access any USB device"

    run("backup.sh", backup, success=False, DFU_SIZE="1024")
    assert not backup.exists()
    run("backup.sh", backup)
    assert backup.stat().st_size == FLASH_SIZE
    assert backup.stat().st_mode & 0o777 == 0o600
    assert Path(str(backup) + ".sha256").stat().st_mode & 0o777 == 0o600
    count = len(calls())
    run("backup.sh", backup, success=False)
    assert len(calls()) == count, "existing backups must not be touched"

    for sensor in ("sc401ai", "sc4336p"):
        run("prepare-image.sh", sensor, image, digest)
        staged = deploy / f"images/thingino-wuuk_y0510_t31x_{sensor}_ssv6158.bin"
        assert staged.stat().st_size == FLASH_SIZE
        assert len(calls()) == count
        assert "backup must be separate" in run(
            "flash.sh", sensor, staged, "--confirm-wuuk-y0510", success=False
        ).stderr
        linked_image = tmp / f"{sensor}-not-a-backup.bin"
        linked_image.hardlink_to(staged)
        assert "backup must be separate" in run(
            "flash.sh", sensor, linked_image, "--confirm-wuuk-y0510", success=False
        ).stderr
        run("flash.sh", sensor, backup, success=False)
        run(
            "flash.sh", sensor, tmp / "missing.bin", "--confirm-wuuk-y0510",
            success=False,
        )
        run("flash.sh", sensor, backup, "--confirm-wuuk-y0510")
        assert calls()[-1] == ["-i", "2", "-w", str(staged), "--verify"]
        count += 1
        # Failed preparation must preserve the last verified image.
        run("prepare-image.sh", sensor, image, "1" * 64, success=False)
        assert hashlib.sha256(staged.read_bytes()).hexdigest() == digest
        with staged.open("r+b") as stream:
            stream.write(b"tampered")
        run("flash.sh", sensor, backup, "--confirm-wuuk-y0510", success=False)
        assert len(calls()) == count

    run("flash.sh", "unknown", backup, "--confirm-wuuk-y0510", success=False)
    run("prepare-image.sh", "sc401ai", image, digest)
    with backup.open("r+b") as stream:
        stream.write(b"corrupt backup")
    run("flash.sh", "sc401ai", backup, "--confirm-wuuk-y0510", success=False)
    assert len(calls()) == count


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(
        prefix="wuuk-y0510-", dir="/tmp/opencode"
    ) as directory:
        test_workflow(Path(directory))
    print(
        "ok: real playbook render, both sensors, private backup, "
        "checksums, manual DFU write/verify"
    )
