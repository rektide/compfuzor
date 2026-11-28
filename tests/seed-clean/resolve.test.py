#!/usr/bin/env python3
"""Pure checks of the clean build's resolver: what a pin is, what is derived, and how one wins.

    python3 tests/seed-clean/resolve.test.py

No network and no run directory: each function gets text that stands for what prepare would fetch.
"""
import importlib.util
import json
from pathlib import Path
from unittest.mock import patch
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("seed_clean_resolve", ROOT / "files/mkosi/seed-clean-resolve.py")
resolve = importlib.util.module_from_spec(spec)
spec.loader.exec_module(resolve)


def test_publish_current():
    spec = importlib.util.spec_from_file_location("seed_clean_evidence", ROOT / "files/mkosi/seed-clean-evidence.py")
    evidence = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(evidence)
    with tempfile.TemporaryDirectory() as temp, patch.object(evidence.subprocess, "check_output", return_value="ro=true\n"):
        store = Path(temp) / "mkosi-git/var/builds"

        def generation(run, version):
            work = store / f"run.{run}"
            path = work / "sender" / f"{version}-ro"
            path.mkdir(parents=True)
            (work / "handoff.json").write_text("{}\n")
            return work, path

        a, x = generation("a", "20261128-1400")
        b, y = generation("b", "20261128-1401")
        c, z = generation("c", "20261128-1401")
        evidence.publish_current(a, x)
        evidence.publish_current(b, y)
        evidence.publish_current(b, y)
        dest = store / "desktop/amd64"
        assert sorted(p.name for p in dest.iterdir()) == [y.name, "handoff.json"]
        assert (dest / y.name).resolve() == y and (dest / "handoff.json").resolve() == b / "handoff.json"
        refuses(evidence.publish_current, c, z)
        refuses(evidence.publish_current, a, x)

INDEX = [{"version": "v27.0.0-alpha.0.2.0", "lts": False}, {"version": "v26.13.1", "lts": "Lithium"},
         {"version": "v26.13.0", "lts": "Lithium"}, {"version": "v24.22.3", "lts": "Krypton"}]
PACKAGES = """Package: linux-image-6.12.9+deb13-amd64
Version: 6.12.9-1
Filename: pool/main/l/linux/linux-image-6.12.9+deb13-amd64_6.12.9-1_amd64.deb
SHA256: 1111111111111111111111111111111111111111111111111111111111111111

Package: linux-image-6.12.117+deb13-rt-amd64
Version: 6.12.117-1
Filename: pool/main/l/linux/linux-image-6.12.117+deb13-rt-amd64_6.12.117-1_amd64.deb
SHA256: 2222222222222222222222222222222222222222222222222222222222222222

Package: linux-image-6.12.117+deb13-amd64
Version: 6.12.117-1
Filename: pool/main/l/linux/linux-image-6.12.117+deb13-amd64_6.12.117-1_amd64.deb
SHA256: 3333333333333333333333333333333333333333333333333333333333333333

Package: linux-image-amd64
Version: 6.12.117-1
Filename: pool/main/l/linux/linux-image-amd64_6.12.117-1_amd64.deb
SHA256: 4444444444444444444444444444444444444444444444444444444444444444

Package: linux-image-6.12.118+deb13-amd64
Version: 6.12.118-1
Filename: pool/main/l/linux/linux-image-6.12.118+deb13-amd64_6.12.118-1_amd64.deb
SHA256: 5555555555555555555555555555555555555555555555555555555555555555

Package: linux-image-6.12.118+deb13-cloud-amd64
Version: 6.12.118-1
Filename: pool/main/l/linux/linux-image-6.12.118+deb13-cloud-amd64_6.12.118-1_amd64.deb
SHA256: 6666666666666666666666666666666666666666666666666666666666666666
"""
PACKAGES_XZ = "37b4d6b5d9a2a3c8f8a0a04b4d0c3a4d3ef2b30ae6b73f5d5d8a0f9f0fd3f0a9"
INRELEASE = f"""-----BEGIN PGP SIGNED MESSAGE-----
Suite: trixie
SHA256:

 {PACKAGES_XZ}  1050000 main/binary-amd64/Packages.xz
 {'0' * 64}  12345 main/binary-i386/Packages.xz
SHA512:

 {'0' * 128}  1050000 main/binary-amd64/Packages.xz
"""
COMMIT = "afc7805341ece0acae4449df004cdc5b5c8dc513"
RECORD = {"inputs": {
    "snapshot": {"value": None}, "mirror": {"value": "http://deb.debian.org"}, "aptProxy": {"value": "http://127.0.0.1:3142/"},
    "date": {"value": "20261127"}, "renderCommit": {"value": COMMIT},
    "node": {"value": "26.13.1", "archive": {"sha256": "a" * 64}}, "mise": {"value": "2026.11.14", "archive": {"sha256": "b" * 64}},
    "k2": {"value": "linux-image-6.12.117+deb13-amd64"}}}


