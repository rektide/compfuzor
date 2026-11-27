#!/usr/bin/env python3
"""Record and verify the clean build's exact inputs; emit handoff only on success."""

import hashlib
import io
import json
import re
import stat
import subprocess
import sys
import tarfile
import uuid
from pathlib import Path
from urllib.parse import urlsplit


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def checked_archive(path, digest):
    if sha256(path) != digest:
        raise ValueError(f"Checksum mismatch: {path}")
    return {"path": str(path), "bytes": path.stat().st_size, "sha256": digest}


def archives(work, pins):
    """The suite repositories the run fetched from, by archive, as seed-clean-build.sh chose them."""
    snapshot = pins.get("snapshot", "")
    config = (work / "src/mkosi-git/etc/mkosi.conf").read_text()
    mirror = f"{'http' if 'ProxyUrl=' in config else 'https'}://{'snapshot.debian.org' if snapshot else 'deb.debian.org'}"
    if snapshot:
        root = f"{mirror}/archive"
        return {a: f"{root}/{a}/{snapshot}" for a in ("debian", "debian-debug", "debian-security")}
    return {"debian": f"{mirror}/debian", "debian-debug": "http://deb.debian.org/debian-debug",
            "debian-security": "http://deb.debian.org/debian-security"}


def locate_package_indices(directory, bases):
    indices = sorted(directory.glob("*_Packages"))
    if not indices:
        raise ValueError(f"No retained plain APT Packages indexes: {directory}")
    # apt names a list file after its repository: host, then path, with / as _.
    prefixes = {f"{urlsplit(b).netloc}_{urlsplit(b).path.strip('/').replace('/', '_')}_dists_": b for b in bases.values()}
    for index in indices:
        base_url = next((b for p, b in prefixes.items() if index.name.startswith(p)), None)
        if base_url is None:
            raise ValueError(f"{index.name}: not from one of the run's archives")
        with index.open(encoding="utf-8") as stream:
            row = {}
            for line in stream:
                if not line.strip():
                    if all(key in row for key in ("Package", "Version", "Architecture", "Filename", "SHA256")):
                        yield (row["Package"], row["Architecture"], row["Version"]), (
                            f"{base_url}/{row['Filename']}", row["SHA256"]
                        )
                    row = {}
                elif m := re.match(r"^(Package|Version|Architecture|Filename|SHA256): (.+)$", line):
                    row[m[1]] = m[2]


def read_snapshot(path):
    return {key.strip(): value.strip()
            for key, value in re.findall(r"^[ \t]*([^\n:]+):[ \t]*([^\n]+)$", path.read_text(), re.M)}


def metadata_gaps(tree, archives):
    """Compare each regular file an installed package's archive ships with the built tree.

    A maintainer script may add a bit or a group, and may restrict a configuration file that
    stays readable by its group. It is a build defect when a file the archive ships readable
    becomes readable by its owner alone, or loses a setuid or setgid bit: on 2026-11-22 and
    2026-11-26 the recipe's umask made /usr/lib/os-release and the module indexes root-only.
    """
    owner_only, lost_privilege, compared = [], [], 0
    for deb in archives:
        raw = subprocess.run(['dpkg-deb', '--fsys-tarfile', str(deb)], capture_output=True, check=True).stdout
        with tarfile.open(fileobj=io.BytesIO(raw)) as tar:
            for member in tar:
                if not member.isfile():
                    continue
                try:
                    actual = (tree / member.name.removeprefix('./')).lstat()
                except OSError:
                    continue  # the package manifest records what is installed
                if not stat.S_ISREG(actual.st_mode):
                    continue
                compared += 1
                have = stat.S_IMODE(actual.st_mode)
                if member.mode & (stat.S_ISUID | stat.S_ISGID) & ~have:
                    lost_privilege.append(member.name.removeprefix('./'))
                if member.mode & 0o044 and not have & 0o044:
                    owner_only.append(member.name.removeprefix('./'))
    return {"compared": compared, "ownerOnly": owner_only, "lostPrivilege": lost_privilege}


def dump(path, value):
    with path.open("x") as stream:
        json.dump(value, stream, indent=2, sort_keys=True)
        stream.write("\n")


