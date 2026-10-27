#!/usr/bin/env python3
"""Declared family PROP mode must govern its tree, whatever writer touches it.

Root-cause regression for the 2026-10-27 kanata incident: a live render of
kanata.srv.pb applied bare DIRMODE 0770 to the EXISTING /etc/opt/kanata-main
even though the playbook declares ETC_PROP.mode 0755, and kanata.service
crash-looped ("Could not find the config file") until a manual chmod. The
guilty writer was NOT the once/parent stat-guard machinery (that already
honors the family prop); it was directory creation that resolves mode from
the CREATING family while the PATH belongs to a different family:

- "Create ROOT subdirs": the DIR-rooted FILES pseudo-family loops over DIRS
  entries that the CONFIG subsystem contributes as ABSOLUTE paths into the
  ETC tree -- the config output's parent dir is the ETC root itself -- and
  applied item.mode > ROOT-family prop > DIRMODE, so the owning ETC_PROP was
  invisible and bare DIRMODE re-moded the deployed tree;
- fs_base / link_plan "ensure DIR": for etc-typed deployments DIR IS the ETC
  root, and both tasks asserted mode=DIRMODE unconditionally, re-moding
  /etc/opt/kanata-caps-main the same way.

Pinned semantics (fs_hierarchy + fs_base + link_plan through the prop_for
path-aware prop resolution):

- a pre-existing ETC root at a drifted mode is converged to the DECLARED
  ETC_PROP.mode by both the cross-family ROOT-family DIRS entry and (when
  removed) by family artifact parent-dir creation -- never to bare DIRMODE;
- nested artifact parents inside the ETC tree inherit the declared mode;
- per-item DIRS mode still outranks the family prop;
- DIR-owned paths (relative DIRS under DIR, DIR itself for non-family DIR)
  keep bare DIRMODE when no family declares a prop -- the prop-less
  framework behavior is unchanged;
- fs_base and the link_plan directory ensure honor a family prop when DIR is
  that family's materialized root (the kanata-caps etc-typed shape);
- the real incident surface: kanata.srv.pb rendered live-shape (pre-existing
  0755 ETC root + inline aggregate, default DIRMODE, preservation recipe)
  keeps the ETC root at 0755, retains the once aggregate byte-for-byte, and
  leaves the prop-less /srv tree at DIRMODE.
"""

from __future__ import annotations

import os
from pathlib import Path
import subprocess

import yaml


ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent" / "fs-prop-mode"


def run(command: list[str], env: dict[str, str], cwd: Path = ROOT, check: bool = True) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(command, cwd=cwd, env=env, capture_output=True, text=True)
    if check and result.returncode:
        raise AssertionError(f"{command} failed ({result.returncode}):\n{result.stdout}\n{result.stderr}")
    return result


def environment(tmp: Path) -> dict[str, str]:
    home = tmp / "home"
    home.mkdir(parents=True, exist_ok=True)
    environment = {
        "PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
        "HOME": str(home),
        "ANSIBLE_CONFIG": str(ROOT / "ansible.cfg"),
    }
    for key in ("USER", "LOGNAME", "LANG"):
        if os.environ.get(key):
            environment[key] = os.environ[key]
    return environment


def mode_of(path: Path) -> int:
    return path.stat().st_mode & 0o777


def prop_play(root: Path, prop: dict | None, dirs: list) -> dict:
    """Play exercising compile_artifacts + the ROOT and ETC family includes.

    Mirrors the incident shape: the ROOT pseudo-family carries an ABSOLUTE
    DIRS entry pointing at the ETC family's materialized root (what the
    CONFIG subsystem contributes for a config output living directly in the
    ETC root), plus a plain relative DIRS entry under DIR.
    """
    etc = root / "etcs" / "prop-guard"
    play_vars = {
        "TYPE": "fs-prop-guard",
        "NAME": "fs-prop-guard",
        "DIR": str(root / "dir"),
        "DIRSET": ["etc"],
        "ETC": str(etc),
        "BECOME": False,
        "DIRMODE": "0770",
        "FILEMODE": "0640",
        "DIRS": [str(etc)] + dirs,
        "ETC_FILES": [
            {"name": "kanata.kbd", "mode": "0644", "once": True, "content": "bootstrap\n"},
            {"name": "nested/conf.conf", "mode": "0644", "content": "conf\n"},
        ],
    }
    if prop is not None:
        play_vars["ETC_PROP"] = prop
    return {
        "hosts": "all",
        "gather_facts": False,
        "vars": play_vars,
        "tasks": [
            {"ansible.builtin.import_tasks": str(ROOT / "tasks" / "compfuzor" / "compile_artifacts.tasks")},
            # Same include shape as tasks/compfuzor.includes: the DIR-rooted
            # FILES/DIRS pseudo-family rides fs_hierarchy with family_key
            # FILES, then the DIRSET families loop (etc here).
            {"ansible.builtin.import_tasks": str(ROOT / "tasks" / "compfuzor" / "fs_hierarchy.tasks"),
             "vars": {"include": "root", "family_key": "FILES", "dirs_name": "DIRS", "bypass_name": "FILES_BYPASS"}},
            {"ansible.builtin.import_tasks": str(ROOT / "tasks" / "compfuzor" / "fs_hierarchy.tasks"),
             "vars": {"include": "etc"}},
        ],
    }


