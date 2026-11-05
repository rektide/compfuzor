#!/usr/bin/env python3
"""Exercise the actual shared resolver without root or a real mise install."""
from pathlib import Path
import os
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
HELPER = ROOT / "files/_helpers/nodebin"


def executable(path, body):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("#!/bin/bash\n" + body + "\n")
    path.chmod(0o755)


def test_resolver():
    with tempfile.TemporaryDirectory(dir="/tmp/opencode", prefix="nodebin-") as tmp:
        root = Path(tmp)
        tools = root / "tools"
        tools.mkdir()
        home = root / "nonstandard-home"
        # PATH Node exists but lacks TS. No version-number assumption.
        executable(tools / "node", "exit 1")
        executable(tools / "getent", f"printf 'invoker:x:1:1::%s:/bin/bash\\n' {str(home)!r}")
        for tool in ("cut", "id", "sort"):
            (tools / tool).symlink_to(f"/usr/bin/{tool}")
        real = home / ".local/share/mise/installs/node/26.13.0/bin/node"
        older = home / ".local/share/mise/installs/node/9.0.0/bin/node"
        executable(real, f"printf '%s' {str(real)!r}")
        executable(older, f"printf '%s' {str(older)!r}")
        env = {**os.environ, "PATH": str(tools), "SUDO_USER": "invoker"}
        env.pop("NODE_BIN", None)

        def run(extra=None):
            return subprocess.run(
                ["/bin/bash", "-c", 'source "$1"; _cf_node_resolve', "test", str(HELPER)],
                env={**env, **(extra or {})}, capture_output=True, text=True,
            )

        result = run()
        assert result.returncode == 0, result.stderr
        assert result.stdout.strip() == str(real), result.stdout
        assert run({"NODE_BIN": str(older)}).stdout.strip() == str(older)
        bad = run({"NODE_BIN": str(root / "missing")})
        assert bad.returncode != 0 and "re-render" in bad.stderr
        # Shim resolution must return process.execPath, not the shim path.
        executable(tools / "node", f"printf '%s' {str(real)!r}")
        assert run().stdout.strip() == str(real)
        executable(tools / "node", "exit 1")
        real.unlink()
        older.unlink()
        failed = run()
        assert failed.returncode != 0 and "no Node" in failed.stderr


if __name__ == "__main__":
    test_resolver()
    print("ok: nodebin explicit pin, capability failure, sudo home, numeric versions, shim realpath")
