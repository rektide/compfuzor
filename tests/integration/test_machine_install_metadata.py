"""Read-only metadata checks and mocked nspawn/btrfs on scratch images."""

import os
from pathlib import Path
import shutil
from stat import S_IMODE
import subprocess
import uuid

import pytest


ROOT = Path(__file__).resolve().parents[2]
INSTALL = ROOT / "files/mkosi/machine-install.ts"


def invoke(cwd, *args, env=None):
    return subprocess.run(
        ["node", str(INSTALL), *map(str, args)], cwd=cwd, env=env,
        text=True, capture_output=True, check=False,
    )


def stat_metadata(tree):
    return {
        str(path.relative_to(tree)): (st.st_uid, st.st_gid, S_IMODE(st.st_mode), st.st_ctime_ns)
        for path in tree.rglob("*") if (st := path.lstat())
    }


def logged(calls):
    return calls.read_text().rstrip("\0").split("\0")


@pytest.fixture
def mock_env(tmp_path):
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    calls = tmp_path / "commands"
    for command in ("sudo", "chown", "systemd-nspawn", "findmnt", "btrfs", "cp", "machinectl"):
        stub = bin_dir / command
        stub.write_text(
            '#!/bin/sh\nprintf "%s %s\\000" "${0##*/}" "$*" >> "$CALLS"\n'
            + ('printf "btrfs\\n"\n' if command == "findmnt" else "")
        )
        stub.chmod(0o755)
    return os.environ | {
        "PATH": f"{bin_dir}:{os.environ['PATH']}", "CALLS": str(calls),
        "COMPFUZOR_CHECKOUT": str(tmp_path),
    }, calls


@pytest.fixture
def native_tree(tmp_path):
    if os.geteuid() != 0:
        pytest.skip("native ownership fixtures require root; run only this test file as root in scratch")
    tree = tmp_path / "var/output" / f"test-metadata-{uuid.uuid4().hex}"
    (tree / "usr/bin").mkdir(parents=True)
    (tree / "etc").mkdir()
    for rel, gid, mode in [
        ("etc/shadow", 42, 0o640), ("etc/gshadow", 42, 0o640),
        ("usr/bin/su", 0, 0o4755), ("usr/bin/passwd", 0, 0o4755),
        ("usr/bin/chage", 42, 0o2755), ("usr/bin/sudo", 0, 0o4755),
        ("usr/bin/pkexec", 0, 0o4755), ("etc/sudo.conf", 0, 0o644),
        ("etc/sudoers", 0, 0o440), ("etc/example-daemon", 102, 0o600),
    ]:
        path = tree / rel
        path.touch()
        os.chown(path, 123 if rel == "etc/example-daemon" else 0, gid)
        path.chmod(mode)
    return tree


def test_reject_missing_tree(tmp_path):
    result = invoke(tmp_path, "check-tree", tmp_path / "absent")
    assert result.returncode != 0
    assert "ENOENT" in result.stderr


def test_reject_symlink_tree(tmp_path):
    actual = tmp_path / "rootfs"
    actual.mkdir()
    link = tmp_path / "shortcut"
    link.symlink_to(actual)
    result = invoke(tmp_path, "check-tree", link)
    assert result.returncode != 0
    assert "expected a real root:root directory" in result.stderr


