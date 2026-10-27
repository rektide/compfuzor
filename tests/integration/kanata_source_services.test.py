#!/usr/bin/env python3
"""Source-lane service prep: canonical unit, owned identity, no Debian dependency.

Regression fence for the kanata source migration (design/kanata-source/):
kanata.srv.pb / kanata-blueturn.srv.pb / kinata.srv.pb must render their
units, configs, and sysusers fragments into scratch domain roots -- never
the live deployment -- declare the shared _kanata identity exactly once
(kanata.srv.pb), carry no Debian kanata package dependency (the CONFIG
receiver contributes its own runtime dependency jq instead), run the source
binary at /usr/local/bin/kanata under the unchanged hardening schema, and
keep the authored config bodies byte-for-byte.

Every render redirects SRVS_DIR + ETCS_DIR into a temporary scratch root
and bypasses every side-effecting phase (packages, bin execution, global
links, systemd thunk). A live fence snapshots the deployed kanata
artifacts and the _kanata account before/after and fails on any drift --
the render must not even regenerate the live config, because /etc/kanata/
config.kbd symlinks at the ETC_FILES target and a live render would
overwrite it.

The uinput udev rule is kanata-owned: a byte-exact copy of the vendor
/usr/lib/udev/rules.d/50-kanata-uinput.rules, staged in ETC and linked
to the same basename in /etc/udev/rules.d (masking the vendor file while
the package is installed, surviving its removal). No udev reload happens
here -- that is cutover territory.

The sysusers declaration is deliberately id-less: systemd-sysusers
leaves the existing _kanata account untouched (ids survive the package
without pinning), and fresh machines allocate normal system ids. All
units keep the packaged unit's empty CapabilityBoundingSet= line. Main
alone restarts on failure (Restart=on-failure, RestartSec=5, adopted
2026-10-13 after a real typing-burst panic left caps remapping dead for
two days under the packaged Restart=no); the helpers keep the packaged
no-op. Canonical CONFIG assembly behavior (recipe apply/preserve, remote
registration) is owned by tests/integration/kanata_config.test.py; this
file fences the service-level pieces: main's kanata.kbd is a write-once
0644 bootstrap and, under these renders (bin execution bypassed, so the
automatic CONFIG build never runs), no render rewrites an existing
keymap -- in a full render the default automatic assembly owns aggregate
replacement (apply:true), with KANATA_CONFIG_PRESERVE fencing it to
apply:false. The helpers keep their authored bodies authoritative on
default renders (write-once only under KANATA_CONFIG_PRESERVE).
"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile

import yaml


ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent" / "kanata-source"

MAIN = "kanata.srv.pb"
HELPERS = ("kanata-blueturn.srv.pb", "kinata.srv.pb")
OWNED = (MAIN, *HELPERS)

UDEV_RULE = "KERNEL==\"uinput\", MODE=\"0660\", GROUP=\"input\", OPTIONS+=\"static_node=uinput\"\n"
UDEV_RULE_NAME = "50-kanata-uinput.rules"
VENDOR_RULE = Path("/usr/lib/udev/rules.d") / UDEV_RULE_NAME
UDEV_DEST = f"/etc/udev/rules.d/{UDEV_RULE_NAME}"

# The retired /usr/lib/systemd/system/kanata.service schema (the helpers
# already carried it; main adopts it verbatim modulo identity + ExecStart).
# Restart is deliberately excluded: main restarts on-failure (see below),
# the helpers keep the packaged no-op.
HARDENING_LINES = (
    "DeviceAllow=/dev/uinput rw",
    "DeviceAllow=char-input",
    "DeviceAllow=/dev/stdin",
    "DevicePolicy=strict",
    "PrivateDevices=True",
    "BindPaths=/dev/uinput",
    "BindReadOnlyPaths=/dev/stdin",
    "BindReadOnlyPaths=/dev/input/",
    "BindReadOnlyPaths=/etc/kanata/",
    "InaccessiblePaths=/dev/shm",
    "LockPersonality=True",
    "NoNewPrivileges=True",
    "PrivateTmp=True",
    "PrivateNetwork=True",
    "PrivateUsers=True",
    "ProtectHome=True",
    "ProtectHostname=True",
    "ProtectKernelTunables=True",
    "ProtectKernelModules=True",
    "ProtectKernelLogs=True",
    "ProtectSystem=strict",
    "ProtectControlGroups=True",
    "RestrictAddressFamilies=AF_AX25",
    "RestrictAddressFamilies=~AF_AX25",
    "RestrictNamespaces=True",
    "SystemCallArchitectures=native",
    "SystemCallErrorNumber=EPERM",
    "SystemCallFilter=@system-service",
    "SystemCallFilter=~@privileged",
    "SystemCallFilter=~@resources",
    "RemoveIPC=True",
    "IPAddressDeny=any",
    "RestrictSUIDSGID=True",
    "RestrictRealtime=True",
    "MemoryDenyWriteExecute=True",
    "UMask=0077",
    "CapabilityBoundingSet=",
)
HELPER_RESTART = ("Restart=no", "RestartSec=5")
MAIN_RESTART = ("Restart=on-failure", "RestartSec=5")

# main's write-once bootstrap: only a missing file gets these bytes; every
# later write belongs to explicit canonical CONFIG assembly (mode stays 0644).
# The manifest receiver's frame is a static constant owning the sole defcfg
# (with its own device-policy insertion sentinel), the empty defsrc, and the
# base deflayermap ending in the block-in-file insertion sentinel.
MAIN_BOOTSTRAP = (
    "(defcfg\n"
    "  process-unmapped-keys yes\n"
    ";; compfuzor kanata defcfg-end\n"
    ")\n"
    "\n"
    "(defsrc)\n"
    "\n"
    "(deflayermap (base)\n"
    ";; compfuzor kanata base-end\n"
    ")\n"
)

LIVE_FENCE_DIRS = (
    "/etc/opt/kanata-main",
    "/etc/opt/kanata-blueturn",
    "/etc/opt/kanata-kinata",
    "/srv/kanata-main",
    "/srv/kanata-blueturn",
    "/srv/kanata-kinata",
    "/etc/kanata",
)


def run(*command: str, cwd: Path = ROOT, env: dict[str, str] | None = None, check: bool = True) -> str:
    result = subprocess.run(command, cwd=cwd, env=env, capture_output=True, text=True, check=False)
    if check and result.returncode:
        raise AssertionError(f"{command} failed ({result.returncode}):\n{result.stdout}\n{result.stderr}")
    return result.stdout.strip()


def playbook_vars(playbook: Path) -> dict:
    plays = yaml.safe_load(playbook.read_text())
    return plays[0].get("vars", {})


def render(playbook: str, tmp: Path, extra: tuple[str, ...] = ()) -> tuple[Path, Path]:
    """Render one owned playbook into isolated scratch roots, all
    side-effecting phases bypassed. Bin execution is bypassed too, so the
    automatic CONFIG build never runs: these renders exercise materialization
    alone. Returns (srv_root, etc_root)."""
    srv, etc = tmp / "srv", tmp / "etc_opt"
    env = os.environ | {"ANSIBLE_CONFIG": str(ROOT / "ansible.cfg")}
    run(
        "ansible-playbook", "-i", "localhost,", "-c", "local", playbook,
        f"-e SRVS_DIR={srv}", f"-e ETCS_DIR={etc}",
        "-e PKGS_BYPASS=True", "-e APT_BYPASS=True",
        "-e SYSTEMD_THUNK_BYPASS=True", "-e BINS_RUN_BYPASS=True",
        "-e GLOBAL_BINS_BYPASS=True", *extra,
        env=env,
    )
    return srv, etc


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


def service_keys(unit_text: str) -> set[str]:
    return {line.split("=", 1)[0] for line in unit_sections(unit_text)["Service"]}


def default_unit_with_namespace(unit: Path) -> str:
    """BlueTurn's default namespace is a separately installable drop-in."""
    text = unit.read_text()
    if unit.name != "kanata-blueturn.service":
        return text
    namespace = unit.parent / (unit.name + ".d") / "10-private-network.conf"
    if "PrivateNetwork=" in text:
        raise AssertionError("BlueTurn namespace must remain independently removable")
    service = unit_sections(namespace.read_text())["Service"]
    if service != ["PrivateNetwork=True"]:
        raise AssertionError(f"unexpected namespace drop-in: {namespace.read_text()}")
    return text.replace("[Service]\n", "[Service]\nPrivateNetwork=True\n", 1)


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def stat_mode(path: Path) -> int:
    return path.stat().st_mode & 0o777


