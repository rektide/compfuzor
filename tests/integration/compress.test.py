#!/usr/bin/env python3
"""Real playbook renders and CONFIG assembly, confined to scratch directories."""
from pathlib import Path
import json
import os
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]


def run(args, **kwargs):
    result = subprocess.run(args, cwd=ROOT, text=True, capture_output=True, **kwargs)
    assert result.returncode == 0, result.stdout + result.stderr
    return result.stdout


def render(directory, **extra):
    values = {
        "ansible_hostname": "nanomachine", "DIR": str(directory),
        "PREFIX_DIR": str(directory.parent), "ETC": str(directory / "etc"),
        "ETC_DIR": True, "ETC_LINK_BYPASS": True, "LINKS_BYPASS": True,
        "BECOME": False, "PKGS_BYPASS": True, "APT_BYPASS": True,
        "SYSTEMD_THUNK_BYPASS": True, **extra,
    }
    run(["ansible-playbook", "-i", "localhost,", "-c", "local",
         "compress-etc-fstab.etc.pb", "-e", json.dumps(values)])
    return json.loads((directory / "etc/fstab.options.json").read_text())


def test_compression():
    scratch = ROOT / ".test-agent"
    scratch.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=scratch, prefix="compress-") as tmp:
        root = Path(tmp)
        nano = root / "nano"
        spec = render(nano)
        assert set(spec) == {"/", "/mnt/keepstar", "/mnt/bitblaster"}
        assert all("compress=zstd:5" in entry["assert"] for entry in spec.values())
        assert "subvol=/root/default/voodoowarez/amd64" in spec["/"]["assert"]
        assert set(json.loads((nano / "etc/fstab.uninstall.json").read_text())) == set(spec)
        params = json.loads((nano / "etc/kernel.params.json").read_text())
        assert params == ["rootflags=rw,compress=zstd:5,subvol=/root/default/voodoowarez/amd64"]
        assert "rootflags=" in (nano / "README.md").read_text() or "systemd-boot" in (nano / "README.md").read_text()
        assert "install-grub-contribution.sh" not in (nano / "bin/install.sh").read_text()
        env = (nano / "env.export").read_text()
        assert 'export NODE_BIN="/' in env and "/shims/" not in env
        for leaf in ("install-compression.sh", "apply-compression.sh", "uninstall-compression.sh", "status-compression.sh"):
            script = (nano / "bin" / leaf).read_text()
            assert "_cf_misebin_resolve()" in script
            run(["bash", "-n", str(nano / "bin" / leaf)])

        # One multi-mount pass; root selection and all unrelated text survive.
        fixture = root / "fstab"
        original = ("# comment\nLABEL=nano\t/ btrfs defaults,compress=lzo 0 1\n"
                    "LABEL=b /mnt/bitblaster btrfs defaults,noatime 0 0\n"
                    "LABEL=k /mnt/keepstar btrfs defaults,noatime 0 0\n")
        fixture.write_text(original)
        fixture.chmod(0o640)
        env = os.environ | {"FSTAB": str(fixture)}
        # No sudo or mount: generated leaves see fake id/findmnt/mount ahead
        # of PATH; only the temporary fstab is written.
        mock = root / "mock"
        mock.mkdir()
        for name, body in {
            "id": "echo 0",
            "findmnt": '''
case "$*" in
  *'/mnt/keepstar') exit 1 ;;
  *'/mnt/bitblaster') echo xfs ;;
  *FSTYPE*) printf 'autofs\\nbtrfs\\n' ;;
  *SOURCE*) printf 'systemd-1\\n/dev/nanostore\\n' ;;
esac''',
            "mount": 'printf "%s\\n" "$*" >> "$FIXTURE_MOUNT_LOG"',
        }.items():
            tool = mock / name
            tool.write_text(f"#!/bin/sh\n{body}\n")
            tool.chmod(0o755)
        mount_log = root / "mount.log"
        env |= {"PATH": f"{mock}:{env['PATH']}", "FIXTURE_MOUNT_LOG": str(mount_log)}
        action = lambda name: ["bash", str(nano / "bin" / name)]
        status = subprocess.run(action("status-compression.sh"), env=env, text=True, capture_output=True)
        assert status.returncode == 1 and "DRIFT" in status.stdout, status.stdout + status.stderr
        run(action("apply-compression.sh"), env=env)
        assert fixture.read_text() == original  # apply does not install
        assert mount_log.read_text() == "-o remount,compress=zstd:5,subvol=/root/default/voodoowarez/amd64 /dev/nanostore /\n"
        run(action("install-compression.sh"), env=env)
        applied = fixture.read_text()
        assert applied.count("compress=zstd:5") == 3
        assert "subvol=/root/default/voodoowarez/amd64" in applied
        assert "LABEL=nano\t/ btrfs " in applied
        assert fixture.stat().st_mode & 0o777 == 0o640
        run(action("install-compression.sh"), env=env)
        assert fixture.read_text() == applied
        assert "OK" in run(action("status-compression.sh"), env=env)
        run(action("uninstall-compression.sh"), env=env)
        assert "compress=" not in fixture.read_text()
        assert "subvol=/root/default/voodoowarez/amd64" in fixture.read_text()

        grub = root / "grub"
        render(grub, COMPRESS_BOOTLOADER="grub", COMPRESS_ALGO="lzo")
        assert not (grub / "bin/install-kernel-bls.sh").exists()
        assert not (grub / "bin/install-grub-compress.sh").exists()
        assert not (grub / "etc/config.spec.json").exists()
        contribution = json.loads((grub / "etc/grub-contribution.json").read_text())
        assert contribution["rootflags"]["set"]["compress"] == "lzo"
        assert (grub / "bin/install-grub-contribution.sh").exists()

if __name__ == "__main__":
    test_compression()
    print("ok: nano policy, Node pin, install/apply/status/uninstall in fixtures, optional GRUB and lzo")
