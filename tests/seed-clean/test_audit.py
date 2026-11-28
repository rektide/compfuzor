"""Exercise seed file-mode coverage with real fixture archives and dpkg databases."""

from pathlib import Path
import subprocess
import sys

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "files/mkosi"))
from seed_audit import audit_tree, sha256


BASES = {"debian": "https://deb.debian.org/debian"}
INDEX = "deb.debian.org_debian_dists_forky_main_binary-amd64_Packages"
STABLE = ("stable-tool", "amd64", "1")
CHANGED = ("changed-tool", "amd64", "2")
NEW = ("new-tool", "all", "1")
REMOVED = ("removed-tool", "amd64", "1")


def control(key):
    name, arch, version = key
    return (f"Package: {name}\nArchitecture: {arch}\nVersion: {version}\n"
            "Maintainer: Fixture <fixture@example.invalid>\nDescription: fixture\n")


def file(root, name, mode):
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("fixture\n")
    path.chmod(mode)
    return path


def db(root, packages):
    admindir = root / "var/lib/dpkg"
    (admindir / "info").mkdir(parents=True)
    (admindir / "status").write_text("\n".join(control(key) + "Status: install ok installed\n" for key, _ in packages))
    for key, paths in packages:
        stem = f"{key[0]}:{key[1]}" if key[1] != "all" else key[0]
        (admindir / "info" / f"{stem}.list").write_text("/.\n" + "".join(f"/{p}\n" for p, _ in paths))
        for path, mode in paths:
            file(root, path, mode)


def archive(tmp, archives, key, members):
    name, arch, version = key
    package = tmp / f"package-{name}"
    (package / "DEBIAN").mkdir(parents=True)
    (package / "DEBIAN").chmod(0o755)
    (package / "DEBIAN/control").write_text(control(key))
    for path, mode in members:
        file(package, path, mode)
    deb = archives / f"{name}_{version}_{arch}.deb"
    subprocess.run(["dpkg-deb", "--build", "--root-owner-group", "-Znone", package, deb], check=True, capture_output=True)
    return deb


@pytest.fixture
def trees(tmp_path):
    old, new, lists, archives = (tmp_path / p for p in ("old", "new", "lists", "archives"))
    lists.mkdir()
    archives.mkdir()
    stable = [("usr/bin/stable", 0o4755), ("usr/share/stable", 0o644)]
    changed = [("usr/bin/changed", 0o4755)]
    added = [("usr/share/new", 0o644)]
    db(old, [(STABLE, stable), ((CHANGED[0], CHANGED[1], "1"), changed), (REMOVED, [("usr/bin/removed", 0o755)])])
    db(new, [(STABLE, stable), (CHANGED, changed), (NEW, added)])
    entries = []
    for key, paths in ((CHANGED, changed), (NEW, added)):
        deb = archive(tmp_path, archives, key, paths)
        entries.append(control(key) + f"SHA256: {sha256(deb)}\n")
    (lists / INDEX).write_text("\n".join(entries))
    return old, new, lists, archives


def appraise(trees, exceptions=()):
    old, new, lists, archives = trees
    return audit_tree(new, lists, archives, BASES, old, exceptions)


def test_inherited_needs_no_parent_archives(trees):
    report = appraise(trees)
    assert report["archivePackages"] == 2
    assert report["inheritedPackages"] == 1
    assert report["inheritedFiles"] == 2
    assert report["removedPackages"] == 1
    assert report["archiveOnly"] == []
    # An unaudited parent or an explicitly uncovered tuple cannot stand in for an archive.
    _, new, lists, archives = trees
    with pytest.raises(ValueError, match="missing authenticated archive for stable-tool"):
        audit_tree(new, lists, archives, BASES)
    with pytest.raises(ValueError, match="missing authenticated archive for stable-tool"):
        appraise(trees, [list(STABLE)])


@pytest.mark.parametrize(("leaf", "mode", "finding"), [
    ("usr/share/stable", 0o600, "ownerOnly.*usr/share/stable"),
    ("usr/bin/stable", 0o755, "lostPrivilege.*usr/bin/stable"),
    ("usr/bin/changed", 0o755, "lostPrivilege.*usr/bin/changed"),
])
def test_mode_regression(trees, leaf, mode, finding):
    (trees[1] / leaf).chmod(mode)
    with pytest.raises(ValueError, match=finding):
        appraise(trees)


def test_archive_digest_and_presence_are_required(trees):
    _, _, _, archives = trees
    deb = archives / "changed-tool_2_amd64.deb"
    deb.write_bytes(b"not the audited archive")
    with pytest.raises(ValueError, match="archive checksum mismatch for changed-tool"):
        appraise(trees)
    deb.unlink()
    with pytest.raises(ValueError, match="missing authenticated archive for changed-tool"):
        appraise(trees)


def test_different_file_list_is_not_inherited(trees):
    _, new, _, _ = trees
    listing = new / "var/lib/dpkg/info/stable-tool:amd64.list"
    listing.write_text(listing.read_text() + "/usr/share/new\n")
    with pytest.raises(ValueError, match="missing authenticated archive"):
        appraise(trees)


def test_archive_member_missing_from_both_lists_requires_exact_archive(tmp_path, trees):
    _, new, lists, archives = trees
    paths = [("usr/bin/stable", 0o4755), ("usr/share/stable", 0o644), ("usr/share/unlisted", 0o644)]
    deb = archive(tmp_path, archives, STABLE, paths)
    index = lists / INDEX
    index.write_text(index.read_text() + f"\n{control(STABLE)}SHA256: {sha256(deb)}\n")
    report = audit_tree(new, lists, archives, BASES)
    assert report["excludedArchiveFiles"] == 1
    assert report["archiveOnly"] == [list(STABLE)]
    deb.unlink()
    with pytest.raises(ValueError, match="missing authenticated archive for stable-tool"):
        appraise(trees, report["archiveOnly"])


def test_merged_usr_is_checked_but_path_breakout_refuses(tmp_path, trees):
    _, new, _, _ = trees
    listing = new / "var/lib/dpkg/info/stable-tool:amd64.list"
    listing.write_text(listing.read_text().replace("/usr/bin/stable", "/bin/stable"))
    (new / "bin").symlink_to("usr/bin")
    assert appraise(trees)["inheritedPackages"] == 1
    (new / "bin").unlink()
    (new / "bin").symlink_to(tmp_path)
    with pytest.raises(ValueError, match="package path escapes"):
        appraise(trees)