def tree_state(path: Path) -> dict[str, str]:
    """path -> sha256 (files) or 'link:target' (symlinks) for a fence snapshot."""
    state: dict[str, str] = {}
    if not path.exists() and not path.is_symlink():
        return state
    if path.is_symlink():
        return {str(path): f"link:{os.readlink(path)}"}
    for item in sorted(path.rglob("*")):
        if item.is_dir() and not item.is_symlink():
            continue
        key = str(item)
        state[key] = f"link:{os.readlink(item)}" if item.is_symlink() else sha(item)
    return state


def fence_entry(path: Path) -> str:
    """Glob fence value: hash readable regular files, resolve symlinks, and
    record (not descend into) other entries. The root-only 0700 drop-in dir
    /etc/systemd/system/kanata-blueturn.service.d (created by the 2026-10-22
    private-status activation) matches the kanata* glob and must not crash
    the fence; its appearance/disappearance still changes the snapshot."""
    try:
        if path.is_symlink():
            return f"link:{os.readlink(path)}"
        if not path.is_file():
            return "non-file"
        return sha(path)
    except PermissionError:
        return "unreadable"


def live_fence_snapshot() -> dict:
    dirs = {name: tree_state(Path(name)) for name in LIVE_FENCE_DIRS}
    unit_glob = {str(p): fence_entry(p)
                 for p in Path("/etc/systemd/system").glob("kanata*")}
    unit_glob |= {str(p): fence_entry(p)
                  for p in Path("/etc/systemd/system").glob("kinata*")}
    sysusers = {str(p): fence_entry(p)
                for p in Path("/etc/sysusers.d").glob("kanata*")}
    udev = {str(p): fence_entry(p)
            for p in Path("/etc/udev/rules.d").glob("*kanata*")}
    passwd = run("getent", "passwd", "_kanata", check=False)
    group = run("getent", "group", "_kanata", check=False)
    return {"dirs": dirs, "units": unit_glob, "sysusers": sysusers, "udev": udev,
            "passwd": passwd, "group": group}


