"""Read-only Debian tree metadata checks, shared with seed qualification."""

import hashlib
import re
import stat
import subprocess
import tarfile
from collections import defaultdict
from itertools import chain
from pathlib import PurePosixPath
from urllib.parse import urlsplit


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def package_indices(directory, bases, wanted):
    """Look up hashes in the plain Packages lists retained by mkosi's authenticated APT run."""
    prefixes = {f"{urlsplit(b).netloc}_{urlsplit(b).path.strip('/').replace('/', '_')}_dists_" for b in bases.values()}
    hashes = {}
    for index in sorted(directory.glob("*_Packages")):
        if not any(index.name.startswith(prefix) for prefix in prefixes) or index.is_symlink():
            raise ValueError(f"unexpected APT index: {index}")
        row = {}
        with index.open(encoding="utf-8") as stream:
            for line in chain(stream, ("\n",)):
                if not line.strip():
                    key = tuple(row.get(field) for field in ("Package", "Architecture", "Version"))
                    if key in wanted:
                        digest = row.get("SHA256", "")
                        if not re.fullmatch(r"[0-9a-f]{64}", digest) or hashes.setdefault(key, digest) != digest:
                            raise ValueError(f"invalid or conflicting APT hashes for {' '.join(key)}")
                    row.clear()
                elif match := re.match(r"^(Package|Version|Architecture|SHA256): (.+)$", line):
                    row[match[1]] = match[2]
    return hashes


def root_path(root, name):
    """Resolve parent components only (e.g. merged-/usr); never follow a payload leaf."""
    rel = PurePosixPath(name.removeprefix("/"))
    if rel.is_absolute() or ".." in rel.parts or not rel.parts:
        raise ValueError(f"unsafe package path: {name!r}")
    parent = (root / rel.parent).resolve()
    if not parent.is_relative_to(root):
        raise ValueError(f"package path escapes {root}: {name!r}")
    return parent / rel.name


def leaf_stat(path):
    try:
        return path.lstat()
    except FileNotFoundError:
        return None


def package_database(root):
    admindir = root_path(root, "var/lib/dpkg")
    if admindir.is_symlink() or (admindir / "status").is_symlink():
        raise ValueError(f"symlink dpkg database: {admindir}")
    text = subprocess.check_output(["dpkg-query", f"--admindir={admindir}", "-W",
                                    "-f=${db:Status-Abbrev}\t${Package}\t${Architecture}\t${Version}\n"], text=True)
    keys = set()
    lists, owners = {}, defaultdict(set)
    diversions = admindir / "diversions"
    if diversions.is_symlink():
        raise ValueError(f"symlink dpkg diversions: {diversions}")
    lines = diversions.read_text().splitlines() if diversions.exists() else []
    if len(lines) % 3:
        raise ValueError(f"malformed dpkg diversions: {diversions}")
    diverted = {root_path(root, path).relative_to(root).as_posix()
                for i, path in enumerate(lines) if i % 3 != 2}
    for line in text.splitlines():
        status, name, arch, version = line.split("\t")
        if not status.startswith("ii"):
            continue
        if (not re.fullmatch(r"[a-z0-9][a-z0-9+.-]*", name) or not re.fullmatch(r"[a-z0-9-]+", arch)
                or not re.fullmatch(r"[0-9A-Za-z.+:~_-]+", version)):
            raise ValueError(f"invalid installed package tuple: {line!r}")
        key = name, arch, version
        if key in keys:
            raise ValueError(f"repeated installed package tuple: {line!r}")
        keys.add(key)
        candidates = [root_path(root, f"var/lib/dpkg/info/{stem}.list") for stem in (name, f"{name}:{arch}")]
        available = [path for path in candidates if path.exists() or path.is_symlink()]
        if len(available) != 1 or available[0].is_symlink() or not available[0].is_file():
            lists[key] = None
            continue
        paths = {}
        for path in available[0].read_text().splitlines():
            if path in ("/.", "/"):
                continue
            if not path.startswith("/"):
                raise ValueError(f"invalid path in {available[0]}: {path!r}")
            leaf = root_path(root, path)
            paths[leaf.relative_to(root).as_posix()] = leaf
        lists[key] = paths
        for path in paths:
            owners[path].add((name, arch))
    if not keys:
        raise ValueError(f"no installed packages in {admindir}")
    return keys, lists, owners, diverted


