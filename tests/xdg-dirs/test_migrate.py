"""Fixture-only black-box coverage for pre-activation XDG migration."""

from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import sys

import pytest
import yaml


ROOT = Path(__file__).resolve().parents[2]
TOOL = ROOT / "files/xdg-dirs/migrate-dirs.py"


@pytest.fixture
def tree(tmp_path):
    home = tmp_path / "home"
    home.mkdir()
    config = tmp_path / "map.json"
    config.write_text(json.dumps({"targets": {"PICTURES": "media/pic"}, "legacy": {
        "Pictures": "PICTURES", "pictures": "PICTURES", "pic": "PICTURES"}}))
    return home, config


def test_legacy_spellings_for_undeclared_keys_are_inert(tree):
    # One declaration map: the legacy table covers all history, so entries
    # whose key is not declared must report-and-skip, never error.
    home, config = tree
    directory(home, "Books", content=True)
    config.write_text(json.dumps({"targets": {"PICTURES": "media/pic"}, "legacy": {
        "Pictures": "PICTURES",
        "Books": "BOOKS", "books": "BOOKS",   # BOOKS not declared
        "Desktop": "DESKTOP"}}))
    result = run(tree)
    assert result.returncode == 0, result.stderr
    assert "ignored legacy spellings" in result.stdout
    assert "Books" in result.stdout and "Desktop" in result.stdout
    assert (home / "Books" / ".hidden-data").exists()  # untouched
    assert not (home / "media/pic").exists()           # nothing planned for it


def run(tree, *args):
    home, config = tree
    return subprocess.run([sys.executable, str(TOOL), "--home", str(home), "--map", str(config), *args],
                          text=True, capture_output=True, check=False)


def directory(home, name, content=False):
    path = home / name
    path.mkdir(parents=True)
    if content:
        (path / ".hidden-data").write_text("precious")
    return path


def snapshot(home):
    # Do not follow links (including ones outside this fixture).
    return sorted((str(p.relative_to(home)), p.lstat().st_ino,
                   os.readlink(p) if p.is_symlink() else p.read_bytes() if p.is_file() else "dir")
                  for p in home.rglob("*"))


def assert_converged(tree):
    home, _ = tree
    before = snapshot(home)
    result = run(tree, "--apply")
    assert result.returncode == 0, result.stdout + result.stderr
    assert snapshot(home) == before
    assert "rename " not in result.stdout


def test_absent_target_rename_nested_dry_run_and_idempotence(tree):
    home, _ = tree
    old = directory(home, "Pictures", True)
    inode = old.stat().st_ino
    before = snapshot(home)
    result = run(tree)
    assert result.returncode == 0
    assert "rename Pictures -> media/pic" in result.stdout
    assert snapshot(home) == before
    result = run(tree, "--apply")
    assert result.returncode == 0, result.stderr
    assert (home / "media/pic").stat().st_ino == inode
    assert old.is_symlink() and old.resolve() == home / "media/pic"
    assert (old / ".hidden-data").read_text() == "precious"
    assert_converged(tree)


@pytest.mark.parametrize("absolute", [False, True])
def test_flip_existing_live_symlink(tree, absolute):
    home, config = tree
    config.write_text(json.dumps({"targets": {"DOCUMENTS": "doc"}, "legacy": {
        "Documents": "DOCUMENTS", "doc": "DOCUMENTS"}}))
    old = directory(home, "Documents", True)
    inode = old.stat().st_ino
    (home / "doc").symlink_to(old if absolute else "Documents")
    assert run(tree).returncode == 0
    result = run(tree, "--apply")
    assert result.returncode == 0, result.stdout + result.stderr
    assert (home / "doc").is_dir() and not (home / "doc").is_symlink()
    assert (home / "doc").stat().st_ino == inode
    assert old.is_symlink() and old.resolve() == home / "doc"
    assert_converged(tree)


@pytest.mark.parametrize("inside", [False, True])
def test_legacy_symlink_already_resolves_into_live(tree, inside):
    home, _ = tree
    live = directory(home, "media/pic/album" if inside else "media/pic", True)
    (home / "Pictures").symlink_to(live)
    before = snapshot(home)
    result = run(tree, "--apply")
    assert result.returncode == 0, result.stderr
    assert "already migrated" in result.stdout
    assert snapshot(home) == before


def test_empty_target_atomically_replaced_by_source(tree):
    home, _ = tree
    old = directory(home, "Pictures", True)
    inode = old.stat().st_ino
    directory(home, "media/pic")
    result = run(tree, "--apply")
    assert result.returncode == 0, result.stderr
    assert "rename over empty live dir" in result.stdout
    assert (home / "media/pic").stat().st_ino == inode
    assert_converged(tree)


