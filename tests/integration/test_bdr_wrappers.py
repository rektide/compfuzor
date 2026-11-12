#!/usr/bin/env python3
"""Guard the shared bdr-* wrappers (files/pivot-bdr/bin/).

These files have two consumers (pivot-bdr.srv.pb install, mkosi.toolkit
embed) and previously lived as Jinja blobs, so drift was invisible. Check
shell syntax, the repart command surface they call, and that no stale
pre-rename surface survives anywhere the wrappers or their embeds appear.
"""

from __future__ import annotations

from pathlib import Path
import subprocess

import pytest


ROOT = Path(__file__).resolve().parents[2]
WRAPPERS = sorted((ROOT / "files/pivot-bdr/bin").glob("*.sh"))
EMBEDDERS = [ROOT / "pivot-bdr.srv.pb", ROOT / "mkosi.src.pb"]

# Retired surface: flat-verb rename + scheme rename. Matched as plain
# substrings; "slot path" alone is legitimate English in help text, so the
# guarded form is the old invocation "repart slot".
FORBIDDEN = [
    "repart slot", "repart disk", "repart image", "repart profile",
    "disk plan", "disk apply", "slot set", "slot show",
    "image with", "profile render", "REPART_OS_PREFIX", "REPART_HOME_PREFIX",
    "@OS_PREFIX@", "os/superbfowle",
]


def test_wrappers_exist() -> None:
    assert {p.name for p in WRAPPERS} == {
        "bdr-preflight.sh", "bdr-format.sh", "bdr-migrate.sh", "bdr-grub.sh",
    }


@pytest.mark.parametrize("wrapper", WRAPPERS, ids=lambda p: p.name)
def test_wrapper_is_valid_shell(wrapper: Path) -> None:
    result = subprocess.run(
        ["bash", "-n", str(wrapper)], capture_output=True, text=True, check=False,
    )
    assert result.returncode == 0, result.stderr


def test_migrate_calls_the_flat_surface() -> None:
    body = (ROOT / "files/pivot-bdr/bin/bdr-migrate.sh").read_text()
    assert 'pivot "$DISK" --source "$SRC"' in body
    assert 'write "$DRAFT" --confirm "$DISK"' in body
    assert 'btrfs-default "$SRC"' in body
    assert 'bdr-preflight.sh" "$DISK"' in body  # target passed for overlap check
    assert "readlink -f" in body  # preflight resolved beside the script, not via BINS_DIR


def test_preflight_gates_and_inventory() -> None:
    body = (ROOT / "files/pivot-bdr/bin/bdr-preflight.sh").read_text()
    # Hard gates: source swapfile (replace fails ETXTBSY) and source/target
    # overlap via the parent-disk lookup.
    assert "/proc/swaps" in body
    assert "ETXTBSY" in body
    assert "PKNAME" in body
    # Advisory inventory: raw-fd scan and loop backing file.
    assert "-lname" in body
    assert "BACK-FILE" in body


def test_migrate_runs_release_pass() -> None:
    body = (ROOT / "files/pivot-bdr/bin/bdr-migrate.sh").read_text()
    assert "swapon" in body and "swapoff" in body
    assert 'umount "$mnt"' in body
    assert "moved:" in body and "releasable:" in body and "boot-ready:" in body
    assert "handles0.gpt61s.md" in body  # depth pointer, present or not


def test_format_calls_the_flat_surface() -> None:
    body = (ROOT / "files/pivot-bdr/bin/bdr-format.sh").read_text()
    assert 'format "$TARGET"' in body
    assert 'write "$DRAFT" --confirm "$TARGET"' in body


@pytest.mark.parametrize(
    "forbidden", FORBIDDEN, ids=lambda token: token.replace(" ", "-"),
)
def test_no_stale_surface_survives(forbidden: str) -> None:
    targets = [*WRAPPERS, *EMBEDDERS, ROOT / "files/repart/repart.ts"]
    hits = [str(p) for p in targets if forbidden in p.read_text()]
    assert not hits, f"stale surface '{forbidden}' in: {hits}"


def test_embedders_reference_the_shared_source() -> None:
    pivot = (ROOT / "pivot-bdr.srv.pb").read_text()
    mkosi = (ROOT / "mkosi.src.pb").read_text()
    for name in ("bdr-preflight.sh", "bdr-migrate.sh", "bdr-format.sh", "bdr-grub.sh"):
        assert f"pivot-bdr/bin/{name}" in pivot
        assert f"pivot-bdr/bin/{name}" in mkosi
