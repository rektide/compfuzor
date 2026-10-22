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
    # Both [[bin]] names (term-preserver and tper) install from one checkout.
    assert settings['RUST_ALL'] is True
    # Hosts without a system C compiler supply a target linker by hand;
    # rendering must not attempt the build itself.
    assert settings['BINS_RUN_BYPASS'] is True
    # Exactly one prerequisite bin: the sibling-link script the rust build
    # needs; everything else stays stock rust-subsystem bins.
    bins = settings['BINS']
    assert len(bins) == 1
    assert bins[0]['name'] == 'link-siblings.sh'
    assert bins[0]['run'] is True
    assert bins[0]['basedir'] == 'repo'
    # The sibling sources are explicit first-party overrides, like tta's.
    assert settings['TTA_SRC'] == '/home/rektide/src/tta'
    assert settings['TMAX_SRC'] == '/home/rektide/src/tmux-interface-control'
    assert 'USERMODE' not in settings


def test_zim_module_registers_completion_from_the_checkout():
    settings = yaml.safe_load((ROOT / 'term-preserver.src.pb').read_text())[0]['vars']
    modules = settings['ZIM_MODULES']
    assert len(modules) == 1
    module = modules[0]
    assert module['name'] == 'tper'
    # Checkout-owned module root (DIR/repo/shell/zsh), rendered quoted, before
    # the host's completion phase.
    assert module['source'] == "{{ (REPO_DIR ~ '/shell/zsh') | quote }}"
    assert module['phase'] == 'tools'


if __name__ == "__main__":
    test_opt_deployment_uses_stock_rust_lane()
    test_zim_module_registers_completion_from_the_checkout()
    print("ok: term-preserver rust lane and zim registration")