def refuses(callable_, *args):
    try:
        callable_(*args)
    except ValueError:
        return
    raise AssertionError(f"{callable_.__name__}{args!r} did not refuse")


def test_pins():
    """Only an un commented KEY=VALUE line is a pin; the recipe's file pins the render commit alone."""
    pins = resolve.read_pins("# a comment\n\nnode=26.13.1\n#mise=2026.11.14\n\n k2=linux-image-x \n")
    assert pins == {"node": "26.13.1", "k2": "linux-image-x"}, pins
    refuses(resolve.read_pins, "node")
    refuses(resolve.read_pins, "node=1\nnode=2")
    text = (ROOT / "files/mkosi/seed-clean.pins").read_text()
    assert list(resolve.read_pins(text)) == ["render_commit"]
    # every pin the comments offer is one the resolver reads, and each is commented out
    offered = {line[1:].split("=", 1)[0] for line in text.splitlines() if line.startswith("#") and "=" in line
               and not line.startswith("# ") and resolve.SAFE.fullmatch(line[1:].split("=", 1)[0])}
    assert offered == {"snapshot", "date", "node", "node_sha256", "mise", "mise_sha256", "k2"}, offered


def test_profile_proxy():
    """The profile's APT_PROXY as the playbook's template sees it: quoted, bare, empty, null or commented."""
    read = resolve.profile_proxy
    assert read("USERMODE: true\nAPT_PROXY: 'http://127.0.0.1:3142/'\n") == "http://127.0.0.1:3142/"
    assert read('APT_PROXY: "http://10.0.0.1:3142/"\n') == "http://10.0.0.1:3142/"
    assert read("APT_PROXY: http://a.b:3142/\n") == "http://a.b:3142/"
    assert read('APT_PROXY: ""\n') == "" and read("APT_PROXY:\n") == "" and read("APT_PROXY: ~\n") == ""
    assert read("#APT_PROXY: 'http://127.0.0.1:3142/'\n") == "" and read("USERMODE: true\n") == ""


def test_mirror():
    """A snapshot pin selects the archive; otherwise the rolling mirror, http with a proxy and https without."""
    mirror, archives = resolve.mirror_of, resolve.archives_of
    assert mirror("", "") == "https://deb.debian.org" and mirror("", "http://127.0.0.1:3142/") == "http://deb.debian.org"
    assert mirror("20261126T000000Z", "http://p:3142/") == "http://snapshot.debian.org"
    assert archives("", "http://deb.debian.org") == {
        "debian": "http://deb.debian.org/debian", "debian-debug": "http://deb.debian.org/debian-debug",
        "debian-security": "http://deb.debian.org/debian-security"}
    assert archives("", "https://deb.debian.org")["debian"] == "https://deb.debian.org/debian"
    assert list(archives("20261126T000000Z", "https://snapshot.debian.org").values()) == [
        f"https://snapshot.debian.org/archive/{a}/20261126T000000Z" for a in
        ("debian", "debian-debug", "debian-security")]


def test_lts():
    """The newest release Node marks LTS: not the newest release, not an older line's."""
    assert resolve.pick_lts(INDEX) == "26.13.1"
    refuses(resolve.pick_lts, [INDEX[0]])
    refuses(resolve.pick_lts, [{"version": "v27.0.0-rc.1", "lts": "Soon"}])


def test_kernel():
    """Only the default Debian kernel image counts, and the newest wins by Debian version order."""
    rows = resolve.kernel_images(PACKAGES)
    assert [row[0] for row in rows] == ["linux-image-6.12.118+deb13-amd64", "linux-image-6.12.117+deb13-amd64",
                                        "linux-image-6.12.9+deb13-amd64"], rows
    assert rows[0][1:] == ("6.12.118-1", "pool/main/l/linux/linux-image-6.12.118+deb13-amd64_6.12.118-1_amd64.deb", "5" * 64)
    refuses(resolve.kernel_images, "Package: linux-image-6.12.117+deb13-cloud-amd64\n\n")
    assert resolve.kernel_images(PACKAGES.rstrip("\n")) == rows  # no blank line after the last stanza


