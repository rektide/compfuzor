#!/usr/bin/env python3
"""Fetch an APT-observed transaction by SHA256 before a cache-only build.

Every file must match the SHA256 in the signed indexes APT already consumed,
wherever the bytes come from: the mirror the run built from, or the official
Debian CDN as a second byte source for the same archive. With a proxy in the
run's configuration the fetches go through it, as apt's did.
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


def archives(work):
    """The suite repositories the run fetched from, by archive, as seed-clean-build.sh chose them."""
    snapshot = pins().get("snapshot", "")
    config = (work / "src/mkosi-git/etc/mkosi.conf").read_text()
    mirror = f"{'http' if 'ProxyUrl=' in config else 'https'}://{'snapshot.debian.org' if snapshot else 'deb.debian.org'}"
    if snapshot:
        root = f"{mirror}/archive"
        return {a: f"{root}/{a}/{snapshot}" for a in ("debian", "debian-debug", "debian-security")}
    return {"debian": f"{mirror}/debian", "debian-debug": "http://deb.debian.org/debian-debug",
            "debian-security": "http://deb.debian.org/debian-security"}


def proxy(work):
    config = (work / "src/mkosi-git/etc/mkosi.conf").read_text()
    found = re.search(r"^ProxyUrl=(.+)$", config, re.M)
    return found[1] if found else None


def main(work):
    bases = archives(work)
    through = proxy(work)
    # apt names a list file after its repository: host, then path, with / as _.
    prefixes = {f"{urllib.parse.urlsplit(b).netloc}_{urllib.parse.urlsplit(b).path.strip('/').replace('/', '_')}_dists_": a
                for a, b in bases.items()}
    var = work / "src/mkosi-git/var"
    lists, = var.glob("cache/*.metadata.cache/lib/apt/lists")
    wanted = {}
    for line in (work / "inputs/g1-apt-uris.txt").read_text().splitlines():
        url, filename, size, _md5 = shlex.split(line)
        parsed = urllib.parse.urlsplit(url)
        m = re.fullmatch(r"/(pool/[^?#]+\.deb)", parsed.path)
        if m is None or "/" in filename:
            raise ValueError(line)
        for archive, base in bases.items():
            b = urllib.parse.urlsplit(base)
            if parsed.netloc == b.netloc and parsed.path == f"{b.path}/{m[1]}":
                break
        else:
            raise ValueError(line)
        wanted[(archive, urllib.parse.unquote(m[1]))] = (url, filename, int(size))
    expected = {}
    for index in sorted(lists.glob("*_Packages")):
        archive = next((a for prefix, a in prefixes.items() if index.name.startswith(prefix)), None)
        if archive is None:
            raise ValueError(index)
        with index.open(encoding="utf-8") as stream:
            path = digest = None
            for line in stream:
                if line.startswith("Filename: "):
                    path = (archive, "pool/" + line.strip().removeprefix("Filename: "))
                elif line.startswith("SHA256: "):
                    digest = line.strip().removeprefix("SHA256: ")
                elif line == "\n":
                    if path in wanted and digest:
                        expected[path] = digest
                    path = digest = None
    if not wanted or wanted.keys() != expected.keys():
        raise ValueError(f"Missing index hashes for {wanted.keys() - expected.keys()}")
    out = work / "prefetched"
    out.mkdir(exist_ok=False)
    receipt = work / "inputs/g1-prefetch.tsv"

    def try_fetch(url, target, wanted_sha, wanted_size):
        result = subprocess.run(["curl", "--silent", "--show-error", "--fail", "--location", "--connect-timeout", "10",
                                 "--max-time", "120", *(["--proxy", through] if through else []), "-o", str(target), url],
                                capture_output=True, text=True)
        if result.returncode == 0 and target.stat().st_size == wanted_size:
            with target.open("rb") as f:
                if hashlib.file_digest(f, "sha256").hexdigest() == wanted_sha:
                    return True
        return False

    def download(key):
        url, name, size = wanted[key]
        target = out / (name + ".partial")
        sources = [url]
        # The official CDN is a second byte source for the same archive; a
        # snapshot archive has a second front end as well.
        cdn = f"https://deb.debian.org/{key[0]}/{key[1]}"
        if cdn != url:
            sources.insert(0, cdn)
        if url.startswith("https://snapshot.debian.org/"):
            sources.append(url.replace("snapshot.debian.org", "snapshot-cloudflare.debian.org"))
        for source in sources:
            if try_fetch(source, target, expected[key], size):
                os.replace(target, out / name)
                return name, expected[key], source
        raise RuntimeError(f"No source supplied the indexed bytes for {url}")

    with receipt.open("x", buffering=1) as out_log, concurrent.futures.ThreadPoolExecutor(max_workers=24) as pool:
        futures = {pool.submit(download, key) for key in wanted}
        for task in concurrent.futures.as_completed(futures):
            out_log.write("\t".join(task.result()) + "\n")


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve(strict=True))
