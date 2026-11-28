#!/usr/bin/env python3
"""Appraise one clean build, or publish its existing handoff."""

from datetime import datetime, timedelta
import json
import os
import re
import subprocess
import sys
import uuid
from pathlib import Path
from seed_audit import audit_tree, sha256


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
    return parse_snapshot(path.read_text())


def parse_snapshot(text):
    return {key.strip(): value.strip()
            for key, value in re.findall(r"^[ \t]*([^\n:]+):[ \t]*([^\n]+)$", text, re.M)}


def snapshot_facts(path):
    if path.resolve(strict=True) != path:
        raise ValueError(f"expected a canonical subvolume path: {path}")
    facts = parse_snapshot(subprocess.check_output(["btrfs", "subvolume", "show", path], text=True,
                                                   env=os.environ | {"LC_ALL": "C"}))
    uuid.UUID(facts["UUID"])
    if not facts["Generation"].isdigit():
        raise ValueError(f"invalid Btrfs generation for {path}")
    return facts


def read_only(path):
    return subprocess.check_output(["btrfs", "property", "get", "-ts", path, "ro"], text=True).strip() == "ro=true"


def same_snapshot(actual, saved):
    return all(key in saved and actual[key] == saved[key] for key in ("UUID", "Generation", "Parent UUID"))


def audit_parent(work, output_facts, build_day):
    """Find yesterday's exact, already-audited RO source by the output's actual parent UUID."""
    parent_uuid = output_facts["Parent UUID"]
    if parent_uuid == "-":
        return None, ()
    uuid.UUID(parent_uuid)
    yesterday = (datetime.strptime(build_day, "%Y%m%d") - timedelta(days=1)).strftime("%Y%m%d")
    exact = []
    for run in work.parent.glob("run.*"):
        if run == work or run.is_symlink() or not re.fullmatch(r"run\.[A-Za-z0-9]+", run.name):
            continue
        for candidate in (run / "sender").glob(f"{yesterday}-????-ro"):
            if not re.fullmatch(rf"{yesterday}-(?:[01][0-9]|2[0-3])[0-5][0-9]-ro", candidate.name) or candidate.resolve() != candidate:
                continue
            try:
                facts = snapshot_facts(candidate)
            except subprocess.CalledProcessError:
                continue  # a plain directory or incomplete run is not a parent
            if facts["UUID"] == parent_uuid:
                exact.append((candidate, facts))
    if len(exact) > 1:
        raise ValueError("ambiguous inherited audit parent")
    if not exact:
        return None, ()  # every package must be covered by an archive instead
    parent, facts = exact[0]

    def filesystem(path):
        return subprocess.check_output(["findmnt", "-n", "-o", "UUID", "-T", path], text=True).strip()

    fs = filesystem(work)
    if not fs or filesystem(parent) != fs or not read_only(parent):
        raise ValueError("inherited audit parent is not read-only on the build filesystem")
    report = parent.parents[1] / "handoff.json"
    if not report.is_file() or report.is_symlink():
        return None, ()
    data = json.loads(report.read_text())
    primary = data["generations"]["g1"]
    audit = data["fileMetadata"]["g1"]
    if (data["schema"] != 1 or primary["senderSnapshot"] != str(parent) or primary["readOnly"] is not True or
            not same_snapshot(facts, primary["subvolume"]) or audit.get("method") != "debian-file-modes" or
            audit.get("ownerOnly") != [] or audit.get("lostPrivilege") != [] or not audit.get("compared")):
        return None, ()
    # Require the original appraisal's boot manifest; the RO generation check above binds the tree.
    boot = parent.parents[1] / "evidence/g1.boot-manifest.json"
    if (not boot.is_file() or boot.resolve() != boot or sha256(boot) != primary["bootManifestSha256"] or
            json.loads(boot.read_text())["kernel"] != primary["kernel"]):
        return None, ()
    return parent, audit["archiveOnly"]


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
    # The run's record says what was used, where it came from and its digest.
    record = json.loads((work / "inputs/resolved.json").read_text())
    inputs, bases = record["inputs"], record["archives"]
    render_commit = inputs["renderCommit"]["value"]
    apt = work / "src/mkosi-git/var"
    lists = list(apt.glob("cache/*.metadata.cache/lib/apt/lists"))
    if len(lists) > 1:
        raise ValueError("multiple mkosi APT list directories; cannot bind an archive to this run")
    archives = apt / "package-cache/cache/apt/archives"
    evidence = work / "evidence"
    sender = json.loads((evidence / "senders.json").read_text())
    if set(sender) != {"schema", "step", "completedAt", "g1", "k1"} or (sender["schema"], sender["step"]) != (1, "senders"):
        raise ValueError("expected a completed single-generation seal")
    version = sender["g1"]
    if not re.fullmatch(r"[0-9]{8}-(?:[01][0-9]|2[0-3])[0-5][0-9]", version):
        raise ValueError("invalid sender version")
    snapshot = work / "sender" / f"{version}-ro"
    boot_manifest = evidence / "g1.boot-manifest.json"
    kernel = json.loads(boot_manifest.read_text())["kernel"]
    if kernel != sender["k1"] or not re.fullmatch(r"[0-9][0-9A-Za-z.+-]*\+deb14-amd64", kernel):
        raise ValueError("sealed generation boot manifest disagrees with its receipt")
    facts = snapshot_facts(snapshot)
    if not read_only(snapshot) or not same_snapshot(facts, read_snapshot(evidence / "g1-ro.txt")):
        raise ValueError("sealed generation does not match the recorded read-only snapshot")
    output = snapshot_facts(apt / "output/mkosi-desktop-tree")
    if facts["Parent UUID"] != output["UUID"]:
        raise ValueError("sealed generation does not come from this run's mkosi output")
    parent, archive_only = audit_parent(work, output, inputs["date"]["value"])
    for name, suffix in (("node", "tar.xz"), ("mise", "tar.gz")):
        runtime = inputs[name]
        path = work / "inputs" / f"{name}-v{runtime['value']}-linux-x64.{suffix}"
        if sha256(path) != runtime["archive"]["sha256"]:
            raise ValueError(f"runtime checksum mismatch: {path}")
    inventory = evidence / "g1-ro.packages.tsv"
    file_metadata = {"g1": audit_tree(snapshot, lists[0] if lists else apt / "cache", archives, bases, parent, archive_only)}
    generation = {"senderSnapshot": str(snapshot), "subvolume": facts,
                  "readOnly": True, "entry": f"debian-{version}.conf", "kernel": kernel,
                  "bootManifest": str(boot_manifest), "bootManifestSha256": sha256(boot_manifest),
                  "moduleChecksums": {kernel: str(evidence / f"modules-{kernel}.sha256")},
                  "packageManifest": str(inventory)}
    # The installed system carries Debian's own sources and a switched-off cacher, or nothing ships.
    sources = apt_sources(snapshot)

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
                  "retainedParent": f"image/desktop/amd64/{snapshot.name}",
                  "pair": json.loads((evidence / "A.pair.json").read_text()),
                  "repartSeed": repart_seed, "diskUuid": disk_uuid}

    # The boot gate is a step of its own and says what it booted: the golden image, bound to the
    # exact file, or a throwaway made from the same sender and machine archive.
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
    dump(temporary, {"schema": 1, "sourceCommit": render_commit, "generations": {"g1": generation},
                     "machineSeed": {"path": str(seed_archive), "bytes": seed_archive.stat().st_size, "sha256": sha256(seed_archive)},
                     "A": golden,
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
        sys.exit(f"seed-clean {action}: {error}")