def render(tmp: Path, root: Path, prop: dict | None, dirs: list | None = None) -> None:
    playbook = tmp / "prop-guard.pb"
    playbook.write_text(yaml.safe_dump([prop_play(root, prop, dirs or ["local"])], sort_keys=False))
    run(["ansible-playbook", "-i", "localhost,", "-c", "local", str(playbook)], env=environment(tmp))


def test_declared_prop_governs_preexisting_tree(tmp: Path) -> None:
    """ETC_PROP.mode wins over bare DIRMODE for the tree the prop owns."""
    root = tmp / "declared"
    etc = root / "etcs" / "prop-guard"
    etc.mkdir(parents=True)
    # Drifted to 0700 -- deliberately neither the declared 0755 nor DIRMODE
    # 0770, so whichever mode lands identifies its source unambiguously.
    etc.chmod(0o700)
    (etc / "kanata.kbd").write_text("live aggregate bytes\n")
    (etc / "kanata.kbd").chmod(0o640)
    (root / "dir").mkdir()

    render(tmp, root, {"mode": "0755"})
    assert mode_of(etc) == 0o755, "cross-family ROOT DIRS entry re-moded the ETC root to bare DIRMODE"
    assert (etc / "kanata.kbd").read_text() == "live aggregate bytes\n", "once entry re-copied over the live aggregate"
    assert mode_of(etc / "kanata.kbd") == 0o640, "once entry mode not retained"
    assert mode_of(etc / "nested") == 0o755, "artifact parent inside the ETC tree ignored the family prop"
    assert (etc / "nested" / "conf.conf").is_file()
    assert mode_of(root / "dir" / "local") == 0o770, "DIR-owned path must keep bare DIRMODE (no prop declared for it)"

    # A drifted tree converges back to the declared mode; per-item DIRS mode
    # still outranks the family prop.
    etc.chmod(0o770)
    render(tmp, root, {"mode": "0755"}, dirs=[{"name": str(etc), "mode": "0750"}, "local"])
    assert mode_of(etc) == 0o750, "per-item DIRS mode must outrank the family prop"


def test_no_prop_keeps_dirmode(tmp: Path) -> None:
    """Prop-less deployments keep the exact DIRMODE behavior they had."""
    root = tmp / "unproped"
    etc = root / "etcs" / "prop-guard"
    etc.mkdir(parents=True)
    etc.chmod(0o700)
    (root / "dir").mkdir()

    render(tmp, root, None)
    assert mode_of(etc) == 0o770, "DIRMODE must still apply when no family prop is declared"
    assert mode_of(etc / "nested") == 0o770
    assert mode_of(root / "dir" / "local") == 0o770


def base_play(root: Path, prop: dict | None, link_plan: bool) -> dict:
    """etc-typed shape: DIR IS the family materialized root (kanata-caps)."""
    play_vars = {
        "TYPE": "fs-prop-caps",
        "NAME": "fs-prop-caps",
        "DIR": str(root / "etcs" / "fs-prop-caps"),
        "DIRSET": ["etc"],
        "ETC": str(root / "etcs" / "fs-prop-caps"),
        "BECOME": False,
        "DIRMODE": "0770",
        "FILEMODE": "0640",
        "ETC_FILES": [],
    }
    if prop is not None:
        play_vars["ETC_PROP"] = prop
    if link_plan:
        play_vars["_LINK_PLAN"] = {"version": 2, "links": [{"id": "system:/etc/x", "src": "/a", "dest": "/etc/x"}]}
    return {
        "hosts": "all",
        "gather_facts": False,
        "vars": play_vars,
        "tasks": [
            {"ansible.builtin.import_tasks": str(ROOT / "tasks" / "compfuzor" / "compile_artifacts.tasks")},
            {"ansible.builtin.import_tasks": str(ROOT / "tasks" / "compfuzor" / "fs_base.tasks")},
            {"ansible.builtin.import_tasks": str(ROOT / "tasks" / "compfuzor" / "link_plan.tasks"),
             "when": "_LINK_PLAN is defined"},
        ],
    }


