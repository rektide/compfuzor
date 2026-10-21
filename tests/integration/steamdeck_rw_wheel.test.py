#!/usr/bin/env python3
"""steamdeck-rw wheel-directory helper: render + behavioral verification.

Renders steamdeck-rw.srv.pb into scratch (no become, no run), then exercises
the generated install-wheel.sh with a stubbed sudo that mirrors the default
system paths into scratch. No privileged operations, no writes outside the
temporary directory.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
import stat
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[2]

DEFAULT_DIRS = [
    "/etc/opt",
    "/opt",
    "/srv",
    "/usr/local/bin",
    "/etc/systemd/system",
    "/etc/udev/rules.d",
    "/etc/sysusers.d",
    "/etc/kanata",
]
SUDO_SHIM = """#!/usr/bin/env bash
# Test stub: log argv, mirror default system paths into $WHEEL_MIRROR, and
# emulate root's chgrp freedom by mapping `chgrp wheel` to the current group.
set -u
if [ -n "${SUDO_LOG:-}" ]; then
  { printf 'sudo'; for a in "$@"; do printf ' %q' "$a"; done; printf '\\n'; } >> "$SUDO_LOG"
fi
args=()
for a in "$@"; do
  if [ -n "${WHEEL_MIRROR:-}" ]; then
    case "$a" in
      /etc/*|/opt|/srv|/usr/local/bin) a="$WHEEL_MIRROR$a" ;;
    esac
  fi
  args+=("$a")
done
if [ "${args[0]}" = chgrp ] && [ "${args[1]}" = wheel ]; then
  args[1]="$(id -gn)"
fi
exec "${args[@]}"
"""


def run(command: list[str], env: dict) -> subprocess.CompletedProcess[str]:
    return subprocess.run(command, cwd=ROOT, env=env, text=True, capture_output=True)


def make_dir(path: Path, mode: int) -> None:
    path.mkdir(parents=True, mode=mode)
    path.chmod(mode)


def group_writable(path: Path) -> bool:
    return bool(stat.S_IMODE(path.stat().st_mode) & stat.S_IWGRP)


def test_install_wheel_helper() -> None:
    with tempfile.TemporaryDirectory(prefix="compfuzor-steamdeck-rw-") as temporary:
        scratch = Path(temporary)
        srvs = scratch / "srv"
        etcs = scratch / "etc-opt"
        backing = scratch / "offload-etc-opt"
        shim_dir = scratch / "shim"
        srvs.mkdir()
        etcs.mkdir()
        backing.mkdir()
        shim_dir.mkdir()
        (shim_dir / "sudo").write_text(SUDO_SHIM, encoding="utf-8")
        (shim_dir / "sudo").chmod(0o755)

        extra = {
            "SRVS_DIR": str(srvs),
            "ETCS_DIR": str(etcs),
            "ETC_OPT_BACKING": str(backing),
            "ENV_BYPASS": True,
            "PKGS_BYPASS": True,
            "APT_BYPASS": True,
            "MODULES_BYPASS": True,
            "BINS_RUN_BYPASS": True,
            "GLOBAL_BINS_BYPASS": True,
            "SYSTEMD_THUNK_BYPASS": True,
            "COMFUZOR_SHOULD_BECOME": False,
        }
        env = os.environ.copy()
        env["ANSIBLE_CONFIG"] = str(ROOT / "ansible.cfg")
        rendered = run(
            [
                "ansible-playbook",
                "-i",
                "localhost,",
                "-c",
                "local",
                "steamdeck-rw.srv.pb",
                "-e",
                json.dumps(extra),
            ],
            env,
        )
        if rendered.returncode:
            raise AssertionError(f"render failed:\n{rendered.stdout}\n{rendered.stderr}")

        deployment = srvs / "steamdeck-rw-main"
        wheel = deployment / "bin/install-wheel.sh"
        installer = deployment / "bin/install.sh"
        if not wheel.is_file() or not os.access(wheel, os.X_OK):
            raise AssertionError(f"helper not rendered executable: {wheel}")

        # The root install action composes the wheel helper: unlock +
        # pacman-key first, then wheel dirs ride along (operator direction
        # 2026-10-21: one sudo'd install.sh does the whole setup).
        installer_text = installer.read_text(encoding="utf-8")
        for fragment in ("steamos-readonly disable", "pacman-key --init"):
            if fragment not in installer_text:
                raise AssertionError(f"install.sh missing {fragment!r}:\n{installer_text}")
        if "install-wheel.sh" not in installer_text:
            raise AssertionError(f"install.sh does not compose the wheel helper:\n{installer_text}")

        wheel_text = wheel.read_text(encoding="utf-8")
        for fragment in ("install -d", "chgrp wheel", "chmod g+w"):
            if fragment not in wheel_text:
                raise AssertionError(f"install-wheel.sh missing {fragment!r}:\n{wheel_text}")

        # --help: usage, precise defaults, and the security notes.
        helped = run([str(wheel), "--help"], env)
        if helped.returncode:
            raise AssertionError(f"--help failed:\n{helped.stdout}\n{helped.stderr}")
        for fragment in (
            "Usage: install-wheel.sh",
            "Symlinks",
            "sysusers/udevadm/systemctl",
            "root-equivalent",
            *DEFAULT_DIRS,
        ):
            if fragment not in helped.stdout:
                raise AssertionError(f"--help missing {fragment!r}:\n{helped.stdout}")

        # Defaults run, mirrored into scratch. All mirror dirs are pre-seeded
        # 0755 because the script's existence checks see the real paths; the
        # expected `install -d` lines are computed from that same reality.
        # A nested dir under a covered root must stay untouched (roots only).
        mirror = scratch / "mirror"
        for directory in DEFAULT_DIRS:
            make_dir(mirror / directory.lstrip("/"), 0o755)
        nested = mirror / "srv" / "nested"
        make_dir(nested, 0o755)

        log = scratch / "sudo.log"
        run_env = os.environ.copy()
        run_env["PATH"] = f"{shim_dir}:{run_env['PATH']}"
        run_env["SUDO_LOG"] = str(log)
        run_env["WHEEL_MIRROR"] = str(mirror)
        defaults_run = run([str(wheel)], run_env)
        if defaults_run.returncode:
            raise AssertionError(f"defaults run failed:\n{defaults_run.stdout}\n{defaults_run.stderr}")

        expected: list[str] = []
        for directory in DEFAULT_DIRS:
            if not Path(directory).is_dir():
                expected.append(f"sudo install -d -- {directory}")
            expected.append(f"sudo chgrp wheel -- {directory}")
            expected.append(f"sudo chmod g+w -- {directory}")
        actual = log.read_text(encoding="utf-8").splitlines()
        if actual != expected:
            raise AssertionError(f"unexpected sudo calls:\n{actual}\nexpected:\n{expected}")
        if any("-R" in line or "--recursive" in line for line in actual):
            raise AssertionError(f"recursive permission change:\n{actual}")

        for directory in DEFAULT_DIRS:
            mirrored = mirror / directory.lstrip("/")
            if not mirrored.is_dir():
                raise AssertionError(f"missing mirrored dir: {mirrored}")
            info = mirrored.stat()
            if not info.st_mode & stat.S_IWGRP:
                raise AssertionError(f"not group-writable: {mirrored}")
            if info.st_uid != os.getuid() or info.st_gid != os.getgid():
                raise AssertionError(f"ownership not preserved for {mirrored}")
            if stat.S_IMODE(info.st_mode) != 0o775:
                raise AssertionError(
                    f"mode bits beyond group-write changed for {mirrored}: "
                    f"{oct(stat.S_IMODE(info.st_mode))}"
                )
        if stat.S_IMODE(nested.stat().st_mode) != 0o755:
            raise AssertionError("nested directory modified — helper must be roots-only")

        # Explicit argv override, including whitespace; no mirroring needed.
        argv_root = scratch / "argv"
        make_dir(argv_root / "existing", 0o755)
        argv_env = os.environ.copy()
        argv_env["PATH"] = f"{shim_dir}:{argv_env['PATH']}"
        argv_env["SUDO_LOG"] = str(scratch / "sudo-argv.log")
        targets = [
            str(argv_root / "existing"),
            str(argv_root / "missing"),
            str(argv_root / "dir with spaces"),
        ]
        for attempt in ("first", "idempotent"):
            argv_run = run([str(wheel), *targets], argv_env)
            if argv_run.returncode:
                raise AssertionError(
                    f"argv run ({attempt}) failed:\n{argv_run.stdout}\n{argv_run.stderr}"
                )
            for target in targets:
                path = Path(target)
                if not path.is_dir() or not group_writable(path):
                    raise AssertionError(f"argv target not wheeled ({attempt}): {target}")
        if stat.S_IMODE((argv_root / "existing").stat().st_mode) != 0o775:
            raise AssertionError("argv run changed mode bits beyond group-write")

    print("ok: steamdeck-rw wheel helper renders manual, covers defaults, roots-only")


if __name__ == "__main__":
    test_install_wheel_helper()
