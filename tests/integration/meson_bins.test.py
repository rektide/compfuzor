#!/usr/bin/env python3
"""Meson subsystem bins: setup-state machine, reconfigure, install lanes."""

from __future__ import annotations

import os
from pathlib import Path
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent" / "meson-bins"


def run(*command: str, cwd: Path, env: dict[str, str] | None = None, check: bool = True) -> subprocess.CompletedProcess:
    result = subprocess.run(command, cwd=cwd, env=env, capture_output=True, text=True, check=False)
    if check and result.returncode:
        raise AssertionError(f"{command} failed ({result.returncode}):\n{result.stdout}\n{result.stderr}")
    return result


def render_meson(tmp: Path, payload: Path, repository: Path, extra: str) -> dict[str, Path]:
    playbook = tmp / "render-meson.pb"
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
    MESON: true
{extra}
    BINS: []
    ETC_FILES: []
    LINKS: []
  tasks:
    # The pipeline loads common.yaml through the include_defaults action
    # (fact-scoped, TrustedAsTemplate-tagged leaves); plain vars_files leaves
    # SUBSYSTEM's "{{{{ _meson_bins }}}}" contrib leaf in a form merge_subsys
    # stringifies under ansible-core 2.19 lazy templating.
    - name: load compfuzor common vars
      action: include_defaults
      args:
        file: {str(ROOT / 'vars' / 'common.yaml')!r}
    - ansible.builtin.set_fact:
        BINS: "{{{{ lookup('merge_subsys', id='meson', contrib='BINS') }}}}"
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
    return {
        "build": payload / "bin/build-meson.sh",
        "install": payload / "bin/install-meson.sh",
    }


def stub_meson(tmp: Path) -> dict[str, str]:
    stub = tmp / "stub"
    stub.mkdir(exist_ok=True)
    (stub / "meson").write_text(
        "#!/bin/sh\n"
        'cmd="$1"; shift\n'
        'printf \'meson %s %s\\n\' "$cmd" "$*" >> "$MESON_TEST_LOG"\n'
        'if [ "$cmd" = setup ]; then\n'
        '  bd=""\n'
        '  for a in "$@"; do\n'
        '    case "$a" in -*) continue ;; esac\n'
        '    if [ -z "$bd" ]; then bd="$a"; fi\n'
        "  done\n"
        '  [ -n "$bd" ] && mkdir -p "$bd/meson-info"\n'
        "fi\n"
        "exit 0\n"
    )
    (stub / "meson").chmod(0o755)
    return {"PATH": f"{stub}:/usr/local/bin:/usr/bin:/bin"}


def meson_log(tmp: Path) -> list[str]:
    log = tmp / "meson.log"
    return log.read_text().splitlines() if log.exists() else []