def test_versions():
    """Debian version order; dpkg is the referee where it is installed."""
    assert resolve.compare_versions("1:6.12.9-1", "1:6.12.117-1") < 0 < resolve.compare_versions("1:6.12.117-1", "1:6.12.9-1")
    assert resolve.compare_versions("6.12.117-1", "6.12.117-1") == 0
    assert resolve.compare_versions("6.12.117~rc1-1", "6.12.117-1") < 0 < resolve.compare_versions("6.12.117a-1", "6.12.117-1")
    assert resolve.compare_versions("6.12.117-1", "1:6.12.9-1") < 0 > resolve.compare_versions("6.12.117-1", "6.12.117+deb13-1")
    assert resolve.compare_versions("2.0-0", "2.0") == 0
    if shutil.which("dpkg"):
        pairs = [("1:6.12.9-1", "1:6.12.117-1"), ("6.12.117~rc1-1", "6.12.117-1"), ("6.12.117-1", "6.12.117a-1"),
                 ("6.12.117-1", "1:6.12.9-1"), ("6.12.117-1", "6.12.117+deb13-1"), ("2.0-0", "2.0"),
                 ("1.0~dfsg-3", "1.0-1"), ("3.14.0-1", "3.9.0-1"), ("26.13.1-1", "26.13.10-1")]
        for a, b in pairs:
            for operator, sign in (("lt", -1), ("eq", 0), ("gt", 1)):
                decided = subprocess.run(["dpkg", "--compare-versions", a, operator, b]).returncode == 0
                assert decided == (resolve.compare_versions(a, b) == sign), (a, operator, b)


def test_inrelease():
    """The SHA256 an InRelease records for one file below dists, and refusal for one it does not name."""
    assert resolve.inrelease_hash(INRELEASE, "main/binary-amd64/Packages.xz") == PACKAGES_XZ
    assert resolve.inrelease_hash(INRELEASE, "main/binary-i386/Packages.xz") == "0" * 64
    refuses(resolve.inrelease_hash, INRELEASE, "main/binary-arm64/Packages.xz")
    refuses(resolve.inrelease_hash, "Suite: trixie\n", "main/binary-amd64/Packages.xz")


def test_lines():
    """What the shell steps source: every value, and nothing the shell would read another way."""
    record = {**RECORD, "resolvedAt": "2026-11-27T23:59:20+00:00"}
    lines = resolve.lines(record)
    assert lines == ["v1=20261127-2359", "v2=20261128-0000", "snapshot=", "mirror=http://deb.debian.org", "apt_proxy=http://127.0.0.1:3142/", "date=20261127",
                     f"render_commit={COMMIT}", "node=26.13.1", f"node_sha256={'a' * 64}", "mise=2026.11.14",
                     f"mise_sha256={'b' * 64}", "k2=linux-image-6.12.117+deb13-amd64"]
    sourced = subprocess.run(["bash", "-eu", "-c", "\n".join(lines) + '\necho "$node $k2 ${apt_proxy:-none} [$snapshot]"'],
                             capture_output=True, text=True)
    assert sourced.returncode == 0, sourced.stderr
    assert sourced.stdout == "26.13.1 linux-image-6.12.117+deb13-amd64 http://127.0.0.1:3142/ []\n", sourced.stdout
    bad = json.loads(json.dumps(record))
    bad["inputs"]["node"]["value"] = "26.13.1; touch x"
    refuses(resolve.lines, bad)
    assert not (Path.cwd() / "x").exists()


