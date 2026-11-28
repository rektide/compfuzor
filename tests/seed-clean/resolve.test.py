#!/usr/bin/env python3
"""Offline checks of the clean build's input selection and reuse.

    python3 tests/seed-clean/resolve.test.py

No network and no run directory: each function gets text that stands for what prepare would fetch.
"""
import importlib.util
import json
import os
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



def test_profile_proxy():
    """The profile's APT_PROXY as the playbook's template sees it: quoted, bare, empty, null or commented."""
    read = resolve.profile_proxy
    assert read("USERMODE: true\nAPT_PROXY: 'http://127.0.0.1:3142/'\n") == "http://127.0.0.1:3142/"
    assert read('APT_PROXY: "http://10.0.0.1:3142/"\n') == "http://10.0.0.1:3142/"
    assert read("APT_PROXY: http://a.b:3142/\n") == "http://a.b:3142/"
    assert read('APT_PROXY: ""\n') == "" and read("APT_PROXY:\n") == "" and read("APT_PROXY: ~\n") == ""
    assert read("#APT_PROXY: 'http://127.0.0.1:3142/'\n") == "" and read("USERMODE: true\n") == ""


def test_mirror():
    """Use the rolling mirror, HTTP with a proxy and HTTPS without."""
    mirror, archives = resolve.mirror_of, resolve.archives_of
    assert mirror("") == "https://deb.debian.org" and mirror("http://127.0.0.1:3142/") == "http://deb.debian.org"
    assert archives("http://deb.debian.org") == {
        "debian": "http://deb.debian.org/debian", "debian-debug": "http://deb.debian.org/debian-debug",
        "debian-security": "http://deb.debian.org/debian-security"}
    assert archives("https://deb.debian.org")["debian"] == "https://deb.debian.org/debian"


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
        profile = work / "profile.yml"
        profile.write_text("APT_PROXY: 'http://127.0.0.1:3142/'\n")
        node, kernel = work / "inputs/node.tar.xz", work / "inputs/kernel.deb"
        node.write_bytes(b"node")
        kernel.write_bytes(b"kernel")
        record = work / "inputs/resolved.json"
        record.write_text(json.dumps({"resolvedAt": "then", "inputs": {
            "renderCommit": {"value": COMMIT},
            "aptProxy": {"value": "http://127.0.0.1:3142/"},
            "node": {"value": "26.13.1", "archive": {"url": "https://nodejs.org/node.tar.xz", "file": node.name,
                                                       "sha256": resolve.sha256(node)}},
            "k2": {"value": "linux-image-6.12.117+deb13-amd64",
                   "archive": {"url": "http://deb.debian.org/debian/kernel.deb", "file": kernel.name, "sha256": "0" * 64}}}}))
        with patch.object(resolve, "curl") as curl:
            refuses(resolve.main, work, "0" * 40, profile)
            curl.assert_not_called()
            try:
                resolve.main(work, COMMIT, profile)
                raise AssertionError("a kernel archive that is still not the recorded bytes did not refuse")
            except ValueError as error:
                assert "Checksum mismatch" in str(error), error
            # The unchanged Node archive is not fetched; the kernel goes through the proxy.
            curl.assert_called_once_with("http://deb.debian.org/debian/kernel.deb", kernel, "http://127.0.0.1:3142/")
        assert json.loads(record.read_text())["resolvedAt"] == "then"  # the record is not derived again


def test_prepare_keeps_one_source_tree():
    """Exercise the real Git archive step, stopping at a fake resolver before any downloads or renders."""
    if os.geteuid() == 0:
        print("skip archive fixture: prepare requires an ordinary user")
        return
    with tempfile.TemporaryDirectory() as tmp:
        d = Path(tmp)
        checkout, home, bin_dir = d / "src", d / "home", d / "bin"
        work = d / "mkosi-git/var/builds/run.fixture"
        profile = home / ".ansible/private/seed-clean.yml"
        for path in (checkout / "files/mkosi", checkout / "files/seedctl", profile.parent, bin_dir, work):
            path.mkdir(parents=True)
        profile.write_text("USERMODE: true\n")
        profile.chmod(0o600)
        script = checkout / "files/mkosi/seed-clean-build.sh"
        shutil.copy2(ROOT / "files/mkosi/seed-clean-build.sh", script)
        for name in ("mkosi.src.pb", "seed-machine.opt.pb", "files/seedctl/cli.ts"):
            (checkout / name).write_text("same committed revision\n")
        git = ["git", "-C", str(checkout), "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid"]
        subprocess.run([*git, "init", "--quiet"], check=True)
        subprocess.run([*git, "add", "."], check=True)
        subprocess.run([*git, "commit", "--quiet", "-m", "original"], check=True)
        original = subprocess.check_output([*git, "rev-parse", "HEAD"], text=True).strip()
        for name, body in {"findmnt": "echo btrfs", "df": "echo 100000000000", "python3": 'printf "%s\\n" "$@"; exit 42'}.items():
            mock = bin_dir / name
            mock.write_text(f"#!/bin/sh\n{body}\n")
            mock.chmod(0o755)
        env = {**os.environ, "HOME": str(home), "PATH": f"{bin_dir}:{os.environ['PATH']}"}
        for attempt in range(2):
            if attempt == 1:
                (checkout / "files/seedctl/cli.ts").write_text("new revision\n")
                subprocess.run([*git, "commit", "--quiet", "-am", "advanced"], check=True)
            assert subprocess.run([script, "prepare", work, profile], env=env).returncode == 42
            assert (work / "logs/inputs.log").read_text().splitlines() == [
                str(work / "tree/files/mkosi/seed-clean-resolve.py"), str(work), original, str(work / "tree/private/seed-clean.yml")]
            assert (work / "tree/files/seedctl/cli.ts").read_text() == (work / "tree/seed-machine.opt.pb").read_text() == "same committed revision\n"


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
