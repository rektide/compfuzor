#!/usr/bin/env python3
"""Full receiver/contributor delivery and failure boundaries; no real boot paths."""
from pathlib import Path
import json
import os
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]


def run(args, *, env=None, success=True):
    result = subprocess.run(args, cwd=ROOT, text=True, capture_output=True, env=env)
    if success:
        assert result.returncode == 0, result.stdout + result.stderr
    else:
        assert result.returncode != 0, result.stdout + result.stderr
    return result


def render(playbook, directory, extra=None):
    values = {
        "ansible_hostname": "nanomachine", "DIR": str(directory),
        "PREFIX_DIR": str(directory.parent), "ETC": str(directory / "etc"),
        "ETC_DIR": True, "ETC_LINK_BYPASS": True, "LINKS_BYPASS": True,
        "BECOME": False, "PKGS_BYPASS": True, "APT_BYPASS": True,
        "SYSTEMD_THUNK_BYPASS": True, **(extra or {}),
    }
    run(["ansible-playbook", "-i", "localhost,", "-c", "local", playbook, "-e", json.dumps(values)])


def executable(path, body):
    path.write_text("#!/bin/bash\nset -eu\n" + body)
    path.chmod(0o755)


def test_receiver():
    with tempfile.TemporaryDirectory(dir="/tmp/opencode", prefix="grub-receiver-") as tmp:
        root = Path(tmp)
        receiver, producer = root / "receiver", root / "compression"
        native = root / "native"
        native.mkdir()
        boot = root / "grub.cfg"
        boot.write_text("# original boot configuration\n")
        unrelated = native / "10-provider.cfg"
        unrelated.write_text("GRUB_TIMEOUT=17\n")
        tools = root / "tools"
        tools.mkdir()
        executable(tools / "id", "printf '0\\n'\n")  # bypass only the privilege guard on scratch paths
        mkconfig, checker = tools / "mkconfig", tools / "checker"
        executable(mkconfig, 'test "$1" = -o\nprintf "# VALID generated configuration\\n" > "$2"\n')
        executable(checker, 'grep -q VALID "$1"\n')
        render("grub.etc.pb", receiver, {"GRUB_DEFAULTS_DIR": str(native), "GRUB_CFG": str(boot),
               "GRUB_MKCONFIG": str(mkconfig), "GRUB_SCRIPT_CHECK": str(checker)})
        assert not (native / "90-compfuzor.cfg").exists()
        assert boot.read_text() == "# original boot configuration\n"
        run(["bash", str(receiver / "bin/assemble-grub.sh")])
        stage = receiver / "etc/grub-defaults.cfg"
        first = stage.read_text()
        render("compress-etc-fstab.etc.pb", producer, {"COMPRESS_BOOTLOADER": "grub", "COMPRESS_GRUB_RECEIVER": str(receiver)})
        run(["bash", str(producer / "bin/install-grub-contribution.sh")])
        assert "zstd:5" in stage.read_text() and first != stage.read_text()
        assert not (native / "90-compfuzor.cfg").exists(), "registration must not publish"
        remote = ["node", str(receiver / "bin/config-remote.mjs")]
        member = receiver / "etc/grub.d/50-compress-etc-fstab.json"
        assert member.is_symlink()
        bad = root / "bad.json"
        bad.write_text('{"kernel":{"set":{"rootflags":"wrong"}}}')
        before = stage.read_bytes()
        run(remote + ["put", "contributions", str(bad), "99-bad.json"], success=False)
        assert stage.read_bytes() == before and not (member.parent / "99-bad.json").exists()
        run(remote + ["disable", "contributions", member.name])
        assert "zstd:5" not in stage.read_text()
        run(remote + ["enable", "contributions", member.name])
        assert "zstd:5" in stage.read_text()

        # Use real generated action scripts with fake privilege detection and
        # stub GRUB commands, all destinations confined to this directory.
        env = {**os.environ, "PATH": str(tools) + os.pathsep + os.environ["PATH"]}
        env.pop("DIR", None)
        run(["bash", str(receiver / "bin/install-grub.sh")], env=env)
        run(["bash", str(receiver / "bin/status.sh")], env=env)
        dropin = native / "90-compfuzor.cfg"
        assert dropin.read_bytes() == stage.read_bytes()
        assert dropin.stat().st_mode & 0o777 == 0o644
        assert unrelated.read_text() == "GRUB_TIMEOUT=17\n"
        assert boot.read_text() == "# original boot configuration\n", "install must not regenerate"
        run(["bash", str(receiver / "bin/apply-grub.sh")], env=env)
        assert "VALID" in boot.read_text()
        backups = list(root.glob("grub.cfg.compfuzor-backup.*"))
        assert len(backups) == 1 and backups[0].read_text() == "# original boot configuration\n"
        run(["bash", str(receiver / "bin/apply-grub.sh")], env=env)
        assert len(list(root.glob("grub.cfg.compfuzor-backup.*"))) == 1
        executable(mkconfig, 'printf "# INVALID\\n" > "$2"\n')
        executable(checker, 'exit 3\n')
        before = boot.read_bytes()
        run(["bash", str(receiver / "bin/apply-grub.sh")], env=env, success=False)
        assert boot.read_bytes() == before
        assert not list(root.glob("grub.cfg.compfuzor-candidate.*"))
        executable(mkconfig, 'exit 7\n')
        run(["bash", str(receiver / "bin/apply-grub.sh")], env=env, success=False)
        assert boot.read_bytes() == before


if __name__ == "__main__":
    test_receiver()
    print("ok: standalone GRUB receiver, ordinary compression registration, disable/enable/rollback, explicit publish/apply and failure preservation")
