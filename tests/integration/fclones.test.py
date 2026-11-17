#!/usr/bin/env python3
"""Render into scratch, exercise the source-build wiring and scan only fixtures."""
from pathlib import Path
import json
import os
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]


def run(args):
    result = subprocess.run(args, cwd=ROOT, text=True, capture_output=True, timeout=300)
    assert result.returncode == 0, result.stdout + result.stderr
    return result


def test_render():
    with tempfile.TemporaryDirectory(dir="/tmp/opencode", prefix="fclones-render-") as tmp:
        root = Path(tmp)
        deployment = root / "deployment"
        source = os.environ.get("FCLONES_TEST_SOURCE")
        values = {
            "DIR": str(deployment), "PREFIX_DIR": str(root),
            "ETC": str(deployment / "etc"), "ETC_DIR": True,
            "ETC_LINK_BYPASS": True, "LINKS_BYPASS": True,
            "GLOBAL_BINS_BYPASS": True, "BECOME": False,
            "PKGS_BYPASS": True, "APT_BYPASS": True,
            "SYSTEMD_THUNK_BYPASS": True,
            "REPO_BYPASS": not source,
        }
        if source:
            values.update(REPO=source, ARCHIVE_SRC=str(root / "archive"),
                          COMPFUZOR_REPO_JJ_RUNNER=str(ROOT / "script/repo-jj-archive.ts"))
        run(["ansible-playbook", "-i", "localhost,", "-c", "local",
             "fclones.src.pb", "-e", json.dumps(values)])
        readme = (deployment / "README.md").read_text()
        assert "## Make a map and check an incoming collection" in readme
        assert "--subdir 2025/holidays" in readme
        assert "fclones/blob/v0.35.0/fclones/src/group.rs" in readme
        bins = deployment / "bin"
        for name in ("backup-index.ts", "backup-map.ts"):
            assert (bins / name).read_bytes() == (ROOT / "files/fclones" / name).read_bytes()
        assert (bins / "backup-index.ts").stat().st_mode & 0o111
        assert not (bins / "backup-map.ts").stat().st_mode & 0o111
        target = (bins / "fclones").resolve()
        assert (bins / "fclones").is_symlink()
        assert target == (deployment / "repo/target/release/fclones").resolve(), target
        assert not (bins / "fclones").exists(), "Render must not build fclones"
        run(["bash", "-n", str(bins / "build-rust.sh")])
        assert "build-rust.sh" in (bins / "build.sh").read_text()
        if source:
            run([str(bins / "build.sh")])
        else:
            binary = shutil.which(os.environ.get("FCLONES_BIN", "fclones"))
            assert binary, "Install fclones or set FCLONES_BIN to run the fixture"
            target.parent.mkdir(parents=True)
            target.symlink_to(Path(binary).resolve())
        assert run([str(bins / "fclones"), "--version"]).stdout.strip() == "fclones 0.35.0"
        run(["node", str(bins / "backup-index.ts"), "--help"])
        destination = root / "photos"
        destination.mkdir()
        (destination / "photo.jpg").write_bytes(b"photo")
        index = root / "map.json"
        # Ignore external engine override so the test exercises bin/fclones.
        helper = ["env", "-u", "FCLONES_BIN", str(bins / "backup-index.ts")]
        run([*helper, "update", str(destination), str(index)])
        run([*helper, "check-tree", str(index), str(destination)])


if __name__ == "__main__":
    test_render()
    print("ok: inert fclones source render, build wiring, deployed map workflow")
