#!/usr/bin/env python3
"""fs_hierarchy once/parent guards must read the TARGET filesystem, not the controller's.

Root-cause regression for the deck incident: ``dest is not exists`` and
``parent is not exists`` in tasks/compfuzor/fs_hierarchy.tasks were Jinja
``exists`` tests, which ansible resolves with os.path.exists on the
CONTROLLER. Rerendering kanata-deck.srv.pb from a machine without the deck
tree therefore saw the remote-published kanata.kbd aggregate as missing and
overwrote it with bootstrap content. The inverse divergence is equally
real: this controller carries /etc/opt/kanata-main/kanata.kbd locally, so
the old guard could skip seeding a fresh remote bootstrap.

Under ``-c local`` the controller and the target share one filesystem, so
a plain render cannot expose the divergence. This test shadows ansible's
controller-side ``exists`` test plugin with an env-steered stub returning
one fixed answer for every path (mode "missing" = controller sees nothing,
mode "present" = controller sees everything) while the in-play remote stat
probes see the real scratch tree. In-play assertions first pin that the
shadow is actually active, so the scenarios cannot pass vacuously.

Pinned semantics:

- once: true, target present -> the whole copy is skipped: bytes AND mode
  retained (ownership follows from the skip), including a dest that is an
  existing dangling symlink;
- once: true, target absent -> seeded even when the controller "has" the
  path, and re-seeded after target deletion;
- once absent -> authoritative copy still rewrites changed content;
- preexisting target parent -> never re-created, mode untouched even when
  the controller "lacks" it; missing target parent created even when the
  controller "has" one;
- lineinfile artifacts in the same family keep rendering unchanged.

Finally the real kanata-deck.srv.pb surface is rerendered under the
always-missing stub after a sentinel "aggregate" replaces the bootstrap:
the published config and its mode must survive, which is the exact shape
of the original clobber.
"""

from __future__ import annotations

import os
from pathlib import Path
import subprocess

import yaml


ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent" / "fs-once-guard"

# Controller-side `exists` stub: one fixed answer for every path, steered by
# ONCE_GUARD_EXISTS_MODE so both divergence directions share one plugin.
EXISTS_STUB = '''\
from __future__ import annotations
import os


class TestModule(object):
    def tests(self):
        present = os.environ.get("ONCE_GUARD_EXISTS_MODE", "missing") == "present"
        return {"exists": lambda value: present}
'''

GUARD_FILES = [
    {"name": "kanata.kbd", "mode": "0644", "once": True, "content": "bootstrap v1\n"},
    {"name": "nested/deep/seed.conf", "mode": "0644", "once": True, "content": "seed v1\n"},
    {"name": "authoritative.conf", "mode": "0644", "content": "auth v1\n"},
    {"name": "linefile.conf", "line": "managed line v1", "create": True},
]

PROBE_ABSENT = "/nonexistent-controller-exists-probe"


def run(command: list[str], env: dict[str, str], cwd: Path = ROOT, check: bool = True) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(command, cwd=cwd, env=env, capture_output=True, text=True)
    if check and result.returncode:
        raise AssertionError(f"{command} failed ({result.returncode}):\n{result.stdout}\n{result.stderr}")
    return result


def guard_environment(tmp: Path, mode: str) -> dict[str, str]:
    home = tmp / "home"
    home.mkdir(parents=True, exist_ok=True)
    stub_dir = tmp / "stub_tests"
    stub_dir.mkdir(parents=True, exist_ok=True)
    (stub_dir / "exists.py").write_text(EXISTS_STUB)
    environment = {
        "PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
        "HOME": str(home),
        "ANSIBLE_CONFIG": str(ROOT / "ansible.cfg"),
        # Shadow ansible's controller-side exists test; keep compfuzor's own
        # test_plugins (deftruthy/deffalsy/...) on the search path.
        "ANSIBLE_TEST_PLUGINS": f"{stub_dir}:{ROOT / 'library' / 'test_plugins'}",
        "ONCE_GUARD_EXISTS_MODE": mode,
    }
    for key in ("USER", "LOGNAME", "LANG"):
        if os.environ.get(key):
            environment[key] = os.environ[key]
    return environment


