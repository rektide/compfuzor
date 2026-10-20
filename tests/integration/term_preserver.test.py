#!/usr/bin/env python3
"""term-preserver deploys as a standard /opt rust project, built explicitly."""

from pathlib import Path

import yaml


ROOT = Path(__file__).resolve().parents[2]


def test_opt_deployment_uses_stock_rust_lane():
    settings = yaml.safe_load((ROOT / 'term-preserver.src.pb').read_text())[0]['vars']
    # Fixed /opt deployment prefix, "-git" instance suffix not derived here.
    assert settings['DIR'] == '{{OPTS_DIR}}/term-preserver-git'
    assert settings['RUST'] is True
    assert settings['RUST_BIN'] == 'term-preserver'
    # A real 0755 file lands in GLOBAL_BINS_DIR, not a DIR-relative symlink.
    assert settings['RUST_COPY'] is True
    assert settings['RUST_LOCKED'] is True
    # Hosts without a system C compiler supply a target linker by hand;
    # rendering must not attempt the build itself.
    assert settings['BINS_RUN_BYPASS'] is True
    # Stock rust-subsystem bins only: no per-playbook install-path shims.
    assert 'BINS' not in settings
    assert 'USERMODE' not in settings
