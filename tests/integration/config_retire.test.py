#!/usr/bin/env python3
"""Focused automatic CONFIG uninstall rehearsal; every subprocess is bounded."""
from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]


def test_retire():
    scratch = ROOT / ".test-agent" / "config-retire"
    scratch.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=scratch) as tmp:
        root = Path(tmp)
        deployment = root / "deployment"
        env = os.environ.copy()
        for key in list(env):
            if key == "DIR" or key.startswith("COMPFUZOR_"):
                env.pop(key)
        env["ANSIBLE_CONFIG"] = str(ROOT / "ansible.cfg")

        def run(*args, ok=True, overrides=None):
            result = subprocess.run([str(a) for a in args], cwd=ROOT,
                                    env=env | (overrides or {}), capture_output=True,
                                    text=True, timeout=30)
            if ok:
                assert result.returncode == 0, result.stdout + result.stderr
            return result

        # A deterministic block-in-file fixture, as in config_graph.test.py.
        processor = root / "block-in-file"
        processor.write_text('''#!/usr/bin/env python3
import argparse, re
from pathlib import Path
p = argparse.ArgumentParser()
p.add_argument('-n'); p.add_argument('-i'); p.add_argument('-o')
p.add_argument('--remove-match')
a = p.parse_args()
out = Path(a.o); text = out.read_text()
blocks = re.compile(r"^# (.+) start\\n.*?^# \\1 end\\n?", re.M | re.S)
if a.remove_match:
    text = blocks.sub(lambda m: '' if re.search(a.remove_match, m[1]) else m[0], text)
else:
    text += f"# {a.n} start\\n{Path(a.i).read_text()}# {a.n} end\\n"
out.write_text(text)
''')
        processor.chmod(0o755)
        env["CONFIG_BLOCK_IN_FILE"] = str(processor)
        (root / "files").symlink_to(ROOT / "files", target_is_directory=True)
        playbook = root / "render.pb"
        playbook.write_text(f'''---
- hosts: all
  gather_facts: false
  vars_files: [{str(ROOT / 'vars/common.yaml')!r}]
  vars:
    TYPE: retire-test
    NAME: retire-test
    DIR: {str(deployment)!r}
    ETC: {str(deployment / 'etc')!r}
    BINS_DIR: {str(deployment / 'bin')!r}
    BINS: []
    DIRS: []
    ETC_FILES: []
    STATUSES: []
    PKGS: []
    CONFIGS:
      shell.conf:
        processor: block-in-file
      whole.conf:
        processor: concat
  tasks:
    - set_fact:
        SUBSYSTEM: {{}}
    - import_tasks: {str(ROOT / 'tasks/compfuzor/sub_config.tasks')!r}
    - import_tasks: {str(ROOT / 'tasks/compfuzor/gen_config.tasks')!r}
    - import_tasks: {str(ROOT / 'tasks/compfuzor/gen_bins.tasks')!r}
    - file:
        path: "{{{{ item }}}}"
        state: directory
      loop: "{{{{ DIRS + [ETC, BINS_DIR] }}}}"
    - copy:
        dest: "{{{{ ETC }}}}/config.spec.json"
        content: "{{{{ SUBSYSTEM.config.spec | to_json }}}}"
    - import_tasks: {str(ROOT / 'tasks/compfuzor/bins.tasks')!r}
    - import_tasks: {str(ROOT / 'tasks/compfuzor/bins_link.tasks')!r}
''')
        run("ansible-playbook", "-i", "localhost,", "-c", "local", playbook)
        bins = deployment / "bin"
        shell = deployment / "etc/shell.conf"
        inputs = deployment / "etc/shell.conf.d"
        (inputs / "a.conf").write_text("enabled\n")
        outside = "unmanaged\n# other/owned start\nkeep me\n# other/owned end\n"
        shell.write_text(outside)
        run(bins / "config-assemble.sh", "shell")
        before = shell.read_bytes()
        assert b"enabled" in before
        retire = [bins / "config-assemble.sh", "--retire", "shell"]
        assert run(*retire, "--check", "--quiet", ok=False).returncode == 1
        assert shell.read_bytes() == before
        invalid = run(bins / "config-assemble.sh", "--retire", "shell", "whole", ok=False)
        assert invalid.returncode != 0 and "requires block-in-file" in invalid.stderr
        assert shell.read_bytes() == before
        spec_path = deployment / "etc/config.spec.json"
        spec = json.loads(spec_path.read_text())
        spec["configs"]["shell"]["validate"] = "false"
        spec_path.write_text(json.dumps(spec))
        assert run(*retire, ok=False).returncode != 0
        assert shell.read_bytes() == before
        del spec["configs"]["shell"]["validate"]
        spec_path.write_text(json.dumps(spec))
        saved = deployment / "etc/saved-inputs"
        inputs.rename(saved)
        run(bins / "uninstall.sh", overrides={"COMPFUZOR_CONFIG_UNINSTALL_BYPASS": "1"})
        assert shell.read_bytes() == before
        # Even with a foreign inherited DIR, the generated uninstall targets itself.
        run(bins / "uninstall.sh", overrides={"DIR": str(root / "foreign")})
        assert shell.read_text() == outside
        run(bins / "uninstall.sh")
        assert shell.read_text() == outside
        assert (saved / "a.conf").read_text() == "enabled\n"
        saved.rename(inputs)
        run(bins / "config-assemble.sh", "shell")
        assert "enabled\n" in shell.read_text()
        shell.unlink()
        run(bins / "uninstall.sh")
        assert not shell.exists()
        assert not (deployment / "etc/whole.conf").exists()
        # install.sh is the composed counterpart: canonical assembly of every
        # applied recipe restores managed blocks and whole-file outputs alike.
        assert (bins / "install.sh").is_file()
        run(bins / "install.sh", overrides={"DIR": str(root / "foreign")})
        assert "enabled\n" in shell.read_text()
        assert (deployment / "etc/whole.conf").exists()
        # The output was absent before install, so it is rebuilt from the
        # empty candidate base: block-only. Uninstalling then leaves the file
        # present but empty -- never deleted, never phantom-recreated.
        run(bins / "uninstall.sh")
        assert shell.exists() and shell.read_text() == ""


if __name__ == "__main__":
    test_retire()
    print("ok: automatic CONFIG install/uninstall composition, validation, check, bypass and idempotence")
