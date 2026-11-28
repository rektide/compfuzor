#!/usr/bin/env python3
"""Private seedbuild evidence and publication implementation."""

import hashlib
import io
import json
import os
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


CANONICAL = {"http://deb.debian.org/debian", "http://deb.debian.org/debian-debug",
             "http://deb.debian.org/debian-security"}
CACHER = "etc/apt/apt.conf.d/20apt-cacher-rs"
NOT_DEBIAN = re.compile(r"Proxy|snapshot\.debian\.org|:3142")


def apt_sources(tree):
    """What the built system's apt would use, and whether that is Debian's own mirror alone.

    mkosi writes /etc/apt/sources.list.d/<release>.sources itself: the real mirror, whatever
    mirror, snapshot or proxy the build used. Refuse a source that is not Debian's, an active
    line under /etc/apt that names a proxy, or a cacher entry that is not switched off.
    """
    apt, stanzas, active = tree / "etc/apt", [], []
    for path in sorted(apt.rglob("*")):
        if path.is_symlink() or not path.is_file() or path.suffix in (".gpg", ".pgp"):
            continue
        relative = path.relative_to(tree).as_posix()
        text = path.read_text(errors="replace")
        if path.suffix == ".sources":
            for stanza in text.split("\n\n"):
                fields = {m[1]: m[2].split() for m in re.finditer(r"^(URIs|Suites|Types): (.+)$", stanza, re.M)}
                if fields:
                    stanzas.append({"file": relative, **fields})
        for line in text.splitlines():
            line = line.strip()
            if line and line[0] not in "#/*" and NOT_DEBIAN.search(line):
                active.append(f"{relative}: {line}")
    uris = sorted({uri for stanza in stanzas for uri in stanza.get("URIs", [])})
    foreign = sorted(set(uris) - CANONICAL)
    cacher = tree / CACHER
    if not cacher.is_file():
        raise ValueError(f"The tree carries no {CACHER}")
    switched_on = [line for line in cacher.read_text().splitlines()
                   if line.strip() and line.strip()[0] not in "#/*"]
    if not stanzas or foreign or active or switched_on:
        raise ValueError(f"/etc/apt is not Debian's own sources with the cacher off: "
                         f"{json.dumps({'sources': stanzas, 'foreign': foreign, 'active': active, 'cacherOn': switched_on})}")
    return {"sources": stanzas, "uris": uris, "cacher": {"path": CACHER, "active": False, "mode": oct(cacher.stat().st_mode & 0o777)}}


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
    """Write, or write again: the evidence step may run after each optional step."""
    with path.open("w") as stream:
        json.dump(value, stream, indent=2, sort_keys=True)
        stream.write("\n")


