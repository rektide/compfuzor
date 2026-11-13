#!/usr/bin/env python3
"""Exercise real source/package rendering with a local Git remote. Never install."""
from pathlib import Path
import json
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]


def run(args, expected=0):
    result = subprocess.run(args, cwd=ROOT, text=True, capture_output=True)
    assert result.returncode == expected, result.stdout + result.stderr
    return result


def test_render():
    with tempfile.TemporaryDirectory(dir="/tmp/opencode", prefix="surface-render-") as tmp:
        root = Path(tmp)
        remote = root / "remote"
        remote.mkdir()
        (remote / "README.md").write_text("pinned fixture\n")
        run(["git", "init", "-q", str(remote)])
        run(["git", "-C", str(remote), "add", "."])
        run(["git", "-C", str(remote), "-c", "user.name=Fixture", "-c",
             "user.email=fixture@example.invalid", "commit", "-qm", "fixture"])
        revision = run(["git", "-C", str(remote), "rev-parse", "HEAD"]).stdout.strip()
        userspace_repos = []
        for name in ("iptsd", "surface-control", "surface-dtx-daemon"):
            # The standard REPOS list lane selects independent commit pins.
            donor = root / name
            run(["git", "clone", "-q", str(remote), str(donor)])
            userspace_repos.append({"repo": str(donor), "version": revision})
        source_vars = {"REPO": str(remote), "GIT_VERSION": revision,
                       "REPOS": userspace_repos}

        def render(playbook, directory, extra=None, expected=0):
            values = {"DIR": str(directory), "ETCS_DIR": str(root / "etc"),
                      "BECOME": False, "GLOBAL_BINS_BYPASS": True}
            values.update(extra or {})
            return run(["ansible-playbook", "-i", "localhost,", "-c", "local",
                        playbook, "-e", json.dumps(values)], expected)

        source = root / "source"
        result = render("linux-surface.src.pb", source,
                        source_vars)
        assert "failed=0" in result.stdout
        assert (source / "repo").is_symlink()
        assert run(["git", "-C", str(source / "repo"), "rev-parse", "HEAD"]).stdout.strip() == revision
        for name in ("kernel.ts", "diff-configs.ts"):
            deployed = source / "tools/debplus" / name
            assert deployed.read_bytes() == (ROOT / "files/linux-config-debplus/tools" / name).read_bytes()
            assert deployed.stat().st_mode & 0o777 == 0o755
        assert (source / "tools/surface.ts").read_bytes() == (ROOT / "files/linux-surface/tools/surface.ts").read_bytes()
        run(["node", str(source / "tools/surface.ts"), "--help"])
        run(["node", str(source / "tools/debplus/kernel.ts"), "--help"])
        run(["node", str(source / "tools/userspace.ts"), "--help"])
        for name in ("iptsd", "surface-control", "surface-dtx-daemon"):
            assert run(["git", "-C", str(source / "sources" / name), "rev-parse", "HEAD"]).stdout.strip() == revision
        patchset = root / "etc/linux-surface-git/debplus/linux-surface.patchset.json"
        declaration = json.loads(patchset.read_text())
        assert declaration["source"]["revision"] == revision
        assert declaration["source"]["directory"] == str(source / "upstream")
        assert len(declaration["patches"]) == 15
        offer = root / "etc/linux-surface-git/configs/files/providers/user/linux-surface.patches.json"
        assert json.loads(offer.read_text())["contract"] == "debplus.kernel.patchset/v1"
        build = (source / "bin/build-userspace.sh").read_text()
        assert "userspace.ts" in build and "surface-dtx-daemon" not in build
        for script in (source / "bin").glob("*.sh"):
            if "node" not in script.read_text().splitlines()[0]:
                run(["bash", "-n", str(script)])
        result = render("linux-surface.src.pb", source,
                        source_vars)
        assert "changed=0" in result.stdout, result.stdout

        packages = root / "packages"
        render("linux-surface.repo.pb", packages,
               {"SURFACE_PACKAGES": ["iptsd", "surface-control"]})
        sources = root / "etc/linux-surface-main/linux-surface-main.sources"
        text = sources.read_text()
        for declaration in ("Architectures: amd64", "Signed-By: /usr/share/keyrings/linux-surface.asc",
                            "URIs: https://pkg.surfacelinux.com/debian", "Suites: release"):
            assert declaration in text
        apt = (packages / "bin/install-apt.sh").read_text()
        assert "iptsd" in apt and "surface-control" in apt
        assert "libwacom-surface" not in apt and "linux-surface-secureboot-mok" not in apt
        for script in (packages / "bin").glob("*.sh"):
            run(["bash", "-n", str(script)])
        # Rejection happens in pre_tasks, before framework filesystem effects.
        rejected = root / "rejected"
        render("linux-surface.repo.pb", rejected,
               {"SURFACE_PACKAGES": ["libwacom-surface"]}, expected=2)
        assert not rejected.exists()


if __name__ == "__main__":
    test_render()
    print("ok: pinned Git source lane, idempotent deployment, portable tools, scoped inert APT payload, package guard")
