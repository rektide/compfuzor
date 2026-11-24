#!/usr/bin/env python3
"""Render networkd profiles in scratch and prove route selection in a private netns."""
from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent" / "systemd-iface-extra-addr"
PLAY = "systemd-iface-extra-addr.etc.pb"


def run(*args: str, env: dict | None = None) -> str:
    result = subprocess.run(args, cwd=ROOT, env=env, capture_output=True, text=True)
    assert result.returncode == 0, f"{args}:\n{result.stdout}\n{result.stderr}"
    return result.stdout


def render(area: Path, env: dict, inventory: str, options: dict) -> Path:
    payload = area / "payload"
    spec = area / "scenario.json"
    area.mkdir()
    spec.write_text(json.dumps({
        "DIR": str(payload), "ETC": str(payload / "etc"), "BINS_DIR": str(payload / "bin"),
        "PREFIX_DIR": str(area), "SRVS_DIR": str(area / "srv"), "ETCS_DIR": str(area / "etc-opt"),
        "NETWORKD_CONFIG_DIR": str(area / "network"), "NETWORK_FILE": "wired",
        "DHCP_REQUIRED": False, "INSTANCE": "cf-addr-test", "NAME": "static-ip",
        "ansible_python_interpreter": "/usr/bin/python3",
        "BINS_RUN_BYPASS": True, "GLOBAL_BINS_BYPASS": True,
        "SYSTEMD_THUNK_BYPASS": True, "MODULES_BYPASS": True,
        "APT_BYPASS": True, "PKGS_BYPASS": True, "REPO_BYPASS": True, "ARCH_BYPASS": True,
        **options,
    }))
    run("ansible-playbook", "-i", inventory, "-c", "local", PLAY, "-e", f"@{spec}", env=env)
    run("bash", "-n", str(payload / "bin" / "apply.sh"))
    dropin = area / "network" / "wired.network.d" / "static-ip.conf"
    plan = json.loads((payload / "links.json").read_text())
    record = next(link for link in plan["links"] if link["dest"] == str(dropin))
    assert record["strategies"]["default"] == "copy"
    assert not dropin.exists(), "render must not activate networking"
    return payload


def test_apply(area: Path, payload: Path, env: dict) -> None:
    """Exercise migration and no-op against a fake networkd, never the real link."""
    fake_bin = area / "fake-bin"
    fake_bin.mkdir()
    dropin = area / "network" / "wired.network.d" / "static-ip.conf"
    dropin.parent.mkdir(parents=True)
    donor = payload / "etc" / "extra-addr.conf"
    addr = area / "live-address"
    reconfig = area / "reconfigurations"
    env = env | {"PATH": f"{fake_bin}:{env['PATH']}", "TEST_ADDR": str(addr),
                 "TEST_DROPIN": str(dropin), "TEST_DONOR": str(donor), "TEST_RECONFIG": str(reconfig)}
    for target, body in (
        (fake_bin / "ip", 'if [ "$1" = -o ]; then cat "$TEST_ADDR"; fi\n'),
        (fake_bin / "sudo", 'exec "$@"\n'),
        (fake_bin / "networkctl", '''if [ "$1" = reconfigure ]; then
  echo reconfigure >> "$TEST_RECONFIG"
  echo '2: cf-addr-test inet 192.0.2.2/32 scope global noprefixroute cf-addr-test' > "$TEST_ADDR"
fi
'''),
        (payload / "bin" / "links.mjs", 'cp "$TEST_DONOR" "$TEST_DROPIN"\n'),
    ):
        target.write_text("#!/bin/sh\n" + body)
        target.chmod(0o755)
    apply = str(payload / "bin" / "apply.sh")
    dropin.write_text("[Network]\nAddress=192.0.2.2/24\n")
    addr.write_text("2: cf-addr-test inet 192.0.2.2/24 scope global cf-addr-test\n")
    run(apply, env=env)
    assert dropin.read_bytes() == donor.read_bytes()
    assert reconfig.read_text().splitlines() == ["reconfigure"]
    assert "already applied" in run(apply, env=env)
    assert reconfig.read_text().splitlines() == ["reconfigure"]
    # Even if the correct drop-in is already on disk, do not skip repairing
    # stale live state with the same IP but the wrong prefix or flag.
    for live in ("192.0.2.2/24 scope global", "192.0.2.2/32 scope global"):
        addr.write_text(f"2: cf-addr-test inet {live} cf-addr-test\n")
        assert "already applied" not in run(apply, env=env)
    assert reconfig.read_text().splitlines() == ["reconfigure"] * 3


def test_routes() -> None:
    run("unshare", "--user", "--map-root-user", "--net", "sh", "-ec", """
ip link add lan type dummy
ip link set lan up
ip addr add 192.0.2.2/32 dev lan noprefixroute
ip addr add 192.0.2.9/32 dev lan noprefixroute
ip addr add 192.0.2.8/24 dev lan
ip addr add 192.0.2.172/24 metric 1024 dev lan
ip route add default via 192.0.2.1 dev lan proto dhcp src 192.0.2.172 metric 1024
ip -4 route get 192.0.2.7 | grep -w 'src 192.0.2.8'
ip -4 route get 192.0.2.7 from 192.0.2.2 | grep -w 'from 192.0.2.2'
ip -4 route get 198.51.100.1 | grep -w 'src 192.0.2.172'
""")


def main() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    (SCRATCH / "README.md").write_text("# Isolated extra-address playbook and routing tests\n")
    with tempfile.TemporaryDirectory(prefix="render-", dir=SCRATCH) as directory:
        area = Path(directory)
        home = area / "home"
        home.mkdir()
        env = os.environ | {"HOME": str(home), "ANSIBLE_CONFIG": str(ROOT / "ansible.cfg"),
                            "TMPDIR": directory, "ANSIBLE_LOCAL_TEMP": str(area / "ansible-tmp")}
        default = render(area / "node", env, "localhost,", {"NODE_IP_CIDR": "192.0.2.8/24"})
        alias = render(area / "alias", env, "localhost,", {"ADDRESS_CIDR": "192.0.2.2/24", "ADDRESS_ONLY": True})
        assert (default / "etc" / "extra-addr.conf").read_text().splitlines()[1:] == [
            "[Network]", "Address=192.0.2.8/24",
        ]
        assert (alias / "etc" / "extra-addr.conf").read_text().splitlines()[1:] == [
            "[Address]", "Address=192.0.2.2/32", "AddPrefixRoute=no",
        ]
        test_apply(area / "alias", alias, env)
    test_routes()
    print("Address renders, apply migration, and isolated LAN source selection passed")


if __name__ == "__main__":
    main()