def guard_play(root: Path, files: list[dict], mode: str) -> dict:
    """Play exercising compile_artifacts + fs_hierarchy for one ETC family."""
    expected = mode == "present"
    # Both probes must equal the stub's fixed answer. With the real plugin
    # the absent probe answers False and the existing scratch root answers
    # True, so each mode has one probe that fails loudly if the stub stopped
    # shadowing ansible's controller-side exists test.
    probes = [
        f"('{PROBE_ABSENT}' is exists) | bool == {str(expected).lower()}",
        f"('{root}' is exists) | bool == {str(expected).lower()}",
    ]
    return {
        "hosts": "all",
        "gather_facts": False,
        "vars": {
            "TYPE": "fs-once-guard",
            "NAME": "fs-once-guard",
            "DIR": str(root / "dir"),
            "DIRSET": ["etc"],
            "ETC": str(root / "etcs" / "fs-once-guard"),
            "BECOME": False,
            "DIRMODE": "0755",
            "FILEMODE": "0644",
            "ETC_FILES": files,
        },
        "tasks": [
            {"name": "controller exists shadow is active", "ansible.builtin.assert": {"that": probes}},
            {"ansible.builtin.import_tasks": str(ROOT / "tasks" / "compfuzor" / "compile_artifacts.tasks")},
            {"ansible.builtin.import_tasks": str(ROOT / "tasks" / "compfuzor" / "fs_hierarchy.tasks"),
             "vars": {"include": "etc"}},
        ],
    }


def render_guard(tmp: Path, root: Path, files: list[dict], mode: str) -> None:
    playbook = tmp / "guard.pb"
    playbook.write_text(yaml.safe_dump([guard_play(root, files, mode)], sort_keys=False))
    run(["ansible-playbook", "-i", "localhost,", "-c", "local", str(playbook)],
        env=guard_environment(tmp, mode))


def mode_of(path: Path) -> int:
    return path.stat().st_mode & 0o777


def test_forward_divergence(tmp: Path) -> None:
    """Controller sees nothing (the clobber direction) while the target tree is real."""
    root = tmp / "forward"
    etc = root / "etcs" / "fs-once-guard"
    # fs_base.tasks normally materializes DIR before the family include.
    (root / "dir").mkdir(parents=True)

    # Bootstrap: every dest missing on the target -> once entries seed.
    render_guard(tmp, root, GUARD_FILES, "missing")
    assert (etc / "kanata.kbd").read_text() == "bootstrap v1\n"
    assert mode_of(etc / "kanata.kbd") == 0o644
    assert (etc / "nested" / "deep" / "seed.conf").read_text() == "seed v1\n"
    assert mode_of(etc / "nested") == 0o755 and mode_of(etc / "nested" / "deep") == 0o755
    assert (etc / "authoritative.conf").read_text() == "auth v1\n"
    assert "managed line v1" in (etc / "linefile.conf").read_text()
    assert (root / "dir" / "etc").is_symlink() and os.readlink(root / "dir" / "etc") == str(etc)

    # Publish remote-owned replacements: different bytes, different modes,
    # and a preexisting parent with a non-default mode.
    (etc / "kanata.kbd").write_text("aggregate bytes\n")
    (etc / "kanata.kbd").chmod(0o640)
    (etc / "nested" / "deep" / "seed.conf").write_text("remote seeds v2\n")
    (etc / "nested" / "deep" / "seed.conf").chmod(0o600)
    (etc / "nested").chmod(0o700)

    # Rerender with the controller blind: everything target-side existing
    # must be retained byte-for-byte and mode-for-mode.
    render_guard(tmp, root, GUARD_FILES, "missing")
    assert (etc / "kanata.kbd").read_text() == "aggregate bytes\n"
    assert mode_of(etc / "kanata.kbd") == 0o640, "once entry re-copied: metadata not retained"
    assert (etc / "nested" / "deep" / "seed.conf").read_text() == "remote seeds v2\n"
    assert mode_of(etc / "nested" / "deep" / "seed.conf") == 0o600
    assert mode_of(etc / "nested") == 0o700, "preexisting parent re-created over"
    assert (etc / "authoritative.conf").read_text() == "auth v1\n"

    # A dangling symlink at a once dest is present (lstat semantics): kept,
    # not replaced by a fresh bootstrap file.
    (etc / "kanata.kbd").unlink()
    (etc / "kanata.kbd").symlink_to(str(etc / "nested" / "gone"))
    render_guard(tmp, root, GUARD_FILES, "missing")
    assert (etc / "kanata.kbd").is_symlink()
    assert os.readlink(etc / "kanata.kbd") == str(etc / "nested" / "gone")

    # Non-once entries stay authoritative across the divergence.
    files = [dict(entry) for entry in GUARD_FILES]
    files[2]["content"] = "auth v2\n"
    render_guard(tmp, root, files, "missing")
    assert (etc / "authoritative.conf").read_text() == "auth v2\n"
    assert (etc / "kanata.kbd").is_symlink(), "authoritative rerender disturbed once symlink"


