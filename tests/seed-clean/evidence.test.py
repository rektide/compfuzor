#!/usr/bin/env python3
"""Offline APT-source and builder publication checks (no real Btrfs)."""
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("seed_clean_evidence", ROOT / "files/mkosi/seed-clean-evidence.py")
evidence = importlib.util.module_from_spec(spec)
spec.loader.exec_module(evidence)


class EvidenceTest(unittest.TestCase):
    def test_build_rejects_invalid_syntax_before_accessing_run(self):
        scratch = ROOT / ".test-agent/seed-clean-tests"
        scratch.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=scratch) as temp:
            root = Path(temp)
            run = root / "mkosi-git/var/builds/run.missing"
            parent = root / "mkosi-git/var/builds/run.other/sender/20261127-1400-ro"
            marker = root / "called"
            for name in ("realpath", "findmnt", "mkosi"):
                stub = root / name
                stub.write_text('#!/bin/sh\nprintf "%s\\n" "$0" >> "$COMMAND_MARKER"\nexit 99\n')
                stub.chmod(0o755)
            env = os.environ | {"PATH": f"{root}:{os.environ['PATH']}", "COMMAND_MARKER": str(marker)}
            cases = [
                ("build", run, *mode, removed)
                for mode in [("clean",), ("from-previous", parent)]
                for removed in ("online", "locked-cache")
            ] + [
                ("build", run, "from-previous"), ("build", run, ""), ("build", run, "unknown"),
                ("prepare", run), ("prepare", run, root / "profile.yml", "extra"),
            ]
            for args in cases:
                with self.subTest(args=args):
                    result = subprocess.run([ROOT / "files/mkosi/seed-clean-build.sh", *args],
                                            env=env, capture_output=True, text=True)
                    self.assertEqual(result.returncode, 2, result.stderr)
                    self.assertIn("usage: seed-clean-build.sh", result.stderr)
                    self.assertEqual(result.stdout, "")
                    self.assertFalse(marker.exists())
                    self.assertFalse(run.parents[2].exists())

    def test_publish_handoff(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(evidence.subprocess, "check_output", return_value="ro=true\n") as btrfs:
            store = Path(temp) / "mkosi-git/var/builds"

            def generation(run, version):
                work = store / f"run.{run}"
                path = work / "sender" / f"{version}-ro"
                path.mkdir(parents=True)
                (work / "evidence").mkdir()
                evidence.dump(work / "evidence/senders.json", {"schema": 1, "step": "senders", "g1": version, "k1": "kernel"})
                (work / "evidence/g1-ro.txt").write_text(f"UUID: {run}\n")
                evidence.dump(work / "handoff.json", {"schema": 1, "generations": {"g1": {
                    "senderSnapshot": str(path), "kernel": "kernel", "readOnly": True, "subvolume": {"UUID": run}}}})
                return work, path

            a, x = generation("a", "20261128-1400")
            b, y = generation("b", "20261128-1401")
            c, z = generation("c", "20261128-1401")
            old = (a / "handoff.json").read_bytes()
            (a / "handoff.json").unlink()
            with self.assertRaisesRegex(ValueError, "needs an existing run-local handoff.json"):
                evidence.publish_handoff(a)
            btrfs.assert_not_called()
            self.assertFalse((store / "desktop").exists())
            (a / "handoff.json").write_bytes(old)
            evidence.publish_handoff(a)
            new = (b / "handoff.json").read_bytes()
            with self.assertRaisesRegex(ValueError, "read-only"):
                btrfs.return_value = "ro=false\n"
                evidence.publish_handoff(b)
            btrfs.return_value = "ro=true\n"
            evidence.publish_handoff(b)
            evidence.publish_handoff(b)
            dest = store / "desktop/amd64"
            self.assertEqual(sorted(p.name for p in dest.iterdir()), [y.name, "handoff.json"])
            self.assertEqual((dest / y.name).readlink(), Path("../../run.b/sender") / y.name)
            self.assertEqual((dest / y.name).resolve(), y)
            self.assertEqual((dest / "handoff.json").resolve(), b / "handoff.json")
            self.assertEqual((b / "handoff.json").read_bytes(), new)
            for obsolete in (c, a):
                with self.assertRaisesRegex(ValueError, "refusing to replace a newer generation or reuse a minute"):
                    evidence.publish_handoff(obsolete)
            (b / "evidence/g1-ro.txt").write_text("UUID: rebuilt\n")
            with self.assertRaisesRegex(ValueError, "does not match the current primary sender evidence"):
                evidence.publish_handoff(b)

    def test_apt_sources(self):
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
            (apt / "trusted.gpg.d/x.gpg").write_bytes(b"\xb2\x01\x00")  # not read as text
            (tree / evidence.CACHER).write_text(cacher)
            found = evidence.apt_sources(tree)
            self.assertEqual(found["uris"], ["http://deb.debian.org/debian", "http://deb.debian.org/debian-security"])
            self.assertEqual(len(found["sources"]), 2)
            self.assertFalse(found["cacher"]["active"])
            self.assertNotIn("snapshot", cacher)
            self.assertIn("Proxy", cacher)

            def refuse(path, change, expected):
                before = path.read_bytes() if path.exists() else None
                if change is None:
                    path.unlink()
                else:
                    path.write_text(change)
                with self.assertRaisesRegex(ValueError, expected):
                    evidence.apt_sources(tree)
                if before is None:
                    path.unlink()
                else:
                    path.write_bytes(before)

            refuse(tree / evidence.CACHER, cacher.replace("#Acquire", "Acquire").replace("HOST", "cache"), "cacherOn")
            refuse(tree / evidence.CACHER, None, "carries no")
            refuse(apt / "apt.conf.d/30proxy", 'Acquire::http::Proxy "http://10.1.2.3:3142/";\n', "30proxy")
            refuse(apt / "sources.list.d/forky.sources", canonical.replace("http://deb.debian.org/debian\n",
                   "https://snapshot.debian.org/archive/debian/20261126T000000Z\n", 1), "snapshot.debian.org")
            refuse(apt / "sources.list.d/forky.sources", canonical.replace("http://deb.debian.org/debian-security",
                   "http://cache.lan:3142/debian-security"), "cache.lan")
            self.assertTrue(all(line.startswith("#") for line in cacher.splitlines() if line.strip()))


if __name__ == "__main__":
    unittest.main()
