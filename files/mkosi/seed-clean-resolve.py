#!/usr/bin/env python3
"""Choose and verify a clean build's inputs once per run.

`seed-clean-build.sh prepare` runs this as: seed-clean-resolve.py RUN SOURCE_COMMIT PROFILE. It writes
RUN/inputs/resolved.json, which records every value with where it came from and its digest, and
RUN/inputs/resolved.txt, the same values as KEY=VALUE lines for the shell steps. A record that
exists already is this run's resolution: its archives are checked again and nothing is derived a
second time.
"""

import datetime
import hashlib
import json
import lzma
import re
import shutil
import subprocess
import sys
from functools import cmp_to_key
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEBIAN_KEYS = Path("/usr/share/keyrings/debian-archive-keyring.gpg")
NODE_KEYS = HERE / "seed-clean.node-release-keys.asc"
SUITES = ("forky", "trixie")
KERNEL_SUITE = "trixie"  # the suite the second kernel comes from
KERNEL_FLAVOR = "+deb13-amd64"  # Trixie's default Debian kernel image, which the bundles are named after
KERNEL_PACKAGE = re.compile(rf"linux-image-[0-9][0-9A-Za-z.+-]*{re.escape(KERNEL_FLAVOR)}$")
VERSION = re.compile(r"[0-9]+\.[0-9]+\.[0-9]+")
SHA256 = re.compile(r"[0-9a-f]{64}")
SAFE = re.compile(r"[A-Za-z0-9._:/+~-]*")  # a value the shell steps may source without quotes


def profile_proxy(text):
    """The profile's APT_PROXY, as the playbook's `{% if APT_PROXY %}` sees it: empty for none."""
    for line in text.splitlines():
        m = re.match(r"""^APT_PROXY:[ \t]*(?:'([^']*)'|"([^"]*)"|([^ \t#]*))""", line)
        if m:
            value = next(v for v in m.groups() if v is not None)
            return "" if value in ("~", "null", "Null", "NULL") else value
    return ""


def mirror_of(proxy):
    """Use HTTPS unless the profile uses an HTTP package cacher."""
    return ("http" if proxy else "https") + "://deb.debian.org"


def archives_of(mirror):
    """Mkosi 27.1 uses the mirror for the suite and -updates, not -debug or -security."""
    return {"debian": f"{mirror}/debian", "debian-debug": "http://deb.debian.org/debian-debug",
            "debian-security": "http://deb.debian.org/debian-security"}


def pick_lts(index):
    """The newest release in nodejs.org/dist/index.json, which is newest first, that Node marks LTS."""
    for entry in index:
        if entry["lts"]:
            version = entry["version"].lstrip("v")
            if not VERSION.fullmatch(version):
                raise ValueError(f"the newest LTS release is not a release: {version}")
            return version
    raise ValueError("index.json marks no release LTS")


def kernel_images(packages):
    """Every default Debian kernel image for amd64 in a Packages index, newest first."""
    rows, row = [], {}
    for line in packages.splitlines():
        if not line.strip():
            if KERNEL_PACKAGE.fullmatch(row.get("Package", "")):
                rows.append((row["Package"], row["Version"], row["Filename"], row["SHA256"]))
            row = {}
        elif line[:1] not in ("", " ", "\t") and ": " in line:
            key, value = line.split(": ", 1)
            row[key] = value
    if not rows:
        raise ValueError(f"the index lists no {KERNEL_PACKAGE.pattern}")
    return sorted(rows, key=cmp_to_key(lambda a, b: compare_versions(a[1], b[1]) or (a[0] > b[0]) - (a[0] < b[0])),
                  reverse=True)


def _order(c):
    if c.isdigit():
        return 0
    if c.isalpha():
        return ord(c)
    return -1 if c == "~" else ord(c) + 256 if c else 0


