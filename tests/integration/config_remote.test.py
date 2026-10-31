#!/usr/bin/env python3
"""Exercise remote config symlink lifecycle and transactional rebuilds."""

from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[2]


def run(command: list[str], *, check: bool = True) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(command, check=False, text=True, capture_output=True)
    if check and result.returncode:
        raise AssertionError(f"command failed: {command}\n{result.stdout}\n{result.stderr}")
    return result


def test_config_remote() -> None:
    with tempfile.TemporaryDirectory(prefix="compfuzor-config-remote-") as tmp:
        root = Path(tmp)
        host = root / "host"
        target = host / "etc" / "fragments"
        late_target = host / "etc" / "late-dropins"
        sources = root / "producer" / "etc"
        (host / "bin").mkdir(parents=True)
        sources.mkdir(parents=True)
        manager = host / "bin" / "config-remote.mjs"
        manager.write_text(
            (ROOT / "runtime" / "compfuzor-runtime.mjs").read_text(), encoding="utf-8"
        )
        manager.chmod(0o770)
        (host / "etc").mkdir(exist_ok=True)
        (host / "etc" / "config.spec.json").write_text(json.dumps({"version": 2, "defaultContext": "canonical",
            "configs": {
                "app": {"output": str(host / "etc/app.json"), "inputs": []},
                "late": {"output": str(host / "etc/late.json"), "inputs": []},
            },
            "contexts": {"canonical": {"scope": "system", "canonical": True, "root": {"path": "/"}, "configs": {
                "app": {"output": {"path": str(host / "etc/app.json")}, "inputs": []},
                "late": {"output": {"path": str(host / "etc/late.json")}, "inputs": []},
            }}},
            "remotes": {
                "servers": {
                    "config": "app", "directory": str(target), "pattern": "*.json", "disabled_suffix": ".disabled"
                },
                "late-dropins": {
                    "config": "late", "directory": str(late_target), "pattern": "*.json",
                    "disabled_suffix": ".disabled", "initial": "disabled"
                },
            }}), encoding="utf-8")
        rebuild_log = root / "rebuild.log"
        command = host / "bin" / "config" / "run.sh"
        command.parent.mkdir()
        command.write_text(f'#!/bin/sh\necho "$@" >> "{rebuild_log}"\nexit "${{REBUILD_FAIL:-0}}"\n', encoding="utf-8")
        command.chmod(0o770)

        one = sources / "one.json"
        two = sources / "two.json"
        one.write_text('{"version": 1}\n')
        two.write_text('{"version": 2}\n')
        listing = run([str(manager), "list"])
        assert "servers\tconfig=app" in listing.stdout and str(target / "*.json") in listing.stdout
        run([str(manager), "link", "servers", str(one), "example.json"])
        active = target / "example.json"
        assert active.is_symlink() and active.resolve() == one
        assert rebuild_log.read_text().splitlines() == ["app"]

        source_before = two.read_text()
        run([str(manager), "put", "servers", str(two), "example.json"])
        assert active.resolve() == two
        assert two.read_text() == source_before
        run([str(manager), "disable", "servers", "example.json"])
        disabled = target / "example.json.disabled"
        assert disabled.is_symlink() and not os.path.lexists(active)
        run([str(manager), "put", "servers", str(one), "example.json"])
        assert disabled.resolve() == one and not os.path.lexists(active)
        status = run([str(manager), "status", "servers", "example.json"])
        assert "disabled" in status.stdout and str(one.resolve()) in status.stdout
        run([str(manager), "enable", "servers", "example.json"])
        assert active.is_symlink() and not os.path.lexists(disabled)

        rejected = run([str(manager), "put", "servers", str(one), "bad.conf"], check=False)
        assert rejected.returncode == 1 and "does not match" in rejected.stderr
        regular = target / "regular.json"
        regular.write_text("local\n")
        overwrite = run([str(manager), "put", "servers", str(one), "regular.json"], check=False)
        remove_regular = run([str(manager), "remove", "servers", "regular.json"], check=False)
        assert overwrite.returncode == 1 and remove_regular.returncode == 1 and regular.read_text() == "local\n"
        disabled.symlink_to(two)
        conflict = run([str(manager), "remove", "servers", "example.json"], check=False)
        assert conflict.returncode == 1 and "both active and disabled" in conflict.stderr
        disabled.unlink()

        env = os.environ.copy()
        env["REBUILD_FAIL"] = "1"
        failed = subprocess.run([str(manager), "put", "servers", str(two), "example.json"], text=True, capture_output=True, env=env)
        assert failed.returncode == 1 and active.resolve() == one
        failed_remove = subprocess.run([str(manager), "remove", "servers", "example.json"], text=True, capture_output=True, env=env)
        assert failed_remove.returncode == 1 and active.resolve() == one
        failed_disable = subprocess.run(
            [str(manager), "disable", "servers", "example.json"], text=True, capture_output=True, env=env
        )
        assert failed_disable.returncode == 1 and active.is_symlink() and not os.path.lexists(disabled)

        run([str(manager), "remove", "servers", "example.json"])
        assert not os.path.lexists(active)
        run([str(manager), "put", "servers", str(one), "dangling.json"])
        one.unlink()
        dangling = run([str(manager), "status", "servers", "dangling.json"])
        assert "enabled" in dangling.stdout
        run([str(manager), "remove", "servers", "dangling.json"])

        # Opt-in initial-disabled remote: a first put lands at .disabled, and
        # every later put preserves the registered enabled/disabled state.
        three = sources / "three.json"
        three.write_text('{"version": 3}\n')
        late_active = late_target / "three.json"
        late_disabled = late_target / "three.json.disabled"
        run([str(manager), "put", "late-dropins", str(three)])
        assert late_disabled.is_symlink() and late_disabled.resolve() == three
        assert not os.path.lexists(late_active)
        assert "late" in rebuild_log.read_text().splitlines()
        status = run([str(manager), "status", "late-dropins", "three.json"])
        assert "disabled" in status.stdout and str(three.resolve()) in status.stdout

        four = sources / "four.json"
        four.write_text('{"version": 4}\n')
        run([str(manager), "put", "late-dropins", str(four), "three.json"])
        assert late_disabled.resolve() == four and not os.path.lexists(late_active)
        run([str(manager), "enable", "late-dropins", "three.json"])
        run([str(manager), "put", "late-dropins", str(three), "three.json"])
        assert late_active.resolve() == three and not os.path.lexists(late_disabled)
        run([str(manager), "disable", "late-dropins", "three.json"])
        run([str(manager), "put", "late-dropins", str(four), "three.json"])
        assert late_disabled.resolve() == four and not os.path.lexists(late_active)

        # put-matching honors each matching remote's own initial policy.
        five = sources / "five.json"
        five.write_text('{"version": 5}\n')
        run([str(manager), "put-matching", str(five)])
        assert (target / "five.json").is_symlink()
        assert (late_target / "five.json.disabled").is_symlink()
        assert not os.path.lexists(late_target / "five.json")

        # Failed rebuilds roll back a new initial-disabled registration and
        # preserve an existing disabled registration.
        failed_initial = subprocess.run(
            [str(manager), "put", "late-dropins", str(two), "six.json"], text=True, capture_output=True, env=env
        )
        assert failed_initial.returncode == 1
        assert not os.path.lexists(late_target / "six.json.disabled")
        assert not os.path.lexists(late_target / "six.json")
        failed_update = subprocess.run(
            [str(manager), "put", "late-dropins", str(two), "three.json"], text=True, capture_output=True, env=env
        )
        assert failed_update.returncode == 1 and late_disabled.resolve() == four

        # A remote without the opt-in keeps registering enabled.
        run([str(manager), "put", "servers", str(four), "fresh.json"])
        assert (target / "fresh.json").is_symlink()
        assert not os.path.lexists(target / "fresh.json.disabled")


