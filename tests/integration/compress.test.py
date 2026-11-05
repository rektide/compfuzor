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
    with tempfile.TemporaryDirectory(dir="/tmp/opencode", prefix="compress-") as tmp:
        root = Path(tmp)
        nano = root / "nano"
        spec = render(nano)
        assert set(spec) == {"/", "/mnt/keepstar", "/mnt/bitblaster"}
        assert all(entry["assert"]["compress"] == "zstd:5" for entry in spec.values())
        assert spec["/"]["assert"]["subvol"] == "/root/default/voodoowarez/amd64"
        params = json.loads((nano / "etc/kernel.params.json").read_text())
        assert params == ["rootflags=rw,compress=zstd:5,subvol=/root/default/voodoowarez/amd64"]
        assert "rootflags=" in (nano / "README.md").read_text() or "systemd-boot" in (nano / "README.md").read_text()
        assert "install-grub-contribution.sh" not in (nano / "bin/install.sh").read_text()
        env = (nano / "env.export").read_text()
        assert 'export NODE_BIN="/' in env and "/shims/" not in env
        for leaf in ("install-fstab-options.sh", "apply-fstab-options.sh", "uninstall-fstab-options.sh"):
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
        command = ["node", str(nano / "bin/fstab-options.ts"), "--fstab", str(fixture),
                   "--spec", str(nano / "etc/fstab.options.json")]
        run(command)
        applied = fixture.read_text()
        assert applied.count("compress=zstd:5") == 3
        assert "subvol=/root/default/voodoowarez/amd64" in applied
        assert "LABEL=nano\t/ btrfs " in applied
        assert fixture.stat().st_mode & 0o777 == 0o640
        run(command)
        assert fixture.read_text() == applied
        run(command + ["--reverse"])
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
    print("ok: nano policy, misebin pin/helpers, multi-mount fstab, GRUB producer isolation, lzo")