def assert_unchanged(before: dict, after: dict, label: str) -> None:
    for key in before:
        if before[key] != after.get(key):
            raise AssertionError(
                f"{label}: live state changed during scratch render: {key}\n"
                f"  before: {before[key]!r}\n  after:  {after.get(key)!r}"
            )
    for key in after:
        if key not in before:
            raise AssertionError(f"{label}: live path created during scratch render: {key}")


def assert_identity_consumer(unit_text: str, config: str, restart: tuple[str, ...]) -> None:
    """Shared shape for all three units: static identity, input access,
    source binary, package hardening, no alias, declared restart policy,
    no loosened network sandbox."""
    service = unit_sections(unit_text)["Service"]
    for line in ("User=_kanata", "Group=_kanata", "SupplementaryGroups=input",
                 f"ExecStart=/usr/local/bin/kanata --cfg {config}"):
        if line not in service:
            raise AssertionError(f"missing unit line: {line}\n{unit_text}")
    for line in HARDENING_LINES:
        if line not in service:
            raise AssertionError(f"missing hardening line: {line}\n{unit_text}")
    restarts = [line for line in service if line.startswith("Restart=")]
    if tuple(restarts) != (restart[0],):
        raise AssertionError(f"restart policy drifted: expected {restart[0]}, got {restarts}\n{unit_text}")
    if restart[1] not in service:
        raise AssertionError(f"missing restart delay line: {restart[1]}\n{unit_text}")
    if any(line.startswith("Alias=") for line in unit_sections(unit_text).get("Install", [])):
        raise AssertionError(f"alias on a non-canonical unit would fight kanata.service:\n{unit_text}")
    for loosened in ("AF_INET", "AF_UNIX", "ListenStream", "IPAddressAllow"):
        if loosened in unit_text:
            raise AssertionError(f"network sandbox loosened ({loosened}); TCP capability != listener:\n{unit_text}")