def test_remote_symlink_assembly_and_toggle() -> None:
    with tempfile.TemporaryDirectory(prefix="compfuzor-config-remote-assembly-") as tmp:
        root = Path(tmp)
        host = root / "host"
        target = host / "etc" / "fragments"
        late_target = host / "etc" / "late-dropins"
        source = root / "producer" / "fragment.conf"
        late_source = root / "producer" / "late-fragment.conf"
        output = host / "etc" / "app.conf"
        internal = host / "bin" / "internal" / "config"
        internal.mkdir(parents=True)
        source.parent.mkdir(parents=True)
        source.write_text("remote=true\n", encoding="utf-8")
        late_source.write_text("late=true\n", encoding="utf-8")

        spec = {
            "version": 2, "defaultContext": "canonical",
            "configs": {
                "app": {
                    "output": str(output),
                    "processor": "concat",
                    "inputs": [
                        {
                            "glob": str(target / "*.conf"),
                            "directory": str(target),
                            "pattern": "*.conf",
                            "name": "fragments",
                            "disabled_suffix": ".disabled",
                            "remote": True,
                        }
                    ],
                    "validate": None,
                    "apply": True,
                },
                "late": {
                    "output": str(host / "etc" / "late.conf"),
                    "processor": "concat",
                    "inputs": [
                        {
                            "glob": str(late_target / "*.conf"),
                            "directory": str(late_target),
                            "pattern": "*.conf",
                            "name": "late-dropins",
                            "disabled_suffix": ".disabled",
                            "initial": "disabled",
                            "remote": True,
                        }
                    ],
                    "validate": None,
                    "apply": True,
                },
            },
            "remotes": {
                "fragments": {
                    "config": "app",
                    "directory": str(target),
                    "pattern": "*.conf",
                    "disabled_suffix": ".disabled",
                },
                "late-dropins": {
                    "config": "late",
                    "directory": str(late_target),
                    "pattern": "*.conf",
                    "disabled_suffix": ".disabled",
                    "initial": "disabled",
                },
            },
        }
        spec["contexts"] = {"canonical": {"scope": "system", "canonical": True, "root": {"path": "/"},
            "configs": {
                "app": {"output": {"path": str(output)}, "inputs": [{"path": str(target)}]},
                "late": {"output": {"path": str(host / "etc" / "late.conf")}, "inputs": [{"path": str(late_target)}]},
            }}}
        (host / "etc").mkdir(exist_ok=True)
        (host / "etc" / "config.spec.json").write_text(json.dumps(spec), encoding="utf-8")

        manager = host / "bin" / "config-remote.mjs"
        manager.write_text(
            (ROOT / "runtime" / "compfuzor-runtime.mjs").read_text(),
            encoding="utf-8",
        )
        manager.chmod(0o770)
        runner = host / "bin" / "config" / "run.sh"
        runner.parent.mkdir()
        runner.write_text(
            f'#!/bin/bash\nexport DIR="{host}"\nexec bash "{ROOT / "files" / "config-run.sh"}" "$@"\n',
            encoding="utf-8",
        )
        runner.chmod(0o770)
        command = host / "bin" / "config" / "command.mjs"
        command.write_text(
            f'#!/bin/bash\nif [ "$1" = --action ]; then shift 4; else shift 2; fi\nexec "{runner}" "$@"\n', encoding="utf-8"
        )
        command.chmod(0o770)
        leaf = internal / "app"
        leaf.write_text(
            """#!/bin/bash
: > "$CONFIG_CANDIDATE"
while IFS=$'\\t' read -r _kind _identity path _block; do
  cat "$path" >> "$CONFIG_CANDIDATE"
done < "$CONFIG_INPUTS_FILE"
""",
            encoding="utf-8",
        )
        leaf.chmod(0o770)
        late_leaf = internal / "late"
        late_leaf.write_text(leaf.read_text(encoding="utf-8"), encoding="utf-8")
        late_leaf.chmod(0o770)
        assemble = host / "bin" / "config-assemble.sh"
        assemble.symlink_to("config/command.mjs")
        run([str(manager), "put", "fragments", str(source)])
        active = target / source.name
        assert active.is_symlink()
        assert output.read_text(encoding="utf-8") == "remote=true\n"

        run([str(manager), "disable", "fragments", source.name])
        disabled = target / f"{source.name}.disabled"
        assert disabled.is_symlink() and not os.path.lexists(active)
        assert output.read_text(encoding="utf-8") == ""

        run([str(manager), "enable", "fragments", source.name])
        assert active.is_symlink() and not os.path.lexists(disabled)
        assert output.read_text(encoding="utf-8") == "remote=true\n"

        # An initial-disabled registration lands at .disabled and the disabled
        # record is excluded from the assembled output until enabled.
        run([str(manager), "put", "late-dropins", str(late_source)])
        late_disabled = late_target / f"{late_source.name}.disabled"
        assert late_disabled.is_symlink() and not os.path.lexists(late_target / late_source.name)
        assert (host / "etc" / "late.conf").read_text(encoding="utf-8") == ""
        run([str(manager), "enable", "late-dropins", late_source.name])
        assert (late_target / late_source.name).is_symlink() and not os.path.lexists(late_disabled)
        assert (host / "etc" / "late.conf").read_text(encoding="utf-8") == "late=true\n"


if __name__ == "__main__":
    test_config_remote()
    test_remote_symlink_assembly_and_toggle()
    print("ok: remote config lifecycle")
