#!/usr/bin/env python3
"""ini-upsert merges declared entries into existing foreign INI lines."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent/config-ini-upsert"
sys.path.insert(0, str(ROOT / "library/filter_plugins"))
from config_compile import compile_config

TRAMPOLINE = '''#!/bin/bash
exec "$(dirname "$(readlink -f "$0")")/../processor.sh" ini-upsert "$@"
'''


def stage(root: Path, recipes: dict, dropins: dict[str, str]):
    (root / "bin/config/processors").mkdir(parents=True)
    (root / "bin/internal/config").mkdir(parents=True)
    (root / "etc").mkdir()
    for source, name in (("config-run.sh", "run.sh"), ("config-processor.sh", "processor.sh"), ("config-ini.ts", "ini.ts")):
        destination = root / "bin/config" / name
        shutil.copy(ROOT / "files" / source, destination)
        destination.chmod(0o755)
    trampoline = root / "bin/config/processors/ini-upsert"
    trampoline.write_text(TRAMPOLINE)
    trampoline.chmod(0o755)
    plan = compile_config(recipes, str(root / "etc"), bins_dir=str(root / "bin"))
    for name in plan["spec"]["configs"]:
        (root / "bin/internal/config" / name).symlink_to("../../config/processors/ini-upsert")
    (root / "etc/config.spec.json").write_text(json.dumps(plan["spec"]))
    for relative, content in dropins.items():
        path = root / "etc" / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content)
    return plan


def runner(root: Path):
    env = {**os.environ, "DIR": str(root)}

    def run(*args):
        return subprocess.run(["bash", str(ROOT / "files/config-run.sh"), *args], env=env, capture_output=True, text=True)

    return run


def test_union_preserves_foreign_entries():
    with tempfile.TemporaryDirectory(prefix="ini-existing-", dir=SCRATCH) as tmp:
        root = Path(tmp)
        output = root / "home/.config/filelightrc"
        output.parent.mkdir(parents=True)
        output.write_text(
            "[General]\n"
            "showProgress=false\n"
            "\n"
            "[filelight_part]\n"
            "skipList[$e]=/dev,/proc,/sys,/root,/chrome-apt\n"
        )
        stage(root, {"filelightrc": {
            "dir": str(output.parent),
            "processor": "ini-upsert",
            "ini": {"group": "filelight_part", "key": "skipList", "separator": ",", "flags": "[$e]"},
            "inputs": [{"glob": "filelightrc.d/skipList/*.conf", "dir": str(root / "etc")}],
        }}, {
            "filelightrc.d/skipList/10-mnt.conf": "/mnt\n",
            "filelightrc.d/skipList/20-media.conf": "# gvfs fuse mounts\n/media\n/run/user/1000/gvfs\n",
        })
        run = runner(root)
        result = run("--check", "--quiet")
        assert result.returncode == 1, result
        assert run().returncode == 0, result
        assert output.read_text() == (
            "[General]\n"
            "showProgress=false\n"
            "\n"
            "[filelight_part]\n"
            "# compfuzor ini-upsert [filelight_part]/skipList contributed=/mnt,/media,/run/user/1000/gvfs\n"
            "skipList[$e]=/dev,/proc,/sys,/root,/chrome-apt,/mnt,/media,/run/user/1000/gvfs\n"
        ), output.read_text()
        assert run("--check", "--quiet").returncode == 0
        (root / "etc/filelightrc.d/skipList/30-run.conf").write_text("/run\n")
        assert run().returncode == 0
        body = output.read_text()
        assert "contributed=/mnt,/media,/run/user/1000/gvfs,/run\n" in body
        assert "skipList[$e]=/dev,/proc,/sys,/root,/chrome-apt,/mnt,/media,/run/user/1000/gvfs,/run\n" in body
        (root / "etc/filelightrc.d/skipList/20-media.conf").unlink()
        run()
        body = output.read_text()
        # Union never removes: merged entries stay when their drop-in disappears
        # (known hole); the marker re-tracks the current declarations only.
        assert "/media," in body and "/run/user/1000/gvfs," in body
        assert "contributed=/mnt,/run\n" in body
        assert "/chrome-apt," in body
        for remaining in root.glob("etc/filelightrc.d/skipList/*.conf"):
            remaining.unlink()
        run()
        body = output.read_text()
        # With every drop-in gone the target goes quiet: line untouched, no marker.
        assert "compfuzor ini-upsert" not in body
        assert "skipList[$e]=/dev,/proc,/sys,/root,/chrome-apt,/mnt,/media,/run/user/1000/gvfs,/run\n" in body
        assert run("--check", "--quiet").returncode == 0
        print("ok: union preserves foreign entries, marker tracks contributions")


def test_creates_missing_output_and_group():
    with tempfile.TemporaryDirectory(prefix="ini-create-", dir=SCRATCH) as tmp:
        root = Path(tmp)
        output = root / "home/.config/filelightrc"
        stage(root, {"filelightrc": {
            "dir": str(output.parent),
            "processor": "ini-upsert",
            "ini": {"group": "filelight_part", "key": "skipList", "separator": ",", "flags": "[$e]"},
            "inputs": [{"glob": "filelightrc.d/skipList/*.conf", "dir": str(root / "etc")}],
        }}, {"filelightrc.d/skipList/10-mnt.conf": "/mnt\n"})
        run = runner(root)
        result = run()
        assert result.returncode == 0, result
        assert output.read_text() == (
            "[filelight_part]\n"
            "# compfuzor ini-upsert [filelight_part]/skipList contributed=/mnt\n"
            "skipList[$e]=/mnt\n"
        ), output.read_text()
        assert run("--check", "--quiet").returncode == 0
        print("ok: missing output, group, and key are created with declared flags")


def test_value_upsert_last_dropin_wins():
    with tempfile.TemporaryDirectory(prefix="ini-value-", dir=SCRATCH) as tmp:
        root = Path(tmp)
        output = root / "home/.config/kdeglobals"
        output.parent.mkdir(parents=True)
        output.write_text("[General]\nBrowserApplication=firefox.desktop\nFixed=cannot-touch\n")
        stage(root, {"kdeglobals": {
            "dir": str(output.parent),
            "processor": "ini-upsert",
            "ini": {"group": "General", "key": "BrowserApplication"},
            "inputs": [{"glob": "kdeglobals.d/browser/*", "dir": str(root / "etc")}],
        }}, {
            "kdeglobals.d/browser/10-default": "chromium.desktop\n",
            "kdeglobals.d/browser/20-override": "org.kde.falkon.desktop\n",
        })
        run = runner(root)
        assert run().returncode == 0
        assert output.read_text() == (
            "[General]\n"
            "# compfuzor ini-upsert [General]/BrowserApplication contributed=org.kde.falkon.desktop\n"
            "BrowserApplication=org.kde.falkon.desktop\n"
            "Fixed=cannot-touch\n"
        ), output.read_text()
        result = run()
        assert result.returncode == 0 and "assembled" not in result.stdout
        print("ok: value upsert replaces one key, last drop-in wins, neighbors kept")


def test_multiple_targets_one_file():
    with tempfile.TemporaryDirectory(prefix="ini-multi-", dir=SCRATCH) as tmp:
        root = Path(tmp)
        output = root / "home/.config/filelightrc"
        output.parent.mkdir(parents=True)
        output.write_text("[filelight_part]\nskipList[$e]=/dev,/chrome-apt\n")
        stage(root, {"filelightrc": {
            "dir": str(output.parent),
            "processor": "ini-upsert",
            "ini": {
                "group": "filelight_part",
                "targets": {"skipList": {"separator": ",", "flags": "[$e]"}, "scanAcrossMounts": {}},
            },
            "inputs": [
                {"glob": "filelightrc.d/skipList/*.conf", "dir": str(root / "etc")},
                {"glob": "filelightrc.d/scanAcrossMounts/*.conf", "dir": str(root / "etc")},
            ],
        }}, {
            "filelightrc.d/skipList/10-mnt.conf": "/mnt\n",
            "filelightrc.d/scanAcrossMounts/10-cross.conf": "true\n",
        })
        run = runner(root)
        result = run()
        assert result.returncode == 0, result
        assert output.read_text() == (
            "[filelight_part]\n"
            "# compfuzor ini-upsert [filelight_part]/skipList contributed=/mnt\n"
            "skipList[$e]=/dev,/chrome-apt,/mnt\n"
            "# compfuzor ini-upsert [filelight_part]/scanAcrossMounts contributed=true\n"
            "scanAcrossMounts=true\n"
        ), output.read_text()
        assert run("--check", "--quiet").returncode == 0
        (root / "etc/filelightrc.d/scanAcrossMounts/10-cross.conf").write_text("false\n")
        assert run().returncode == 0
        body = output.read_text()
        assert "contributed=false\n" in body
        assert "scanAcrossMounts=false\n" in body
        assert "skipList[$e]=/dev,/chrome-apt,/mnt\n" in body
        print("ok: routed targets upsert distinct keys in one output file")


def test_failure_preserves_output():
    with tempfile.TemporaryDirectory(prefix="ini-failure-", dir=SCRATCH) as tmp:
        root = Path(tmp)
        output = root / "home/.config/filelightrc"
        output.parent.mkdir(parents=True)
        output.write_text("[filelight_part]\nskipList[$e]=/dev\n")
        stage(root, {"filelightrc": {
            "dir": str(output.parent),
            "processor": "ini-upsert",
            "ini": {"group": "filelight_part", "key": "skipList", "separator": ","},
            "inputs": [{"glob": "filelightrc.d/skipList/*.conf", "dir": str(root / "etc")}],
        }}, {"filelightrc.d/skipList/10-bad.conf": "/mnt,/evil\n"})
        run = runner(root)
        result = run()
        assert result.returncode != 0, result
        assert "contains separator" in result.stderr, result
        assert output.read_text() == "[filelight_part]\nskipList[$e]=/dev\n"
        print("ok: separator-bearing entries fail and preserve the prior output")


def test_stdout_projection():
    with tempfile.TemporaryDirectory(prefix="ini-stdout-", dir=SCRATCH) as tmp:
        root = Path(tmp)
        output = root / "home/.config/filelightrc"
        stage(root, {"filelightrc": {
            "dir": str(output.parent),
            "processor": "ini-upsert",
            "ini": {"group": "filelight_part", "key": "skipList", "separator": ",", "flags": "[$e]"},
            "inputs": [{"glob": "filelightrc.d/skipList/*.conf", "dir": str(root / "etc")}],
        }}, {"filelightrc.d/skipList/10-mnt.conf": "/mnt\n"})
        result = runner(root)("--stdout", "filelightrc")
        assert result.returncode == 0, result
        assert result.stdout == (
            "[filelight_part]\n"
            "# compfuzor ini-upsert [filelight_part]/skipList contributed=/mnt\n"
            "skipList[$e]=/mnt\n"
        ), result.stdout
        assert not output.exists()
        print("ok: stdout projection needs no writable destination")


if __name__ == "__main__":
    SCRATCH.mkdir(parents=True, exist_ok=True)
    readme = SCRATCH / "README.md"
    if not readme.exists():
        readme.write_text("# ini-upsert scratch\n\nIsolated CONFIG ini-upsert test fixtures only.\n")
    test_union_preserves_foreign_entries()
    test_creates_missing_output_and_group()
    test_value_upsert_last_dropin_wins()
    test_multiple_targets_one_file()
    test_failure_preserves_output()
    test_stdout_projection()