def test_no_debian_package_dependency() -> None:
    for name in OWNED:
        variables = playbook_vars(ROOT / name)
        for key in ("PKGS", "PKGSET", "PKGSETS"):
            packages = variables.get(key) or []
            if "kanata" in packages:
                raise AssertionError(f"{name}: {key} still installs the Debian kanata package")
        for key in ("SYSUSERS", "SYSTEMD_SYSUSER"):
            if name != MAIN and key in variables:
                raise AssertionError(f"{name}: helper must consume, not declare, _kanata ({key})")
    # main's package story: no kanata package anywhere; the canonical CONFIG
    # receiver contributes its own runtime dependency (jq) at compile time.
    receiver = playbook_vars(ROOT / MAIN).get("CONFIG_DEFINITIONS") or {}
    if "kanata" not in receiver:
        raise AssertionError(f"{MAIN}: canonical CONFIG receiver 'kanata' is missing")
    recipe = receiver["kanata"]["configs"]["kanata.kbd"]
    if recipe["processor"] != "block-in-file" or recipe["name"] != "main":
        raise AssertionError(f"{MAIN}: receiver recipe drift: {recipe}")


def test_identity_declared_exactly_once() -> None:
    declarers = []
    for playbook in sorted(ROOT.rglob("*.pb")):
        text = playbook.read_text()
        if "_kanata" not in text:
            continue
        try:
            variables = playbook_vars(playbook)
        except yaml.YAMLError as error:
            raise AssertionError(f"{playbook} references _kanata but will not parse: {error}") from error
        specs = variables.get("SYSUSERS") or []
        if not isinstance(specs, list):
            specs = [specs]
        for spec in specs:
            entry = {"name": spec} if isinstance(spec, str) else spec or {}
            if entry.get("name") == "_kanata" and not entry.get("member"):
                declarers.append(str(playbook))
                break
        else:
            services = variables.get("SYSTEMD_SERVICES") or {}
            if variables.get("SYSTEMD_SYSUSER") and services.get("User") == "_kanata":
                declarers.append(str(playbook))
    if declarers != [str(ROOT / MAIN)]:
        raise AssertionError(f"_kanata identity must be declared by {MAIN} alone, got: {declarers}")


def assert_no_apt_leaves(bin_dir: Path) -> None:
    for stale in ("install-apt.sh", "status-apt.sh"):
        if (bin_dir / stale).exists():
            raise AssertionError(f"apt lane leaf present without PKGS: {bin_dir / stale}")
    for script in sorted(bin_dir.iterdir()):
        if script.is_file() and "install-apt" in script.read_text(errors="replace"):
            raise AssertionError(f"installer composite still references the apt lane: {script}")