def compare_mode(result, path, old, new):
    result["compared"] += 1
    if old & (stat.S_ISUID | stat.S_ISGID) & ~new:
        result["lostPrivilege"].append(path)
    if old & 0o044 and not new & 0o044:
        result["ownerOnly"].append(path)


def audit_archive(root, deb, result, installed=None):
    """Compare installed regular members; non-covered packages cannot back inherited checks."""
    covered = installed is not None
    with subprocess.Popen(["dpkg-deb", "--fsys-tarfile", str(deb)], stdout=subprocess.PIPE) as proc:
        with tarfile.open(fileobj=proc.stdout, mode="r|*") as tar:
            for member in tar:
                if not (member.isfile() or member.islnk()):
                    continue
                if member.name.startswith("/"):
                    raise ValueError(f"absolute archive member: {member.name!r}")
                leaf = root_path(root, member.name)
                name = leaf.relative_to(root).as_posix()
                actual = leaf_stat(leaf)
                if actual is None or not stat.S_ISREG(actual.st_mode):
                    if installed is not None and name in installed:
                        raise ValueError(f"listed regular archive member missing or changed type: {name}")
                    covered = False
                    result["excludedArchiveFiles"] += 1
                    continue
                if installed is None or name not in installed:
                    covered = False
                compare_mode(result, name, member.mode, actual.st_mode)
        while proc.stdout.read(64 * 1024):
            pass
        if proc.wait():
            raise ValueError(f"dpkg-deb could not read {deb}")
    return covered


def counts():
    return {"compared": 0, "ownerOnly": [], "lostPrivilege": [], "excludedArchiveFiles": 0}


def inherit(before, after, old_owners, new_owners, diverted, result):
    """Stage all comparisons before accepting one package via its audited parent."""
    if before is None or after is None or before.keys() != after.keys():
        return False
    modes = []
    for name, old_path in before.items():
        old, new = leaf_stat(old_path), leaf_stat(after[name])
        if old is None or new is None or stat.S_IFMT(old.st_mode) != stat.S_IFMT(new.st_mode):
            return False
        if stat.S_ISREG(old.st_mode):
            if name in diverted or old_owners[name] != new_owners[name] or (old.st_uid, old.st_gid) != (new.st_uid, new.st_gid):
                return False
            modes.append((name, old.st_mode, new.st_mode))
    for name, old, new in modes:
        compare_mode(result, name, old, new)
    result["inheritedFiles"] += len(modes)
    return True


def audit_tree(root, apt_lists, archives, bases, parent=None, archive_only=()):
    """Appraise the desktop tree. A parent must already have a bound audit of this kind."""
    root = root.resolve(strict=True)
    keys, installed, owners, diverted = package_database(root)
    old_keys, old_lists, old_owners, old_diverted = package_database(parent) if parent else (set(), {}, {}, set())
    archive_only = {tuple(key) for key in archive_only}
    diversions = old_diverted | diverted
    result = counts() | {"method": "debian-file-modes", "archivePackages": 0, "inheritedPackages": 0,
                         "inheritedFiles": 0, "removedPackages": len({k[:2] for k in old_keys} - {k[:2] for k in keys}),
                         "archiveOnly": []}
    wanted = []
    for key in sorted(keys):
        if key in old_keys and key not in archive_only and inherit(
                old_lists[key], installed[key], old_owners, owners, diversions, result):
            result["inheritedPackages"] += 1
        else:
            wanted.append(key)
    hashes = package_indices(apt_lists, bases, set(wanted)) if wanted else {}
    for key in wanted:
        name, arch, version = key
        deb = archives / f"{name}_{version.replace(':', '%3a')}_{arch}.deb"
        if key not in hashes or not deb.is_file() or deb.is_symlink():
            raise ValueError(f"missing authenticated archive for {name}:{arch}={version}; cannot appraise this tree")
        if sha256(deb) != hashes[key]:
            raise ValueError(f"archive checksum mismatch for {name}:{arch}={version}")
        if not audit_archive(root, deb, result, installed[key]):
            result["archiveOnly"].append(list(key))
        result["archivePackages"] += 1
    if result["ownerOnly"] or result["lostPrivilege"]:
        raise ValueError(f"package metadata regression: {result}")
    return result