def main(work):
    pins = dict(line.split("=", 1) for line in Path(__file__).with_name("seed-clean.pins").read_text().splitlines()
                if line and not line.startswith("#"))
    render_commit = pins["render_commit"]
    apt = work / "src/mkosi-git/var"
    lists, = list(apt.glob("cache/*.metadata.cache/lib/apt/lists"))
    archives = apt / "package-cache/cache/apt/archives"
    evidence = work / "evidence"
    log = work / "logs/mkosi-desktop-tree.log"
    k2_package, k2_version, g2_path, g2_sha = (work / "inputs/g2.txt").read_text().split()
    k2 = k2_package.removeprefix("linux-image-")
    # G1's kernel is whatever the tree built: read it from its own Type-1 entry.
    entry1, = (apt / "output/mkosi-desktop-tree/boot/loader/entries").glob("*+deb14-amd64.conf")
    k1 = re.search(r"^version (.+)$", entry1.read_text(), re.M)[1]
    bases = archives(work, pins)
    base = bases["debian"]
    deb2 = work / "inputs" / Path(g2_path).name
    g2_input = (k2_package, "amd64", k2_version)
    prefetch = work / "inputs/g1-prefetch.tsv"
    source = "pinned snapshot" if "snapshot.debian.org" in base else "rolling mirror"
    cache_policy = ("new run-local APT metadata and archives; initial online solve, same-run checked archive "
                    "prefetch and cache-only build; no incremental/image cache" if prefetch.exists() else
                    f"new run-local APT metadata and archives, online {source}; no incremental/image cache")

    # The transaction log captures the generic initrd apt installation before
    # mkosi drops its package metadata. Don't conflate it with the desktop set.
    initrd_log = log.read_text(errors="replace").split("Building default-initrd image", 1)[1]
    initrd_log = re.split(r"Building (?:oci|desktop-tree) image", initrd_log, maxsplit=1)[0]
    configured = set(re.findall(r"^Setting up ([^ :]+)(?::([^ ]+))? \(([^)]+)\)", initrd_log, re.M))
    if not configured or not any(row[0] == "systemd" for row in configured):
        raise ValueError("No observed default-initrd package transaction")

    indices = dict(locate_package_indices(lists, bases))
    indices[g2_input] = (f"{base}/{g2_path}", g2_sha)
    lock_rows = {}

    def package(key):
        if key not in lock_rows:
            name, arch, version = key
            url, digest = indices[key]
            archive = deb2 if key == g2_input else archives / f"{name}_{version.replace(':', '%3a')}_{arch}.deb"
            lock_rows[key] = {**checked_archive(archive, digest), "url": url, "name": name, "arch": arch, "version": version}
        return lock_rows[key]

    initrd = []
    for name, arch, version in sorted(configured):
        key = name, arch or "all", version
        if not arch and key not in indices:
            key = name, "amd64", version
        initrd.append(package(key))

    runtimes = [
        ("mise", pins["mise"], f"mise-v{pins['mise']}-linux-x64.tar.gz",
         f"https://github.com/jdx/mise/releases/download/v{pins['mise']}/", pins["mise_sha256"]),
        ("node", pins["node"], f"node-v{pins['node']}-linux-x64.tar.xz", f"https://nodejs.org/dist/v{pins['node']}/",
         pins["node_sha256"]),
    ]
    runtime_lock = [{**checked_archive(work / "inputs" / file, sha), "name": name, "version": ver, "url": url + file}
                    for name, ver, file, url, sha in runtimes]
    inreleases = [{"path": str(p), "sha256": sha256(p)} for p in sorted(lists.glob("*_InRelease"))]
    versions = {}
    for tool, args in {"mkosi": ["--version"], "btrfs": ["version"], "systemd-repart": ["--version"],
                       "apt": ["--version"], "dpkg": ["--version"], "ansible-playbook": ["--version"]}.items():
        versions[tool] = subprocess.check_output([tool, *args], text=True).splitlines()[0]

    incremental = json.loads((evidence / "incremental-receive.json").read_text())
    full = json.loads((evidence / "full-receive.json").read_text())
    pair = json.loads((evidence / "A.pair.json").read_text())
    if (incremental["plan"]["mode"] != "incremental" or incremental["transport"]["protocol"] != 2 or
            incremental["transport"]["streamIdentity"]["parent"]["uuid"] != full["received"]["receivedUuid"]):
        raise ValueError("Incremental stream receipt does not name the full G1 receive as its parent")
    generations = {}
    package_sets = []
    for gen, kernel in [("g1", k1), ("g2", k2)]:
        inventory = evidence / f"{gen}-ro.packages.tsv"
        packages = set(tuple(line.split("\t")) for line in inventory.read_text().splitlines())
        package_sets.append(packages)
        lock_path = evidence / f"{gen}.dependency-lock.json"
        release_path = work / "inputs/trixie.InRelease"
        dump(lock_path, {"schema": 1, "sourceCommit": render_commit, "kernel": kernel,
                         "rootPackages": [package(key) for key in sorted(packages)], "initrdBuildPackages": initrd,
                         "runtimeArchives": runtime_lock,
                         "inRelease": inreleases + ([{"path": str(release_path), "sha256": sha256(release_path)}]
                                                   if gen == "g2" else []),
                         "archiveBases": bases, "initrdInheritedFromG1": gen == "g2", "hostTools": versions,
                         "cachePolicy": cache_policy,
                         "generationLayer": "one verified Trixie .deb via dpkg in an offline chroot" if gen == "g2" else "mkosi desktop-tree",
                         "transportReceipt": {"path": str(prefetch), "sha256": sha256(prefetch)} if prefetch.exists() else None})
        boot_manifest = evidence / f"{gen}.boot-manifest.json"
        generations[gen] = {"senderSnapshot": str(work / "sender" / f"{gen}-ro"),
                            "subvolume": read_snapshot(evidence / f"{gen}-ro.txt"), "readOnly": True,
                            "bundleDirectory": str(work / f"bundle-{gen}"), "entry": f"debian-{kernel}.conf",
                            "bootManifest": str(boot_manifest), "bootManifestSha256": sha256(boot_manifest),
                            "kernel": kernel, "moduleChecksums": {k: str(evidence / f"modules-{k}.sha256")
                                                                 for k in ([k1] if gen == "g1" else [k1, k2])},
                            "dependencyLock": str(lock_path), "dependencyLockSha256": sha256(lock_path),
                            "packageManifest": str(inventory)}

    assert package_sets[1] - package_sets[0] == {g2_input} and package_sets[0] <= package_sets[1]
    # Nothing ships with a file less accessible than its archive. G2 is G1 plus one package, so
    # every archive is compared against g1-ro and the second kernel's against g2-ro.
    file_metadata = {
        "g1": metadata_gaps(work / "sender/g1-ro", [archive for archive in (
            archives / f"{name}_{version.replace(':', '%3a')}_{arch}.deb" for name, arch, version in sorted(package_sets[0]))
            if archive.is_file()]),
        "g2": metadata_gaps(work / "sender/g2-ro", [deb2]),
    }
    if any(m[key] for m in file_metadata.values() for key in ("ownerOnly", "lostPrivilege")):
        raise ValueError(f"files less accessible than their archives: {json.dumps(file_metadata)}")
    image = work / "A.raw"
    # install partitions the golden image with a seed that is fresh for each
    # run. repart derives the disk id, the partition ids and the file system
    # UUIDs from it, so two golden images can be attached at once. Record the
    # seed and the disk id that was read back from the image.
    repart_seed = (work / "inputs/repart-seed").read_text().strip()
    disk_uuid, = {row["ptuuid"] for row in json.loads((evidence / "A.partitions.json").read_text())["blockdevices"]}
    for value in (repart_seed, disk_uuid):
        uuid.UUID(value)
    dump(work / "handoff.json", {"schema": 1, "sourceCommit": render_commit, "generations": generations,
                                 "senderCommonParentUuid": generations["g1"]["subvolume"]["Parent UUID"],
                                 "A": {"raw": {"path": str(image), "bytes": image.stat().st_size, "sha256": sha256(image)},
                                       "mountedStatus": str(evidence / "A.status.json"),
                                       "retainedParent": "replication/g1-ro", "pair": pair,
                                       "repartSeed": repart_seed, "diskUuid": disk_uuid},
                                 "qualificationReceive": {"rawPath": str(work / "receive.raw"), "full": full, "incremental": incremental},
                                 "fileMetadata": file_metadata,
                                 "guestBootsQualified": False, "bitReproducibilityTested": False})


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve(strict=True))