@pytest.mark.parametrize("skip", [False, True])
def test_populated_live_and_legacy_collision(tree, skip):
    home, _ = tree
    directory(home, "Pictures", True)
    directory(home, "media/pic", True)
    before = snapshot(home)
    result = run(tree, "--apply", *( ["--skip-collisions"] if skip else []))
    assert result.returncode == (0 if skip else 1)
    assert ("SKIP COLLISION" if skip else "FAIL") in result.stdout
    assert "populated real directories" in result.stdout
    assert snapshot(home) == before


def test_empty_projects_compat_link_to_populated_src(tree):
    home, config = tree
    config.write_text(json.dumps({"targets": {"PROJECTS": "src"}, "legacy": {
        "Projects": "PROJECTS", "projects": "PROJECTS"}}))
    directory(home, "Projects")
    src = directory(home, "src", True)
    inode = src.stat().st_ino
    result = run(tree, "--apply")
    assert result.returncode == 0, result.stderr
    assert (home / "Projects").resolve() == src
    assert src.stat().st_ino == inode and not src.is_symlink()
    assert_converged(tree)


def test_no_legacy_does_not_create_target_or_parents(tree):
    home, _ = tree
    result = run(tree, "--apply")
    assert result.returncode == 0 and "no legacy exists" in result.stdout
    assert list(home.iterdir()) == []


def test_two_populated_legacies_collide_before_any_change(tree):
    home, _ = tree
    directory(home, "Pictures", True)
    directory(home, "pictures", True)
    directory(home, "pic")
    before = snapshot(home)
    result = run(tree, "--apply")
    assert result.returncode == 1 and "populated real directories" in result.stdout
    assert snapshot(home) == before


def test_one_populated_legacy_plus_empty_and_alias(tree):
    home, _ = tree
    old = directory(home, "Pictures", True)
    directory(home, "pictures")
    (home / "pic").symlink_to("Pictures")
    result = run(tree, "--apply")
    assert result.returncode == 0, result.stderr
    for name in ["Pictures", "pictures", "pic"]:
        assert (home / name).is_symlink()
        assert (home / name).resolve() == home / "media/pic"
    assert (old / ".hidden-data").read_text() == "precious"
    assert_converged(tree)


def test_multiple_empty_legacies_choose_first_and_link_others(tree):
    home, _ = tree
    old = directory(home, "Pictures")
    inode = old.stat().st_ino
    directory(home, "pictures")
    result = run(tree, "--apply")
    assert result.returncode == 0, result.stderr
    assert (home / "media/pic").stat().st_ino == inode
    assert (home / "pictures").resolve() == home / "media/pic"
    assert_converged(tree)


@pytest.mark.parametrize("target", ["missing", "outside", "loop", "file"])
def test_symlink_only_no_managed_real_directory_refused(tree, target):
    home, _ = tree
    if target == "outside":
        dest = home.parent / "external"
        dest.mkdir()
        (dest / "data").write_text("precious")
    elif target == "file":
        dest = home / "ordinary-file"
        dest.write_text("precious")
    else:
        dest = home / ("Pictures" if target == "loop" else "missing")
    (home / "Pictures").symlink_to(dest)
    before = snapshot(home)
    result = run(tree, "--apply", "--skip-collisions")
    assert result.returncode == 1  # skip-collisions is not skip-all-errors
    assert snapshot(home) == before


def test_unrelated_legacy_symlink_blocks_entire_key(tree):
    home, _ = tree
    directory(home, "Pictures", True)
    external = home.parent / "external"
    external.mkdir()
    (home / "pictures").symlink_to(external)
    before = snapshot(home)
    result = run(tree, "--apply")
    assert result.returncode == 1 and "unrelated symlink" in result.stdout
    assert snapshot(home) == before


def test_live_symlink_into_legacy_subdirectory_is_not_promoted(tree):
    home, _ = tree
    directory(home, "Pictures/album", True)
    (home / "media").mkdir()
    (home / "media/pic").symlink_to(home / "Pictures/album")
    before = snapshot(home)
    result = run(tree, "--apply")
    assert result.returncode == 1 and "live symlink" in result.stdout
    assert snapshot(home) == before


def test_symlinked_parent_refused(tree):
    home, _ = tree
    directory(home, "Pictures", True)
    external = home.parent / "external"
    external.mkdir()
    (home / "media").symlink_to(external)
    before = snapshot(home)
    result = run(tree, "--apply")
    assert result.returncode == 1 and "parent is not a real directory" in result.stdout
    assert snapshot(home) == before and list(external.iterdir()) == []


