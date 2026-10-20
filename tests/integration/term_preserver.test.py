#!/usr/bin/env python3
"""The term-preserver installer publishes a standalone prefix binary, not target/."""

import json
import os
from pathlib import Path
import subprocess
import tempfile

import yaml


ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / '.test-agent/term-preserver-prefix'


def test_system_prefix_install_is_explicit_and_source_independent():
    settings = yaml.safe_load((ROOT / 'term-preserver.src.pb').read_text())[0]['vars']
    assert settings['USERMODE'] is False
    assert settings['DIR'] == '{{OPTS_DIR}}/{{NAME}}'
    assert settings['NAME'] == 'term-preserver'
    assert settings['RUST_COPY'] is True
    assert settings['BINS_RUN_BYPASS'] is True

    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=SCRATCH) as directory:
        tmp = Path(directory)
        prefix = tmp / 'opt/term-preserver'
        source = tmp / 'source'
        artifact = source / 'target/release/term-preserver'
        artifact.parent.mkdir(parents=True)
        artifact.write_text('#!/bin/sh\nprintf "fixture-term-preserver\\n"\n')
        artifact.chmod(0o755)
        global_bin = tmp / 'global-bin'
        global_bin.mkdir()
        variables = {
            'TYPE': 'term-preserver', 'DIR': str(prefix),
            'REPO_DIR': str(source), 'REPO_BYPASS': True,
            'ARCHIVE_DOWNLOAD': False, 'BECOME': False, 'USER': False,
            'FS_SRCS_BYPASS': True, 'GLOBAL_BINS_DIR': str(global_bin),
            'ETCS_DIR': str(tmp / 'etc'),
        }
        result = subprocess.run(
            ['ansible-playbook', '-i', 'localhost,', '-c', 'local',
             str(ROOT / 'term-preserver.src.pb'), '-e', json.dumps(variables)],
            cwd=ROOT, capture_output=True, text=True, check=False)
        assert result.returncode == 0, result.stdout + result.stderr
        installed = prefix / 'bin/term-preserver'
        command = global_bin / 'term-preserver'
        assert not installed.exists(), 'Rendering must not install the program'
        assert not command.exists(), 'Rendering must not publish the command'
        result = subprocess.run(
            [str(prefix / 'bin/install.sh')], cwd=ROOT,
            env=os.environ | {'DIR': str(prefix), 'GLOBAL_BINS_DIR': str(global_bin)},
            capture_output=True, text=True, check=False)
        assert result.returncode == 0, result.stdout + result.stderr
        assert installed.is_file() and not installed.is_symlink()
        assert installed.stat().st_mode & 0o777 == 0o755
        assert command.is_symlink() and command.resolve() == installed
        assert installed.read_bytes() == artifact.read_bytes()
        artifact.unlink()
        assert subprocess.check_output([str(command)], text=True) == 'fixture-term-preserver\n'
