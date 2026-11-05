#!/usr/bin/env python3
"""Exercise the actual shared resolver without root or a real mise install."""
from pathlib import Path
import os
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
HELPER = ROOT / "files/misebin/resolve.sh"


def executable(path, body):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_symlink():
        path.unlink()
    path.write_text("#!/bin/bash\n" + body + "\n")
    path.chmod(0o755)


def test_resolver():
    with tempfile.TemporaryDirectory(dir="/tmp/opencode", prefix="misebin-") as tmp:
        root = Path(tmp)
        tools = root / "tools"
        tools.mkdir()
        home = root / "nonstandard-home"
        # PATH Node exists but lacks TS. No version-number assumption.
        executable(tools / "node", "exit 1")
        executable(tools / "getent", f"printf 'invoker:x:1:1::%s:/bin/bash\\n' {str(home)!r}")
        for tool in ("cut", "id", "sort", "readlink"):
            (tools / tool).symlink_to(f"/usr/bin/{tool}")
        real = home / ".local/share/mise/installs/node/26.13.0/bin/node"
        older = home / ".local/share/mise/installs/node/9.0.0/bin/node"
        executable(real, f"printf '%s' {str(real)!r}")
        executable(older, f"printf '%s' {str(older)!r}")
        env = {**os.environ, "PATH": str(tools), "SUDO_USER": "invoker"}
        env.pop("NODE_BIN", None)

        def run(extra=None, tool="node", check="node-typescript"):
            return subprocess.run(
                ["/bin/bash", "-c", 'source "$1"; _cf_misebin_resolve "$2" "$3"', "test", str(HELPER), tool, check],
                env={**env, **(extra or {})}, capture_output=True, text=True,
            )

        result = run()
        assert result.returncode == 0, result.stderr
        assert result.stdout.strip() == str(real), result.stdout
        assert run({"NODE_BIN": str(older)}).stdout.strip() == str(older)
        # Honor mise's selected version instead of always picking the newest
        # installation. Under sudo, query as the invoking user via runuser.
        executable(tools / "id", 'if [ "$1" = -u ]; then echo 0; else echo invoker; fi')
        executable(tools / "mise", f"printf '%s' {str(older)!r}")
        log = root / "runuser.log"
        executable(tools / "runuser", f"printf '%s' \"$*\" > {str(log)!r}\nshift 3\nexec \"$@\"")
        assert run().stdout.strip() == str(older)
        assert log.read_text().startswith("-u invoker -- ")
        (tools / "mise").unlink()
        (tools / "id").unlink()
        (tools / "id").symlink_to("/usr/bin/id")
        bad = run({"NODE_BIN": str(root / "missing")})
        assert bad.returncode != 0 and "re-render" in bad.stderr
        # An executable in shims must never itself be pinned. Without a
        # usable mise command, fallback discovery selects a real installation.
        shim = root / "shims/node"
        executable(shim, "exit 0")
        assert run({"NODE_BIN": str(shim)}).returncode != 0
        python = tools / "python"
        executable(python, "exit 0")
        assert run(tool="python", check="executable").stdout.strip() == str(python)
        executable(tools / "node", "exit 1")
        real.unlink()
        older.unlink()
        failed = run()
        assert failed.returncode != 0 and "no usable node" in failed.stderr


if __name__ == "__main__":
    test_resolver()
    print("ok: misebin tool selection, capability failure, sudo home, numeric versions, shim refusal")
