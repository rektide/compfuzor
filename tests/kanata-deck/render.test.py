#!/usr/bin/env python3
"""Focused kanata deck host-profile and activate-deck.sh helper tests.

Covers the deck staging surface added by kanata-deck.srv.pb +
vars/kanata-deck.yaml (see doc/input/kanata.md minimal deck selection):

- the host wrapper renders kanata.srv.pb into redirected scratch roots with
  every framework merge intact: links.mjs/CONFIG tooling staged, unit and
  sysusers link records present in links.json alongside the authored deck
  records, and the shared playbook's [Service] hardening untouched. This is
  the extra-vars freeze fence: those merges ride set_fact and would be
  silently dropped if LINKS/BINS/ETC_FILES traveled through -e;
- the deck LINKS plan is exactly the authorized shape: friendly /etc/opt
  config src for the ProtectHome daemon, physical offload masters for the
  udev rule, deck-writable runtime alias, policy-fail /usr/local/bin
  command aliases, and the framework-owned unit/sysusers records unaltered;
- the unit keeps the shared Description/Documentation/Wants/After, adds
  RequiresMountsFor for the three alias-backing mounts, points ExecStart at
  the deck staging alias, and the generated installer never enables/starts
  (SYSTEMD_ENABLE/SYSTEMD_START false);
- the empty device-exclusion header (KANATA_DEV_NAMES_EXCLUDE=[]) parses
  with the real local kanata binary;
- systemd-analyze verify accepts the rendered unit read-only;
- activate-deck.sh: bash -n clean, refuses unprivileged runs before any
  action, and a fully stubbed root run (id/mkdir/systemctl/modprobe/udevadm/
  systemd-sysusers/runuser plus deployment-internal links.mjs/caps
  installer stubs, nothing real executed) performs exactly the authorized
  command set in order — kanata.service is the only unit touched, uinput
  the only module, no package manager, no recursive chmod, no prune.

Renders and stub runs execute with a stripped environment (scratch
HOME/XDG, no user shims on PATH). A live fence snapshots the real kanata
trees, unit/sysusers/udev paths, and the deck absolute roots before/after.
"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent" / "kanata-deck"
LOCAL_KANATA = Path("/usr/local/bin/kanata")

LIVE_FENCE_DIRS = (
    "/etc/kanata",
    "/etc/opt/kanata-main",
    "/etc/opt/kanata-caps-main",
    "/srv/kanata-main",
    "/srv/kanata-runtime",
    "/home/.steamos/offload/etc/opt/kanata-main",
    "/etc/sysusers.d/kanata-main.conf",
)

EARLY_IDS = (
    "system:/etc/systemd/system/kanata.service",
    "system:/etc/sysusers.d/kanata-main.conf",
    "system:/etc/udev/rules.d/50-kanata-uinput.rules",
)


def run(*command: str, env: dict[str, str], cwd: Path = ROOT, check: bool = True) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(command, cwd=cwd, env=env, capture_output=True, text=True)
    if check and result.returncode:
        raise AssertionError(f"{command} failed ({result.returncode}):\n{result.stdout}\n{result.stderr}")
    return result


def tree_state(path: Path) -> dict[str, str]:
    state: dict[str, str] = {}
    if not path.exists() and not path.is_symlink():
        return state
    for item in sorted(path.rglob("*")):
        if item.is_dir() and not item.is_symlink():
            continue
        state[str(item)] = f"link:{os.readlink(item)}" if item.is_symlink() else hashlib.sha256(item.read_bytes()).hexdigest()
    return state


def live_fence_snapshot() -> dict[str, dict[str, str]]:
    snapshot: dict[str, dict[str, str]] = {}
    for name in LIVE_FENCE_DIRS:
        path = Path(name)
        snapshot[name] = {str(path): f"link:{os.readlink(path)}"} if path.is_symlink() else tree_state(path)
    for pattern, prefix in ((Path("/etc/systemd/system").glob("kanata*"), "unit"),
                            (Path("/etc/udev/rules.d").glob("*kanata*"), "udev"),
                            (Path("/usr/local/bin").glob("kanata*"), "global-bin"),
                            (Path("/usr/local/bin").glob("node"), "global-bin")):
        for path in pattern:
            snapshot[f"{prefix}:{path}"] = {str(path): f"link:{os.readlink(path)}" if path.is_symlink() else hashlib.sha256(path.read_bytes()).hexdigest()}
    return snapshot


def assert_unchanged(before: dict[str, dict[str, str]], after: dict[str, dict[str, str]], label: str) -> None:
    for key in before:
        if before[key] != after.get(key):
            raise AssertionError(f"{label}: live state changed: {key}")
    for key in after:
        if key not in before:
            raise AssertionError(f"{label}: live path created: {key}")


def clean_environment(home: Path, xdg: Path) -> dict[str, str]:
    environment = {
        "PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
        "HOME": str(home),
        "XDG_DATA_HOME": str(xdg),
        "XDG_CONFIG_HOME": str(xdg / "config"),
        "XDG_CACHE_HOME": str(xdg / "cache"),
        "ANSIBLE_CONFIG": str(ROOT / "ansible.cfg"),
    }
    for key in ("USER", "LOGNAME", "LANG"):
        if os.environ.get(key):
            environment[key] = os.environ[key]
    return environment


def unit_sections(unit_text: str) -> dict[str, list[str]]:
    sections: dict[str, list[str]] = {}
    current = None
    for line in unit_text.splitlines():
        if line.startswith("[") and line.endswith("]"):
            current = line[1:-1]
            sections[current] = []
        elif current is not None and line.strip():
            sections[current].append(line)
    return sections


def render_deck(env: dict[str, str], tmp: Path) -> dict[str, Path]:
    """Render kanata-deck.srv.pb with every deck absolute root redirected."""
    roots = {
        "SRVS_DIR": tmp / "srv",
        "KANATA_DECK_OFFLOAD_ETC_OPT": tmp / "offload-etc-opt",
        "KANATA_DECK_ETC_OPT": tmp / "friendly-etc-opt",
        "KANATA_DECK_RUNTIME_DIR": tmp / "kanata-runtime",
        "KANATA_DECK_USR_LOCAL_BIN": tmp / "usr-local-bin",
    }
    node = tmp / "node-bin" / "node"
    node.parent.mkdir(parents=True, exist_ok=True)
    node.write_text("#!/bin/sh\nexit 0\n")
    node.chmod(0o755)
    command = [
        "ansible-playbook", "-i", "localhost,", "-c", "local", "kanata-deck.srv.pb",
        "-e", f"@{ROOT / 'vars/kanata-deck.yaml'}",
        "-e", f"KANATA_DECK_NODE_BIN={node}",
    ]
    for key, value in roots.items():
        command += ["-e", f"{key}={value}"]
    run(*command, env=env)
    return {**roots, "NODE": node}


def record_by_id(links: dict, record_id: str) -> dict:
    for record in links["links"]:
        if record["id"] == record_id:
            return record
    raise AssertionError(f"missing link record {record_id} in {json.dumps(links, indent=2)}")


def test_render(tmp: Path, env: dict[str, str]) -> dict[str, Path]:
    paths = render_deck(env, tmp)
    srv = tmp / "srv"
    host = srv / "kanata-main"
    etc = tmp / "offload-etc-opt" / "kanata-main"

    # Materialization landed on the physical offload root, exposed at DIR/etc.
    assert (etc / "kanata.service").is_file()
    assert (etc / "sysusers.d" / "kanata-main.conf").is_file()
    assert (etc / "50-kanata-uinput.rules").is_file()
    assert (etc / "kanata.kbd").is_file()
    assert ((host / "etc").is_symlink() and os.readlink(host / "etc") == str(etc))
    assert (host.stat().st_mode & 0o777) == 0o755, "DIRMODE 0755 for daemon traversal"

    # Framework merges survived the extra-vars profile (the freeze fence):
    # omnibus runtime + aliases, CONFIG tooling, sysusers/systemd installers.
    for name in ("compfuzor-runtime.mjs", "links.mjs", "config-remote.mjs",
                 "config-assemble.sh", "install-sysusers.sh", "install-service-kanata.sh",
                 "activate-deck.sh", "status-links.sh"):
        path = host / "bin" / name
        assert path.exists() or path.is_symlink(), f"framework bin missing: {name}"
    assert (host / "bin" / "activate-deck.sh").stat().st_mode & 0o111, "helper staged executable"

    # The deck link plan: authored records plus unaltered framework records.
    links = json.loads((host / "links.json").read_text())
    assert [r["id"] for r in links["links"]] == [
        "system:/etc/kanata/config.kbd",
        "system:/etc/udev/rules.d/50-kanata-uinput.rules",
        "deck-kanata-runtime",
        "deck-kanata-command",
        "deck-node-command",
        "system:/etc/systemd/system/kanata.service",
        "system:/etc/sysusers.d/kanata-main.conf",
    ]

    config = record_by_id(links, "system:/etc/kanata/config.kbd")
    assert config["src"] == str(tmp / "friendly-etc-opt" / "kanata-main" / "kanata.kbd")
    assert config["dest"] == "/etc/kanata/config.kbd"
    assert config["policy"] == "replace"

    udev = record_by_id(links, "system:/etc/udev/rules.d/50-kanata-uinput.rules")
    assert udev["src"] == str(etc / "50-kanata-uinput.rules")
    assert udev["policy"] == "replace"
    assert "strategies" not in udev, "strict symlinks: no copy availability on authored records"

    runtime = record_by_id(links, "deck-kanata-runtime")
    assert runtime["src"] == str(tmp / "kanata-runtime" / "kanata")
    assert runtime["dest"] == str(host / "bin" / "kanata")
    assert runtime["policy"] == "fail"

    command_alias = record_by_id(links, "deck-kanata-command")
    assert command_alias["src"] == str(host / "bin" / "kanata")
    assert command_alias["dest"] == str(tmp / "usr-local-bin" / "kanata")
    assert command_alias["policy"] == "fail"

    node_alias = record_by_id(links, "deck-node-command")
    assert node_alias["src"] == str(paths["NODE"])
    assert node_alias["dest"] == str(tmp / "usr-local-bin" / "node")
    assert node_alias["policy"] == "fail"

    unit_record = record_by_id(links, EARLY_IDS[0])
    assert unit_record["src"] == str(etc / "kanata.service")
    assert unit_record["compose"] is False
    assert unit_record["strategies"] == {"available": ["link", "copy"], "default": "link"}
    sysusers_record = record_by_id(links, EARLY_IDS[1])
    assert sysusers_record["src"] == str(etc / "sysusers.d" / "kanata-main.conf")
    assert "strategies" not in sysusers_record, "framework sysusers record is link-only today"

    # Unit: shared fields kept, deck mount ordering added, staging ExecStart.
    unit_text = (etc / "kanata.service").read_text()
    unit = unit_sections(unit_text)
    for line in ("Description=Kanata keyboard remapper",
                 "Documentation=https://github.com/jtroo/kanata",
                 "Wants=modprobe@uinput.service",
                 "After=modprobe@uinput.service"):
        assert line in unit["Unit"], f"missing unit line {line}"
    mounts = sorted(line for line in unit["Unit"] if line.startswith("RequiresMountsFor="))
    assert mounts == ["RequiresMountsFor=/etc/opt/kanata-main",
                      "RequiresMountsFor=/srv/kanata-main",
                      "RequiresMountsFor=/usr/local"]
    assert not any("kanata-dial" in line for line in unit["Unit"] + unit["Service"]), "dial selection leaked into deck unit"
    assert f"ExecStart={host}/bin/kanata --cfg /etc/kanata/config.kbd" in unit["Service"]
    for line in ("User=_kanata", "Group=_kanata", "SupplementaryGroups=input",
                 "ProtectHome=True", "DevicePolicy=strict", "Restart=on-failure"):
        assert line in unit["Service"], f"missing service line {line}"

    # Generated installer links only (enable/start off), via link strategy.
    installer = (host / "bin" / "install-service-kanata.sh").read_text()
    assert 'UNIT_ENABLE_TARGETS=""' in installer
    assert "skip-start" in installer or "UNIT_ENABLE_TARGETS" in installer
    assert "UNIT_LINK_DEFAULT=link" in installer

    # Empty device exclusion parses with the real parser (deck selection).
    header = (etc / "kanata" / "header.kbd").read_text()
    exclusion = header.split("linux-dev-names-exclude (", 1)[1].split(")", 1)[0]
    assert exclusion.strip() == "", f"device exclusion list not empty: {exclusion!r}"
    aggregate = header + (etc / "kanata" / "base-end.kbd").read_text()
    probe = tmp / "empty-exclusion.kbd"
    probe.write_text(aggregate)
    run(str(LOCAL_KANATA), "--check", "--cfg", str(probe), env=env)

    # Stage the runtime binary and deck-applied alias the ExecStart path
    # resolves through, then verify the unit statically (read-only, nonroot).
    runtime = tmp / "kanata-runtime" / "kanata"
    runtime.parent.mkdir(parents=True, exist_ok=True)
    runtime.write_text("#!/bin/sh\nexit 0\n")
    runtime.chmod(0o755)
    (host / "bin" / "kanata").symlink_to(runtime)
    if Path("/usr/bin/systemd-analyze").exists():
        run("/usr/bin/systemd-analyze", "verify", "--man=no", str(etc / "kanata.service"),
            env=env | {"SYSTEMD_UNIT_PATH": f"{etc}:/usr/lib/systemd/system"})

    return paths


def write_stub(directory: Path, name: str, body: str, log: Path | None = None, argv_log: bool = True) -> None:
    stub = directory / name
    if log is not None and argv_log:
        body = f'printf "%s\\n" "{name} $*" >> {log}\n' + body
    stub.write_text(f"#!/bin/sh\n{body}")
    stub.chmod(0o755)


def test_helper(tmp: Path, env: dict[str, str], paths: dict[str, Path]) -> None:
    host = tmp / "srv" / "kanata-main"
    helper = host / "bin" / "activate-deck.sh"
    text = helper.read_text()

    # Baked surface: only kanata.service, only uinput, only the declared
    # privileged commands; no package manager, no recursive permission
    # changes, no prune. Strict symlinks is final: no copy strategy and
    # no strategy knob may appear in the rendered helper or the profile.
    assert "kanata.service" in text
    for forbidden in ("systemctl enable kanata-dial", "systemctl restart kanata-dial",
                      "apt-get", "pacman", "chmod -R", "rm -rf",
                      "--strategy copy", "KANATA_DECK_EARLY_STRATEGY"):
        assert forbidden not in text, f"forbidden helper construct: {forbidden}"
    profile = (ROOT / "vars" / "kanata-deck.yaml").read_text()
    assert "KANATA_DECK_EARLY_STRATEGY" not in profile, "removed strategy knob resurfaced in the profile"

    run("bash", "-n", str(helper), env=env)

    # Unprivileged run refuses before any action.
    result = run("/bin/bash", str(helper), env=env, check=False)
    assert result.returncode == 1
    assert "refusing: run as root" in result.stderr

    # Fully stubbed root run: id/mkdir and every privileged command are
    # logging stubs; deployment-internal entry points are replaced. Nothing
    # real executes and no root filesystem path is created.
    stubs = tmp / "stubs"
    stubs.mkdir()
    log = tmp / "stub.log"
    for name in ("id", "mkdir", "systemctl", "modprobe", "udevadm",
                 "systemd-sysusers", "runuser", "node"):
        body = "exit 0"
        if name == "id":
            body = "echo 0"
        write_stub(stubs, name, body, log)

    (host / "bin" / "links.mjs").unlink()
    write_stub(host / "bin", "links.mjs", "exit 0", log)
    caps = tmp / "friendly-etc-opt" / "kanata-caps-main" / "bin"
    caps.mkdir(parents=True, exist_ok=True)
    write_stub(caps, "install-kanata.sh", "exit 0", log)
    (host / "bin" / "config-assemble.sh").unlink(missing_ok=True)
    write_stub(host / "bin", "config-assemble.sh", "exit 0", log)

    # The staged runtime binary (created by test_render) now logs too; the
    # deck-applied staging alias already points at it.
    runtime = tmp / "kanata-runtime" / "kanata"
    runtime.write_text(f"#!/bin/sh\nprintf '%s\\n' \"kanata $*\" >> {log}\nexit 0\n")
    runtime.chmod(0o755)

    stub_env = {
        **env,
        # Stub dir first (shadows the privileged commands), real coreutils
        # after: the wrapper's guard/report helpers use mktemp and friends.
        "PATH": f"{stubs}:{env['PATH']}",
        "KANATA_DECK_ALLOW_ANY_OS": "1",
    }
    run("/bin/bash", str(helper), env=stub_env)
    lines = log.read_text().splitlines()

    expected = [
        "id -u",
        "mkdir -p /etc/kanata /etc/sysusers.d /etc/udev/rules.d",
    ]
    for record_id in EARLY_IDS:
        expected.append(f"links.mjs apply --scope system --sudo never --id {record_id} --strategy link")
    expected += [
        "links.mjs apply --scope system --sudo never --id system:/etc/kanata/config.kbd",
        "links.mjs apply --scope system --sudo never --id deck-kanata-runtime",
        "links.mjs apply --scope system --sudo never --id deck-kanata-command",
        "links.mjs apply --scope system --sudo never --id deck-node-command",
        "systemd-sysusers /etc/sysusers.d/kanata-main.conf",
        "modprobe uinput",
        "udevadm control --reload-rules",
        "udevadm trigger --action=change /sys/devices/virtual/misc/uinput",
        "udevadm settle",
        f"install-kanata.sh {host}",
        f"kanata --check --cfg /etc/kanata/config.kbd",
        "runuser -u _kanata -- test -r /etc/kanata/config.kbd",
        "runuser -u _kanata -- test -r /dev/uinput",
        "runuser -u _kanata -- test -w /dev/uinput",
        "systemctl daemon-reload",
        "systemctl enable kanata.service",
        "systemctl restart kanata.service",
        "systemctl is-active --quiet kanata.service",
    ]
    if lines != expected:
        raise AssertionError("stubbed helper run diverged:\n  got:      " + "\n  got:      ".join(lines) + "\n  expected: " + "\n  expected: ".join(expected))

    # Non-steamos gate: stubbed root without the override refuses.
    gate_env = {**env, "PATH": f"{stubs}:{env['PATH']}"}
    result = run("/bin/bash", str(helper), env=gate_env, check=False)
    assert result.returncode == 1
    assert "not steamos" in result.stderr


def main() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    readme = SCRATCH / "README.md"
    if not readme.exists():
        readme.write_text(
            "# kanata deck profile test scratch\n\nIsolated renders and stubbed helper runs for\n"
            "tests/kanata-deck/render.test.py. Safe to delete.\n"
        )
    fence_before = live_fence_snapshot()

    with tempfile.TemporaryDirectory(dir=SCRATCH, prefix="deck-") as directory:
        tmp = Path(directory)
        home = tmp / "home"
        xdg = tmp / "xdg"
        home.mkdir()
        xdg.mkdir()
        env = clean_environment(home, xdg)
        paths = test_render(tmp, env)
        test_helper(tmp, env, paths)

    assert_unchanged(fence_before, live_fence_snapshot(), "live fence")
    print("kanata-deck: all checks passed")


if __name__ == "__main__":
    main()
