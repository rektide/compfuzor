#!/usr/bin/env python3
"""environment.d validation, quoting, and deliberately owned install/removal."""

import os
from pathlib import Path
import shlex
import subprocess
import sys
import tempfile

from ansible.errors import AnsibleFilterError

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "library/filter_plugins"))
from environment_d import environment_d_compile

SCRATCH = ROOT / ".test-agent/environment-d"


def rejects(declaration):
    try:
        environment_d_compile(declaration, "/fixture/etc")
    except AnsibleFilterError:
        return
    raise AssertionError(f"accepted invalid declaration: {declaration!r}")


def test_validation():
    assert environment_d_compile({}, "/fixture/etc") == {"files": [], "dirs": [], "bins": []}
    for declaration in (None, [], False, {"../outside.conf": {"env": {}}}, {"foo": {"env": {}}},
                        {"60-foo.conf": {}}, {"60-foo.conf": {"state": "deleted"}},
                        {"60-foo.conf": {"state": "absent", "env": {}}},
                        {"60-foo.conf": {"env": {}, "typo": True}}):
        rejects(declaration)
    for key, value in (("BAD-NAME", "x"), ("export FOO", "x"), ("FOO", True), ("FOO", None),
                       ("FOO", ["x"]), ("FOO", "a\nb"), ("FOO", "a\r"), ("FOO", "\x00"),
                       ("FOO", "$(id)"), ("FOO", "`id`"), ("FOO", "{{unresolved}}")):
        rejects({"60-foo.conf": {"env": {key: value}}})
    compiled = environment_d_compile({"60-test.conf": {"env": {"EMPTY": "", "NUMBER": 4}}}, "/fixture/etc")
    assert 'EMPTY=""\nNUMBER="4"\n' in compiled["files"][0]["content"]
    assert all(record["scope"] == ["user"] and record["env"] is False and record["run"] is False for record in compiled["bins"])


def test_install_and_native_parser():
    SCRATCH.mkdir(parents=True, exist_ok=True)
    (SCRATCH / "README.md").write_text("# environment.d scratch\n\nIsolated staging, homes, and Ansible fixtures; never the live account's config.\n")
    with tempfile.TemporaryDirectory(prefix="unit space-", dir=SCRATCH) as directory:
        temporary = Path(directory)
        etc, home = temporary / "deploy/etc", temporary / "home"
        config = home / ".config"
        target = config / "environment.d/60-probe.conf"
        stage = etc / "environment.d/60-probe.conf"
        values = {
            "CF_ENV_HOME": "$HOME/data with spaces",
            "CF_ENV_SPECIAL": ' quote" back\\slash apostrophe\' snow☃ ',
            "CF_ENV_DEFAULT": "${CF_ENV_MISSING:-fallback}",
            "CF_ENV_REF": "${CF_ENV_HOME}/child",
            # Some systemd versions ignore a syntactically empty assignment;
            # a native expansion can still deliberately produce an empty value.
            "CF_ENV_EMPTY": "${CF_ENV_HOME:+}",
        }
        declarations = {"60-probe.conf": {"env": values}}
        compiled = environment_d_compile(declarations, str(etc))
        stage.parent.mkdir(parents=True)
        stage.write_text(compiled["files"][0]["content"])
        scripts = {}
        for record in compiled["bins"]:
            script = temporary / record["name"]
            script.write_text("#!/bin/bash\nset -eu\n" + record["content"])
            subprocess.run(["bash", "-n", str(script)], check=True)
            scripts[record["name"]] = script
        env = {"HOME": str(home), "PATH": "/usr/bin:/bin"}

        def run(name="install-environment-d.sh", *, check=True, extra=None):
            result = subprocess.run(["bash", str(scripts[name])], env=env | (extra or {}), capture_output=True, text=True)
            if check:
                assert result.returncode == 0, result.stderr
            return result

        run()
        run()  # idempotent
        assert target.is_symlink() and target.readlink() == stage
        # The native generator parses isolated config without talking to systemd
        # or D-Bus; system defaults can coexist, only CF_ENV_* keys are examined.
        generator = Path("/usr/lib/systemd/user-environment-generators/30-systemd-environment-d-generator")
        if generator.exists():
            result = subprocess.run([str(generator)], env=env | {"XDG_CONFIG_HOME": str(config)}, capture_output=True, text=True, check=True)
            parsed = dict(token.split("=", 1) for token in shlex.split(result.stdout))
            assert parsed["CF_ENV_HOME"] == str(home) + "/data with spaces", result.stdout
            assert parsed["CF_ENV_SPECIAL"] == values["CF_ENV_SPECIAL"], result.stdout
            assert parsed["CF_ENV_DEFAULT"] == "fallback", result.stdout
            assert parsed["CF_ENV_REF"] == str(home) + "/data with spaces/child", result.stdout
            assert parsed["CF_ENV_EMPTY"] == "", result.stdout
        run("uninstall-environment-d.sh")
        run("uninstall-environment-d.sh")
        assert not target.is_symlink()
        # Foreign files and even dangling foreign symlinks are never clobbered.
        target.write_text("foreign\n")
        assert run(check=False).returncode != 0
        assert run("uninstall-environment-d.sh", check=False).returncode != 0
        assert target.read_text() == "foreign\n"
        target.unlink()
        target.symlink_to("/missing-foreign-fragment")
        assert run(check=False).returncode != 0
        assert run("uninstall-environment-d.sh", check=False).returncode != 0
        target.unlink()
        run()
        absent = environment_d_compile({"60-probe.conf": {"state": "absent"}}, str(etc))
        assert absent["files"] == []
        scripts["install-environment-d.sh"].write_text("#!/bin/bash\nset -eu\n" + absent["bins"][0]["content"])
        run()
        assert not target.is_symlink() and stage.is_file()  # staging is not pruned
        # Bootstrap override is explicit; relative XDG paths fail closed.
        assert run(extra={"XDG_CONFIG_HOME": "relative"}, check=False).returncode != 0
        scripts["install-environment-d.sh"].write_text("#!/bin/bash\nset -eu\n" + compiled["bins"][0]["content"])
        alternate = temporary / "old config home"
        run(extra={"XDG_CONFIG_HOME": str(config), "ENVIRONMENT_D_CONFIG_HOME": str(alternate)})
        assert (alternate / "environment.d/60-probe.conf").is_symlink()


if __name__ == "__main__":
    test_validation()
    test_install_and_native_parser()
    print("ok: environment.d validation, native parsing, isolated install/uninstall, ownership, and bootstrap override")