@pytest.mark.parametrize("damage, expected", [
    ("rootless", "expected a real root:root directory"),
    ("setuid", "usr/bin/sudo: expected regular file 0:0 mode 4755"),
    ("group", "etc/shadow: expected regular file 0:42 mode 640"),
    ("missing", "usr/bin/su: ENOENT"),
    ("symlink", "usr/bin/pkexec: expected regular file"),
])
def test_bad_tree_fails_before_any_mutation(tmp_path, native_tree, mock_env, damage, expected):
    env, calls = mock_env
    if damage == "rootless":
        os.chown(native_tree, 1000, 1000)
    elif damage == "setuid":
        (native_tree / "usr/bin/sudo").chmod(0o755)
    elif damage == "group":
        os.chown(native_tree / "etc/shadow", 0, 0)
    elif damage == "missing":
        (native_tree / "usr/bin/su").unlink()
    else:
        (native_tree / "usr/bin/pkexec").unlink()
        (native_tree / "usr/bin/pkexec").symlink_to("/usr/bin/su")
    before = stat_metadata(native_tree)
    # Do not fall through to a same-named raw when the tree exists but is bad.
    native_tree.with_suffix(".raw").touch()
    result = invoke(tmp_path, "provision", native_tree.name, "stub.pb", env=env)
    assert result.returncode != 0
    assert expected in result.stderr
    assert "Rebuild from clean inputs as native root" in result.stderr
    assert not calls.exists()
    assert stat_metadata(native_tree) == before


def test_native_provision_preserves_package_and_daemon_metadata(tmp_path, native_tree, mock_env):
    env, calls = mock_env
    before = stat_metadata(native_tree)
    result = invoke(tmp_path, "provision", native_tree.name, "stub.pb", env=env)
    assert result.returncode == 0, result.stderr
    commands = logged(calls)
    assert len(commands) == 5  # prep, playbook, install lane, zim import, cleanup
    assert all(line.startswith(f"systemd-nspawn --quiet --directory=var/output/{native_tree.name} ")
               and "--private-users=no --private-users-ownership=off" in line for line in commands)
    assert stat_metadata(native_tree) == before


def test_raw_provision_uses_unchanged_nspawn_target(tmp_path, native_tree, mock_env):
    env, calls = mock_env
    raw = native_tree.with_suffix(".raw")
    native_tree.rename(tmp_path / "moved-tree")
    raw.touch()
    native_tree.symlink_to(raw.name)  # mkosi's shortcut for disk images
    result = invoke(tmp_path, "provision", native_tree.name, "stub.pb", env=env)
    assert result.returncode == 0, result.stderr
    assert all(line.startswith(f"systemd-nspawn --quiet --image=var/output/{raw.name} ")
               and "--private-users" not in line for line in logged(calls))


def test_forced_tree_install_checks_source_before_deleting_destination(tmp_path, native_tree, mock_env):
    env, calls = mock_env
    dest = tmp_path / "dest"
    (dest / native_tree.name).mkdir(parents=True)
    (native_tree / "usr/bin/su").chmod(0o755)
    command = tmp_path / "tree-install"
    command.symlink_to(INSTALL)
    result = subprocess.run(
        ["node", str(command), "--force", "--into", str(dest), native_tree.name, str(native_tree)],
        cwd=tmp_path, env=env, text=True, capture_output=True, check=False,
    )
    assert result.returncode != 0
    assert "usr/bin/su: expected regular file 0:0 mode 4755" in result.stderr
    assert logged(calls) == ["findmnt -n -o FSTYPE --target /var/lib/machines"]


def test_capability_loss_fails_check(tmp_path, native_tree):
    if not shutil.which("setcap") or not shutil.which("getcap"):
        pytest.skip("requires libcap utilities for real capability fixture")
    binary = native_tree / "usr/bin/kwin_wayland"
    shutil.copy2("/usr/bin/true", binary)
    result = subprocess.run(["setcap", "cap_sys_nice=ep", str(binary)], capture_output=True)
    if result.returncode:
        pytest.skip(f"fixture filesystem does not support setting capabilities: {result.stderr!r}")
    result = invoke(tmp_path, "check-tree", native_tree)
    assert result.returncode == 0, result.stderr
    assert os.getxattr(binary, "security.capability")

    # On Linux even a root chown to the same IDs drops file capabilities.
    os.chown(binary, 0, 0)
    result = invoke(tmp_path, "check-tree", native_tree)
    assert result.returncode != 0
    assert "usr/bin/kwin_wayland: expected native cap_sys_nice=ep" in result.stderr
