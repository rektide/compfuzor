#!/usr/bin/env python3
"""Render and exercise tta's deployment without changing live checkouts or Zim."""

from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import tempfile

import yaml


ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent" / "tta-zim"


def render_payload(temporary: Path, tmax_source: Path | str) -> tuple[Path, Path]:
    payload = temporary / "src" / "tta"
    etc = temporary / "etc" / "tta"
    overrides = temporary / "vars.json"
    overrides.write_text(json.dumps({
        "DIR": str(payload),
        "ETC": str(etc),
        "SRCS_DIR": str(temporary / "src"),
        "ETCS_DIR": str(temporary / "etc"),
        "GLOBAL_BINS_DIR": str(temporary / "global-bin"),
        "TMAX_SRC": str(tmax_source),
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
         str(ROOT / "tta.src.pb"), "-e", f"@{overrides}"],
        cwd=ROOT, env=env, text=True, capture_output=True, timeout=120,
    )
    assert result.returncode == 0, f"{result.stdout}\n{result.stderr}"
    return payload, etc


def test_tta_rust_policy() -> None:
    settings = yaml.safe_load((ROOT / "tta.src.pb").read_text())[0]["vars"]
    assert settings["RUST_BIN"] == settings["RUST_PKG"] == "tta"
    assert settings["RUST_LOCKED"] is True
    assert settings["RUST_COPY"] is True
    assert not settings.get("RUST_ALL", False)  # Do not install verification tools.
    assert "DIR" not in settings  # Let the .src carrier own placement.


def test_tta_zim_contribution() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="render ", dir=SCRATCH) as tmp:
        temporary = Path(tmp)
        payload, etc = render_payload(temporary, temporary / "tmax")

        fragment = etc / "zim" / "zimrc" / "active" / "55-tta.conf"
        body = fragment.read_text(encoding="utf-8")
        assert "{{" not in body, body
        # The source path contains spaces, so the emitted zmodule must quote it.
        source = payload / "repo" / "shell" / "zsh"
        probe = subprocess.run(
            ["zsh", "-dfc", 'zmodule() { print -r -- "$1"; }; source "$1"',
             "probe", str(fragment)],
            text=True, capture_output=True, check=True,
        )
        assert probe.stdout.strip() == str(source), body
        # Provider is a checkout-owned module, not a generated duplicate or a
        # runtime compdef executed before the host's compinit.
        assert not (etc / "zim-modules" / "tta").exists()
        assert "compdef" not in body and "bindkey" not in body
        importer = payload / "bin" / "install-zim-user.sh"
        assert importer.is_file() and os.access(importer, os.X_OK)
        assert "install-zim-context.sh" in importer.read_text(encoding="utf-8")
        environment = (payload / "env.export").read_text(encoding="utf-8")
        assert "RUST_PKG=" in environment and "tta" in environment
        # Render never ran link-tmax/build/import scripts or cloned source.
        assert not (payload / "repo").exists()


def test_tta_sibling_setup_and_binary_install() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="deploy ", dir=SCRATCH) as tmp:
        temporary = Path(tmp)
        # Quoting must preserve both spaces and shell metacharacters literally.
        source = temporary / "tmax '$(false)"
        target = temporary / "real-tmax"
        target.mkdir()
        source.symlink_to(target, target_is_directory=True)
        payload, _ = render_payload(temporary, source)
        repo = payload / "repo"
        repo.mkdir()
        script = payload / "bin" / "link-tmax.sh"
        sibling = payload / "tmux-interface-control"

        def link() -> subprocess.CompletedProcess[str]:
            return subprocess.run(
                [str(script)], cwd=temporary, env=os.environ | {"PWD": "/stale"},
                text=True, capture_output=True, timeout=30,
            )

        linked = link()
        assert linked.returncode == 0, linked.stderr
        assert sibling.is_symlink() and sibling.resolve() == target
        again = link()
        assert again.returncode == 0, again.stderr

        sibling.unlink()
        sibling.symlink_to(payload / "gone")
        refused = link()
        assert refused.returncode != 0 and "refusing to replace existing" in refused.stderr
        assert sibling.is_symlink() and sibling.readlink() == payload / "gone"
        sibling.unlink()
        sibling.mkdir()
        (sibling / "keep").write_text("precious")
        refused = link()
        assert refused.returncode != 0 and "refusing to replace existing" in refused.stderr
        assert (sibling / "keep").read_text() == "precious"

        # A real checkout already in the right place is also idempotent.
        source.unlink()
        source.symlink_to(sibling, target_is_directory=True)
        same = link()
        assert same.returncode == 0, same.stderr
        assert not sibling.is_symlink()

        # Validate the source even when a sibling already occupies the path.
        source.unlink()
        missing = link()
        assert missing.returncode != 0 and "missing or not a directory" in missing.stderr
        source.write_text("not a checkout")
        invalid = link()
        assert invalid.returncode != 0 and "missing or not a directory" in invalid.stderr
        assert (sibling / "keep").read_text() == "precious"

        # Exercise the real generated Rust scripts with a stub, never cargo
        # itself: only the selected package builds, and installation copies.
        stub = temporary / "stub"
        stub.mkdir()
        (stub / "cargo").write_text('#!/bin/sh\nprintf "%s\\n" "$*" > "$TTA_TEST_LOG"\n')
        (stub / "cargo").chmod(0o755)
        log = temporary / "cargo.log"
        env = os.environ | {"PATH": f"{stub}:{os.environ['PATH']}", "TTA_TEST_LOG": str(log)}
        built = subprocess.run(
            [str(payload / "bin" / "build-rust.sh")], cwd=temporary,
            env=env, text=True, capture_output=True, timeout=30,
        )
        assert built.returncode == 0, built.stderr
        assert log.read_text().strip() == "build --release -p tta --locked"
        release = repo / "target" / "release"
        release.mkdir(parents=True)
        (release / "tta").write_text("fixture-tta")
        global_bin = temporary / "global-bin"
        global_bin.mkdir(exist_ok=True)
        installed = subprocess.run(
            [str(payload / "bin" / "install-rust.sh")], cwd=temporary,
            env=env, text=True, capture_output=True, timeout=30,
        )
        assert installed.returncode == 0, installed.stderr
        binary = global_bin / "tta"
        assert binary.is_file() and not binary.is_symlink()
        assert binary.read_text() == "fixture-tta"
        assert binary.stat().st_mode & 0o777 == 0o755


def test_tta_sibling_setup_rejects_empty_source() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="empty ", dir=SCRATCH) as tmp:
        temporary = Path(tmp)
        payload, _ = render_payload(temporary, "")
        (payload / "repo").mkdir()
        result = subprocess.run(
            [str(payload / "bin" / "link-tmax.sh")], cwd=temporary,
            text=True, capture_output=True, timeout=30,
        )
        assert result.returncode != 0 and "no source configured" in result.stderr
        assert not (payload / "tmux-interface-control").exists()


if __name__ == "__main__":
    test_tta_rust_policy()
    test_tta_zim_contribution()
    test_tta_sibling_setup_and_binary_install()
    test_tta_sibling_setup_rejects_empty_source()
    print("ok: tta sibling setup, Rust install, and checkout-owned Zim contributor")
