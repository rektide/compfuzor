#!/usr/bin/env python3
"""Focused kanata deck slim-profile tests.

Covers the deck surface after the wrapper retirement: the standard
kanata.srv.pb rendered with vars/kanata-deck.yaml directly (see
doc/input/kanata.md minimal deck selection):

- the profile is scalar-only: no declaration key (LINKS, BINS, ETC_FILES,
  CONFIG_DEFINITIONS, SYSTEMD_UNITS) may ride it, because set_fact cannot
  override extra vars and a declaration passed with -e silently freezes
  the framework merges (links.mjs staging, unit/sysusers link records,
  CONFIG tooling). ENV is the one deliberate mapping: PATH pins the
  mise-installed node for generated bins under sudo, so env.export must
  carry it;
- the link plan is exactly the standard records: authored config and udev
  records plus the framework-owned unit and sysusers records — no
  deck-kanata-runtime/deck-kanata-command/deck-node-command aliases and
  no staging binary under DIR/bin;
- the unit keeps the shared Description/Documentation/Wants/After and the
  full [Service] hardening, carries the two RequiresMountsFor lines
  (/usr/local, /etc/opt/kanata-main) that order the deck daemon after the
  persistence binds, and points ExecStart at the standard
  /usr/local/bin/kanata; the generated installer never enables/starts
  (SYSTEMD_ENABLE/SYSTEMD_START false);
- bin/ carries the standard install surface (install-sysusers.sh,
  install-service-kanata.sh, install-link-records.sh, links.mjs, CONFIG
  tooling) and no activate-deck.sh;
- the manifest receiver frame is a static constant (block-in-file sentinel,
  basemap/includes stanza directories, retired concat header/base-end) and
  parses with the real local kanata binary;
- systemd-analyze verify accepts the rendered unit read-only;
- the bootstrap kanata.kbd is write-once 0644: a rerender retains replaced
  aggregate bytes and mode (the remote write-once fence, replayed in
  scratch); the frame is the block-in-file manifest skeleton.

Renders execute with a stripped environment (scratch HOME/XDG, no user
shims on PATH). A live fence snapshots the real kanata trees,
unit/sysusers/udev paths, and the deck absolute roots before/after.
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
SCRATCH = ROOT / ".test-agent" / "kanata-deck"
PROFILE = ROOT / "vars" / "kanata-deck.yaml"
LOCAL_KANATA = Path("/usr/local/bin/kanata")
MISE_NODE_DIR = "/home/deck/.local/share/mise/installs/node/26.8.2/bin"

# Declaration names the framework merges with set_fact; an extra-var value
# here would freeze those merges out of the deployment.
DECLARATION_KEYS = ("LINKS", "BINS", "ETC_FILES", "CONFIG_DEFINITIONS", "SYSTEMD_UNITS")

EXPECTED_PROFILE_KEYS = {
    "BECOME", "DIRMODE",
    "PKGS_BYPASS", "APT_BYPASS", "BINS_RUN_BYPASS", "GLOBAL_BINS_BYPASS",
    "SYSTEMD_THUNK_BYPASS", "SYSTEMD_ENABLE", "SYSTEMD_START",
    "ENV",
}

LIVE_FENCE_DIRS = (
    "/etc/kanata",
    "/etc/opt/kanata-main",
    "/etc/opt/kanata-caps-main",
    "/srv/kanata-main",
    "/etc/sysusers.d/kanata-main.conf",
)

UNIT_RECORD_ID = "system:/etc/systemd/system/kanata.service"
SYSUSERS_RECORD_ID = "system:/etc/sysusers.d/kanata-main.conf"

# The seeded frame: a static constant with no parameterized content —
# the sole defcfg (with its own device-policy insertion sentinel), the
# empty defsrc, and the base deflayermap ending in the block-in-file
# insertion sentinel. Both sentinels sit at column 0: the anchored
# --before regexes match the whole line.
BOOTSTRAP = (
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
        return hashlib.sha256(path.read_bytes()).hexdigest()
    except PermissionError:
        return "unreadable"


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
            snapshot[f"{prefix}:{path}"] = {str(path): fence_entry(path)}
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


def render_deck(env: dict[str, str], tmp: Path) -> tuple[Path, Path]:
    """Render the standard kanata.srv.pb with the slim profile, every
    absolute root redirected into scratch (SRVS_DIR/ETCS_DIR)."""
    srv, etc_opt = tmp / "srv", tmp / "etc-opt"
    run("ansible-playbook", "-i", "localhost,", "-c", "local", "kanata.srv.pb",
        "-e", f"@{PROFILE}",
        "-e", f"SRVS_DIR={srv}",
        "-e", f"ETCS_DIR={etc_opt}",
        env=env)
    return srv, etc_opt


def record_by_id(links: dict, record_id: str) -> dict:
    for record in links["links"]:
        if record["id"] == record_id:
            return record
    raise AssertionError(f"missing link record {record_id} in {json.dumps(links, indent=2)}")


def test_profile_is_scalar_only() -> None:
    profile = yaml.safe_load(PROFILE.read_text())
    for key in DECLARATION_KEYS:
        assert key not in profile, (
            f"declaration key {key} rode the deck profile: set_fact cannot "
            "override extra vars, framework merges would silently freeze"
        )
    missing = EXPECTED_PROFILE_KEYS - set(profile)
    assert not missing, f"deck profile lost its scalar knobs: {sorted(missing)}"
    assert profile["BECOME"] is False and profile["DIRMODE"] == "0755"
    assert profile["SYSTEMD_ENABLE"] is False and profile["SYSTEMD_START"] is False
    assert set(profile["ENV"]) == {"PATH"}, "ENV must pin exactly PATH (the node lane)"


def test_render(tmp: Path, env: dict[str, str]) -> tuple[Path, Path]:
    srv, etc_opt = render_deck(env, tmp)
    host = srv / "kanata-main"
    etc = etc_opt / "kanata-main"

    # Materialization landed on the redirected roots, exposed at DIR/etc.
    assert (etc / "kanata.service").is_file()
    assert (etc / "sysusers.d" / "kanata-main.conf").is_file()
    assert (etc / "50-kanata-uinput.rules").is_file()
    assert (etc / "kanata.kbd").is_file()
    assert ((host / "etc").is_symlink() and os.readlink(host / "etc") == str(etc))
    assert (host.stat().st_mode & 0o777) == 0o755, "DIRMODE 0755 for daemon traversal"

    # env/env.export carry the pinned PATH: generated bins (links.mjs,
    # config tooling) find the mise node under sudo, no shim, no alias.
    for name, prefix in (("env", ""), ("env.export", "export ")):
        text = (host / name).read_text()
        assert f'{prefix}PATH="{MISE_NODE_DIR}:' in text, f"{name} missing the mise node PATH"

    # The standard link plan: authored config/udev records plus the
    # framework-owned unit and sysusers records — nothing else.
    links = json.loads((host / "links.json").read_text())
    assert [r["id"] for r in links["links"]] == [
        "system:/etc/kanata/config.kbd",
        "system:/etc/udev/rules.d/50-kanata-uinput.rules",
        UNIT_RECORD_ID,
        SYSUSERS_RECORD_ID,
    ]
    for banned in ("deck-kanata-runtime", "deck-kanata-command", "deck-node-command"):
        assert banned not in json.dumps(links), f"deck alias record survived: {banned}"

    config = record_by_id(links, "system:/etc/kanata/config.kbd")
    assert config["src"] == str(etc / "kanata.kbd")
    assert config["dest"] == "/etc/kanata/config.kbd"
    assert config["policy"] == "replace"

    udev = record_by_id(links, "system:/etc/udev/rules.d/50-kanata-uinput.rules")
    assert udev["src"] == str(etc / "50-kanata-uinput.rules")
    assert udev["policy"] == "replace"
    assert "strategies" not in udev, "authored records stay link-only"

    unit_record = record_by_id(links, UNIT_RECORD_ID)
    assert unit_record["src"] == str(etc / "kanata.service")
    assert unit_record["compose"] is False
    assert unit_record["strategies"] == {"available": ["link", "copy"], "default": "link"}

    sysusers_record = record_by_id(links, SYSUSERS_RECORD_ID)
    assert sysusers_record["src"] == str(etc / "sysusers.d" / "kanata-main.conf")
    assert "strategies" not in sysusers_record, "framework sysusers record is link-only today"

    # Unit: shared fields kept, persistence-bind ordering added, standard
    # ExecStart (no staging alias).
    unit_text = (etc / "kanata.service").read_text()
    unit = unit_sections(unit_text)
    for line in ("Description=Kanata keyboard remapper",
                 "Documentation=https://github.com/jtroo/kanata",
                 "Wants=modprobe@uinput.service",
                 "After=modprobe@uinput.service"):
        assert line in unit["Unit"], f"missing unit line {line}"
    mounts = sorted(line for line in unit["Unit"] if line.startswith("RequiresMountsFor="))
    assert mounts == ["RequiresMountsFor=/etc/opt/kanata-main",
                      "RequiresMountsFor=/usr/local"]
    assert not any("kanata-dial" in line for line in unit["Unit"] + unit["Service"]), "dial selection leaked into deck unit"
    assert "ExecStart=/usr/local/bin/kanata --cfg /etc/kanata/config.kbd" in unit["Service"]
    for line in ("User=_kanata", "Group=_kanata", "SupplementaryGroups=input",
                 "ProtectHome=True", "DevicePolicy=strict", "Restart=on-failure"):
        assert line in unit["Service"], f"missing service line {line}"

    # Generated installer links only (enable/start off), via link strategy.
    installer = (host / "bin" / "install-service-kanata.sh").read_text()
    assert 'UNIT_ENABLE_TARGETS=""' in installer
    assert "UNIT_LINK_DEFAULT=link" in installer

    # Standard bin surface; no activation helper, no staging binary alias.
    for name in ("compfuzor-runtime.mjs", "links.mjs", "config-remote.mjs",
                 "config-assemble.sh", "install-sysusers.sh",
                 "install-service-kanata.sh", "install-link-records.sh",
                 "status-links.sh"):
        path = host / "bin" / name
        assert path.exists() or path.is_symlink(), f"framework bin missing: {name}"
    assert not os.path.lexists(host / "bin" / "activate-deck.sh"), "activation helper survived the wrapper retirement"
    assert not os.path.lexists(host / "bin" / "kanata"), "staging binary alias survived; ExecStart no longer resolves through DIR/bin"

    # The manifest receiver's frame: the static constant (sole defcfg with
    # its own device-policy sentinel, empty defsrc, base deflayermap ending
    # in the block-in-file base sentinel), 0644 write-once; the concat-era
    # header/base-end fragments are retired. The frame itself parses with
    # the real parser.
    frame = (etc / "kanata.kbd").read_text()
    assert ";; compfuzor kanata base-end" in frame
    assert ";; compfuzor kanata defcfg-end" in frame
    run(str(LOCAL_KANATA), "--check", "--cfg", str(etc / "kanata.kbd"), env=env)
    assert not (etc / "kanata" / "header.kbd").exists() and not (etc / "kanata" / "base-end.kbd").exists()
    for stanza in ("basemap.d", "includes.d", "devcfg.d"):
        assert (etc / "kanata" / stanza).is_dir(), f"receiver stanza directory missing: {stanza}"
    deck_spec = json.loads((host / "etc" / "config" / "kanata" / "spec.json").read_text())
    assert deck_spec["configs"]["main"]["processor"] == "block-in-file"
    assert set(deck_spec["remotes"]) == {"basemap", "includes", "devcfg"}
    assert "include fence" in deck_spec["configs"]["main"]["validate"]

    # Verify the unit statically (read-only, nonroot); ExecStart's binary
    # exists on this controller at the standard path.
    if Path("/usr/bin/systemd-analyze").exists():
        run("/usr/bin/systemd-analyze", "verify", "--man=no", str(etc / "kanata.service"),
            env=env | {"SYSTEMD_UNIT_PATH": f"{etc}:/usr/lib/systemd/system"})

    # Bootstrap is write-once 0644; a rerender retains a published
    # aggregate's bytes and mode (the remote write-once fence, in scratch).
    assert (etc / "kanata.kbd").read_text() == BOOTSTRAP
    assert (etc / "kanata.kbd").stat().st_mode & 0o777 == 0o644
    (etc / "kanata.kbd").write_text("aggregate sentinel\n")
    (etc / "kanata.kbd").chmod(0o640)
    render_deck(env, tmp)
    assert (etc / "kanata.kbd").read_text() == "aggregate sentinel\n", "rerender rewrote the published keymap"
    assert (etc / "kanata.kbd").stat().st_mode & 0o777 == 0o640, "rerender changed the published keymap mode"
    assert (etc / "50-kanata-uinput.rules").is_file(), "non-once deck files stopped materializing"

    return srv, etc_opt


def main() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    readme = SCRATCH / "README.md"
    if not readme.exists():
        readme.write_text(
            "# kanata deck profile test scratch\n\nIsolated renders for\n"
            "tests/kanata-deck/render.test.py. Safe to delete.\n"
        )
    fence_before = live_fence_snapshot()

    test_profile_is_scalar_only()
    with tempfile.TemporaryDirectory(dir=SCRATCH, prefix="deck-") as directory:
        tmp = Path(directory)
        home = tmp / "home"
        xdg = tmp / "xdg"
        home.mkdir()
        xdg.mkdir()
        env = clean_environment(home, xdg)
        test_render(tmp, env)

    assert_unchanged(fence_before, live_fence_snapshot(), "live fence")
    print("kanata-deck: all checks passed")


if __name__ == "__main__":
    main()
