#!/usr/bin/env python3
"""Desktop subsystem bins: flag overrides, theme icons, shared-mime-info."""

from __future__ import annotations

import base64
import os
from pathlib import Path
import shutil
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent" / "desktop-bins"

# 1x1 transparent PNG: `file -b` reports "PNG image data, 1 x 1", which the
# generated script's sed parses into the 1x1 hicolor size dir.
PNG_1X1 = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ"
    "AAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)

DESKTOP_A = """[Desktop Entry]
Type=Application
Name=Fixture A
Exec=fixture-a
Icon=fixture-a
"""

DESKTOP_B = """[Desktop Entry]
Type=Application
Name=Fixture B
Exec=fixture-b
Icon=fixture-b
"""

MIME_XML = """<?xml version="1.0" encoding="UTF-8"?>
<mime-info xmlns="http://www.freedesktop.org/standards/shared-mime-info">
  <mime-type type="application/x-fixture">
    <comment>Fixture document</comment>
    <glob pattern="*.fixture"/>
  </mime-type>
</mime-info>
"""


def run(*command: str, cwd: Path, env: dict[str, str] | None = None, check: bool = True) -> subprocess.CompletedProcess:
    result = subprocess.run(command, cwd=cwd, env=env, capture_output=True, text=True, check=False)
    if check and result.returncode:
        raise AssertionError(f"{command} failed ({result.returncode}):\n{result.stdout}\n{result.stderr}")
    return result


def require_host_tools() -> None:
    missing = [
        tool
        for tool in ("desktop-file-install", "update-mime-database", "file")
        if shutil.which(tool) is None
    ]
    if missing:
        import pytest

        pytest.skip(f"host lacks {missing}")


def render_desktop(tmp: Path, payload: Path, repository: Path) -> Path:
    for name, text in (
        ("a.desktop", DESKTOP_A),
        ("b.desktop", DESKTOP_B),
        ("mime.xml", MIME_XML),
    ):
        (repository / name).write_text(text, encoding="utf-8")
    (repository / "icon.svg").write_text("<svg/>", encoding="utf-8")
    (repository / "icon.png").write_bytes(PNG_1X1)
    (payload / "bin").mkdir(parents=True, exist_ok=True)

    playbook = tmp / "render-desktop.pb"
    playbook.write_text(f"""---
- hosts: all
  gather_facts: false
  vars:
    TYPE: opt
    NAME: fixture
    DIR: {str(payload)!r}
    BINS_DIR: {str(payload / 'bin')!r}
    REPO_DIR: {str(repository)!r}
    BINMODE: '0755'
    DEFAULT_HELPERS: [env, setopts, loud]
    DESKTOP:
      - desktop_file: a.desktop
        exec: fixture-run
        path: true
        theme_icon:
          src: icon.png
          name: fixture-a
      - desktop_file: b.desktop
        theme_icon:
          src: icon.svg
          name: fixture-b
        mime: mime.xml
    BINS: []
    ETC_FILES: []
    LINKS: []
  tasks:
    # include_defaults is the pipeline's loading path; plain vars_files
    # leaves contrib leaves in a form ansible-core 2.19 lazy templating
    # stringifies.
    - name: load compfuzor common vars
      action: include_defaults
      args:
        file: {str(ROOT / 'vars' / 'common.yaml')!r}
    - ansible.builtin.set_fact:
        BINS: "{{{{ lookup('merge_subsys', id='desktop', contrib='BINS') }}}}"
    - ansible.builtin.file:
        path: {str(payload / 'bin')!r}
        state: directory
        mode: "0771"
    - ansible.builtin.template:
        src: {str(ROOT / 'files/_bin')!r}
        dest: '{str(payload / 'bin')}/{{{{ item.name }}}}'
        mode: '0755'
      loop: "{{{{ BINS }}}}"
""", encoding="utf-8")
    env = os.environ | {"ANSIBLE_CONFIG": str(ROOT / "ansible.cfg")}
    run("ansible-playbook", "-i", "localhost,", "-c", "local",
        "-e", "TYPE=opt", "-e", "NAME=fixture", str(playbook), cwd=ROOT, env=env)
    return payload / "bin" / "install-desktop.sh"


def test_install_desktop_overrides_icons_and_mime() -> None:
    require_host_tools()
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=SCRATCH) as directory:
        tmp = Path(directory)
        payload = tmp / "payload"
        repository = payload / "repo"
        payload.mkdir(parents=True)
        repository.mkdir(parents=True)

        script = render_desktop(tmp, payload, repository)
        subprocess.run(["bash", "-n", str(script)], check=True)

        body = script.read_text(encoding="utf-8")
        # One command line per desktop-file-install: no continuation glue.
        assert not any(line.rstrip().endswith(" \\") for line in body.splitlines()), body
        assert '--set-key=Exec --set-value="fixture-run"' in body
        assert '--set-key=Path --set-value="$REPO_DIR"' in body

        home = tmp / "home"
        home.mkdir()
        # REPO_DIR reaches runtime scripts through the deployment's
        # env.export; this minimal harness passes it directly instead.
        env = os.environ | {"HOME": str(home), "DIR": str(payload), "REPO_DIR": str(repository)}
        run(str(script), cwd=tmp, env=env)

        apps = home / ".local/share/applications"
        installed_a = apps / "a.desktop"
        installed_b = apps / "b.desktop"
        assert installed_a.is_file() and installed_b.is_file()
        text_a = installed_a.read_text(encoding="utf-8")
        assert "Exec=fixture-run" in text_a, text_a
        assert f"Path={repository}" in text_a, text_a
        # no icon override: upstream Icon= stays untouched
        assert "Icon=fixture-a" in text_a, text_a

        icons = home / ".local/share/icons/hicolor"
        # PNG sized at run time from `file`; SVG goes to scalable.
        assert (icons / "1x1" / "apps" / "fixture-a.png").is_file()
        assert (icons / "scalable" / "apps" / "fixture-b.svg").is_file()

        mime = home / ".local/share/mime"
        assert (mime / "packages" / "mime.xml").is_file()
        assert (mime / "mime.cache").is_file(), "update-mime-database must run the compile"
        globs = (mime / "globs").read_text(encoding="utf-8")
        assert "application/x-fixture:*.fixture" in globs, globs
