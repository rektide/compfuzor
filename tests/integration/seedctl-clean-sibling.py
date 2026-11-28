#!/usr/bin/env python3
"""Test-only checks for the authenticated second-kernel transport fixture."""

import hashlib
import json
import lzma
import re
import runpy
import subprocess
import sys
from pathlib import Path


def fields(text):
    return dict(re.findall(r"^([A-Za-z0-9-]+): (.+)$", text, re.M))


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def signed_kernel(release, index, deb):
    """Select nothing: prove that this exact deb is in the supplied signed Trixie index."""
    if fields(release).get("Codename") != "trixie":
        raise ValueError("expected a signed Debian Trixie release")
    block = re.search(r"^SHA256:\n((?:[ \t].+\n)+)", release, re.M)
    rows = [row.split() for row in block[1].splitlines()] if block else []
    matches = [row for row in rows if len(row) == 3 and row[2] == "main/binary-amd64/Packages.xz"]
    if len(matches) != 1 or matches[0][:2] != [digest(index), str(index.stat().st_size)]:
        raise ValueError("Packages.xz does not match signed Trixie Release")
    package = fields(subprocess.check_output(["dpkg-deb", "-f", deb], text=True))
    keys = "Package", "Architecture", "Version"
    want = tuple(package[k] for k in keys)
    if want[1] != "amd64" or not re.fullmatch(r"linux-image-[0-9][0-9A-Za-z.+-]*\+deb13-amd64", want[0]):
        raise ValueError("expected a concrete Trixie amd64 kernel package")
    with lzma.open(index, "rt", encoding="utf-8") as stream:
        candidates = [row for stanza in stream.read().split("\n\n") if
                      (row := fields(stanza)) and tuple(row.get(k) for k in keys) == want]
    if len(candidates) != 1 or candidates[0].get("SHA256") != digest(deb):
        raise ValueError("kernel does not match a unique signed Trixie Packages entry")
    return want


def check_receipts(full, incremental):
    parent = incremental["transport"]["streamIdentity"]["parent"]
    if (full["plan"]["mode"] != "full" or incremental["plan"]["mode"] != "incremental" or
            any(r["transport"]["protocol"] != 2 for r in (full, incremental)) or
            parent["uuid"] != full["received"]["receivedUuid"]):
        raise ValueError("incremental stream receipt does not name the protocol-2 full receive as its parent")


def check_packages(first, second, target):
    if target not in second or {p for p in first if p[:2] != target[:2]} != second - {target}:
        raise ValueError("unexpected installed-package difference in the synthetic sibling")


if __name__ == "__main__":
    mode, *args = sys.argv[1:]
    if mode == "kernel":
        release, index, deb = map(Path, args)
        signed = subprocess.check_output(["gpgv", "--keyring", "/usr/share/keyrings/debian-archive-keyring.gpg",
                                          "--output", "-", release], text=True)
        print(*signed_kernel(signed, index, deb), sep="\t")
    elif mode == "compare":
        scratch, repo, g2, g1_inventory = map(Path, args)
        package = tuple((scratch / "kernel.tsv").read_text().strip().split("\t"))

        def inventory(path):
            return {tuple(row.split("\t")) for row in path.read_text().splitlines()}

        check_packages(inventory(g1_inventory), inventory(scratch / "g2.packages.tsv"), package)
        audit = runpy.run_path(str(repo / "files/mkosi/seed_audit.py"))
        result = audit["counts"]()
        audit["audit_archive"](g2, scratch / "kernel.deb", result)
        if not result["compared"] or result["ownerOnly"] or result["lostPrivilege"]:
            raise ValueError(f"synthetic sibling kernel archive metadata check failed: {result}")
    elif mode == "receive":
        check_receipts(*(json.loads(Path(path).read_text()) for path in args))
    else:
        sys.exit("seedctl-clean-sibling: unknown fixture check")