def publish_current(work, snapshot):
    """Publish only the primary generation; the synthetic kernel sibling is test evidence."""
    import fcntl
    if not re.fullmatch(r"run\.[A-Za-z0-9]+", work.name) or work.parent.parts[-3:] != ("mkosi-git", "var", "builds"):
        raise ValueError("publication requires a run in mkosi-git/var/builds")
    stamp = r"[0-9]{8}-(?:[01][0-9]|2[0-3])[0-5][0-9]-ro"
    snapshot = snapshot.resolve(strict=True)
    if snapshot.parent != work / "sender" or not re.fullmatch(stamp, snapshot.name):
        raise ValueError("invalid publication generation name")
    if subprocess.check_output(["btrfs", "property", "get", "-ts", snapshot, "ro"], text=True).strip() != "ro=true":
        raise ValueError("publication source must be a read-only Btrfs generation")
    family = work.parent / "desktop"
    dest = family / "amd64"
    for directory in (family, dest):
        directory.mkdir(mode=0o755, exist_ok=True)
        if directory.is_symlink() or not directory.is_dir():
            raise ValueError(f"not an ordinary output directory: {directory}")
    directory = os.open(dest, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        fcntl.flock(directory, fcntl.LOCK_EX)
        leaves = os.listdir(directory)
        old = []
        for leaf in leaves:
            content = os.readlink(leaf, dir_fd=directory)
            if leaf == "handoff.json" and re.fullmatch(r"\.\./\.\./run\.[A-Za-z0-9]+/handoff\.json", content):
                continue
            if not re.fullmatch(stamp, leaf) or not re.fullmatch(r"\.\./\.\./run\.[A-Za-z0-9]+/sender/" + re.escape(leaf), content):
                raise ValueError(f"not a managed publication name: {leaf}")
            if leaf > snapshot.name or (leaf == snapshot.name and (dest / leaf).resolve() != snapshot):
                raise ValueError("refusing to replace a newer generation or reuse a minute for another build")
            if leaf != snapshot.name:
                old.append(leaf)
        for target in (snapshot, work / "handoff.json"):
            temp = work / f".publish-{uuid.uuid4()}"
            temp.symlink_to(os.path.relpath(target, dest))
            try:
                os.replace(temp, target.name, dst_dir_fd=directory)
            finally:
                temp.unlink(missing_ok=True)
        for leaf in old:
            os.unlink(leaf, dir_fd=directory)
        os.fsync(directory)
    finally:
        os.close(directory)


def publish_handoff(work):
    """Project an existing handoff, not a new appraisal, into the build store."""
    handoff, senders = work / "handoff.json", work / "evidence/senders.json"
    for path in (handoff, senders):
        if not path.is_file() or path.is_symlink():
            raise ValueError(f"publication needs an existing run-local {path.relative_to(work)}")
    saved, sender = json.loads(handoff.read_text()), json.loads(senders.read_text())
    primary = saved["generations"]["g1"]
    snapshot = work / "sender" / f"{sender['g1']}-ro"
    if (saved["schema"] != 1 or sender["schema"] != 1 or sender["step"] != "senders" or
            primary["senderSnapshot"] != str(snapshot) or primary["readOnly"] is not True or
            primary["kernel"] != sender["k1"] or snapshot.resolve(strict=True) != snapshot or
            primary["subvolume"] != read_snapshot(work / "evidence/g1-ro.txt")):
        raise ValueError("handoff does not match the current primary sender evidence; run evidence again")
    publish_current(work, snapshot)


def appraise(work):
    # The run's record says what was used, where it came from and its digest. The pins file may
    # have changed since, and is not what this run built from.
    record = json.loads((work / "inputs/resolved.json").read_text())
    inputs, bases = record["inputs"], record["archives"]
    render_commit = inputs["renderCommit"]["value"]
    apt = work / "src/mkosi-git/var"
    lists, = list(apt.glob("cache/*.metadata.cache/lib/apt/lists"))
    archives = apt / "package-cache/cache/apt/archives"
    evidence = work / "evidence"
    if not (evidence / "senders.json").is_file():
        raise ValueError("The senders step has not completed: there is no evidence/senders.json")
    log = work / "logs/mkosi-desktop-tree.log"
    k2_package, k2_version, g2_path, g2_sha = (work / "inputs/g2.txt").read_text().split()
    k2 = k2_package.removeprefix("linux-image-")
    # G1's kernel is whatever the tree built: read it from its own Type-1 entry.
    entry1, = (apt / "output/mkosi-desktop-tree/boot/loader/entries").glob("*+deb14-amd64.conf")
    k1 = re.search(r"^version (.+)$", entry1.read_text(), re.M)[1]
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
        ("mise", inputs["mise"], f"mise-v{inputs['mise']['value']}-linux-x64.tar.gz",
         f"https://github.com/jdx/mise/releases/download/v{inputs['mise']['value']}/"),
        ("node", inputs["node"], f"node-v{inputs['node']['value']}-linux-x64.tar.xz",
         f"https://nodejs.org/dist/v{inputs['node']['value']}/"),
    ]
    runtime_lock = [{**checked_archive(work / "inputs" / file, item["archive"]["sha256"]), "name": name,
                     "version": item["value"], "url": url + file, "origin": item["origin"], "how": item["how"],
                     "sha256From": item["sha256From"]}
                    for name, item, file, url in runtimes]
    inreleases = [{"path": str(p), "sha256": sha256(p)} for p in sorted(lists.glob("*_InRelease"))]
    versions = {}
    for tool, args in {"mkosi": ["--version"], "btrfs": ["version"], "systemd-repart": ["--version"],
                       "apt": ["--version"], "dpkg": ["--version"], "ansible-playbook": ["--version"]}.items():
        versions[tool] = subprocess.check_output([tool, *args], text=True).splitlines()[0]

    sender_versions = json.loads((evidence / "senders.json").read_text())
    snapshots = {gen: work / "sender" / f"{sender_versions[gen]}-ro" for gen in ("g1", "g2")}
    incremental = json.loads((evidence / "incremental-receive.json").read_text())
    full = json.loads((evidence / "full-receive.json").read_text())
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
        generations[gen] = {"senderSnapshot": str(snapshots[gen]),
                            "subvolume": read_snapshot(evidence / f"{gen}-ro.txt"), "readOnly": True,
                            "entry": f"debian-{sender_versions[gen]}.conf",
                            "bootManifest": str(boot_manifest), "bootManifestSha256": sha256(boot_manifest),
                            "kernel": kernel, "moduleChecksums": {k: str(evidence / f"modules-{k}.sha256")
                                                                 for k in ([k1] if gen == "g1" else [k1, k2])},
                            "dependencyLock": str(lock_path), "dependencyLockSha256": sha256(lock_path),
                            "packageManifest": str(inventory)}

    # A previous tree may already carry this exact second kernel, or an older
    # revision of its package. No other installed package may change here.
    assert g2_input in package_sets[1] and {p for p in package_sets[0] if p[:2] != g2_input[:2]} == package_sets[1] - {g2_input}
    # Nothing ships with a file less accessible than its archive. G2 is G1 plus one package, so
    # every archive is compared against g1-ro and the second kernel's against g2-ro.
    file_metadata = {
        "g1": metadata_gaps(snapshots["g1"], [archive for archive in (
            archives / f"{name}_{version.replace(':', '%3a')}_{arch}.deb" for name, arch, version in sorted(package_sets[0]))
            if archive.is_file()]),
        "g2": metadata_gaps(snapshots["g2"], [deb2]),
    }
    if any(m[key] for m in file_metadata.values() for key in ("ownerOnly", "lostPrivilege")):
        raise ValueError(f"files less accessible than their archives: {json.dumps(file_metadata)}")
    # The installed system carries Debian's own sources and a switched-off cacher, or nothing ships.
    sources = apt_sources(snapshots["g1"])

    # The golden image is optional. With its receipt the section carries the image; without it
    # the section is null and everything else stands.
    image, made = work / "A.raw", (evidence / "image.json").is_file()
    golden = None
    if made:
        if not image.is_file():
            raise ValueError("evidence/image.json names a golden image that is not there")
        # The image was partitioned with a seed that is fresh for the run. repart derives the disk
        # id, the partition ids and the file system UUIDs from it, so two images can be attached at
        # once. Record the seed and the disk id that was read back from the image.
        repart_seed = (work / "inputs/repart-seed").read_text().strip()
        disk_uuid, = {row["ptuuid"] for row in json.loads((evidence / "A.partitions.json").read_text())["blockdevices"]}
        for value in (repart_seed, disk_uuid):
            uuid.UUID(value)
        golden = {"raw": {"path": str(image), "bytes": image.stat().st_size, "sha256": sha256(image)},
                  "mountedStatus": str(evidence / "A.status.json"),
                  "retainedParent": f"image/desktop/amd64/{snapshots['g1'].name}",
                  "pair": json.loads((evidence / "A.pair.json").read_text()),
                  "repartSeed": repart_seed, "diskUuid": disk_uuid}

    # The boot gate is a step of its own and says what it booted: the golden image, bound to the
    # exact file, or a throwaway made from the same sender and bundle.
    boot_path = evidence / "verify.json"
    boot = json.loads(boot_path.read_text()) if boot_path.is_file() else None
    if boot and boot["subject"] == "A.raw":
        status = image.stat() if made and image.is_file() else None
        boot = {**boot, "boundToCurrentImage": status is not None and
                (boot["image"]["bytes"], boot["image"]["mtimeNs"]) == (status.st_size, status.st_mtime_ns)}
    qualified = bool(boot and boot["result"] == "PASS" and boot.get("boundToCurrentImage", True))

    handoff = work / "handoff.json"
    temporary = handoff.with_suffix(".json.new")
    seed_archive = work / "inputs/machine-seed.tar"
    dump(temporary, {"schema": 1, "sourceCommit": render_commit, "generations": generations,
                     "machineSeed": {"path": str(seed_archive), "bytes": seed_archive.stat().st_size, "sha256": sha256(seed_archive)},
                     "senderCommonParentUuid": generations["g1"]["subvolume"]["Parent UUID"],
                     "A": golden,
                     "qualificationReceive": {"rawPath": str(work / "receive.raw"), "full": full, "incremental": incremental},
                     "fileMetadata": file_metadata,
                     "inputs": inputs, "archives": bases, "aptSources": sources,
                     "guestBootsQualified": qualified, "guestBoot": boot, "bitReproducibilityTested": False})
    temporary.replace(handoff)


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] not in ("evidence", "publish"):
        sys.exit("usage: seed-clean-evidence.py evidence|publish RUN")
    action = sys.argv[1]
    try:
        work = Path(sys.argv[2]).resolve(strict=True)
        (appraise if action == "evidence" else publish_handoff)(work)
    except (ValueError, KeyError, OSError, subprocess.SubprocessError) as error:
        sys.exit(f"seedbuild {action}: {error}")