def render_base(tmp: Path, root: Path, prop: dict | None, link_plan: bool) -> None:
    playbook = tmp / "base-guard.pb"
    playbook.write_text(yaml.safe_dump([base_play(root, prop, link_plan)], sort_keys=False))
    run(["ansible-playbook", "-i", "localhost,", "-c", "local", str(playbook)], env=environment(tmp))


def test_dir_that_is_a_family_root_honors_prop(tmp: Path) -> None:
    """fs_base/link_plan must not bare-DIRMODE a DIR the family declares."""
    root = tmp / "caps-shape"
    deployment = root / "etcs" / "fs-prop-caps"
    deployment.mkdir(parents=True)
    deployment.chmod(0o700)

    render_base(tmp, root, {"mode": "0755"}, link_plan=True)
    assert mode_of(deployment) == 0o755, "fs_base/link_plan re-moded the family-root DIR to bare DIRMODE"
    assert (deployment / "links.json").is_file(), "link plan stopped materializing"

    # Prop-less: unchanged DIRMODE authority.
    root2 = tmp / "caps-shape-unproped"
    deployment2 = root2 / "etcs" / "fs-prop-caps"
    deployment2.mkdir(parents=True)
    deployment2.chmod(0o700)
    render_base(tmp, root2, None, link_plan=True)
    assert mode_of(deployment2) == 0o770, "DIRMODE must still govern a prop-less family-root DIR"


def render_live_shape(tmp: Path, env: dict[str, str]) -> Path:
    """The exact incident render: kanata.srv.pb live-shape, default DIRMODE."""
    etc = tmp / "etc-opt" / "kanata-main"
    (tmp / "srv" / "kanata-main" / "bin").mkdir(parents=True)
    etc.mkdir(parents=True)
    etc.chmod(0o755)
    (etc / "kanata.kbd").write_text("inline aggregate (sentinel-less)\n")
    (etc / "kanata.kbd").chmod(0o644)
    environment = dict(env)
    environment["KANATA_CONFIG_PRESERVE"] = "True"
    run([
        "ansible-playbook", "-i", "localhost,", "-c", "local", "kanata.srv.pb",
        "-e", f"SRVS_DIR={tmp / 'srv'}",
        "-e", f"ETCS_DIR={tmp / 'etc-opt'}",
        "-e", "BINS_RUN_BYPASS=True", "-e", "SYSTEMD_THUNK_BYPASS=True",
        "-e", "PKGS_BYPASS=True", "-e", "APT_BYPASS=True", "-e", "GLOBAL_BINS_BYPASS=True",
    ], env=environment)
    return etc


def test_kanata_live_shape(tmp: Path) -> None:
    """The 2026-10-27 incident, reproduced against the real playbook."""
    etc = render_live_shape(tmp, environment(tmp))
    assert mode_of(etc) == 0o755, "live-shape render re-moded the existing ETC root (the kanata incident)"
    assert (etc / "kanata.kbd").read_text() == "inline aggregate (sentinel-less)\n", "preserved aggregate clobbered"
    assert mode_of(etc / "kanata.kbd") == 0o644
    assert mode_of(etc / "kanata") == 0o755, "receiver input dirs under ETC ignore the declared prop"
    assert (etc / "50-kanata-uinput.rules").is_file(), "non-once ETC files stopped materializing"
    # The prop-less SRV tree keeps bare DIRMODE: no behavior change where no
    # prop is declared.
    assert mode_of(tmp / "srv" / "kanata-main") == 0o770


def main() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    readme = SCRATCH / "README.md"
    if not readme.exists():
        readme.write_text(
            "# fs_hierarchy prop-mode test scratch\n\nIsolated renders for\n"
            "tests/integration/fs_hierarchy_prop_mode.test.py (family-prop mode\n"
            "governance incl. redirected kanata.srv.pb live-shape renders). Safe\n"
            "to delete.\n"
        )

    import tempfile

    with tempfile.TemporaryDirectory(dir=SCRATCH, prefix="prop-") as directory:
        tmp = Path(directory)
        test_declared_prop_governs_preexisting_tree(tmp)
        test_no_prop_keeps_dirmode(tmp)
        test_dir_that_is_a_family_root_honors_prop(tmp)
        test_kanata_live_shape(tmp)

    print("fs_hierarchy prop-mode: all checks passed")


if __name__ == "__main__":
    main()