def _compare_part(a, b):
    i = j = first = 0
    while i < len(a) or j < len(b):
        first = 0
        while (i < len(a) and not a[i].isdigit()) or (j < len(b) and not b[j].isdigit()):
            x, y = _order(a[i] if i < len(a) else ""), _order(b[j] if j < len(b) else "")
            if x != y:
                return x - y
            i += 1
            j += 1
        while i < len(a) and a[i] == "0":
            i += 1
        while j < len(b) and b[j] == "0":
            j += 1
        while i < len(a) and j < len(b) and a[i].isdigit() and b[j].isdigit():
            if not first:
                first = ord(a[i]) - ord(b[j])
            i += 1
            j += 1
        if i < len(a) and a[i].isdigit():
            return 1
        if j < len(b) and b[j].isdigit():
            return -1
        if first:
            return first
    return 0


def compare_versions(a, b):
    """The order of two Debian versions (Debian Policy 5.6.12), as dpkg --compare-versions decides."""
    def parts(version):
        epoch, sep, rest = version.partition(":")
        if not sep or not epoch.isascii() or not epoch.isdigit():
            epoch, rest = "0", version
        upstream, sep, revision = rest.rpartition("-")
        return int(epoch), upstream if sep else rest, revision if sep else ""

    (ea, ua, ra), (eb, ub, rb) = parts(a), parts(b)
    order = (ea > eb) - (ea < eb) or _compare_part(ua, ub) or _compare_part(ra, rb)
    return (order > 0) - (order < 0)


def inrelease_hash(text, path):
    """The SHA256 an InRelease records for a file below its dists directory."""
    try:
        listed = text.split("SHA256:\n", 1)[1].split("\nSHA512:", 1)[0]
    except IndexError:
        raise ValueError("InRelease lists no SHA256 hashes") from None
    for line in listed.splitlines():
        columns = line.split()  # the list opens with a blank line
        if columns and columns[2] == path:
            return columns[0]
    raise ValueError(f"InRelease does not list {path}")


def versions(record):
    """Reserve two ordered UTC-minute names for the tree and its synthetic kernel sibling."""
    date = datetime.datetime.strptime(record["inputs"]["date"]["value"], "%Y%m%d")
    now = datetime.datetime.fromisoformat(record["resolvedAt"])
    start = date.replace(hour=now.hour, minute=now.minute)
    return tuple((start + datetime.timedelta(minutes=i)).strftime("%Y%m%d-%H%M") for i in range(2))


def lines(record):
    """resolved.txt: the values the shell steps source."""
    inputs = record["inputs"]
    v1, v2 = versions(record)
    values = {"v1": v1, "v2": v2, "snapshot": inputs["snapshot"]["value"] or "", "mirror": inputs["mirror"]["value"],
              "apt_proxy": inputs["aptProxy"]["value"] or "", "date": inputs["date"]["value"],
              "render_commit": inputs["renderCommit"]["value"], "node": inputs["node"]["value"],
              "node_sha256": inputs["node"]["archive"]["sha256"], "mise": inputs["mise"]["value"],
              "mise_sha256": inputs["mise"]["archive"]["sha256"], "k2": inputs["k2"]["value"]}
    for key, value in values.items():
        if not SAFE.fullmatch(value):
            raise ValueError(f"{key}: not a value the shell steps can source: {value!r}")
    return [f"{key}={value}" for key, value in values.items()]


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def curl(url, dest=None, proxy=None):
    """Fetch as the shell steps do. Write dest, or return the bytes."""
    command = ["curl", "--fail", "--location", "--retry", "2", "--silent", "--show-error"]
    command += ["--proxy", proxy] if proxy else []
    command += ["--output", str(dest)] if dest else []
    result = subprocess.run([*command, url], stdout=subprocess.DEVNULL if dest else subprocess.PIPE,
                            stderr=subprocess.PIPE)
    if result.returncode:
        raise ValueError(f"fetch failed: {url}: {result.stderr.decode(errors='replace').strip()}")
    return result.stdout


