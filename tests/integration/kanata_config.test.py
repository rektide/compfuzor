#!/usr/bin/env python3
"""Real end-to-end kanata CONFIG receiver regression: donors, assembly, parser.

Companion to kanata_source_services.test.py (which fences the service-level
pieces): this file drives the actual generated contributor installers and the
real config-remote runtime against a fully rendered main receiver, with the
real /usr/local/bin/kanata --check validating every publication. Nothing is
mocked and CONFIG is never reimplemented -- the receiver, the donor
installers, and the runtime binaries are exactly what a deployment would run.

Coverage, in execution order:

- pass-through bootstrap: main alone renders the write-once 0644 keymap
  (defcfg + empty defsrc + empty deflayermap) and it parses;
- Caps registration through kanata-caps.etc.pb's real install-kanata.sh
  (render-time bound producer paths, no runtime $ETC);
- a second independent mapping registered directly through config-remote.mjs
  (the documented third-contributor pattern) composes with Caps, in
  deterministic LC_ALL=C filename order;
- rejection: a duplicate key mapping and a mapping referencing a not-yet
  registered form both fail kanata's own parser, leaving the prior aggregate
  byte-identical, prior input links intact, and no new input link;
- dial registration through kanata-dial.etc.pb's real installer: two separate
  CONFIG transactions publishing kanata/forms (the complete precision layer)
  before the kanata/base Shift mappings that reference it, so the published
  output carries the dial marker line the dial unit's ExecStartPre greps;
- the previously rejected mapping is admitted once the referenced form
  exists (forms referenced from mapping);
- disable/reinstall/enable: disabling an input drops it from the aggregate,
  reinstalling the donor retains the disabled state, enable restores it;
  the documented config-assemble/config-status surface stays idempotent;
- rerender keeps registered inputs: a default main render with bin execution
  bypassed refreshes receiver material without touching registered links or
  the published keymap bytes -- in a full render, aggregate replacement
  belongs to the automatic CONFIG build, proven directly below by running
  the generated no-selection build wrapper over an overwritten legacy
  output (apply:true reassembles the registered aggregate, 0644);
- KANATA_CONFIG_PRESERVE: the compiled recipe flips to apply=false while
  bypassed materialization leaves the published bytes; the same generated
  build wrapper, run without selection, must leave the overwritten legacy
  output untouched (the fenced auto build), yet an explicit selected remote
  put still rebuilds and replaces it;
- adoption: a pre-existing authored kanata.kbd survives a bypassed
  materialization render (bootstrap is write-once) and is only replaced
  afterwards, through a validated Caps registration, with mode 0644
  preserved throughout.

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

BOOTSTRAP = (
    "(defcfg process-unmapped-keys yes)\n"
    "(defsrc)\n"
    "(deflayermap (base))\n"
)

# a plausible legacy authored keymap (the pre-CONFIG inline-Caps shape)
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

CAPS_LINE = "caps (tap-hold 100 100 esc lctl)"
DIAL_MARKER = ";; compfuzor kanata dial publisher enabled"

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
    here is the materialization path (write-once bootstrap, declared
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


def expected_aggregate(receiver: Path) -> str:
    """Concatenation oracle: header + enabled base fragments (filename
    order) + base-end + enabled forms fragments. Mirrors the concat
    processor's contract; every real publication is separately validated by
    kanata --check inside the runtime."""
    def fragments(directory: str) -> str:
        return "".join(
            path.read_text()
            for path in sorted((receiver / directory).iterdir())
            if not path.name.endswith(".disabled")
        )
    return (
        (receiver / "kanata/header.kbd").read_text()
        + fragments("kanata/base.d")
        + (receiver / "kanata/base-end.kbd").read_text()
        + fragments("kanata/forms.d")
    )


def tree_state(path: Path) -> dict[str, str]:
    state: dict[str, str] = {}
    if not path.exists() and not path.is_symlink():
        return state
    for item in sorted(path.rglob("*")):
        if item.is_dir() and not item.is_symlink():
            continue
        state[str(item)] = f"link:{os.readlink(item)}" if item.is_symlink() else sha(item)
    return state


def live_fence_snapshot() -> dict[str, dict[str, str]]:
    snapshot: dict[str, dict[str, str]] = {}
    for name in LIVE_FENCE_DIRS:
        snapshot[name] = tree_state(Path(name))
    for pattern, prefix in ((Path("/etc/systemd/system").glob("kanata*"), "unit"),
                            (Path("/etc/systemd/system").glob("kinata*"), "unit"),
                            (Path("/etc/udev/rules.d").glob("*kanata*"), "udev")):
        for path in pattern:
            snapshot[f"{prefix}:{path}"] = {str(path): f"link:{os.readlink(path)}" if path.is_symlink() else sha(path)}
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
        under_preserve = producers / "50-under-preserve.kbd"
        simple.write_text("f14 mlft\n")
        activator.write_text("f15 (layer-while-held dial-precision)\n")
        duplicate.write_text("caps (tap-hold 200 200 esc lctl)\n")
        under_preserve.write_text("f16 mlft\n")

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
            raise AssertionError(f"main alone must publish the pass-through bootstrap:\n{output.read_text()!r}")
        if mode(output) != 0o644:
            raise AssertionError(f"bootstrap mode must be 0644, got {oct(mode(output))}")
        parse_check(env, output)
        spec = json.loads((receiver / "config/kanata/spec.json").read_text())
        if spec["configs"]["main"]["apply"] is not True or set(spec["remotes"]) != {"base", "forms"}:
            raise AssertionError(f"receiver spec drift: {spec}")

        # --- Caps registration through the real installer ---------------
        run(str(caps / "bin" / "install-kanata.sh"), str(host), env=env)
        link = receiver / "kanata/base.d/10-caps.kbd"
        if not link.is_symlink() or link.resolve() != (caps / "10-caps.kbd").resolve():
            raise AssertionError(f"caps input must link the producer fragment: {link}")
        if output.read_text() != expected_aggregate(receiver):
            raise AssertionError("caps registration must assemble header + fragment + base-end")
        if CAPS_LINE not in output.read_text():
            raise AssertionError("caps mapping missing from published aggregate")
        if mode(output) != 0o644:
            raise AssertionError(f"published mode must stay 0644, got {oct(mode(output))}")

        # --- second independent mapping + deterministic order -----------
        run(str(remote), "put", "kanata/base", str(simple), env=env)
        text = output.read_text()
        if "f14 mlft" not in text:
            raise AssertionError("second independent mapping missing from aggregate")
        if text.index(CAPS_LINE) > text.index("f14 mlft"):
            raise AssertionError("base fragments must assemble in filename order (10-caps before 30-simple)")

        # --- rejection: duplicate key and missing form -------------------
        aggregate = output.read_text()
        inputs = sorted(path.name for path in (receiver / "kanata/base.d").iterdir())
        for fragment in (duplicate, activator):
            failure = run(str(remote), "put", "kanata/base", str(fragment), env=env, check=False)
            if failure.returncode != 1 or "candidate validation failed" not in failure.stderr:
                raise AssertionError(f"invalid fragment must fail kanata validation:\n{fragment}\n{failure.stdout}\n{failure.stderr}")
        if output.read_text() != aggregate:
            raise AssertionError("rejected registration must retain the prior aggregate byte-for-byte")
        if sorted(path.name for path in (receiver / "kanata/base.d").iterdir()) != inputs:
            raise AssertionError("rejected registration must neither add nor remove input links")
        parse_check(env, output)

        # --- dial registration: forms before mappings, two transactions --
        run(str(dial / "bin" / "install-kanata.sh"), str(host), env=env)
        forms_link = receiver / "kanata/forms.d/20-dial-layer.kbd"
        if not forms_link.is_symlink():
            raise AssertionError("dial precision layer must be registered under kanata/forms")
        text = output.read_text()
        for needle in (DIAL_MARKER, "lsft (multi lsft (layer-while-held dial-precision))", "(deflayermap (dial-precision))"):
            if needle not in text:
                raise AssertionError(f"dial contribution missing from aggregate: {needle}")
        if text.index("(deflayermap (dial-precision))") < text.index("lsft (multi"):
            raise AssertionError("forms must follow the base mappings they are referenced from")
        if mode(output) != 0o644:
            raise AssertionError(f"published mode must stay 0644, got {oct(mode(output))}")

        # --- forms referenced from mapping: admission flips with the form
        run(str(remote), "put", "kanata/base", str(activator), env=env)
        text = output.read_text()
        if "f15 (layer-while-held dial-precision)" not in text:
            raise AssertionError("activator must be admitted once the referenced form exists")

        # --- disable / reinstall / enable persistence --------------------
        run(str(remote), "disable", "kanata/base", "10-caps.kbd", env=env)
        disabled = receiver / "kanata/base.d/10-caps.kbd.disabled"
        if not disabled.is_symlink() or CAPS_LINE in output.read_text():
            raise AssertionError("disabled caps must drop out of the aggregate")
        run(str(caps / "bin" / "install-kanata.sh"), str(host), env=env)
        if not disabled.is_symlink() or CAPS_LINE in output.read_text():
            raise AssertionError("reinstalling a donor must retain its disabled state")
        run(str(remote), "enable", "kanata/base", "10-caps.kbd", env=env)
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
            raise AssertionError("default rerender with bin execution bypassed must not rewrite the published keymap (materialization alone is exercised)")
        for directory, names in (("kanata/base.d", ("10-caps.kbd", "20-dial-shifts.kbd", "30-activator.kbd", "30-simple.kbd")),
                                 ("kanata/forms.d", ("20-dial-layer.kbd",))):
            present = sorted(path.name for path in (receiver / directory).iterdir())
            if present != list(names):
                raise AssertionError(f"rerender must keep registered inputs ({directory}): {present}")
        spec = json.loads((receiver / "config/kanata/spec.json").read_text())
        if spec["configs"]["main"]["apply"] is not True:
            raise AssertionError("default rerender must keep automatic assembly armed")

        # --- default auto build owns replacement --------------------------
        # Bypassed materialization left the bytes above; in a full render the
        # automatic no-selection CONFIG build is what replaces the output.
        # Prove it with the real generated wrapper: a foreign legacy output
        # must be reassembled back into the registered aggregate.
        output.write_text(OLD_CONFIG)
        run(str(host / "bin/config/build-kanata.sh"), env=env)
        if output.read_text() != aggregate:
            raise AssertionError(
                "default (apply:true) automatic build must replace an overwritten output "
                "with the registered aggregate:\n"
                f"expected:\n{aggregate!r}\ngot:\n{output.read_text()!r}"
            )
        if mode(output) != 0o644:
            raise AssertionError(f"automatic build must keep the output readable (0644), got {oct(mode(output))}")

        # --- preserve fences automatic assembly, not explicit registration
        render("kanata.srv.pb", env, srv, etc_opt, extra=("-e", "KANATA_CONFIG_PRESERVE=True"))
        spec = json.loads((receiver / "config/kanata/spec.json").read_text())
        if spec["configs"]["main"]["apply"] is not False:
            raise AssertionError("KANATA_CONFIG_PRESERVE must compile the recipe to apply=false")
        if output.read_text() != aggregate:
            raise AssertionError("preserve render (bypassed materialization) must retain the published keymap bytes")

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
        # legacy output with the registered aggregate plus its own fragment
        run(str(remote), "put", "kanata/base", str(under_preserve), env=env)
        text = output.read_text()
        if "f16 mlft" not in text or OLD_CONFIG in text:
            raise AssertionError("explicit selected remote put must still rebuild and replace the overwritten output under preserve")

        # --- final oracle: exact concatenation, real parser --------------
        if output.read_text() != expected_aggregate(receiver):
            raise AssertionError(
                "published aggregate must equal header + ordered base + base-end + forms:\n"
                f"expected:\n{expected_aggregate(receiver)!r}\ngot:\n{output.read_text()!r}"
            )
        parse_check(env, output)
        if mode(output) != 0o644:
            raise AssertionError(f"published mode must stay 0644, got {oct(mode(output))}")

        # --- adoption: authored output survives render, registration replaces
        old_srv = tmp / "old-srv"
        old_etc = tmp / "old-etc-opt"
        old_receiver = old_etc / "kanata-main"
        old_receiver.mkdir(parents=True)
        authored = old_receiver / "kanata.kbd"
        authored.write_text(OLD_CONFIG)
        authored.chmod(0o644)
        render("kanata.srv.pb", env, old_srv, old_etc)
        if authored.read_text() != OLD_CONFIG:
            raise AssertionError(
                "a bypassed-materialization render must never rewrite an existing authored keymap "
                "(bootstrap is write-once; a full render's automatic CONFIG assembly owns replacement)"
            )
        run(str(caps / "bin" / "install-kanata.sh"), str(old_srv / "kanata-main"), env=env)
        if authored.read_text() != expected_aggregate(old_receiver):
            raise AssertionError(
                "adoption through explicit registration must replace the authored keymap with the validated aggregate:\n"
                f"expected:\n{expected_aggregate(old_receiver)!r}\ngot:\n{authored.read_text()!r}"
            )
        if mode(authored) != 0o644:
            raise AssertionError(f"adopted output mode must stay 0644, got {oct(mode(authored))}")

    assert_unchanged(fence_before, live_fence_snapshot(), "live fence")
    print("ok: kanata CONFIG end-to-end (real installers, real kanata --check: pass-through "
          "bootstrap, caps + second contributor composition in deterministic order, dial "
          "forms-before-mappings across two transactions, form-referenced admission, "
          "duplicate/invalid rejection with retained aggregate and links, disable/reinstall/"
          "enable persistence, rerender input retention, preserve apply-fencing with explicit "
          "rebuild, authored-output adoption, 0644 modes, live deployment and user registry untouched)")


if __name__ == "__main__":
    main()
