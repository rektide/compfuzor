#!/usr/bin/env python3
"""Render term-preserver's real playbook without changing checkouts or the live Zim host."""

from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent" / "term-preserver-zim"


def test_term_preserver_zim_contribution() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="render ", dir=SCRATCH) as tmp:
        temporary = Path(tmp)
        payload = temporary / "src" / "term-preserver"
        etc = temporary / "etc" / "term-preserver"
        overrides = temporary / "vars.json"
        overrides.write_text(json.dumps({
            "DIR": str(payload),
            # The playbook's DIR points into the live /opt deployment; pinning
            # OPT to the scratch DIR makes the opt-lane link task self-skip
            # (when: DIR != OPT) so the render never touches /opt.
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

        fragment = etc / "zim" / "zimrc" / "active" / "55-tper.conf"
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
        assert not (etc / "zim-modules" / "tper").exists()
        assert "compdef" not in body and "bindkey" not in body
        importer = payload / "bin" / "install-zim-user.sh"
        assert importer.is_file() and os.access(importer, os.X_OK)
        assert "install-zim-context.sh" in importer.read_text(encoding="utf-8")
        environment = (payload / "env.export").read_text(encoding="utf-8")
        assert "RUST_ALL=" in environment and "True" in environment
        # Render never ran build/import scripts or cloned source.
        assert not (payload / "repo").exists()


if __name__ == "__main__":
    test_term_preserver_zim_contribution()
    print("ok: term-preserver checkout-owned Zim contributor")
