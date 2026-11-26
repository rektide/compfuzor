#!/usr/bin/env python3
"""Fetch an APT-observed transaction by SHA256 from the same pinned snapshot.

The official rolling Debian CDN is only a byte source: its response must
match the SHA256 from the signed snapshot indexes already consumed by APT.
"""
import concurrent.futures
import hashlib
import os
import re
import shlex
import subprocess
import sys
import urllib.parse
from pathlib import Path


def pins():
    """The clean build's pins, as KEY=VALUE lines of the one file that holds them."""
    return dict(line.split("=", 1) for line in Path(__file__).with_name("seed-clean.pins").read_text().splitlines()
                if line and not line.startswith("#"))


def main(work):
    snapshot = re.escape(pins()["snapshot"])
    var = work / "src/mkosi-git/var"
    lists, = var.glob("cache/*.metadata.cache/lib/apt/lists")
    wanted = {}
    for line in (work / "inputs/g1-apt-uris.txt").read_text().splitlines():
        url, filename, size, _md5 = shlex.split(line)
        parsed = urllib.parse.urlsplit(url)
        m = re.fullmatch(rf"/archive/(debian(?:-security|-debug)?)/{snapshot}/(pool/[^?#]+\.deb)", parsed.path)
        if parsed.scheme != "https" or parsed.netloc != "snapshot.debian.org" or m is None or "/" in filename:
            raise ValueError(line)
        uri = (m[1], urllib.parse.unquote(m[2]))
        wanted[uri] = (url, filename, int(size))
    expected = {}
    for index in sorted(lists.glob("*_Packages")):
        release = re.fullmatch(rf"snapshot.debian.org_archive_(debian(?:-security|-debug)?)_{snapshot}_dists_.*_Packages", index.name)
        if release is None:
            raise ValueError(index)
        with index.open(encoding="utf-8") as stream:
            path = digest = None
            for line in stream:
                if line.startswith("Filename: "):
                    path = (release[1], line.strip().removeprefix("Filename: "))
                elif line.startswith("SHA256: "):
                    digest = line.strip().removeprefix("SHA256: ")
                elif line == "\n":
                    if path in wanted and digest:
                        expected[path] = digest
                    path = digest = None
    if not wanted or wanted.keys() != expected.keys():
        raise ValueError(f"Missing snapshot hashes for {wanted.keys() - expected.keys()}")
    out = work / "prefetched"
    out.mkdir(exist_ok=False)
    receipt = work / "inputs/g1-prefetch.tsv"

    def try_fetch(url, target, wanted_sha, wanted_size):
        result = subprocess.run(["curl", "--silent", "--show-error", "--fail", "--location", "--connect-timeout", "10",
                                 "--max-time", "120", "-o", str(target), url], capture_output=True, text=True)
        if result.returncode == 0 and target.stat().st_size == wanted_size:
            with target.open("rb") as f:
                if hashlib.file_digest(f, "sha256").hexdigest() == wanted_sha:
                    return True
        return False

    def download(key):
        url, name, size = wanted[key]
        target = out / (name + ".partial")
        archive, _ = key
        path = urllib.parse.urlsplit(url).path.split("/pool/", 1)[1]
        mirrors = [f"https://deb.debian.org/{archive}/pool/{path}",
                   url.replace("snapshot.debian.org", "snapshot-cloudflare.debian.org"), url]
        for source in mirrors:
            if try_fetch(source, target, expected[key], size):
                os.replace(target, out / name)
                return name, expected[key], source
        raise RuntimeError(f"No source supplied snapshot bytes for {url}")

    with receipt.open("x", buffering=1) as out_log, concurrent.futures.ThreadPoolExecutor(max_workers=24) as pool:
        futures = {pool.submit(download, key) for key in wanted}
        for task in concurrent.futures.as_completed(futures):
            out_log.write("\t".join(task.result()) + "\n")


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve(strict=True))