@pytest.mark.parametrize("value", ["../outside", "/outside", "media/../pic", "media//pic"])
def test_invalid_target_names_rejected_globally(tree, value):
    home, config = tree
    config.write_text(json.dumps({"targets": {"PICTURES": value}, "legacy": {}}))
    assert run(tree, "--apply").returncode == 2
    assert list(home.iterdir()) == []


def test_overlapping_keys_rejected_globally(tree):
    home, config = tree
    config.write_text(json.dumps({"targets": {"PICTURES": "media", "MUSIC": "media/music"}, "legacy": {}}))
    assert run(tree, "--apply").returncode == 2
    assert list(home.iterdir()) == []


@pytest.mark.parametrize("skip", [False, True])
def test_collision_does_not_block_other_keys(tree, skip):
    home, config = tree
    config.write_text(json.dumps({"targets": {"PICTURES": "media/pic", "MUSIC": "media/music"},
                                  "legacy": {"Pictures": "PICTURES", "Music": "MUSIC"}}))
    directory(home, "Pictures", True)
    directory(home, "media/pic", True)
    directory(home, "Music", True)
    result = run(tree, "--apply", *(["--skip-collisions"] if skip else []))
    assert result.returncode == (0 if skip else 1)
    assert (home / "Music").is_symlink()
    assert not (home / "Pictures").is_symlink()


def test_source_rename_failure_restores_live_alias(tree, monkeypatch):
    # Import only to inject a rename failure without using another filesystem.
    import importlib.util
    spec = importlib.util.spec_from_file_location("xdg_migrate_test", TOOL)
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    home, _ = tree
    directory(home, "Pictures", True)
    (home / "media").mkdir()
    (home / "media/pic").symlink_to("../Pictures")
    plan = module.plan_key(home, "PICTURES", "media/pic", ["Pictures"])
    before = snapshot(home)
    def fail(*_):
        raise OSError("injected rename failure")
    monkeypatch.setattr(module.os, "rename", fail)
    with pytest.raises(OSError, match="injected"):
        module.apply_plan(plan)
    # Restoring a symlink can change its inode, but not its target or data.
    assert [(p, data) for p, _, data in snapshot(home)] == [(p, data) for p, _, data in before]


def test_install_lane_nested_values_and_unmanaged_preservation(tmp_path):
    play = yaml.safe_load((ROOT / "xdg-dirs.etc.pb").read_text())[0]
    body = next(b["exec"] for b in play["vars"]["BINS"] if b["name"] == "install-dirs-user.sh")
    home = tmp_path / "home"
    config = home / ".config"
    config.mkdir(parents=True)
    etc = tmp_path / "etc"
    etc.mkdir()
    (etc / "user-dirs.dirs").write_text('XDG_PICTURES_DIR="$HOME/media/pic"\nXDG_BOOKS_DIR="$HOME/media/book"\n')
    (config / "user-dirs.dirs").write_text('enabled=True\nXDG_PROJECTS_DIR="$HOME/Projects"\nXDG_PICTURES_DIR="$HOME/Pictures"\n')
    result = subprocess.run(["bash", "-c", body], env={**os.environ, "HOME": str(home), "ETC": str(etc), "XDG_CONFIG_HOME": str(config)},
                            text=True, capture_output=True, check=False)
    assert result.returncode == 0, result.stderr
    content = (config / "user-dirs.dirs").read_text()
    assert 'XDG_PROJECTS_DIR="$HOME/Projects"' in content
    assert 'XDG_PICTURES_DIR="$HOME/media/pic"' in content
    assert 'enabled=False' in content and 'enabled=True' not in content
    assert (home / "media/pic").is_dir() and (home / "media/book").is_dir()


def test_single_declaration_and_manual_transition():
    # One declaration map: renderers and the migration compile both read
    # XDG_DIRS; the historical staging names must not return.
    play_text = (ROOT / "xdg-dirs.etc.pb").read_text()
    assert "XDG_DIRS | sort" in play_text
    assert "{'targets': XDG_DIRS, 'legacy': XDG_DIRS_LEGACY}" in play_text
    for retired in ("XDG_DIRS_NAMES", "XDG_DIRS_ACTIVE", "XDG_DIRS_PREFERRED"):
        assert retired not in play_text
        assert retired not in (ROOT / "vars/xdg.yaml").read_text()
    play = yaml.safe_load(play_text)[0]
    assert play["vars_files"] == ["vars/xdg.yaml"]
    # The transition is operator-gated: neither the migration nor the
    # user-config publication is ever auto-run by a deploy.
    bins = {b["name"]: b for b in play["vars"]["BINS"]}
    for manual in ("migrate-dirs.sh", "install-dirs-user.sh"):
        assert not any(bins[manual].get(key) for key in ["run", "args", "become", "action"])
