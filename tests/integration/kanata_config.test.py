#!/usr/bin/env python3
"""Real end-to-end kanata CONFIG receiver regression: donors, manifest, parser.

Companion to kanata_source_services.test.py (which fences the service-level
pieces): this file drives the actual generated contributor installers and the
real config-remote runtime against a fully rendered main receiver, with the
real /usr/local/bin/kanata --check validating every publication and an include
fence guarding every (include ...) line. Nothing is mocked and CONFIG is never
reimplemented -- the receiver, the donor installers, and the runtime binaries
are exactly what a deployment would run.

The receiver is the kanata-native include manifest (block-in-file processor):
the seeded frame owns defcfg/defsrc and the base deflayermap ending in the
`;; compfuzor kanata base-end` sentinel; `kanata/basemap` stanzas insert blocks
before the sentinel (inside the base form) and `kanata/includes` stanzas whose
bytes are banner + `(include /absolute/path)` lines append at top level after
the closing paren. block-in-file markers are `;;` comments, so every published
manifest is itself valid kanata.

Coverage, in execution order:

- pass-through bootstrap: main alone renders the write-once 0644 frame
  (defcfg + empty defsrc + empty deflayermap + both sentinels) and it parses;
  the retired concat artifacts (kanata/header.kbd, kanata/base-end.kbd) are gone;
- Caps registration through kanata-caps.etc.pb's real install-kanata.sh
  (render-time bound producer paths, no runtime $ETC): marker block inside the
  base form, banner riding the stanza bytes;
- a second independent mapping registered directly through config-remote.mjs
  (the documented third-contributor pattern) composes with Caps, blocks in
  ascending filename order inside the base form;
- rejection: a duplicate key mapping and a mapping referencing a not-yet
  included layer both fail kanata's own parser, leaving the prior aggregate
  byte-identical, prior input links intact, and no new input link;
- include fence: stanzas with a missing absolute target, a relative target,
  and an empty target file are each rejected by the receiver's fence (kanata
  itself silently ignores missing include targets), rolling back identically;
- dial registration through kanata-dial.etc.pb's real installer: two separate
  CONFIG transactions publishing kanata/includes (banner + native include of
  the SYSTEM-RUNTIME copy of the donor's precision layer -- daemon-readable;
  the copy is applied through the real links records first) before the
  kanata/basemap Shift mappings that
  reference it, so the published manifest carries the dial marker line the
  dial unit's ExecStartPre greps; on a fresh receiver the reverse order
  (mappings before the include) fails kanata --check and rolls back, and the
  forward order's intermediate state (include present, mappings absent) is
  itself a valid manifest;
- the previously rejected activator mapping is admitted once the referenced
  layer is included (form-referenced admission);
- parser-enforced pair ordering: disabling the dial basemap stanza alone
  leaves an unused include (parses); disabling the dial includes stanza while
  its forms are still referenced fails --check and rolls back; the correct
  disable order (basemap, then includes) succeeds;
- disable/reinstall/enable: disabling an input drops its block, reinstalling
  the donor retains the disabled state, enable restores it; the documented
  config-assemble/config-status surface stays idempotent (byte-stable
  reassembly);
- device roster (frame v2): kanata-blueturn.srv.pb's real installer
  registers its device-exclusion roster into the fresh receiver's
  kanata/devcfg namespace; the shared stanza (pedal plus both dial-stack
  devices) lands INSIDE defcfg (before the
  defcfg-end sentinel) and parses; a second devcfg stanza setting the same
  defcfg key collides in kanata's duplicate-defcfg check, fails validation,
  and rolls back byte-for-byte with no input link; disable drops the
  exclusion (frame-only manifest, still valid), enable restores the exact
  prior aggregate;
- rerender keeps registered inputs: a default main render with bin execution
  bypassed refreshes receiver material without touching registered links or
  the published manifest bytes;
- automatic build (apply:true) replaces an overwritten output by reassembling
  the registered blocks into it -- adopting surrounding authored bytes
  (block-in-file, unlike concat, preserves unknown content) -- while an
  overwritten frameless (concat-era) output cannot be auto-repaired: assembly
  fails kanata's parser and the foreign bytes are retained byte-identical;
- KANATA_CONFIG_PRESERVE: the compiled recipe flips to apply=false while
  bypassed materialization leaves the published bytes; the same generated
  build wrapper, run without selection, must leave an overwritten legacy
  output untouched (the fenced auto build), yet an explicit selected remote
  put still rebuilds and replaces it;
- adoption: a pre-existing authored keymap survives a bypassed
  materialization render (bootstrap is write-once) either way -- a frame
  carrying the sentinel gains blocks through a validated registration that
  preserves every authored line, while a frameless concat-era keymap fences
  registration out (bytes retained).

Every root (deployment srv, receiver/donor ETC trees, dial runtime root,
PREFIX_DIR env links, HOME and XDG_* homes) lives under the scratch area, and
the whole run -- ansible renders and node/bash runtime alike -- executes with
a stripped environment whose PATH has no user shims, so no user config
registry is reachable. A live fence snapshots the deployed kanata trees and
the real user registry before/after and fails on any drift.
"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile

# The write-once frame: a static constant with no parameterized content,
# so a seeded frame never needs reseeding. Identical bytes to
# tests/kanata-dial/fixtures/main-default.kbd; both fences are kept local
# so each suite fails with its own diff. Frame v2: the defcfg carries its
# own insertion sentinel (column 0, like base-end -- the anchored --before
# regexes match the whole line) for device-policy stanzas.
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

SENTINEL = ";; compfuzor kanata base-end"
DEVCFG_SENTINEL = ";; compfuzor kanata defcfg-end"
CAPS_BANNER = ";; kanata-caps-main: Caps tap Escape / hold left Control"
CAPS_LINE = "caps (tap-hold 100 100 esc lctl)"
DIAL_MARKER = ";; compfuzor kanata dial publisher enabled"
ROSTER_FILE = "10-device-roster.devcfg.kbd"
ROSTER_EXCLUSION = 'linux-dev-names-exclude ('
ROSTER_DEVICE = '"iRig BlueTurn Keyboard"'
# the ONE shared roster also carries the dial stack's devices (added by the
# kanata-dial deployment through the same blueturn-hosted stanza)
ROSTER_DIAL_DEVICES = ('"Surface Dial Virtual Keyboard/Mouse"', '"kanata-surface-dial"')
# ... and an anchored regex for the inbpfut qualification fixtures'
# churning uhid devices (added 2026-11-06): main's watcher kept trying to
# register the fixture Keyboard node on every churn, stalling typing
ROSTER_DIALBPF_PATTERN = '"^dialbpf-"'

# a plausible legacy authored keymap: the pre-CONFIG inline-Caps shape, and
# also the shape of the concat-era published aggregate -- no manifest frame,
# no sentinel, unadoptable by the block-in-file receiver.
OLD_CONFIG = (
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

# an authored frame the receiver CAN adopt: carries the sentinel, plus
# authored bytes (extra defsrc entry, hand note) registration must preserve.
ADOPTED_FRAME = (
    "(defcfg\n"
    "  process-unmapped-keys yes\n"
    ")\n"
    "\n"
    "(defsrc\n"
    "  caps\n"
    ")\n"
    "\n"
    "(deflayermap (base)\n"
    ";; hand-authored note: adopted by the manifest receiver\n"
    + SENTINEL + "\n"
    ")\n"
)

# foreign authored bytes that must survive an automatic rebuild.
STRAY_NOTE = ";; operator note: adopted bytes survive automatic rebuild"


def frame_with_stray() -> str:
    return BOOTSTRAP.replace(SENTINEL, STRAY_NOTE + "\n" + SENTINEL)


LIVE_FENCE_DIRS = (
    "/etc/kanata",
    "/etc/opt/kanata-main",
    "/etc/opt/kanata-caps-main",
    "/etc/opt/kanata-dial-main",
    "/etc/opt/kanata-blueturn",
    "/etc/opt/kanata-kinata",
    "/srv/kanata-main",
    "/srv/kanata-blueturn",
    "/srv/kanata-kinata",
)

ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent" / "kanata-config"


def run(*command: str, env: dict[str, str], check: bool = True) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(command, cwd=ROOT, env=env, capture_output=True, text=True)
    if check and result.returncode:
        raise AssertionError(f"{command} failed ({result.returncode}):\n{result.stdout}\n{result.stderr}")
    return result


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def mode(path: Path) -> int:
    return path.stat().st_mode & 0o777


def clean_environment(home: Path, xdg: Path) -> dict[str, str]:
    """Stripped environment for renders and runtime alike: no user shims on
    PATH (they break under a redirected HOME) and every HOME/XDG root inside
    the scratch area, so nothing can reach the user config registry."""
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


def render(playbook: str, env: dict[str, str], srv: Path, etc_opt: Path, extra: tuple[str, ...] = ()) -> None:
    """Materialization only: bin execution is bypassed, so the automatic
    CONFIG build never runs during these renders. What survives a render
    here is the materialization path (write-once frame bootstrap, declared
    fragments); auto-build semantics are asserted separately through the
    generated build wrapper."""
    run(
        "ansible-playbook", "-i", "localhost,", "-c", "local", playbook,
        f"-e", f"SRVS_DIR={srv}", "-e", f"ETCS_DIR={etc_opt}",
        "-e", "PKGS_BYPASS=True", "-e", "APT_BYPASS=True",
        "-e", "SYSTEMD_THUNK_BYPASS=True", "-e", "BINS_RUN_BYPASS=True",
        "-e", "GLOBAL_BINS_BYPASS=True", *extra,
        env=env,
    )


def lines(text: str) -> list[str]:
    return text.splitlines()


def block_id(section: str, index: int, name: str) -> str:
    """Receiver block ids: <namespace>/<input dir>/<spec input index>/<file>."""
    return f"main/{section}.d/{index}/{name}"


def marker(name: str, edge: str) -> str:
    return f";; {name} {edge}"


def assert_manifest_shape(text: str, basemap: list[str], includes: list[str], devcfg: list[str] = ()) -> None:
    """Structural oracle for the published manifest: devcfg blocks live
    inside defcfg (after its opener, before the defcfg-end sentinel),
    basemap blocks live inside the base form (after its opener, before the
    base-end sentinel), include blocks live after the form's closing
    paren -- all in the given order."""
    body = lines(text)
    for needle in ("(defcfg", DEVCFG_SENTINEL, "(deflayermap (base)", SENTINEL):
        if needle not in body:
            raise AssertionError(f"manifest lost the frame line {needle!r}:\n{text}")
    defcfg_open_at = body.index("(defcfg")
    devcfg_sentinel_at = body.index(DEVCFG_SENTINEL)
    open_at = body.index("(deflayermap (base)")
    sentinel_at = body.index(SENTINEL)
    close_at = max(index for index, line in enumerate(body) if line == ")")
    if not defcfg_open_at < devcfg_sentinel_at < open_at < sentinel_at < close_at:
        raise AssertionError(
            f"frame order broken: defcfg={defcfg_open_at} defcfg-end={devcfg_sentinel_at} "
            f"open={open_at} sentinel={sentinel_at} close={close_at}"
        )

    def ordered(names: list[str], section: str, index: int, lo: int, hi: int) -> None:
        starts = []
        for name in names:
            start = marker(block_id(section, index, name), "start")
            end = marker(block_id(section, index, name), "end")
            if start not in body or end not in body:
                raise AssertionError(f"missing block markers for {name}:\n{text}")
            starts.append(body.index(start))
            if not lo < body.index(start) < body.index(end) < hi:
                raise AssertionError(f"block {name} outside its section ({lo},{hi}):\n{text}")
        if starts != sorted(starts):
            raise AssertionError(f"{section} blocks out of filename order:\n{text}")

    ordered(devcfg, "devcfg", 2, defcfg_open_at, devcfg_sentinel_at)
    ordered(basemap, "basemap", 0, open_at, sentinel_at)
    ordered(includes, "includes", 1, close_at, len(body) + 1)
    for extra in (CAPS_LINE, "f14 mlft", "f15 (layer-while-held dial-precision)"):
        if extra in text:
            line_at = next(index for index, line in enumerate(body) if extra in line)
            if line_at > sentinel_at:
                raise AssertionError(f"base mapping {extra!r} landed after the sentinel:\n{text}")


def tree_state(path: Path) -> dict[str, str]:
    state: dict[str, str] = {}
    if not path.exists() and not path.is_symlink():
        return state
    for item in sorted(path.rglob("*")):
        if item.is_dir() and not item.is_symlink():
            continue
        state[str(item)] = f"link:{os.readlink(item)}" if item.is_symlink() else sha(item)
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


def live_fence_snapshot() -> dict[str, dict[str, str]]:
    snapshot: dict[str, dict[str, str]] = {}
    for name in LIVE_FENCE_DIRS:
        snapshot[name] = tree_state(Path(name))
    for pattern, prefix in ((Path("/etc/systemd/system").glob("kanata*"), "unit"),
                            (Path("/etc/systemd/system").glob("kinata*"), "unit"),
                            (Path("/etc/udev/rules.d").glob("*kanata*"), "udev")):
        for path in pattern:
            snapshot[f"{prefix}:{path}"] = {str(path): fence_entry(path)}
    registry = Path.home() / ".local/share/compfuzor"
    snapshot["user-registry"] = tree_state(registry)
    return snapshot


def assert_unchanged(before: dict[str, dict[str, str]], after: dict[str, dict[str, str]], label: str) -> None:
    for key in before:
        if before[key] != after.get(key):
            raise AssertionError(f"{label}: live state changed: {key}")
    for key in after:
        if key not in before:
            raise AssertionError(f"{label}: live path created: {key}")


def parse_check(env: dict[str, str], config: Path) -> None:
    run("/usr/local/bin/kanata", "--check", "--cfg", str(config), env=env)


def main() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    readme = SCRATCH / "README.md"
    if not readme.exists():
        readme.write_text(
            "# kanata CONFIG end-to-end test scratch\n\n"
            "Isolated renders and real runtime invocations for\n"
            "tests/integration/kanata_config.test.py. Safe to delete.\n"
        )
    fence_before = live_fence_snapshot()

    with tempfile.TemporaryDirectory(dir=SCRATCH, prefix="config-") as directory:
        tmp = Path(directory)
        srv = tmp / "srv"
        etc_opt = tmp / "etc-opt"
        prefix = tmp / "prefix"
        home = tmp / "home"
        xdg = tmp / "xdg"
        for path in (srv, etc_opt, prefix, home, xdg, tmp / "system-runtime"):
            path.mkdir(parents=True)
        env = clean_environment(home, xdg)

        host = srv / "kanata-main"
        receiver = etc_opt / "kanata-main"
        caps = etc_opt / "kanata-caps-main"
        dial = etc_opt / "kanata-dial-main"
        producers = tmp / "other-producer"
        producers.mkdir()
        output = receiver / "kanata.kbd"
        remote = host / "bin" / "config-remote.mjs"
        simple = producers / "30-simple.kbd"
        activator = producers / "30-activator.kbd"
        duplicate = producers / "90-duplicate.kbd"
        second_roster = producers / "90-second-roster.devcfg.kbd"
        under_preserve = producers / "50-under-preserve.kbd"
        inc_missing = producers / "40-missing.includes.kbd"
        inc_relative = producers / "40-relative.includes.kbd"
        inc_empty = producers / "40-empty.includes.kbd"
        empty_target = producers / "empty-forms.kbd"
        simple.write_text("f14 mlft\n")
        activator.write_text("f15 (layer-while-held dial-precision)\n")
        duplicate.write_text("caps (tap-hold 200 200 esc lctl)\n")
        second_roster.write_text('linux-dev-names-exclude (\n  "Kinesis Freestyle Edge RGB Keyboard"\n)\n')
        under_preserve.write_text("f16 mlft\n")
        inc_missing.write_text("(include /nonexistent/kanata-probe-missing.kbd)\n")
        inc_relative.write_text("(include dial-layer.kbd)\n")
        empty_target.write_text("")
        inc_empty.write_text(f"(include {empty_target})\n")

        render("kanata.srv.pb", env, srv, etc_opt)
        render("kanata-caps.etc.pb", env, srv, etc_opt,
               extra=(f"-e", f"DIR={caps}", "-e", f"ETC={caps}", "-e", f"BINS_DIR={caps}/bin"))
        render("kanata-dial.etc.pb", env, srv, etc_opt,
               extra=(f"-e", f"DIR={dial}", "-e", f"ETC={dial}", "-e", f"BINS_DIR={dial}/bin",
                      "-e", f"PREFIX_DIR={prefix}", "-e", f"KANATA_DIAL_SYSTEM_ROOT={tmp}/system-runtime"))

        # dial env links landed in the redirected PREFIX_DIR, not the user registry
        if not (prefix / "env.kanata-dial-main").is_symlink():
            raise AssertionError(f"dial env links missing from redirected PREFIX_DIR: {prefix}")

        # --- pass-through bootstrap -------------------------------------
        if output.read_text() != BOOTSTRAP:
            raise AssertionError(f"main alone must publish the pass-through frame:\n{output.read_text()!r}")
        if mode(output) != 0o644:
            raise AssertionError(f"bootstrap mode must be 0644, got {oct(mode(output))}")
        parse_check(env, output)
        spec = json.loads((receiver / "config/kanata/spec.json").read_text())
        recipe = spec["configs"]["main"]
        if recipe["apply"] is not True or set(spec["remotes"]) != {"basemap", "includes", "devcfg"}:
            raise AssertionError(f"receiver spec drift: {spec}")
        if recipe["processor"] != "block-in-file" or recipe["block"].get("comment") != ";;":
            raise AssertionError(f"manifest receiver must use block-in-file with ;; markers: {recipe}")
        if recipe["inputs"][0]["block"].get("before") != f"^{SENTINEL}$":
            raise AssertionError(f"basemap blocks must anchor before the frame sentinel: {recipe['inputs'][0]}")
        if recipe["inputs"][2]["name"] != "devcfg" or recipe["inputs"][2]["block"].get("before") != f"^{DEVCFG_SENTINEL}$":
            raise AssertionError(f"devcfg blocks must anchor before the defcfg sentinel: {recipe['inputs'][2]}")
        validate = recipe["validate"]
        for needle in ("include fence", "'(include '", "-s \"$target\"", "/usr/local/bin/kanata --check --cfg \"$CONFIG_CANDIDATE\""):
            if needle not in validate:
                raise AssertionError(f"validate lost the include fence / native check ({needle!r}): {validate}")
        # the concat-era receiver artifacts are retired
        for retired in ("kanata/header.kbd", "kanata/base-end.kbd", "kanata/base.d", "kanata/forms.d"):
            if (receiver / retired).exists() or (receiver / retired).is_symlink():
                raise AssertionError(f"concat-era receiver artifact survived: {receiver / retired}")
        for live in ("kanata/basemap.d", "kanata/includes.d", "kanata/devcfg.d"):
            if not (receiver / live).is_dir():
                raise AssertionError(f"receiver input directory missing: {receiver / live}")

        # --- Caps registration through the real installer ---------------
        run(str(caps / "bin" / "install-kanata.sh"), str(host), env=env)
        link = receiver / "kanata/basemap.d/10-caps.base.kbd"
        if not link.is_symlink() or link.resolve() != (caps / "10-caps.base.kbd").resolve():
            raise AssertionError(f"caps input must link the producer stanza: {link}")
        text = output.read_text()
        assert_manifest_shape(text, ["10-caps.base.kbd"], [])
        if CAPS_LINE not in text or CAPS_BANNER not in text:
            raise AssertionError("caps stanza bytes (banner + mapping) missing from published manifest")
        if mode(output) != 0o644:
            raise AssertionError(f"published mode must stay 0644, got {oct(mode(output))}")
        aggregate = text
        run(str(caps / "bin" / "install-kanata.sh"), str(host), env=env)
        if output.read_text() != aggregate:
            raise AssertionError("re-running the caps installer must be idempotent")

        # --- second independent mapping + deterministic order -----------
        run(str(remote), "put", "kanata/basemap", str(simple), env=env)
        text = output.read_text()
        if "f14 mlft" not in text:
            raise AssertionError("second independent mapping missing from manifest")
        assert_manifest_shape(text, ["10-caps.base.kbd", "30-simple.kbd"], [])

        # --- rejection: duplicate key and missing form -------------------
        aggregate = output.read_text()
        inputs = sorted(path.name for path in (receiver / "kanata/basemap.d").iterdir())
        for fragment in (duplicate, activator):
            failure = run(str(remote), "put", "kanata/basemap", str(fragment), env=env, check=False)
            if failure.returncode != 1 or "candidate validation failed" not in failure.stderr:
                raise AssertionError(f"invalid stanza must fail kanata validation:\n{fragment}\n{failure.stdout}\n{failure.stderr}")
        if output.read_text() != aggregate:
            raise AssertionError("rejected registration must retain the prior manifest byte-for-byte")
        if sorted(path.name for path in (receiver / "kanata/basemap.d").iterdir()) != inputs:
            raise AssertionError("rejected registration must neither add nor remove input links")
        parse_check(env, output)

        # --- include fence: missing / relative / empty targets -----------
        for stanza, needle in ((inc_missing, "missing or empty include target: /nonexistent/kanata-probe-missing.kbd"),
                               (inc_relative, "include must be exactly (include /absolute/path): (include dial-layer.kbd)"),
                               (inc_empty, f"missing or empty include target: {empty_target}")):
            failure = run(str(remote), "put", "kanata/includes", str(stanza), env=env, check=False)
            if failure.returncode != 1 or "include fence" not in failure.stderr or needle not in failure.stderr:
                raise AssertionError(
                    f"fence must reject {stanza.name}:\nexpected: {needle}\n{failure.stdout}\n{failure.stderr}"
                )
        if output.read_text() != aggregate:
            raise AssertionError("fenced include registration must retain the prior manifest byte-for-byte")
        if any((receiver / "kanata/includes.d").iterdir()):
            raise AssertionError("fenced include registration must leave no input link")

        # --- dial registration: includes before mappings, two transactions
        # install-system precondition, faithfully: apply the runtime-asset
        # copy records so the system-runtime forms copy exists. The
        # includes stanza targets that copy (never the HOME-tree donor --
        # main's daemon cannot read HOME under ProtectHome=true), and the
        # receiver's include fence fails registration while it is missing.
        plan = json.loads((dial / "links.json").read_text())
        assets = [link for link in plan["links"] if str(tmp / "system-runtime") in link["dest"]]
        run("/usr/bin/node", "files/links/links.ts", "apply", str(dial / "links.json"),
            "--scope", "system", "--id", ",".join(link["id"] for link in assets), "--sudo", "never", env=env)
        run(str(dial / "bin" / "install-kanata.sh"), str(host), env=env)
        includes_link = receiver / "kanata/includes.d/20-dial.includes.kbd"
        if not includes_link.is_symlink():
            raise AssertionError("dial includes stanza must be registered under kanata/includes")
        text = output.read_text()
        dial_include = f"(include {tmp}/system-runtime/20-dial-layer.kbd)"
        for needle in (DIAL_MARKER, dial_include, "lsft (multi lsft (layer-while-held dial-precision))"):
            if needle not in text:
                raise AssertionError(f"dial contribution missing from manifest: {needle}")
        assert_manifest_shape(text, ["10-caps.base.kbd", "20-dial-shifts.base.kbd", "30-simple.kbd"], ["20-dial.includes.kbd"])
        if mode(output) != 0o644:
            raise AssertionError(f"published mode must stay 0644, got {oct(mode(output))}")

        # --- ordering is parser-enforced, on a fresh receiver ------------
        rv_srv = tmp / "rv-srv"
        rv_etc = tmp / "rv-etc-opt"
        render("kanata.srv.pb", env, rv_srv, rv_etc)
        rv_host = rv_srv / "kanata-main"
        rv_receiver = rv_etc / "kanata-main"
        rv_output = rv_receiver / "kanata.kbd"
        rv_remote = rv_host / "bin" / "config-remote.mjs"
        # reverse order: the Shift mappings reference dial-precision before
        # any include declares it -- kanata itself rejects the candidate.
        failure = run(str(rv_remote), "put", "kanata/basemap", str(dial / "kanata-dial/20-dial-shifts.base.kbd"), env=env, check=False)
        if failure.returncode != 1 or "candidate validation failed" not in failure.stderr:
            raise AssertionError(f"basemap before its include must fail validation:\n{failure.stdout}\n{failure.stderr}")
        if rv_output.read_text() != BOOTSTRAP:
            raise AssertionError("failed registration must roll the fresh receiver back to its frame")
        if any((rv_receiver / "kanata/basemap.d").iterdir()):
            raise AssertionError("failed registration must leave no input link")
        # forward order, observed between the two transactions: the include
        # alone is already a valid manifest (unused layer), then the mappings.
        run(str(rv_remote), "put", "kanata/includes", str(dial / "kanata-dial/20-dial.includes.kbd"), env=env)
        rv_text = rv_output.read_text()
        if DIAL_MARKER not in rv_text or "lsft (multi" in rv_text:
            raise AssertionError(f"intermediate manifest must carry the include without the mappings:\n{rv_text}")
        parse_check(env, rv_output)
        run(str(rv_remote), "put", "kanata/basemap", str(dial / "kanata-dial/20-dial-shifts.base.kbd"), env=env)
        if "lsft (multi lsft (layer-while-held dial-precision))" not in rv_output.read_text():
            raise AssertionError("second transaction must publish the Shift mappings")

        # --- device roster: devcfg namespace on a fresh receiver --------
        # kanata-blueturn's real installer registers its device-exclusion
        # roster; the stanza must land INSIDE defcfg (before the defcfg-end
        # sentinel), parse with the real binary, and leave blueturn's own
        # authored config untouched in its own staged tree.
        bt_srv = tmp / "bt-srv"
        bt_etc = tmp / "bt-etc-opt"
        render("kanata.srv.pb", env, bt_srv, bt_etc)
        render("kanata-blueturn.srv.pb", env, bt_srv, bt_etc)
        bt_host = bt_srv / "kanata-main"
        bt_receiver = bt_etc / "kanata-main"
        bt_output = bt_receiver / "kanata.kbd"
        run(str(bt_srv / "kanata-blueturn" / "bin" / "install-kanata.sh"), str(bt_host), env=env)
        roster_link = bt_receiver / f"kanata/devcfg.d/{ROSTER_FILE}"
        if not roster_link.is_symlink() or roster_link.resolve() != (bt_etc / "kanata-blueturn" / ROSTER_FILE).resolve():
            raise AssertionError(f"roster input must link the donor stanza: {roster_link}")
        roster_manifest = bt_output.read_text()
        assert_manifest_shape(roster_manifest, [], [], [ROSTER_FILE])
        if ROSTER_EXCLUSION not in roster_manifest or ROSTER_DEVICE not in roster_manifest:
            raise AssertionError("roster stanza (exclusion + device) missing from published manifest")
        if any(device not in roster_manifest for device in ROSTER_DIAL_DEVICES):
            raise AssertionError("shared roster must list the dial stack's devices alongside the pedal")
        if ROSTER_DIALBPF_PATTERN not in roster_manifest:
            raise AssertionError("shared roster must exclude the dialbpf fixture family by anchored regex")
        parse_check(env, bt_output)
        if "linux-dev-names-include (" not in (bt_etc / "kanata-blueturn" / "kanata.kbd").read_text():
            raise AssertionError("blueturn's own authored config must keep its device include")
        # ONE-STANZA ROSTER: a second devcfg stanza setting the same defcfg
        # key collides in kanata's duplicate-defcfg check -- validation
        # fails, the manifest is retained byte-for-byte, no link appears.
        roster_inputs = sorted(path.name for path in (bt_receiver / "kanata/devcfg.d").iterdir())
        failure = run(str(bt_host / "bin" / "config-remote.mjs"), "put", "kanata/devcfg", str(second_roster), env=env, check=False)
        if failure.returncode != 1 or "candidate validation failed" not in failure.stderr:
            raise AssertionError(f"second roster stanza must collide in the duplicate-defcfg check:\n{failure.stdout}\n{failure.stderr}")
        if bt_output.read_text() != roster_manifest:
            raise AssertionError("rejected roster collision must retain the prior manifest byte-for-byte")
        if sorted(path.name for path in (bt_receiver / "kanata/devcfg.d").iterdir()) != roster_inputs:
            raise AssertionError("rejected roster collision must neither add nor remove input links")
        # disable drops the exclusion (the manifest returns to the bare
        # frame and stays valid); enable restores the exact prior aggregate.
        run(str(bt_host / "bin" / "config-remote.mjs"), "disable", "kanata/devcfg", ROSTER_FILE, env=env)
        disabled = bt_receiver / f"kanata/devcfg.d/{ROSTER_FILE}.disabled"
        if not disabled.is_symlink() or bt_output.read_text() != BOOTSTRAP:
            raise AssertionError("disabled roster must drop out of the manifest, leaving the bare frame")
        parse_check(env, bt_output)
        run(str(bt_host / "bin" / "config-remote.mjs"), "enable", "kanata/devcfg", ROSTER_FILE, env=env)
        if bt_output.read_text() != roster_manifest:
            raise AssertionError("re-enabling the roster must restore the prior manifest")

        # --- v1-seed migration fence ------------------------------------
        # A receiver seeded with the v1 frame (base sentinel, no defcfg
        # sentinel -- the deck's shape) fences devcfg registration out
        # loudly: the block falls outside defcfg, kanata rejects the
        # candidate, and the authored bytes are retained verbatim.
        v1_srv = tmp / "v1-srv"
        v1_etc = tmp / "v1-etc-opt"
        v1_receiver = v1_etc / "kanata-main"
        v1_receiver.mkdir(parents=True)
        v1_frame = BOOTSTRAP.replace(f"{DEVCFG_SENTINEL}\n", "")
        (v1_receiver / "kanata.kbd").write_text(v1_frame)
        render("kanata.srv.pb", env, v1_srv, v1_etc)
        v1_output = v1_receiver / "kanata.kbd"
        if v1_output.read_text() != v1_frame:
            raise AssertionError("the authored v1 frame must survive its first render (bootstrap is write-once)")
        failure = run(str(v1_srv / "kanata-main" / "bin" / "config-remote.mjs"), "put", "kanata/devcfg",
                      str(bt_etc / "kanata-blueturn" / ROSTER_FILE), env=env, check=False)
        if failure.returncode != 1 or "candidate validation failed" not in failure.stderr:
            raise AssertionError(f"devcfg registration against a v1 frame must fail validation:\n{failure.stdout}\n{failure.stderr}")
        if v1_output.read_text() != v1_frame:
            raise AssertionError("the rejected v1 registration must retain the authored frame verbatim")

        # --- forms referenced from mapping: admission flips with the form
        run(str(remote), "put", "kanata/basemap", str(activator), env=env)
        text = output.read_text()
        if "f15 (layer-while-held dial-precision)" not in text:
            raise AssertionError("activator must be admitted once the referenced layer is included")

        # --- parser-enforced pair-disable ordering ------------------------
        run(str(remote), "disable", "kanata/basemap", "20-dial-shifts.base.kbd", env=env)
        text = output.read_text()
        if "lsft (multi" in text or DIAL_MARKER not in text:
            raise AssertionError("disabling the dial basemap stanza alone must leave the include present")
        parse_check(env, output)
        run(str(remote), "enable", "kanata/basemap", "20-dial-shifts.base.kbd", env=env)
        aggregate = output.read_text()
        # wrong order: disabling the include while mappings still reference
        # it (the Shift stanzas and the third-party activator both do)
        failure = run(str(remote), "disable", "kanata/includes", "20-dial.includes.kbd", env=env, check=False)
        if failure.returncode != 1 or "candidate validation failed" not in failure.stderr:
            raise AssertionError(f"disabling a referenced include must fail validation:\n{failure.stdout}\n{failure.stderr}")
        if output.read_text() != aggregate or not (receiver / "kanata/includes.d/20-dial.includes.kbd").is_symlink():
            raise AssertionError("failed disable must retain the manifest and the enabled input link")
        if (receiver / "kanata/includes.d/20-dial.includes.kbd.disabled").exists() or (receiver / "kanata/includes.d/20-dial.includes.kbd.disabled").is_symlink():
            raise AssertionError("failed disable must roll the input rename back (no disabled suffix left)")
        # correct order: every referencing basemap stanza first, then its include
        run(str(remote), "disable", "kanata/basemap", "20-dial-shifts.base.kbd", env=env)
        run(str(remote), "disable", "kanata/basemap", "30-activator.kbd", env=env)
        text = output.read_text()
        if DIAL_MARKER not in text or dial_include not in text:
            raise AssertionError("an include whose referencing mappings are all disabled must stay present and valid")
        parse_check(env, output)
        run(str(remote), "disable", "kanata/includes", "20-dial.includes.kbd", env=env)
        text = output.read_text()
        if "lsft (multi" in text or "f15 (layer-while-held dial-precision)" in text or DIAL_MARKER in text or dial_include in text:
            raise AssertionError("ordered pair-disable must drop the mappings and the include together")
        run(str(remote), "enable", "kanata/includes", "20-dial.includes.kbd", env=env)
        run(str(remote), "enable", "kanata/basemap", "20-dial-shifts.base.kbd", env=env)
        run(str(remote), "enable", "kanata/basemap", "30-activator.kbd", env=env)
        if output.read_text() != aggregate:
            raise AssertionError("re-enabling the pair must restore the prior manifest")

        # --- disable / reinstall / enable persistence --------------------
        run(str(remote), "disable", "kanata/basemap", "10-caps.base.kbd", env=env)
        disabled = receiver / "kanata/basemap.d/10-caps.base.kbd.disabled"
        if not disabled.is_symlink() or CAPS_LINE in output.read_text():
            raise AssertionError("disabled caps must drop out of the manifest")
        run(str(caps / "bin" / "install-kanata.sh"), str(host), env=env)
        if not disabled.is_symlink() or CAPS_LINE in output.read_text():
            raise AssertionError("reinstalling a donor must retain its disabled state")
        run(str(remote), "enable", "kanata/basemap", "10-caps.base.kbd", env=env)
        if disabled.exists() or CAPS_LINE not in output.read_text():
            raise AssertionError("enable must restore the caps mapping")
        aggregate = output.read_text()
        run(str(host / "bin" / "config-assemble.sh"), "--definition", "kanata", "--context", "canonical", "main", env=env)
        if output.read_text() != aggregate:
            raise AssertionError("explicit assembly must be idempotent")
        status = run(str(host / "bin" / "config-status.sh"), "--definition", "kanata", "--context", "canonical", "main", env=env)
        if "main" not in status.stdout:
            raise AssertionError(f"status must report the main recipe:\n{status.stdout}")

        # --- rerender keeps registered inputs ----------------------------
        render("kanata.srv.pb", env, srv, etc_opt)
        if output.read_text() != aggregate:
            raise AssertionError("default rerender with bin execution bypassed must not rewrite the published manifest (materialization alone is exercised)")
        for directory, names in (("kanata/basemap.d", ("10-caps.base.kbd", "20-dial-shifts.base.kbd", "30-activator.kbd", "30-simple.kbd")),
                                 ("kanata/includes.d", ("20-dial.includes.kbd",))):
            present = sorted(path.name for path in (receiver / directory).iterdir())
            if present != list(names):
                raise AssertionError(f"rerender must keep registered inputs ({directory}): {present}")
        spec = json.loads((receiver / "config/kanata/spec.json").read_text())
        if spec["configs"]["main"]["apply"] is not True:
            raise AssertionError("default rerender must keep automatic assembly armed")

        # --- default auto build owns replacement (and adopts) -------------
        # Bypassed materialization left the bytes above; in a full render the
        # automatic no-selection CONFIG build is what replaces the output.
        # With block-in-file the rebuild ADOPTS surrounding authored bytes:
        # a frame-carrying output gains the registered blocks while its own
        # foreign lines survive.
        output.write_text(frame_with_stray())
        run(str(host / "bin/config/build-kanata.sh"), env=env)
        rebuilt = output.read_text()
        if STRAY_NOTE not in rebuilt or CAPS_LINE not in rebuilt or "f16 mlft" in rebuilt:
            raise AssertionError(
                "default (apply:true) automatic build must reassemble the registered blocks "
                f"into the overwritten output, preserving its authored bytes:\n{rebuilt!r}"
            )
        if mode(output) != 0o644:
            raise AssertionError(f"automatic build must keep the output readable (0644), got {oct(mode(output))}")
        assert_manifest_shape(rebuilt, ["10-caps.base.kbd", "20-dial-shifts.base.kbd", "30-activator.kbd", "30-simple.kbd"], ["20-dial.includes.kbd"])
        parse_check(env, output)
        # ...but a frameless (concat-era) output cannot be auto-repaired:
        # without the sentinel the blocks fall outside the base form, kanata
        # rejects the candidate, and the foreign bytes are retained.
        output.write_text(OLD_CONFIG)
        failure = run(str(host / "bin/config/build-kanata.sh"), env=env, check=False)
        if failure.returncode == 0:
            raise AssertionError("automatic build must fail on a frameless output")
        if output.read_text() != OLD_CONFIG:
            raise AssertionError("a failed automatic build must retain the overwritten bytes verbatim")
        if mode(output) != 0o644:
            raise AssertionError(f"failed automatic build must leave the readable mode (0644), got {oct(mode(output))}")
        # restore a frame-carrying output for the preserve section below
        output.write_text(frame_with_stray())
        run(str(host / "bin/config/build-kanata.sh"), env=env)

        # --- preserve fences automatic assembly, not explicit registration
        render("kanata.srv.pb", env, srv, etc_opt, extra=("-e", "KANATA_CONFIG_PRESERVE=True"))
        spec = json.loads((receiver / "config/kanata/spec.json").read_text())
        if spec["configs"]["main"]["apply"] is not False:
            raise AssertionError("KANATA_CONFIG_PRESERVE must compile the recipe to apply=false")
        if output.read_text() != rebuilt or STRAY_NOTE not in output.read_text():
            raise AssertionError("preserve render (bypassed materialization) must retain the published manifest bytes")

        # fenced auto build: the same real no-selection wrapper must NOT
        # replace an overwritten legacy output while the compiled recipe
        # carries apply:false -- this, not the boolean alone, is the fence.
        output.write_text(OLD_CONFIG)
        run(str(host / "bin/config/build-kanata.sh"), env=env)
        if output.read_text() != OLD_CONFIG:
            raise AssertionError(
                "preserve (apply:false) must fence the automatic no-selection build:\n"
                f"expected the overwritten legacy output verbatim, got:\n{output.read_text()!r}"
            )
        if mode(output) != 0o644:
            raise AssertionError(f"fenced auto build must leave the readable mode (0644), got {oct(mode(output))}")

        # explicit selection still rebuilds: a remote put must replace the
        # overwritten output with the registered blocks plus its own stanza
        output.write_text(frame_with_stray())
        run(str(remote), "put", "kanata/basemap", str(under_preserve), env=env)
        text = output.read_text()
        if "f16 mlft" not in text or OLD_CONFIG in text:
            raise AssertionError("explicit selected remote put must still rebuild and replace the overwritten output under preserve")

        # --- final oracle: manifest shape, real parser, byte-stable rebuild
        assert_manifest_shape(text, ["10-caps.base.kbd", "20-dial-shifts.base.kbd", "30-activator.kbd", "30-simple.kbd", "50-under-preserve.kbd"], ["20-dial.includes.kbd"])
        parse_check(env, output)
        run(str(host / "bin" / "config-assemble.sh"), "--definition", "kanata", "--context", "canonical", "main", env=env)
        if output.read_text() != text:
            raise AssertionError("reassembly must be byte-stable (deterministic manifest)")
        if mode(output) != 0o644:
            raise AssertionError(f"published mode must stay 0644, got {oct(mode(output))}")

        # --- adoption: authored frames survive render, registration differs
        # Two independent receiver roots, each seeded by hand with an authored
        # kanata.kbd before its first render (bootstrap is write-once, so the
        # authored bytes are what the receiver must work with). A frame
        # carrying the sentinel gains blocks through a validated registration
        # that preserves every authored line; a frameless concat-era keymap
        # fences registration out (bytes retained).
        for name, body, replaced in (("adopted", ADOPTED_FRAME, True), ("legacy", OLD_CONFIG, False)):
            a_srv = tmp / f"old-srv-{name}"
            a_etc = tmp / f"old-etc-{name}"
            a_receiver = a_etc / "kanata-main"
            a_receiver.mkdir(parents=True)
            authored = a_receiver / "kanata.kbd"
            authored.write_text(body)
            authored.chmod(0o644)
            render("kanata.srv.pb", env, a_srv, a_etc)
            if authored.read_text() != body:
                raise AssertionError(
                    "a bypassed-materialization render must never rewrite an existing authored keymap "
                    "(bootstrap is write-once; a full render's automatic CONFIG assembly owns replacement)"
                )
            if replaced:
                run(str(caps / "bin" / "install-kanata.sh"), str(a_srv / "kanata-main"), env=env)
                final = authored.read_text()
                for authored_line in ("  caps", ";; hand-authored note: adopted by the manifest receiver", SENTINEL):
                    if authored_line not in final:
                        raise AssertionError(f"registration must preserve adopted frame bytes ({authored_line!r}):\n{final}")
                if CAPS_LINE not in final:
                    raise AssertionError("adopted registration must insert the caps mapping")
            else:
                failure = run(str(caps / "bin" / "install-kanata.sh"), str(a_srv / "kanata-main"), env=env, check=False)
                if failure.returncode == 0:
                    raise AssertionError("registration against a frameless keymap must fail")
                final = authored.read_text()
                if final != body:
                    raise AssertionError(
                        "a frameless authored keymap must fence registration out (no sentinel -> kanata "
                        "rejects the candidate):\n"
                        f"expected the authored bytes verbatim, got:\n{final!r}"
                    )
            if mode(authored) != 0o644:
                raise AssertionError(f"authored output mode must stay 0644, got {oct(mode(authored))}")

    assert_unchanged(fence_before, live_fence_snapshot(), "live fence")
    print("ok: kanata CONFIG end-to-end (real installers, real kanata --check + include fence: pass-through "
          "frame, caps + second contributor composition in deterministic block order, include-fence "
          "rejection of missing/relative/empty targets, dial includes-before-mappings across two "
          "transactions with parser-enforced reverse/pair ordering, form-referenced admission, "
          "duplicate/invalid rejection with retained manifest and links, device roster in the devcfg "
          "namespace (inside-defcfg placement, duplicate-defcfg collision rollback, disable/enable "
          "retention), disable/reinstall/enable "
          "persistence, rerender input retention, auto-build adoption of frame-carrying outputs and "
          "refusal of frameless ones, preserve apply-fencing with explicit rebuild, authored-frame "
          "adoption and frameless fencing, 0644 modes, live deployment and user registry untouched)")


if __name__ == "__main__":
    main()
