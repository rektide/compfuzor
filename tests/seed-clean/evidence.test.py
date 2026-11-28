#!/usr/bin/env python3
"""Offline APT-source and builder publication checks (no real Btrfs)."""
import importlib.util
import lzma
import json
import os
from pathlib import Path
import subprocess
import runpy
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "files/mkosi"))
spec = importlib.util.spec_from_file_location("seed_clean_evidence", ROOT / "files/mkosi/seed-clean-evidence.py")
evidence = importlib.util.module_from_spec(spec)
spec.loader.exec_module(evidence)


class EvidenceTest(unittest.TestCase):
    def test_inherited_baseline_is_bound_to_the_live_read_only_parent(self):
        with tempfile.TemporaryDirectory() as temp:
            builds = Path(temp) / "mkosi-git/var/builds"
            prior = builds / "run.prior"
            parent = prior / "sender/20261127-1400-ro"
            work = builds / "run.child"
            parent.mkdir(parents=True)
            work.mkdir()
            parent_uuid = "41f5f218-3ace-4209-973c-c6b3e20e83cc"
            facts = {"UUID": parent_uuid, "Generation": "7", "Parent UUID": "-"}
            output = {"Parent UUID": parent_uuid}
            e = prior / "evidence"
            e.mkdir()
            boot = e / "g1.boot-manifest.json"
            evidence.dump(boot, {"kernel": "old"})
            handoff = prior / "handoff.json"
            report = {"schema": 1, "generations": {"g1": {"senderSnapshot": str(parent), "readOnly": True,
                      "subvolume": facts.copy(), "kernel": "old", "bootManifestSha256": evidence.sha256(boot)}},
                      "fileMetadata": {"g1": {"compared": 4, "ownerOnly": [], "lostPrivilege": [], "archiveOnly": []}}}
            with (patch.object(evidence, "snapshot_facts", return_value=facts),
                  patch.object(evidence, "read_only", return_value=True) as ro,
                  patch.object(evidence.subprocess, "check_output", return_value="same-fs\n")):
                evidence.dump(handoff, report)
                # A historical dependency-lock report didn't prove list coverage.
                self.assertEqual(evidence.audit_parent(work, output, "20261128"), (None, ()))
                report["fileMetadata"]["g1"]["method"] = "debian-file-modes"
                evidence.dump(handoff, report)
                self.assertEqual(evidence.audit_parent(work, output, "20261128"), (parent, []))
                self.assertEqual(evidence.audit_parent(work, {"Parent UUID": "-"}, "20261128"), (None, ()))
                facts["Generation"] = "8"
                self.assertEqual(evidence.audit_parent(work, output, "20261128"), (None, ()))
                facts["Generation"] = "7"
                ro.return_value = False
                with self.assertRaisesRegex(ValueError, "not read-only"):
                    evidence.audit_parent(work, output, "20261128")

    def test_single_sender_appraisal_without_golden_or_transfer(self):
        with tempfile.TemporaryDirectory() as temp:
            run = Path(temp) / "mkosi-git/var/builds/run.fixture"
            v1, k1 = "20261128-1400", "7.1.0+deb14-amd64"
            sender = run / "sender" / f"{v1}-ro"
            native = run / "src/mkosi-git/var"
            lists = native / "cache/fixture.metadata.cache/lib/apt/lists"
            archives = native / "package-cache/cache/apt/archives"
            for path in (sender, lists, archives, run / "logs", run / "inputs", run / "evidence"):
                path.mkdir(parents=True, exist_ok=True)
            archive = archives / "systemd_1_amd64.deb"
            archive.write_bytes(b"fixture Debian archive")
            (lists / "deb.debian.org_debian_dists_forky_main_binary-amd64_Packages").write_text(
                f"Package: systemd\nVersion: 1\nArchitecture: amd64\nFilename: pool/systemd.deb\nSHA256: {evidence.sha256(archive)}\n\n")
            (run / "logs/mkosi-desktop-tree.log").write_text("Building default-initrd image\nSetting up systemd:amd64 (1)\nBuilding desktop-tree image\n")
            inputs = {"renderCommit": {"value": "1" * 40}, "date": {"value": "20261128"}}
            for name, version, suffix in (("node", "26.0.0", "tar.xz"), ("mise", "2026.1.0", "tar.gz")):
                runtime = run / "inputs" / f"{name}-v{version}-linux-x64.{suffix}"
                runtime.write_text(name)
                inputs[name] = {"value": version, "archive": {"sha256": evidence.sha256(runtime)}, "origin": "derived",
                                "how": "fixture", "sha256From": "fixture"}
            evidence.dump(run / "inputs/resolved.json", {"inputs": inputs, "archives": {"debian": "https://deb.debian.org/debian"}})
            (run / "inputs/machine-seed.tar").write_bytes(b"fixture machine archive")
            e = run / "evidence"
            evidence.dump(e / "senders.json", {"schema": 1, "step": "senders", "completedAt": "now", "g1": v1, "k1": k1})
            evidence.dump(e / "g1.boot-manifest.json", {"kernel": k1})
            facts = {"UUID": "first", "Generation": "2", "Parent UUID": "output"}
            (e / "g1-ro.txt").write_text("".join(f"{k}: {v}\n" for k, v in facts.items()))
            (e / "g1-ro.packages.tsv").write_text("systemd\tamd64\t1\n")
            with (patch.object(evidence.subprocess, "check_output", return_value="ro=true\n"),
                  patch.object(evidence, "snapshot_facts", side_effect=lambda p: facts if p == sender else {"UUID": "output", "Parent UUID": "-"}),
                  patch.object(evidence, "audit_tree", return_value={"ownerOnly": [], "lostPrivilege": [], "compared": 1}) as audit,
                  patch.object(evidence, "apt_sources", return_value={"uris": ["http://deb.debian.org/debian"]})):
                evidence.appraise(run)
                evidence.publish_handoff(run)
                audit.assert_called_once_with(sender, lists, archives, {"debian": "https://deb.debian.org/debian"}, None, ())
                handoff = json.loads((run / "handoff.json").read_text())
                self.assertEqual(set(handoff["generations"]), {"g1"})
                self.assertEqual(handoff["generations"]["g1"]["kernel"], k1)
                self.assertIsNone(handoff["A"])
                self.assertIsNone(handoff["guestBoot"])
                self.assertFalse(handoff["guestBootsQualified"])
                self.assertNotIn("qualificationReceive", handoff)
                self.assertNotIn("dependencyLock", handoff["generations"]["g1"])
                self.assertFalse((e / "g1.dependency-lock.json").exists())
                dest = run.parent / "desktop/amd64"
                self.assertEqual({p.name for p in dest.iterdir()}, {sender.name, "handoff.json"})
                self.assertEqual((dest / sender.name).resolve(), sender)
                evidence.dump(e / "image.json", {})
                with self.assertRaisesRegex(ValueError, "golden image that is not there"):
                    evidence.appraise(run)
                (run / "A.raw").write_bytes(b"mock raw")
                disk_uuid = "41f5f218-3ace-4209-973c-c6b3e20e83cc"
                (run / "inputs/repart-seed").write_text(disk_uuid + "\n")
                evidence.dump(e / "A.partitions.json", {"blockdevices": [{"ptuuid": disk_uuid}]})
                evidence.dump(e / "A.pair.json", {})
                evidence.dump(e / "verify.json", {"subject": "A.raw", "result": "PASS", "image": {
                    "bytes": (run / "A.raw").stat().st_size, "mtimeNs": (run / "A.raw").stat().st_mtime_ns}})
                evidence.appraise(run)
                handoff = json.loads((run / "handoff.json").read_text())
                self.assertEqual(handoff["A"]["retainedParent"], f"image/desktop/amd64/{v1}-ro")
                self.assertTrue(handoff["guestBootsQualified"])

    def test_opt_in_sibling_checks(self):
        checks = runpy.run_path(str(ROOT / "tests/integration/seedctl-clean-sibling.py"))
        kernel = ("linux-image-6.12.1+deb13-amd64", "amd64", "1")
        sha = checks["digest"]
        verify = checks["signed_kernel"]
        with tempfile.TemporaryDirectory() as temp:
            index, deb = Path(temp) / "Packages.xz", Path(temp) / "kernel.deb"
            deb.write_bytes(b"archive")
            header = f"Package: {kernel[0]}\nArchitecture: amd64\nVersion: 1\n"
            index.write_bytes(lzma.compress((header + f"SHA256: {sha(deb)}\n\n").encode()))
            release = f"Codename: trixie\nSHA256:\n {sha(index)} {index.stat().st_size} main/binary-amd64/Packages.xz\n"
            with patch.object(subprocess, "check_output", return_value=header):
                self.assertEqual(verify(release, index, deb), kernel)
                with self.assertRaisesRegex(ValueError, "signed Debian Trixie"):
                    verify(release.replace("trixie", "forky"), index, deb)
                deb.write_bytes(b"modified archive")
                with self.assertRaisesRegex(ValueError, "unique signed Trixie Packages entry"):
                    verify(release, index, deb)
                index.write_bytes(b"modified index")
                with self.assertRaisesRegex(ValueError, "does not match signed Trixie Release"):
                    verify(release, index, deb)
        full = {"plan": {"mode": "full"}, "transport": {"protocol": 2}, "received": {"receivedUuid": "x"}}
        parent = {"uuid": "x"}
        delta = {"plan": {"mode": "incremental"}, "transport": {"protocol": 2, "streamIdentity": {"parent": parent}}}
        checks["check_receipts"](full, delta)
        parent["uuid"] = "other"
        with self.assertRaisesRegex(ValueError, "protocol-2 full receive"):
            checks["check_receipts"](full, delta)
        installed = {("systemd", "amd64", "1")}
        checks["check_packages"](installed, installed | {kernel}, kernel)
        with self.assertRaisesRegex(ValueError, "installed-package difference"):
            checks["check_packages"](installed, {kernel}, kernel)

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
