#!/usr/bin/env python3
"""Prepare an install-shaped term-preserver root and prove cargo can resolve it.

Renders the real playbook (never touching /opt or the live Zim host), takes the
generated link-siblings.sh, and runs it inside a private DIR/repo-shaped root
under .test-agent. `cargo metadata --locked` failing before the links and
resolving after — including tta's own workspace tmax dependency and both bin
targets RUST_ALL copies — is the evidence that the prerequisite script is
sufficient, not just that the render emits one.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import yaml


ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent" / "term-preserver-deploy"


def render_payload(temporary: Path) -> Path:
    payload = temporary / "src" / "term-preserver"
    etc = temporary / "etc" / "term-preserver"
    overrides = temporary / "vars.json"
    overrides.write_text(json.dumps({
        "DIR": str(payload),
        # Pin OPT to the scratch DIR so the opt-lane link task self-skips and
        # the render never approaches the live /opt/term-preserver-git.
        "OPT": str(payload),
        "ETC": str(etc),
        "SRCS_DIR": str(temporary / "src"),
        "ETCS_DIR": str(temporary / "etc"),
        "GLOBAL_BINS_DIR": str(temporary / "global-bin"),
        "PKGS_BYPASS": True,
        "APT_BYPASS": True,
        "REPO_BYPASS": True,
        "GIT_BYPASS": True,
        "BINS_RUN_BYPASS": True,
        "LINKS_BYPASS": True,
        "SYSTEMD_INSTALL_BYPASS": True,
        "SYSTEMD_THUNK_BYPASS": True,
    }), encoding="utf-8")
    env = os.environ.copy()
    env["ANSIBLE_CONFIG"] = str(ROOT / "ansible.cfg")
    result = subprocess.run(
        ["ansible-playbook", "-i", "localhost,", "-c", "local",
         str(ROOT / "term-preserver.src.pb"), "-e", f"@{overrides}"],
        cwd=ROOT, env=env, text=True, capture_output=True, timeout=120,
    )
    assert result.returncode == 0, f"{result.stdout}\n{result.stderr}"
    return payload


def seed_repo(destination: Path, source: Path) -> None:
    """A metadata-sufficient checkout: manifest, lock, and targets' sources."""
    destination.mkdir(parents=True)
    for name in ("Cargo.toml", "Cargo.lock"):
        shutil.copy2(source / name, destination / name)
    shutil.copytree(source / "src", destination / "src")


def cargo_metadata(repo: Path, *flags: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["cargo", "metadata", "--locked", "--format-version", "1", *flags],
        cwd=repo, text=True, capture_output=True, timeout=300,
    )