def test_inverse_divergence(tmp: Path) -> None:
    """Controller sees everything (the skipped-bootstrap direction); target tree empty."""
    root = tmp / "inverse"
    etc = root / "etcs" / "fs-once-guard"
    (root / "dir").mkdir(parents=True)

    render_guard(tmp, root, GUARD_FILES, "present")
    assert (etc / "kanata.kbd").read_text() == "bootstrap v1\n", "once bootstrap skipped: controller view won"
    assert mode_of(etc / "kanata.kbd") == 0o644
    assert (etc / "nested" / "deep" / "seed.conf").read_text() == "seed v1\n", "nested once bootstrap skipped"
    assert mode_of(etc / "nested") == 0o755, "missing parent not created: controller view won"
    assert (etc / "authoritative.conf").read_text() == "auth v1\n"
    assert "managed line v1" in (etc / "linefile.conf").read_text()

    # Deletion on the target re-seeds even while the controller "has" the path.
    (etc / "nested" / "deep" / "seed.conf").unlink()
    render_guard(tmp, root, GUARD_FILES, "present")
    assert (etc / "nested" / "deep" / "seed.conf").read_text() == "seed v1\n"

    # Retention still holds when both views claim presence.
    (etc / "kanata.kbd").write_text("aggregate bytes\n")
    (etc / "kanata.kbd").chmod(0o640)
    render_guard(tmp, root, GUARD_FILES, "present")
    assert (etc / "kanata.kbd").read_text() == "aggregate bytes\n"
    assert mode_of(etc / "kanata.kbd") == 0o640


def render_deck(env: dict[str, str], tmp: Path) -> Path:
    """Render kanata-deck.srv.pb with every absolute deck root redirected."""
    etc = tmp / "offload-etc-opt" / "kanata-main"
    node = tmp / "node-bin" / "node"
    node.parent.mkdir(parents=True, exist_ok=True)
    node.write_text("#!/bin/sh\nexit 0\n")
    node.chmod(0o755)
    command = [
        "ansible-playbook", "-i", "localhost,", "-c", "local", "kanata-deck.srv.pb",
        "-e", f"@{ROOT / 'vars/kanata-deck.yaml'}",
        "-e", f"KANATA_DECK_NODE_BIN={node}",
        "-e", f"SRVS_DIR={tmp / 'srv'}",
        "-e", f"KANATA_DECK_OFFLOAD_ETC_OPT={tmp / 'offload-etc-opt'}",
        "-e", f"KANATA_DECK_ETC_OPT={tmp / 'friendly-etc-opt'}",
        "-e", f"KANATA_DECK_RUNTIME_DIR={tmp / 'kanata-runtime'}",
        "-e", f"KANATA_DECK_USR_LOCAL_BIN={tmp / 'usr-local-bin'}",
    ]
    run(command, env=env)
    return etc


def test_deck_surface(tmp: Path) -> None:
    """The original incident shape on the real deck profile.

    First render seeds the bootstrap, then a sentinel aggregate replaces it
    (what the generated caps installer publishes), then a rerender runs with
    the controller blind to every deck path.
    """
    clean = {key: value for key, value in guard_environment(tmp, "missing").items()
             if key not in ("ANSIBLE_TEST_PLUGINS", "ONCE_GUARD_EXISTS_MODE")}
    etc = render_deck(clean, tmp)
    assert (etc / "kanata.kbd").read_text().startswith("(defcfg")

    (etc / "kanata.kbd").write_text("aggregate bytes\n")
    (etc / "kanata.kbd").chmod(0o640)
    (etc / "kanata").chmod(0o700)

    blind = guard_environment(tmp, "missing")
    etc = render_deck(blind, tmp)
    assert (etc / "kanata.kbd").read_text() == "aggregate bytes\n", "deck rerender clobbered published config"
    assert mode_of(etc / "kanata.kbd") == 0o640, "deck rerender changed published config mode"
    assert mode_of(etc / "kanata") == 0o700, "deck rerender re-created preexisting parent"
    assert (etc / "kanata" / "header.kbd").is_file(), "non-once deck files stopped materializing"


def main() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    readme = SCRATCH / "README.md"
    if not readme.exists():
        readme.write_text(
            "# fs_hierarchy once-guard test scratch\n\nIsolated renders for\n"
            "tests/integration/fs_hierarchy_once_guard.test.py (exists-test shadowing\n"
            "plus redirected kanata-deck renders). Safe to delete.\n"
        )

    import tempfile

    with tempfile.TemporaryDirectory(dir=SCRATCH, prefix="guard-") as directory:
        tmp = Path(directory)
        test_forward_divergence(tmp)
        test_inverse_divergence(tmp)
        test_deck_surface(tmp)

    print("fs_hierarchy once-guard: all checks passed")


if __name__ == "__main__":
    main()
