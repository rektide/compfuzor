#!/usr/bin/env python3
"""Record and verify the clean build's exact inputs; emit handoff only on success."""

import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def checked_archive(path, digest):
    if sha256(path) != digest:
        raise ValueError(f"Checksum mismatch: {path}")
    return {"path": str(path), "bytes": path.stat().st_size, "sha256": digest}


def locate_package_indices(directory):
    indices = sorted(directory.glob("*_Packages"))
    if not indices:
        raise ValueError(f"No retained plain APT Packages indexes: {directory}")
    for index in indices:
        base_url = "https://" + index.name.split("_dists_", 1)[0].replace("_", "/")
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


def dump(path, value):
    with path.open("x") as stream:
        json.dump(value, stream, indent=2, sort_keys=True)
        stream.write("\n")


def main(work, render_commit):
    apt = work / "src/mkosi-git/var"
    lists, = list(apt.glob("cache/*.metadata.cache/lib/apt/lists"))
    archives = apt / "package-cache/cache/apt/archives"
    evidence = work / "evidence"
    log = work / "logs/mkosi-desktop-tree.log"
    k1, k2 = "7.3.5+deb14-amd64", "6.12.117+deb13-amd64"
    base = "https://snapshot.debian.org/archive/debian/20261126T000000Z"
    deb2 = work / f"inputs/linux-image-{k2}_6.12.117-1_amd64.deb"
    g2_input = (f"linux-image-{k2}", "amd64", "6.12.117-1")
    prefetch = work / "inputs/g1-prefetch.tsv"
    cache_policy = ("new run-local APT metadata and archives; initial online snapshot solve, same-run checked archive "
                    "prefetch and cache-only build; no incremental/image cache" if prefetch.exists() else
                    "new run-local APT metadata and archives, online pinned snapshot; no incremental/image cache")

    # The transaction log captures the generic initrd apt installation before
    # mkosi drops its package metadata. Don't conflate it with the desktop set.
    initrd_log = log.read_text(errors="replace").split("Building default-initrd image", 1)[1]
    initrd_log = re.split(r"Building (?:oci|desktop-tree) image", initrd_log, maxsplit=1)[0]
    configured = set(re.findall(r"^Setting up ([^ :]+)(?::([^ ]+))? \(([^)]+)\)", initrd_log, re.M))
    if not configured or not any(row[0] == "systemd" for row in configured):
        raise ValueError("No observed default-initrd package transaction")

    indices = dict(locate_package_indices(lists))
    indices[g2_input] = (
        f"{base}/pool/main/l/linux-signed-amd64/{deb2.name}",
        "ca712d36790184f6ac125ce2b20ea4e2202ae6bb7817b7de268f1f0115ccda73",
    )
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
        ("mise", "2026.11.14", "mise-v2026.11.14-linux-x64.tar.gz",
         "https://github.com/jdx/mise/releases/download/v2026.11.14/",
         "42a3ff51c24b4315d679a07bbc598e299dda12fea0dfc0d6f90a543495834831"),
        ("node", "24.22.3", "node-v24.22.3-linux-x64.tar.xz", "https://nodejs.org/dist/v24.22.3/",
         "4f2b175a6d53a5c617a80dba2676238a0688cef28c6da4eba35c7d844e66fcfb"),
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
                         "archiveBase": base, "initrdInheritedFromG1": gen == "g2", "hostTools": versions,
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
    image = work / "A.raw"
    dump(work / "handoff.json", {"schema": 1, "sourceCommit": render_commit, "generations": generations,
                                 "senderCommonParentUuid": generations["g1"]["subvolume"]["Parent UUID"],
                                 "A": {"raw": {"path": str(image), "bytes": image.stat().st_size, "sha256": sha256(image)},
                                       "mountedStatus": str(evidence / "A.status.json"),
                                       "retainedParent": "replication/g1-ro", "pair": pair},
                                 "qualificationReceive": {"rawPath": str(work / "receive.raw"), "full": full, "incremental": incremental},
                                 "guestBootsQualified": False, "bitReproducibilityTested": False})


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve(strict=True), sys.argv[2])