def test_sibling_links_make_the_checkout_cargo_resolvable() -> None:
    settings = yaml.safe_load((ROOT / "term-preserver.src.pb").read_text())[0]["vars"]
    first_party = Path(settings["TTA_SRC"]).parent
    repo_source = first_party / "term-preserver"
    if not (repo_source / "Cargo.toml").is_file():
        raise AssertionError(f"first-party term-preserver checkout expected beside TTA_SRC at {repo_source}")

    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="deploy ", dir=SCRATCH) as tmp:
        temporary = Path(tmp)
        payload = render_payload(temporary)
        script = payload / "bin" / "link-siblings.sh"
        assert script.is_file() and os.access(script, os.X_OK)
        body = script.read_text(encoding="utf-8")
        assert "{{" not in body, body
        for guard in ("refusing to replace existing", "missing or not a directory"):
            assert guard in body, body

        deploy = payload
        # The compositor's basedir guard only runs the script when the
        # checkout exists at DIR/repo, exactly as the git lane leaves it.
        repo = deploy / "repo"
        seed_repo(repo, repo_source)

        # Before the prerequisites, even metadata cannot resolve the checkout:
        # the path dependencies really are sibling-anchored (the first missing
        # one may be either tta or tmax depending on resolution order).
        bare = cargo_metadata(repo)
        assert bare.returncode != 0, bare.stdout
        assert "repo" in bare.stderr and (
            "tmux-interface-control" in bare.stderr or "/tta" in bare.stderr
        ), bare.stderr

        prepared = subprocess.run([str(script)], cwd=repo, text=True, capture_output=True, timeout=60)
        assert prepared.returncode == 0, prepared.stderr
        tta_link = deploy / "tta"
        tmax_link = deploy / "tmux-interface-control"
        assert tta_link.is_symlink() and os.path.realpath(tta_link) == os.path.realpath(settings["TTA_SRC"])
        assert tmax_link.is_symlink() and os.path.realpath(tmax_link) == os.path.realpath(settings["TMAX_SRC"])

        # After the prerequisites, the locked graph resolves end to end. The
        # default-feature resolve is what the build lane uses (the lock still
        # requires every sibling path to exist, as the failure above proved);
        # the all-features resolve additionally pulls tta's own workspace
        # dependency on the tmax sibling it reaches through this same anchor.
        resolved = cargo_metadata(repo)
        assert resolved.returncode == 0, resolved.stderr
        full = cargo_metadata(repo, "--all-features")
        assert full.returncode == 0, full.stderr
        graph = json.loads(full.stdout)
        packages = {package["name"] for package in graph["packages"]}
        assert {"term-preserver", "tta-launcher", "tta-command", "tmax"} <= packages, sorted(packages)
        # RUST_ALL copies every bin target; both install names must be here.
        bins = {
            target["name"]
            for package in graph["packages"]
            if package["name"] == "term-preserver"
            for target in package["targets"]
            if "bin" in target["kind"]
        }
        assert bins == {"term-preserver", "tper"}, bins

        # Idempotent: a rerun over the established links changes nothing.
        again = subprocess.run([str(script)], cwd=repo, text=True, capture_output=True, timeout=60)
        assert again.returncode == 0, again.stderr
        assert os.path.realpath(tta_link) == os.path.realpath(settings["TTA_SRC"])


def test_sibling_links_refuse_to_replace_existing_or_dangling_paths() -> None:
    settings = yaml.safe_load((ROOT / "term-preserver.src.pb").read_text())[0]["vars"]
    first_party = Path(settings["TTA_SRC"]).parent
    repo_source = first_party / "term-preserver"

    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="refuse ", dir=SCRATCH) as tmp:
        temporary = Path(tmp)
        payload = render_payload(temporary)
        script = payload / "bin" / "link-siblings.sh"

        # A dangling symlink left behind by some earlier deployment must not
        # be silently replaced. Alternate roots pass DIR explicitly, the way
        # the compositor relocates a bin's context.
        def run_script(root: Path) -> subprocess.CompletedProcess[str]:
            return subprocess.run(
                [str(script)], cwd=root / "repo", text=True, capture_output=True, timeout=60,
                env={**os.environ, "DIR": str(root)},
            )

        deploy = temporary / "refuse-root"
        repo = deploy / "repo"
        seed_repo(repo, repo_source)
        dangling = deploy / "tta"
        dangling.symlink_to(deploy / "gone-source")
        refused = run_script(deploy)
        assert refused.returncode != 0, refused.stderr
        assert "refusing to replace existing" in refused.stderr, refused.stderr
        assert dangling.is_symlink()

        # Real occupied directories are refused the same way.
        deploy2 = temporary / "occupied-root"
        repo2 = deploy2 / "repo"
        seed_repo(repo2, repo_source)
        (deploy2 / "tmux-interface-control").mkdir()
        (deploy2 / "tmux-interface-control" / "keep").write_text("precious")
        refused2 = run_script(deploy2)
        assert refused2.returncode != 0, refused2.stderr
        assert "refusing to replace existing" in refused2.stderr, refused2.stderr
        assert (deploy2 / "tmux-interface-control" / "keep").read_text() == "precious"


if __name__ == "__main__":
    test_sibling_links_make_the_checkout_cargo_resolvable()
    test_sibling_links_refuse_to_replace_existing_or_dangling_paths()
    print("ok: term-preserver sibling prerequisites prepare a resolvable checkout")