def gpgv(keyring, *files):
    result = subprocess.run(["gpgv", "--keyring", str(keyring), *map(str, files)], capture_output=True, text=True)
    if result.returncode:
        raise ValueError(f"gpgv refused {files[-1].name}: {result.stderr.strip()}")
    said = re.search(r"Good signature .*?\n(?:.*\n)*?", result.stderr)
    found = re.search(r"Primary key fingerprint: ([0-9A-F ]+)", result.stderr) or \
        re.search(r"(?:using \w+ )?key (?:ID )?([0-9A-F]{16,})", result.stderr)
    return found[1].replace(" ", "").lower() if found and said else "not named"


def node_keyring(inputs):
    """A keyring gpgv can read, holding the Node release keys the recipe carries in the clear.

    gpgv reads a keybox and not a concatenated armored file, so the keys are imported once into a
    run-local keyring. The trust anchor is seed-clean.node-release-keys.asc; this adds no key."""
    home = inputs / "node-release-keys.gnupg"
    shutil.rmtree(home, ignore_errors=True)
    home.mkdir(mode=0o700)
    subprocess.run(["gpg", "--batch", "--homedir", str(home), "--import", str(NODE_KEYS)],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    return home / "pubring.kbx"


def ensured(url, path, digest, proxy=None):
    """The archive at path: fetched again only when absent or not the recorded bytes."""
    if not (path.is_file() and sha256(path) == digest):
        curl(url, path, proxy)
        if sha256(path) != digest:
            raise ValueError(f"Checksum mismatch: {path}")
    return {"file": path.name, "url": url, "bytes": path.stat().st_size, "sha256": digest}


def resolve(work, commit, proxy):
    """Derive, fetch and verify every input; return the record."""
    inputs = work / "inputs"
    now = datetime.datetime.now(datetime.UTC)
    mirror = mirror_of(proxy)
    bases = archives_of(mirror)
    record = {"schema": 1, "resolvedAt": now.isoformat(timespec="seconds"),
              "archives": bases, "inputs": {
                  "snapshot": {"value": None, "origin": "default", "how": "the rolling mirror"},
                  "mirror": {"value": mirror, "origin": "derived",
                             "how": "the profile's APT_PROXY makes it http, the scheme a cacher caches"
                                    if proxy else "no proxy in the profile: https"},
                  "aptProxy": {"value": proxy or None, "origin": "the private profile's APT_PROXY"},
                  "date": {"value": now.strftime("%Y%m%d"), "origin": "default", "how": "the UTC day of the run"},
                  "renderCommit": {"value": commit, "origin": "run source archive"}}}

    for suite in SUITES:
        url = f"{bases['debian']}/dists/{suite}/InRelease"
        curl(url, inputs / f"{suite}.InRelease", proxy)
        gpgv(DEBIAN_KEYS, inputs / f"{suite}.InRelease")
    record["suites"] = [{"suite": suite, "url": f"{bases['debian']}/dists/{suite}/InRelease",
                         "sha256": sha256(inputs / f"{suite}.InRelease")} for suite in SUITES]

    # Select the newest qualifying second kernel from the signed Trixie index.
    index = inputs / "trixie-main-amd64.xz"
    url = f"{bases['debian']}/dists/{KERNEL_SUITE}/main/binary-amd64/Packages.xz"
    curl(url, index, proxy)
    inrelease = (inputs / f"{KERNEL_SUITE}.InRelease").read_text()
    if sha256(index) != (digest := inrelease_hash(inrelease, "main/binary-amd64/Packages.xz")):
        raise ValueError(f"Checksum mismatch: {index}")
    package, version, path, digest = kernel_images(lzma.decompress(index.read_bytes()).decode())[0]
    record["inputs"]["k2"] = {
        "value": package, "version": version, "path": path,
        "origin": "derived", "how": f"the newest linux-image-*{KERNEL_FLAVOR} in the signed {KERNEL_SUITE} main index",
        "source": url, "archive": ensured(f"{bases['debian']}/{path}", inputs / Path(path).name, digest, proxy),
        "sha256From": {"InRelease": f"{KERNEL_SUITE}.InRelease",
                       "sha256": next(s["sha256"] for s in record["suites"] if s["suite"] == KERNEL_SUITE)}}
    (inputs / "g2.txt").write_text(f"{package} {version} {path} {digest}\n")

    # Verify the latest LTS against Node's signed checksum list.
    node_index = "https://nodejs.org/dist/index.json"
    node = pick_lts(json.loads(curl(node_index)))
    listed, signed = inputs / f"node-v{node}.SHASUMS256.txt", inputs / f"node-v{node}.SHASUMS256.txt.sig"
    base = f"https://nodejs.org/dist/v{node}/"
    curl(base + "SHASUMS256.txt", listed)
    curl(base + "SHASUMS256.txt.sig", signed)
    signer = gpgv(node_keyring(inputs), signed, listed)
    archive = f"node-v{node}-linux-x64.tar.xz"
    digest = next((row.split()[0] for row in listed.read_text().splitlines() if row.split()[1:] == [archive]), None)
    if digest is None:
        raise ValueError(f"the signed checksum list does not name {archive}")
    record["inputs"]["node"] = {
        "value": node, "origin": "derived", "how": "the newest release that Node marks LTS",
        "source": node_index,
        "archive": ensured(base + archive, inputs / archive, digest),
        "sha256From": {"url": base + "SHASUMS256.txt", "signedBy": signer}}

    # The release metadata already includes the asset's digest.
    mise_latest = "https://api.github.com/repos/jdx/mise/releases/latest"
    release = json.loads(curl(mise_latest))
    tag = release["tag_name"]
    mise = tag.lstrip("v")
    if not VERSION.fullmatch(mise):
        raise ValueError(f"mise: not a release version: {tag!r}")
    archive = f"mise-v{mise}-linux-x64.tar.gz"
    found = next((a.get("digest") for a in release.get("assets", []) if a.get("name") == archive), None)
    digest = (found or "").removeprefix("sha256:")
    if not SHA256.fullmatch(digest):
        raise ValueError(f"GitHub records no valid SHA-256 digest for {archive}")
    record["inputs"]["mise"] = {
        "value": mise, "origin": "derived", "how": "the newest GitHub release", "source": mise_latest,
        "archive": ensured(f"https://github.com/jdx/mise/releases/download/{tag}/{archive}", inputs / archive, digest),
        "sha256From": "GitHub release asset digest"}
    return record


def main(work, commit, profile):
    if not re.fullmatch(r"[0-9a-f]{40}|[0-9a-f]{64}", commit):
        raise ValueError("expected the full commit ID of the run source archive")
    inputs = work / "inputs"
    record = inputs / "resolved.json"
    if record.exists():  # this run's resolution: keep it, check its archives again
        saved = json.loads(record.read_text())
        through = saved["inputs"]["aptProxy"]["value"]
        if saved["inputs"]["renderCommit"]["value"] != commit or (through or "") != profile_proxy(profile.read_text()):
            raise ValueError("source revision or APT proxy changed; use a fresh run")
        for key, item in saved["inputs"].items():  # only the kernel comes from a Debian archive
            if "archive" in item:
                ensured(item["archive"]["url"], inputs / item["archive"]["file"], item["archive"]["sha256"],
                        through if key == "k2" else None)
        (inputs / "resolved.txt").write_text("\n".join(lines(saved)) + "\n")  # restored if it was lost
        return
    resolved = resolve(work, commit, profile_proxy(profile.read_text()))
    (inputs / "resolved.txt").write_text("\n".join(lines(resolved)) + "\n")
    record.write_text(json.dumps(resolved, indent=2, sort_keys=True) + "\n")
    for key, value in sorted(resolved["inputs"].items()):
        print(f"{key}: {value['value']} [{value['origin']}] {value.get('how', '')}")


if __name__ == "__main__":
    try:
        work, commit, profile = sys.argv[1:]
        main(Path(work), commit, Path(profile))
    except (ValueError, KeyError, OSError, subprocess.SubprocessError) as error:
        sys.exit(f"seed-clean resolve: {error}")
