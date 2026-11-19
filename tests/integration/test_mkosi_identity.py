"""Exercise first-boot staging on scratch roots, with no live service actions."""

import subprocess
import shutil
from pathlib import Path

import pytest


IDENTITY = Path(__file__).resolve().parents[2] / "files/mkosi/identity.sh"
SEEDCTL = IDENTITY.parents[1] / "seedctl/cli.ts"


@pytest.fixture(params=["shell", "seedctl"])
def arm(request):
    if request.param == "seedctl" and not shutil.which("node"):
        pytest.skip("Node required for seedctl")
    prefix = (["bash", IDENTITY, "--first-boot"] if request.param == "shell"
              else ["node", SEEDCTL, "identity", "arm"])
    return lambda *args: subprocess.run([*prefix, *args], capture_output=True, text=True)


def write(root, name, value):
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(value)
    return path


@pytest.mark.parametrize("had_id", [True, False])
def test_arms_next_boot_and_preserves_configuration(tmp_path, had_id, arm):
    machine_id = tmp_path / "etc/machine-id"
    if had_id:
        write(tmp_path, "etc/machine-id", "c" * 32 + "\n")
        old_inode = machine_id.stat().st_ino
    preserve = ["etc/passwd", "etc/shadow", "etc/ssh/sshd_config", "etc/hostname",
                "etc/locale.conf", "etc/cloud/cloud-init.disabled", "etc/fstab",
                "root/.ssh/authorized_keys"]
    stale = ["var/lib/dbus/machine-id", "etc/ssh/ssh_host_ed25519_key",
             "etc/ssh/ssh_host_ed25519_key.pub", "var/log/journal/old-id/system.journal",
             "var/log/journal/.hidden", "var/lib/systemd/random-seed",
             "var/lib/systemd/credential.secret"]
    for name in preserve + stale:
        write(tmp_path, name, "fixture\n")

    for _ in range(2):
        result = arm("--root", tmp_path)
        assert result.returncode == 0, result.stderr
        assert machine_id.read_bytes() == b"uninitialized\n"
        if had_id:
            assert machine_id.stat().st_ino == old_inode
        assert not any((tmp_path / name).exists() for name in stale)
        assert (tmp_path / "var/log/journal").is_dir()
        assert all((tmp_path / name).read_text() == "fixture\n" for name in preserve)


@pytest.mark.parametrize("target", [None, "/", "/./"])
def test_refuses_live_root(target, arm):
    result = arm(*(["--root", target] if target else []))
    assert result.returncode != 0
    assert "offline system" in result.stdout + result.stderr


@pytest.mark.parametrize("target", ["etc/machine-id", "etc/ssh", "var/lib/systemd", "var/log/journal"])
def test_refuses_symlink_escape_before_mutation(tmp_path, target, arm):
    root = tmp_path / "root"
    write(root, "etc/passwd", "fixture\n")
    (root / "var").mkdir()
    destination = tmp_path / "outside"
    destination.mkdir()
    protected = write(destination, "random-seed", "preserved\n")
    link = root / target
    link.parent.mkdir(parents=True, exist_ok=True)
    link.symlink_to(protected if target.endswith("machine-id") else destination)
    if not target.endswith("machine-id"):
        write(root, "etc/machine-id", "d" * 32 + "\n")
    result = arm("--root", root)
    assert result.returncode != 0
    assert "refusing symlink" in result.stdout + result.stderr
    assert protected.read_text() == "preserved\n"
    assert link.is_symlink()
    if not target.endswith("machine-id"):
        assert (root / "etc/machine-id").read_text() == "d" * 32 + "\n"