def test_second_resolve():
    """A record that exists is the run's: only archives that are not its bytes are fetched, and nothing is derived."""
    with tempfile.TemporaryDirectory() as d:
        work = Path(d)
        (work / "inputs").mkdir()
        pins, profile = work / "pins", work / "profile.yml"
        pins.write_text("render_commit=afc780000000000000000000000000000000000\nnode=24.22.3\n")
        profile.write_text("APT_PROXY: 'http://127.0.0.1:3142/'\n")
        node, kernel = work / "inputs/node.tar.xz", work / "inputs/kernel.deb"
        node.write_bytes(b"node")
        kernel.write_bytes(b"kernel")
        record = work / "inputs/resolved.json"
        record.write_text(json.dumps({"resolvedAt": "then", "inputs": {
            "aptProxy": {"value": "http://127.0.0.1:3142/"},
            "node": {"value": "26.13.1", "archive": {"url": "https://nodejs.org/node.tar.xz", "file": node.name,
                                                       "sha256": resolve.sha256(node)}},
            "k2": {"value": "linux-image-6.12.117+deb13-amd64",
                   "archive": {"url": "http://deb.debian.org/debian/kernel.deb", "file": kernel.name, "sha256": "0" * 64}}}}))
        calls = []
        real_curl = resolve.curl

        def curl(url, dest=None, proxy=None):
            calls.append((url, proxy))
            return real_curl  # unreachable addresses: a call is all the test needs to see

        resolve.curl = curl
        try:
            try:
                resolve.main(work, pins, profile)
                raise AssertionError("a kernel archive that is still not the recorded bytes did not refuse")
            except ValueError as error:
                assert "Checksum mismatch" in str(error), error
        finally:
            del resolve.curl
        # the node archive is the recorded bytes and is not fetched; the kernel is not, and goes through the proxy
        assert calls == [("http://deb.debian.org/debian/kernel.deb", "http://127.0.0.1:3142/")], calls
        assert json.loads(record.read_text())["resolvedAt"] == "then"  # the record is not derived again


def test_apt_sources():
    """The installed system carries Debian's own sources with the cacher off, or the gate refuses."""
    spec = importlib.util.spec_from_file_location("seed_clean_evidence", ROOT / "files/mkosi/seed-clean-evidence.py")
    evidence = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(evidence)
    canonical = ("Types: deb deb-src\nURIs: http://deb.debian.org/debian\nSuites: forky forky-updates\n"
                 "Components: main\nSigned-By: /usr/share/keyrings/debian-archive-keyring.gpg\n\n"
                 "Types: deb\nURIs: http://deb.debian.org/debian-security\nSuites: forky-security\nComponents: main\n")
    cacher = (ROOT / "files/mkosi/seed-clean.apt-cacher-rs").read_text()
    with tempfile.TemporaryDirectory() as d:
        tree = Path(d)
        apt = tree / "etc/apt"
        (apt / "sources.list.d").mkdir(parents=True)
        (apt / "apt.conf.d").mkdir()
        (apt / "sources.list.d/forky.sources").write_text(canonical)
        (apt / "apt.conf.d/01autoremove").write_text("APT {\n NeverAutoRemove {};\n}\n")
        (apt / "trusted.gpg.d").mkdir()
        (apt / "trusted.gpg.d/x.gpg").write_bytes(b"\xb2\x01\x00")  # a keyring is not read as text
        (tree / evidence.CACHER).write_text(cacher)
        found = evidence.apt_sources(tree)
        assert found["uris"] == ["http://deb.debian.org/debian", "http://deb.debian.org/debian-security"], found
        assert len(found["sources"]) == 2 and found["cacher"]["active"] is False
        assert "snapshot" not in cacher and "Proxy" in cacher

        def refuse(change, expected):
            before = {p.relative_to(tree).as_posix(): p.read_bytes() for p in tree.rglob("*") if p.is_file()}
            change()
            try:
                evidence.apt_sources(tree)
                raise AssertionError("the gate accepted")
            except ValueError as error:
                assert expected in str(error), error
            for name, content in before.items():
                (tree / name).write_bytes(content)

        refuse(lambda: (tree / evidence.CACHER).write_text(cacher.replace("#Acquire", "Acquire").replace("HOST", "cache")),
               "cacherOn")
        refuse(lambda: (tree / evidence.CACHER).unlink(), "carries no")
        refuse(lambda: (apt / "apt.conf.d/30proxy").write_text('Acquire::http::Proxy "http://10.1.2.3:3142/";\n'), "30proxy")
        refuse(lambda: (apt / "sources.list.d/forky.sources").write_text(
            canonical.replace("http://deb.debian.org/debian\n", "https://snapshot.debian.org/archive/debian/20261126T000000Z\n", 1)),
            "snapshot.debian.org")
        refuse(lambda: (apt / "sources.list.d/forky.sources").write_text(
            canonical.replace("http://deb.debian.org/debian-security", "http://cache.lan:3142/debian-security")),
            "cache.lan")
        # the shipped cacher file is comments alone: nothing in it acts before someone flips it
        assert all(line.startswith("#") for line in cacher.splitlines() if line.strip())


if __name__ == "__main__":
    failed = 0
    for name, test in sorted((n, t) for n, t in globals().items() if n.startswith("test_")):
        try:
            test()
            print(f"ok {name}")
        except (AssertionError, ValueError, OSError) as error:
            failed += 1
            print(f"FAIL {name}: {error}")
    sys.exit(1 if failed else 0)
