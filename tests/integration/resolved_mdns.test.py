#!/usr/bin/env python3
"""Exercise NSS adoption and rendering of optional mDNS policy off-host."""

from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

from jinja2 import Environment, StrictUndefined
import yaml


ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent" / "resolved-mdns"
ROLE = yaml.safe_load((ROOT / "resolved-mdns.etc.pb").read_text())[0]["vars"]
PROCESSOR = next(f["content"] for f in ROLE["ETC_FILES"] if f["name"] == "nss-hosts.py")


class ResolvedMdnsPolicy(unittest.TestCase):
    def render(self, name, **settings):
        artifact = next(f["content"] for f in ROLE["ETC_FILES"] if f["name"] == name)
        env = Environment(undefined=StrictUndefined, trim_blocks=True)
        return env.from_string(artifact).render(**(ROLE | settings))

    def test_scope_and_smb_are_opt_in(self):
        for name in ("lan-scope.nft", "compfuzor-smb.dnssd"):
            with self.subTest(name=name):
                self.assertEqual(self.render(name).strip(), "")

    def test_lan_scope_does_not_filter_unicast_dns_or_forwarding(self):
        policy = self.render("lan-scope.nft", MDNS_NFT_INTERFACE="eno1")
        self.assertIn('iifname != "eno1" udp dport 5353', policy)
        self.assertIn('oifname != "eno1" meta skuid "systemd-resolve" udp sport 5353', policy)
        self.assertNotIn("hook forward", policy)
        self.assertNotIn("flush ruleset", policy)

    def test_existing_smb_instance_renders_dns_sd_service(self):
        spec = self.render("compfuzor-smb.dnssd", MDNS_SMB_INSTANCE="WORKHORSE")
        self.assertEqual(spec.splitlines(), ["[Service]", "Name=WORKHORSE", "Type=_smb._tcp", "Port=445"])


class ResolvedMdnsNss(unittest.TestCase):
    def setUp(self):
        SCRATCH.mkdir(parents=True, exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(dir=SCRATCH)
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.helper = self.root / "nss-hosts.py"
        self.helper.write_text(PROCESSOR)
        self.nss = self.root / "nsswitch.conf"

    def process(self):
        return subprocess.run(
            ["python3", str(self.helper), str(self.nss)],
            text=True, capture_output=True,
        )

    def test_preserve_providers_actions_comment_and_dns(self):
        self.nss.write_text(
            "hosts: files mdns4_minimal [NOTFOUND=return] "
            "resolve [!UNAVAIL=return] mymachines [SUCCESS=return] dns # site\n"
        )
        result = self.process()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(result.stdout, "hosts: files resolve mymachines [SUCCESS=return] dns # site\n")

    def test_add_dns_and_drop_all_mdns_variants(self):
        self.nss.write_text(
            "hosts: mdns mdns4 mdns6 mdns_minimal mdns4_minimal mdns6_minimal\n"
        )
        self.assertEqual(self.process().stdout, "hosts: files resolve dns\n")

    def test_reject_missing_or_duplicate_hosts(self):
        for text in ("passwd: files\n", "hosts: files\nhosts: dns\n"):
            with self.subTest(text=text):
                self.nss.write_text(text)
                self.assertNotEqual(self.process().returncode, 0)

    @unittest.skipUnless(shutil.which("block-in-file"), "block-in-file is required for adoption")
    def test_adopt_in_place_and_repeat_without_changes(self):
        self.nss.write_text("# site\npasswd: files\nhosts: files mdns4_minimal [NOTFOUND=return] dns\nnetworks: files\n")
        command = [
            shutil.which("block-in-file"), "--name", "resolved-mdns-hosts",
            "--adopt", r"^[ \t]*hosts[ \t]*:", "--comment", "#",
            "--input", "-", "--output", str(self.nss),
        ]
        previous = None
        for _ in range(2):
            processed = self.process()
            self.assertEqual(processed.returncode, 0, processed.stderr)
            subprocess.run(command, input=processed.stdout, text=True, capture_output=True, check=True)
            current = self.nss.read_text()
            self.assertEqual(current.count("hosts:"), 1)
            self.assertIn("hosts: files resolve dns\n", current)
            self.assertIn("# site\npasswd: files\n", current)
            self.assertTrue(current.endswith("networks: files\n"))
            if previous is not None:
                self.assertEqual(current, previous)
            previous = current


if __name__ == "__main__":
    unittest.main()
