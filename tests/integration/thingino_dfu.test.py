#!/usr/bin/env python3
"""Render DFU installers against tiny local archives; never use USB or sudo."""

from __future__ import annotations

import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[2]


def archive(path: Path, files: dict[str, bytes]) -> str:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tarfile.open(path, "w:gz") as output:
        for name, content in files.items():
            entry = tarfile.TarInfo(name)
            entry.size = len(content)
            entry.mode = 0o644
            output.addfile(entry, io.BytesIO(content))
    return hashlib.sha256(path.read_bytes()).hexdigest()


def render(playbook: str, deploy: Path, extra: dict) -> None:
    variables = {
        "DIR": str(deploy), "PREFIX_DIR": str(deploy.parent),
        "ETC": str(deploy / "etc"), "BINS_DIR": str(deploy / "bin"),
        "USER": "", "ARCH": "x86_64",
        "PKGS_BYPASS": True, "APT_BYPASS": True, "MODULES_BYPASS": True,
        "GLOBAL_BINS_BYPASS": True, "LINKS_BYPASS": True,
        "SYSTEMD_THUNK_BYPASS": True, "BINS_RUN_BYPASS": True,
        **extra,
    }
    result = subprocess.run(
        ["ansible-playbook", "-i", "localhost,", "-c", "local", playbook,
         "-e", json.dumps(variables)], cwd=ROOT,
        env=os.environ | {"ANSIBLE_CONFIG": str(ROOT / "ansible.cfg")},
        capture_output=True, text=True,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    for script in (deploy / "bin").glob("*.sh"):
        subprocess.run(["bash", "-n", str(script)], check=True)


def run(deploy: Path, command: str, *args: str, success: bool = True):
    result = subprocess.run(
        [str(deploy / "bin" / command), *args], cwd=deploy.parent,
        env=os.environ | {
            "DIR": str(deploy.parent / "foreign"), "ENV_BYPASS": "1",
        }, capture_output=True, text=True,
    )
    assert (result.returncode == 0) == success, result.stdout + result.stderr
    return result


def test_native(tmp: Path) -> None:
    deploy = tmp / "native"
    prefix = "thingino-dfu-linux-x86_64"
    fixture = b'#!/bin/sh\nprintf "fixture %s\\n" "$*"\n'
    package = deploy / "src" / f"{prefix}.tar.gz"
    digest = archive(package, {
        f"{prefix}/thingino-dfu": fixture, f"{prefix}/dfu-remote": fixture,
        f"{prefix}/firmware/dfu/t31x/spl.bin": b"loader fixture",
    })
    render("thingino-dfu-rs.opt.pb", deploy, {
        "THINGINO_DFU_NATIVE_ASSET_SHA": digest,
    })
    run(deploy, "install-dfu.sh")
    assert "fixture --help" in run(deploy, "thingino-dfu", "--help").stdout
    assert "fixture --help" in run(deploy, "dfu-remote", "--help").stdout
    assert (deploy / "dist" / prefix / "firmware/dfu/t31x/spl.bin").is_file()
    rule = deploy / "etc/udev/70-thingino-dfu.rules"
    assert rule.name < "73-seat-late.rules"
    text = rule.read_text()
    for vendor in ("a108", "601a"):
        assert f'ATTR{{idVendor}}=="{vendor}"' in text
    assert 'MODE="0660", TAG+="uaccess"' in text
    assert not (deploy / "etc/udev/99-thingino-dfu.rules").exists()
    assert "install-udev-rule.sh" not in (deploy / "bin/install.sh").read_text()
    package.write_bytes(b"corrupt archive")
    run(deploy, "install-dfu.sh", success=False)


def test_web_root(tmp: Path, *, usermode: bool = False) -> None:
    scope = "user" if usermode else "system"
    deploy = tmp / f"web-{scope}"
    web_root = tmp / f"custom document root {scope}"
    digest = archive(deploy / "src/thingino-dfu-web.tar.gz", {
        "thingino-dfu-web/index.html": b"fixture site",
        "thingino-dfu-web/wasm/engine.wasm": b"wasm fixture",
        "thingino-dfu-web/firmware/dfu/t31x/spl.bin": b"loader fixture",
    })
    render("thingino-webflash.srv.pb", deploy, {
        "THINGINO_DFU_WEB_ASSET_SHA": digest,
        "THINGINO_WEBFLASH_ROOT": str(web_root),
        "USERMODE": usermode, "HOMEDIR": str(tmp / "home"),
    })
    run(deploy, "install-webflash.sh")
    assert (web_root / "index.html").read_text() == "fixture site"
    assert (web_root / "wasm/engine.wasm").is_file()
    assert (web_root / "firmware/dfu/t31x/spl.bin").is_file()
    assert not (deploy / "thingino-dfu-web").exists()
    unit = (deploy / "etc/thingino-webflash.service").read_text()
    assert f"WorkingDirectory={web_root}" in unit
    assert "--bind 127.0.0.1 8080" in unit
    protection = "false" if usermode else "true"
    directives = dict(line.split("=", 1) for line in unit.splitlines() if "=" in line)
    # Compfuzor omits false-valued unit properties; systemd defaults to false.
    assert directives.get("ProtectHome", "false").lower() == protection


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(
        prefix="thingino-dfu-", dir="/tmp/opencode"
    ) as directory:
        test_native(Path(directory))
        test_web_root(Path(directory))
        test_web_root(Path(directory), usermode=True)
    print("ok: isolated DFU extraction, loader layout, udev ordering, custom web root")