def test_config_preserve_rerender(tmp: Path, srv: Path, etc: Path) -> None:
    """KANATA_CONFIG_PRESERVE across the three playbooks.

    Helpers keep the authored-body semantics: default renders stay
    authoritative over the config, preserve renders retain existing bytes
    while refreshing declared state (unit, sysusers fragment, udev rule,
    install composites, link catalog). Main's bootstrap materialization is
    write-once unconditionally; because these renders bypass bin execution,
    neither the bootstrap nor the automatic CONFIG build ever rewrites
    existing keymap bytes here. In a full render the default automatic
    assembly (apply:true) owns aggregate replacement; preserve only flips
    the compiled recipe's apply flag, fencing the canonical runtime's
    automatic no-selection build (kanata_config.test.py proves both
    auto-build semantics against the real generated wrapper).
    """
    # current live topology shape: no Kinesis exclusion, keymap intact
    sentinel = (
        "(defcfg\n"
        "  process-unmapped-keys yes\n"
        ")\n"
        "\n"
        "(defsrc\n"
        "  caps\n"
        ")\n"
        "\n"
        "(deflayer base\n"
        "  (tap-hold 100 100 esc lctl)\n"
        ")\n"
    )
    # helpers first: authored bodies stay authoritative on default renders
    for playbook, name, unit_file, cfg_arg in (
        ("kanata-blueturn.srv.pb", "kanata-blueturn", "kanata-blueturn.service", "/etc/kanata/blueturn.kbd"),
        ("kinata.srv.pb", "kanata-kinata", "kanata-kinata.service", "/etc/kanata/kinata.kbd"),
    ):
        config = etc / name / "kanata.kbd"
        unit = etc / name / unit_file
        authored = config.read_text()

        config.write_text(sentinel)
        render(playbook, tmp)
        if config.read_text() != authored:
            raise AssertionError(f"{playbook}: default render must stay authoritative over the config")

        config.write_text(sentinel)
        unit.write_text("# corrupted mid-cutover\n")
        (srv / name / "bin" / "install-service.sh").unlink()
        render(playbook, tmp, extra=("-e", "KANATA_CONFIG_PRESERVE=True"))
        if config.read_text() != sentinel:
            raise AssertionError(f"{playbook}: KANATA_CONFIG_PRESERVE must retain existing config bytes verbatim")
        assert_identity_consumer(default_unit_with_namespace(unit), cfg_arg, HELPER_RESTART)
        assert_no_apt_leaves(srv / name / "bin")
        if not (srv / name / "bin" / "install-service.sh").is_file():
            raise AssertionError("preserve rerender did not refresh the install composites")

    # main: bootstrap is once-true regardless of preserve; renders never
    # rewrite existing bytes; preserve flips the recipe's compiled apply flag
    main_name = "kanata-main"
    config = etc / main_name / "kanata.kbd"
    unit = etc / main_name / "kanata.service"

    config.write_text(sentinel)
    render(MAIN, tmp)
    if config.read_text() != sentinel:
        raise AssertionError("bypassed-materialization main renders must never rewrite an existing keymap (bootstrap is write-once; a full render's automatic assembly owns replacement)")

    render(MAIN, tmp, extra=("-e", "KANATA_CONFIG_PRESERVE=True"))
    if config.read_text() != sentinel:
        raise AssertionError("main preserve render must retain existing config bytes verbatim")
    assert_identity_consumer(unit.read_text(), "/etc/kanata/config.kbd", MAIN_RESTART)
    assert_no_apt_leaves(srv / main_name / "bin")
    spec = json.loads((etc / main_name / "config/kanata/spec.json").read_text())
    if spec["configs"]["main"]["apply"] is not False:
        raise AssertionError("KANATA_CONFIG_PRESERVE must fence the recipe's automatic assembly (apply=false)")

    render(MAIN, tmp)
    spec = json.loads((etc / main_name / "config/kanata/spec.json").read_text())
    if spec["configs"]["main"]["apply"] is not True:
        raise AssertionError("default main render must re-arm automatic assembly (apply=true)")
    if config.read_text() != sentinel:
        raise AssertionError("re-armed bypassed render still must not write the keymap; only the automatic build writes, and it never runs under bypass")


