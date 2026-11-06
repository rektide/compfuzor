#!/usr/bin/env python3
"""Render the real playbook in isolation; never install fclones or scan user data."""
from pathlib import Path
import json
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]


def run(args):
    result = subprocess.run(args, cwd=ROOT, text=True, capture_output=True)
    assert result.returncode == 0, result.stdout + result.stderr
    return result


def test_render():
    with tempfile.TemporaryDirectory(dir="/tmp/opencode", prefix="fclones-render-") as tmp:
        root = Path(tmp)
        deployment = root / "deployment"
        values = {
            "DIR": str(deployment), "PREFIX_DIR": str(root),
            "ETC": str(deployment / "etc"), "ETC_DIR": True,
            "ETC_LINK_BYPASS": True, "LINKS_BYPASS": True,
            "GLOBAL_BINS_BYPASS": True, "BECOME": False,
            "PKGS_BYPASS": True, "APT_BYPASS": True,
            "SYSTEMD_THUNK_BYPASS": True,
        }
        run(["ansible-playbook", "-i", "localhost,", "-c", "local",
             "fclones.opt.pb", "-e", json.dumps(values)])
        bins = deployment / "bin"
        for name in ("backup-index.ts", "backup-map.ts"):
            assert (bins / name).read_bytes() == (ROOT / "files/fclones" / name).read_bytes()
        assert (bins / "backup-index.ts").stat().st_mode & 0o111
        assert not (bins / "backup-map.ts").stat().st_mode & 0o111
        assert not (bins / "fclones").exists(), "Render must not install fclones"
        build = (bins / "build-fclones.sh").read_text()
        assert "cargo:fclones@0.35.0" in build
        assert "/usr/bin/mise" in build
        run(["bash", "-n", str(bins / "build-fclones.sh")])
        assert "build-fclones.sh" in (bins / "build.sh").read_text()
        run(["node", str(bins / "backup-index.ts"), "--help"])
        destination = root / "photos"
        destination.mkdir()
        (destination / "photo.jpg").write_bytes(b"photo")
        index = root / "map.json"
        run(["node", str(bins / "backup-index.ts"), "update", str(destination), str(index)])
        run(["node", str(bins / "backup-index.ts"), "check-tree", str(index), str(destination)])


if __name__ == "__main__":
    test_render()
    print("ok: inert fclones render, raw TypeScript tools, explicit installer, deployed map workflow")