def test_setup_state_machine_skips_reconfigures_and_installs() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=SCRATCH) as directory:
        tmp = Path(directory)
        payload = tmp / "payload"
        repository = payload / "repo"
        (payload / "bin").mkdir(parents=True)
        repository.mkdir(parents=True)

        scripts = render_meson(
            tmp, payload, repository,
            '    MESON_ARGS: "-Dflag=a"\n'
            "    MESON_INSTALL: true\n"
            "    MESON_INSTALL_PREFIX: true\n",
        )
        build = scripts["build"]
        install = scripts["install"]
        for path in (build, install):
            subprocess.run(["bash", "-n", str(path)], check=True)

        body = build.read_text(encoding="utf-8")
        assert '--prefix="${DIR}"' in body, "truthy prefix must reach the setup line"
        assert '--buildtype=release' in body, "release buildtype is the default"
        assert "-Dflag=a" in body, "MESON_ARGS ride the setup line"
        assert 'meson compile -C "$BUILD_DIR"' in body
        assert "meson install -C" in install.read_text(encoding="utf-8")

        env = os.environ | stub_meson(tmp) | {
            "DIR": str(payload),
            "MESON_TEST_LOG": str(tmp / "meson.log"),
        }
        state = repository / "build" / ".compfuzor-meson-setup.txt"

        # 1. fresh: plain setup (no --reconfigure), then compile.
        result = run(str(build), cwd=tmp, env=env)
        setup_lines = [line for line in meson_log(tmp) if line.startswith("meson setup")]
        assert len(setup_lines) == 1, meson_log(tmp)
        assert "--reconfigure" not in setup_lines[0]
        assert state.exists(), "state file must land after a successful setup"
        assert (repository / "build" / "meson-info").is_dir()

        # 2. unchanged: setup skipped entirely.
        result = run(str(build), cwd=tmp, env=env)
        assert "Already configured, skipping setup" in result.stdout, result.stdout
        assert len([line for line in meson_log(tmp) if line.startswith("meson setup")]) == 1

        # 3. changed args (re-rendered script, same dirs): --reconfigure.
        scripts = render_meson(
            tmp, payload, repository,
            '    MESON_ARGS: "-Dflag=b"\n'
            "    MESON_INSTALL: true\n"
            "    MESON_INSTALL_PREFIX: true\n",
        )
        run(str(scripts["build"]), cwd=tmp, env=env)
        setup_lines = [line for line in meson_log(tmp) if line.startswith("meson setup")]
        assert len(setup_lines) == 2, meson_log(tmp)
        assert "--reconfigure" in setup_lines[-1], setup_lines[-1]
        assert "-Dflag=b" in setup_lines[-1]

        # 4. install lane drives `meson install -C`.
        run(str(scripts["install"]), cwd=tmp, env=env)
        assert any(line.startswith("meson install -C") for line in meson_log(tmp)), meson_log(tmp)


def test_install_without_meson_install_links_fallback_bin() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=SCRATCH) as directory:
        tmp = Path(directory)
        payload = tmp / "payload"
        repository = payload / "repo"
        (payload / "bin").mkdir(parents=True)
        repository.mkdir(parents=True)

        scripts = render_meson(tmp, payload, repository, "")
        install = scripts["install"]
        body = install.read_text(encoding="utf-8")
        assert "meson install -C" not in body, "no MESON_INSTALL -> no install lane"
        assert "${MESON_INSTALL_BIN:-opt}" in body, "fallback names TYPE by default"

        built = repository / "build" / "opt"
        built.parent.mkdir(parents=True, exist_ok=True)
        built.write_text("#!/bin/sh\necho fixture-opt\n")
        built.chmod(0o755)
        gbins = tmp / "gbins"
        gbins.mkdir()
        env = os.environ | stub_meson(tmp) | {
            "DIR": str(payload),
            "GLOBAL_BINS_DIR": str(gbins),
            "MESON_TEST_LOG": str(tmp / "meson.log"),
        }
        run(str(install), cwd=tmp, env=env)
        linked = gbins / "opt"
        assert linked.is_symlink(), "fallback link must land in GLOBAL_BINS_DIR"
        assert linked.resolve() == built.resolve()


def test_multi_builds_render_per_build_dirs() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=SCRATCH) as directory:
        tmp = Path(directory)
        payload = tmp / "payload"
        repository = payload / "repo"
        (payload / "bin").mkdir(parents=True)
        repository.mkdir(parents=True)

        extra = (
            "    MESON_BUILDS:\n"
            "      - name: lib\n"
            "        build_dir: build/lib\n"
            "        source_dir: lib\n"
            "      - name: tools\n"
            "        build_dir: build/tools\n"
            "        source_dir: tools\n"
            "        target: tracy-tool\n"
        )
        scripts = render_meson(tmp, payload, repository, extra)
        body = scripts["build"].read_text(encoding="utf-8")
        assert 'BUILD_DIR="build/lib"' in body
        assert 'SOURCE_DIR="lib"' in body
        assert 'BUILD_DIR="build/tools"' in body
        assert 'SOURCE_DIR="tools"' in body
        assert 'meson compile -C "$BUILD_DIR" tracy-tool' in body, "per-build target rides compile"
        subprocess.run(["bash", "-n", str(scripts["build"])], check=True)