def main() -> None:
    test_no_debian_package_dependency()
    test_identity_declared_exactly_once()

    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=SCRATCH, prefix="services-") as directory:
        tmp = Path(directory)
        fence_before = live_fence_snapshot()

        srv, etc = render(MAIN, tmp)
        main_etc = etc / "kanata-main"
        main_bin = srv / "kanata-main" / "bin"

        # canonical unit identity: kanata.service, never a competing name
        unit = main_etc / "kanata.service"
        if not unit.is_file():
            raise AssertionError(f"main must render the canonical unit, missing: {unit}")
        stale = main_etc / "kanata-main.service"
        if stale.exists():
            raise AssertionError(f"rendered a differently named unit competing with kanata.service: {stale}")
        unit_text = unit.read_text()
        assert_identity_consumer(unit_text, "/etc/kanata/config.kbd", MAIN_RESTART)
        unit_section = unit_sections(unit_text)
        if "Description=Kanata keyboard remapper" not in unit_section["Unit"]:
            raise AssertionError(f"packaged Description not mirrored:\n{unit_text}")
        if "WantedBy=default.target" not in unit_section["Install"]:
            raise AssertionError(f"packaged [Install] target not retained:\n{unit_text}")

        # static account: sysusers fragment declares _kanata id-less --
        # existing account/ids survive untouched, fresh hosts allocate
        fragment = main_etc / "sysusers.d" / "kanata-main.conf"
        expected = (
            'u _kanata - "Kanata daemon" /nonexistent /usr/sbin/nologin\n'
            "m _kanata input\n"
        )
        if not fragment.is_file() or fragment.read_text() != expected:
            raise AssertionError(
                f"sysusers fragment must declare _kanata id-less with input membership:\n{fragment}\n"
                f"expected:\n{expected}\ngot:\n{fragment.read_text() if fragment.exists() else '<missing>'}"
            )

        # install surface: canonical unit script + identity lane, no apt lane
        for script in ("install-service-kanata.sh", "install-sysusers.sh", "install-unit.sh"):
            if not (main_bin / script).is_file():
                raise AssertionError(f"missing main install script: {main_bin / script}")
        for script in ("install-apt.sh", "status-apt.sh"):
            if (main_bin / script).exists():
                raise AssertionError(f"apt lane generated without PKGS: {main_bin / script}")

        # link plan: unit + fragment + config + udev rule records present
        # for the future handoff; nothing here applies them
        plan = json.loads((srv / "kanata-main" / "links.json").read_text())
        dests = {link["dest"] for link in plan["links"]}
        for dest in ("/etc/systemd/system/kanata.service",
                     "/etc/sysusers.d/kanata-main.conf",
                     "/etc/kanata/config.kbd",
                     UDEV_DEST):
            if dest not in dests:
                raise AssertionError(f"link record for {dest} missing from plan: {dests}")

        # kanata-owned uinput udev rule: byte-exact vendor copy, 0644,
        # same-basename /etc link (masks the vendor file until removal)
        rule = main_etc / UDEV_RULE_NAME
        if not rule.is_file() or rule.read_text() != UDEV_RULE:
            raise AssertionError(
                f"udev rule must be the byte-exact vendor copy:\n{rule}\n"
                f"expected: {UDEV_RULE!r}\ngot: {rule.read_text() if rule.exists() else '<missing>'}"
            )
        if VENDOR_RULE.is_file() and VENDOR_RULE.read_text() != UDEV_RULE:
            raise AssertionError("vendor rule changed upstream; re-copy the exact content")
        if stat_mode(rule) != 0o644:
            raise AssertionError(f"udev rule mode must be 0644, got {oct(stat_mode(rule))}")

        # authored key surface: main is the canonical receiver. Its own
        # keymap is a write-once 0644 pass-through frame (no Caps/dial
        # behavior); key behavior arrives only through explicitly registered
        # remote stanzas (see kanata_config.test.py). The frame is a static
        # constant ending in the block-in-file sentinel; the concat-era
        # header/base-end fragments are retired.
        config_path = main_etc / "kanata.kbd"
        if config_path.read_text() != MAIN_BOOTSTRAP:
            raise AssertionError(
                "main bootstrap must be the pass-through frame, byte-exact:\n"
                f"expected: {MAIN_BOOTSTRAP!r}\ngot: {config_path.read_text()!r}"
            )
        if stat_mode(config_path) != 0o644:
            raise AssertionError(f"bootstrap mode must be 0644, got {oct(stat_mode(config_path))}")
        for needle in ("caps", "tap-hold", "dial-precision", "lsft"):
            if needle in config_path.read_text():
                raise AssertionError(f"main must not carry key behavior by itself (found {needle!r})")
        for needle in ("(defcfg",
                       "(defsrc)",
                       "(deflayermap (base)",
                       ";; compfuzor kanata defcfg-end",
                       ";; compfuzor kanata base-end"):
            if needle not in config_path.read_text():
                raise AssertionError(f"authored main frame changed (missing {needle!r})")
        for retired in ("kanata/header.kbd", "kanata/base-end.kbd"):
            if (main_etc / retired).exists():
                raise AssertionError(f"concat-era receiver artifact survived: {main_etc / retired}")
        for fragment_dir in ("kanata/basemap.d", "kanata/includes.d", "kanata/devcfg.d"):
            if not (main_etc / fragment_dir).is_dir():
                raise AssertionError(f"receiver fragment directory missing: {main_etc / fragment_dir}")
        spec = json.loads((main_etc / "config/kanata/spec.json").read_text())
        if set(spec["remotes"]) != {"basemap", "includes", "devcfg"}:
            raise AssertionError(f"receiver must expose basemap+includes+devcfg remote targets: {sorted(spec['remotes'])}")
        validate = spec["configs"]["main"]["validate"]
        for needle in ("include fence", "'(include '", '/usr/local/bin/kanata --check --cfg "$CONFIG_CANDIDATE"'):
            if needle not in validate:
                raise AssertionError(f"receiver validation must fence includes and run the real source binary ({needle!r}): {validate}")
        if not (main_bin / "config-remote.mjs").is_file() or not (main_bin / "config/build-kanata.sh").is_file():
            raise AssertionError("receiver runtime missing: config-remote.mjs / config/build-kanata.sh")

        for helper, helper_name, config_name, include in (
            ("kanata-blueturn.srv.pb", "kanata-blueturn", "blueturn.kbd", '"iRig BlueTurn Keyboard"'),
            ("kinata.srv.pb", "kanata-kinata", "kinata.kbd", '"Kinesis Freestyle Edge RGB Keyboard"'),
        ):
            render(helper, tmp)
            helper_unit = etc / helper_name / f"{helper_name}.service"
            if not helper_unit.is_file():
                raise AssertionError(f"helper unit missing: {helper_unit}")
            helper_text = default_unit_with_namespace(helper_unit)
            assert_identity_consumer(helper_text, f"/etc/kanata/{config_name}", HELPER_RESTART)
            # hardening schema shared with main, modulo the restart policy:
            # main restarts on-failure (RestartSec included), helpers do not
            shared_main = {key for key in service_keys(unit_text) if key not in ("Restart", "RestartSec")}
            shared_helper = {key for key in service_keys(helper_text) if key not in ("Restart", "RestartSec")}
            if shared_helper != shared_main:
                raise AssertionError(
                    f"{helper} hardening schema drifted from main:\n"
                    f"main:    {sorted(shared_main)}\n{helper}: {sorted(shared_helper)}"
                )
            helper_bin = srv / helper_name / "bin"
            if not (helper_bin / "install-service.sh").is_file():
                raise AssertionError(f"helper unit-name install script missing: {helper_bin}/install-service.sh")
            if (helper_bin / "install-apt.sh").exists() or (helper_bin / "status-apt.sh").exists():
                raise AssertionError(f"apt lane generated for {helper} without PKGS")
            helper_plan = json.loads((srv / helper_name / "links.json").read_text())
            helper_dests = {link["dest"] for link in helper_plan["links"]}
            if f"/etc/systemd/system/{helper_name}.service" not in helper_dests:
                raise AssertionError(f"{helper} unit link record missing: {helper_dests}")
            helper_config = (etc / helper_name / "kanata.kbd").read_text()
            for needle in ("linux-dev-names-include (", include):
                if needle not in helper_config:
                    raise AssertionError(f"{helper} authored config body changed (missing {needle!r})")
            # blueturn is deployed: its authored body must still render
            # byte-identical to the live config
            live_config = Path(f"/etc/opt/{helper_name}/kanata.kbd")
            if helper_name == "kanata-blueturn" and live_config.is_file():
                if sha(live_config) != hashlib.sha256(helper_config.encode()).hexdigest():
                    raise AssertionError("blueturn authored config drifted from the live deployment")

        assert_unchanged(fence_before, live_fence_snapshot(), "live fence")

        test_config_preserve_rerender(tmp, srv, etc)
        assert_unchanged(fence_before, live_fence_snapshot(), "live fence (preserve rerender)")

    print("ok: kanata source services (canonical unit, one identity declarer, "
          "no Debian dependency, owned uinput rule, main on-failure restart + "
          "write-once bootstrap, helper no-op restarts and authored bodies, "
          "preserve apply fencing verified, live deployment untouched)")


if __name__ == "__main__":
    main()
