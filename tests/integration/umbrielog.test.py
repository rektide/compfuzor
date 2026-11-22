#!/usr/bin/env python3
"""Test the Umbrielog playbook offline, without the host's binaries or user bus."""

import json
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from urllib.parse import unquote, urlsplit


ROOT = Path(__file__).resolve().parents[2]
NAMES = ("umbrielog", "umbriel-activity")
UNIT = "umbriel-activity.service"


def run(*args, env=None, check=True):
    result = subprocess.run(args, cwd=ROOT, env=env, text=True, capture_output=True)
    if check and result.returncode:
        raise AssertionError(f"{args} failed:\n{result.stdout}\n{result.stderr}")
    return result


def fixture_repo(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    run("git", "init", "-q", "-b", "main", path)
    (path / "marker").write_text("pinned\n")
    run("git", "-C", path, "add", "marker")
    run("git", "-C", path, "-c", "user.name=Test", "-c", "user.email=test@invalid",
        "commit", "-qm", f"Pin {path.name}")
    pin = run("git", "-C", path, "rev-parse", "HEAD").stdout.strip()
    (path / "marker").write_text("uncommitted developer work\n")
    return pin


def shim(path, body):
    path.write_text("#!/bin/bash\nset -euo pipefail\n" + body)
    path.chmod(0o755)


def state(path):
    info = path.lstat()
    return (info.st_ino, info.st_mtime_ns)


def exercise(scratch):
    home = scratch / "home"
    home.mkdir()
    env = dict(os.environ, HOME=str(home), ANSIBLE_NOCOLOR="1")
    # With a disposable HOME, host mise shims can lose their trust state.
    env["PATH"] = f"/usr/local/bin:/usr/bin:{env['PATH']}"
    for key in ("DIR", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME",
                "XDG_RUNTIME_DIR", "DBUS_SESSION_BUS_ADDRESS"):
        env.pop(key, None)

    projects = home / "src"
    sources = {"umbrielog": scratch / "umbrielog-input", "umbriel-rs": projects / "umbriel-rs",
               "kubeless": scratch / "kubeless-git-backend"}
    pins = {name: fixture_repo(path) for name, path in sources.items()}
    # Real non-colocated jj workspace backed by a different Git directory.
    run("jj", "git", "init", "--git-repo", sources["kubeless"], projects / "kubeless", env=env)
    flags = ["ansible-playbook", "-i", "localhost,", "-c", "local", "umbrielog.src.pb",
             "-e", "ansible_python_interpreter=/usr/bin/python3", "-e", f"HOMEDIR={home}"]

    profile = scratch / "profile.json"
    profile.write_text(json.dumps({
        "REPO": str(sources["umbrielog"]), "GIT_VERSION": pins["umbrielog"],
        "UMBRIEL_RS_REV": pins["umbriel-rs"], "KUBELESS_REV": pins["kubeless"],
    }))
    flags += ["-e", f"@{profile}"]
    run(*flags, env=env)
    assert re.search(r"\bchanged=0\b", run(*flags, env=env).stdout.split("PLAY RECAP")[-1])

    root = home / "src/umbrielog-git"
    for name, pin in pins.items():
        checkout = root / "source" / name
        assert run("git", "-C", checkout, "rev-parse", "HEAD").stdout.strip() == pin
        assert (checkout / "marker").read_text() == "pinned\n"
    backend = run("git", "-C", root / "source/kubeless", "remote", "get-url", "origin")
    origin = backend.stdout.strip()
    if origin.startswith("file://"):
        origin = unquote(urlsplit(origin).path)
    assert Path(origin).resolve() == (sources["kubeless"] / ".git").resolve()

    unit = root / "etc" / UNIT
    rendered = unit.read_text().splitlines()
    assert {"PartOf=umbriel-session.target", "After=umbriel.service", "WantedBy=umbriel-session.target",
            "ExecStart=%h/.local/bin/umbriel-activity --output journal", "RestrictAddressFamilies=AF_UNIX",
            "UMask=0077"} <= set(rendered)
    assert not any(line.startswith(("Environment=", "EnvironmentFile=")) for line in rendered)
    installed = home / ".config/systemd/user" / UNIT
    assert not installed.exists()

    shims = scratch / "shims"
    shims.mkdir()
    env.update(PATH=f"{shims}:{env['PATH']}", TRACE=str(scratch / "trace"))
    shim(shims / "rustup", '''
test "$PWD" = "$DIR/source/umbrielog"
test "$CARGO_TARGET_DIR" = "$DIR/target"
printf '%s\\n' "$*" >> "$TRACE"
case "$*" in
  'run nightly-2026-10-14 cargo build --release --locked -p umbrielog') name=umbrielog ;;
  'run nightly-2026-10-14 cargo build --release --locked --manifest-path producer/Cargo.toml') name=umbriel-activity ;;
  *) exit 2 ;;
esac
mkdir -p "$CARGO_TARGET_DIR/release"
printf '#!/bin/sh\\necho %s\\n' "$name" > "$CARGO_TARGET_DIR/release/$name"
''')
    shim(shims / "systemctl", '''
test -x "$HOME/.local/bin/umbrielog"
test -x "$HOME/.local/bin/umbriel-activity"
test -r "$HOME/.config/systemd/user/umbriel-activity.service"
case "$*" in
  '--user daemon-reload'|'--user enable umbriel-activity.service') ;;
  *) exit 2 ;;
esac
printf '%s\\n' "$*" >> "$TRACE"
''')
    for path in (root / "bin").glob("*.sh"):
        # compfuzor-catalog.sh is a compatibility alias to the JS runner.
        if path.resolve().suffix == ".sh":
            run("bash", "-n", path)
    installer = root / "bin/install-user.sh"
    run(installer, env=env)
    assert installed.is_symlink() and installed.resolve() == unit.resolve()
    binaries = [home / ".local/bin" / name for name in NAMES]
    for name, binary in zip(NAMES, binaries):
        assert run(binary, env=env).stdout.strip() == name
    before = [state(path) for path in [installed, *binaries]]
    run(installer, env=env)
    assert [state(path) for path in [installed, *binaries]] == before

    (root / "source/umbriel-rs/marker").write_text("dirty deployment\n")
    failed = run(installer, env=env, check=False)
    assert failed.returncode and "expected a clean checkout" in failed.stderr
    trace = (scratch / "trace").read_text().splitlines()
    assert len(trace) == 8 and trace[2:4] == trace[6:8] == [
        "--user daemon-reload", "--user enable umbriel-activity.service"]


def test_umbrielog_deployment():
    scratch = ROOT / ".test-agent"
    scratch.mkdir(exist_ok=True)
    with TemporaryDirectory(prefix="umbrielog-test-", dir=scratch) as temporary:
        exercise(Path(temporary))


if __name__ == "__main__":
    test_umbrielog_deployment()
    print("ok: exact checkouts, clean-build guard, ordered user installation, and repeatability")
