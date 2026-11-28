#!/usr/bin/env python3
"""Shared image toolkit packaging: isolated renders/mocks, no builds or downloads."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

import pytest


ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent/mkosi-toolkit"
BYPASS = {key: True for key in (
    "USERMODE", "PKGS_BYPASS", "APT_BYPASS", "REPO_BYPASS", "GIT_BYPASS", "MODULES_BYPASS",
    "SYSTEMD_INSTALL_BYPASS", "SYSTEMD_THUNK_BYPASS", "LINKS_BYPASS", "GLOBAL_BINS_BYPASS", "BINS_RUN_BYPASS",
)}


def run(*args, env=None, cwd=ROOT):
    return subprocess.run(args, cwd=cwd, env=env, text=True, capture_output=True)


def executable(path, body):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("#!/bin/sh\nset -eu\n" + body + "\n")
    path.chmod(0o755)


@pytest.fixture(scope="module")
def rendered():
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=SCRATCH) as tmp:
        root = Path(tmp)
        # No package install, repo fetch, service action, or generated bin runs.
        variables = {
            "SRCS_DIR": str(root / "src"), "ETCS_DIR": str(root / "etc"),
            "USERMODE": True, "PKGS_BYPASS": True, "APT_BYPASS": True,
            "REPO_BYPASS": True, "GIT_BYPASS": True, "MODULES_BYPASS": True,
            "SYSTEMD_INSTALL_BYPASS": True, "SYSTEMD_THUNK_BYPASS": True,
            "LINKS_BYPASS": True, "GLOBAL_BINS_BYPASS": True,
            "BINS_RUN_BYPASS": True, "MKOSI_PKGSETS": [],
            "CONSOLE_PKGSETS": [], "DESKTOP_PKGSETS": [],
            "password": "scratch-only-not-a-deployment",
        }
        result = run("ansible-playbook", "-i", "localhost,", "-c", "local",
                     "mkosi.src.pb", "-e", json.dumps(variables))
        assert result.returncode == 0, result.stdout + result.stderr
        yield root, root / "src/mkosi-git", root / "etc/mkosi-git"


def test_shared_include_and_canonical_payloads(rendered):
    _, _, etc = rendered
    for image in ("desktop", "desktop-tree", "disk"):
        conf = (etc / f"mkosi.images/{image}/mkosi.conf").read_text()
        assert "Include=../../mkosi.toolkit" in conf
        assert not (etc / f"mkosi.images/{image}/mkosi.postinst").exists()
        assert not (etc / f"mkosi.images/{image}/mkosi.extra/opt/repart-main").exists()
    for image in ("console", "oci", "vps-seed"):
        assert "mkosi.toolkit" not in (etc / f"mkosi.images/{image}/mkosi.conf").read_text()
    shared = etc / "mkosi.toolkit"
    conf = (shared / "mkosi.conf").read_text()
    for package in ("btrfs-progs", "systemd-repart", "util-linux", "coreutils", "fdisk", "mount", "udev"):
        assert package in conf
    extra = shared / "mkosi.extra"
    assert "systemd-boot-tools" in conf
    for source in (ROOT / "files/seedctl").glob("*.ts"):
        assert (extra / "opt/compfuzor-toolkit/seedctl" / source.name).read_bytes().rstrip() == source.read_bytes().rstrip()
    assert "/opt/compfuzor-toolkit/bin/node" in (extra / "usr/local/bin/seedctl").read_text()
    kit = rendered[1]
    help_result = run(str(kit / "bin/seedctl"), "status", "--help")
    assert help_result.returncode == 0 and "status --live" in help_result.stdout, help_result.stderr
    inventory = run(str(kit / "bin/seedctl"), "discover", "--json")
    assert inventory.returncode == 0, inventory.stderr
    assert json.loads(inventory.stdout)["live"]["mount"]["path"] == "/"
    offline = run(str(kit / "bin/seedctl"), "status", "--disk", "/dev/seedctl-nonexistent-fixture", "--json")
    assert offline.returncode == 0, offline.stderr
    assert json.loads(offline.stdout)["truth"]["espState"] is None
    assert "--until received|ready|selected" in run(str(kit / "bin/seedctl"), "provision", "--help").stdout
    assert "recover finish|restore" in run(str(kit / "bin/seedctl"), "recover", "--help").stdout
    clone = rendered[0] / "fixture-clone"
    (clone / "etc").mkdir(parents=True)
    (clone / "var").mkdir()
    (clone / "etc/passwd").touch()
    identity = run(str(kit / "bin/seedctl"), "identity", "plan", "--root", str(clone), "--json")
    assert identity.returncode == 0, identity.stderr + identity.stdout
    assert json.loads(identity.stdout)["machineId"] == "would-create"
    assert not (clone / "etc/machine-id").exists()
    replicate = run(str(kit / "bin/seedctl"), "replicate", "--dry-run", "--full",
                    "--source", str(clone), "--top", str(clone), "--into", "archive")
    assert replicate.returncode != 0 and "must not overlap" in replicate.stderr
    install_args = ("slot", "install", "--top", str(clone), "--from", str(clone),
                    "--generation", "20260230", "--flavor", "fixture", "--arch", "amd64")
    installed = run(str(kit / "bin/seedctl"), *install_args)
    assert installed.returncode != 0 and "valid YYYYMMDD calendar date" in installed.stderr
    guest = run("node", str(extra / "opt/compfuzor-toolkit/seedctl/cli.ts"), *install_args)
    assert guest.returncode != 0 and "valid YYYYMMDD calendar date" in guest.stderr
    assert "--profile seed-first-install" in run(str(kit / "bin/seedctl"), "slot", "configure", "--help").stdout
    assert "firmware-discoverable" in run(str(kit / "bin/seedctl"), "boot", "stage", "--help").stdout
    assert (extra / "opt/repart-main/bin/repart.ts").read_bytes().rstrip() == (ROOT / "files/repart/repart.ts").read_bytes().rstrip()
    for name in ("slots", "devices", "btrfs", "offline", "repart-args"):
        assert (extra / f"opt/repart-main/etc/slot-lib/{name}.ts").read_bytes().rstrip() == (ROOT / f"files/seedctl/{name}.ts").read_bytes().rstrip()
    guest_repart = run("node", str(extra / "opt/repart-main/bin/repart.ts"), "btrfs-install", str(clone), "20261120", "--from", str(clone))
    assert guest_repart.returncode != 0 and "findmnt --json" in guest_repart.stderr
    for destination in (extra / "opt/repart-main/etc/defs").rglob("*.conf"):
        source = ROOT / "files/repart/defs" / destination.relative_to(extra / "opt/repart-main/etc/defs")
        assert destination.read_bytes().rstrip() == source.read_bytes().rstrip()
    assert len(list((extra / "opt/repart-main/etc/defs").rglob("*.conf"))) == 8
    for name in ("mount-options", "main", "options"):
        assert (extra / f"opt/mount-options/bin/{name}.ts").read_bytes().rstrip() == (ROOT / f"files/mount-options/{name}.ts").read_bytes().rstrip()
    wrapper = extra / "usr/local/bin/mount-options"
    assert "/opt/compfuzor-toolkit/bin/node /opt/mount-options/bin/mount-options.ts" in wrapper.read_text()
    assert run("sh", "-n", str(wrapper)).returncode == 0
    # No desired mount declaration, kernel command line, or remount action.
    assert not list(extra.rglob("fstab.options.json"))
    assert not list(extra.rglob("*compression.sh"))
    for tier in ("desktop", "desktop-tree"):
        assert "compress-etc-fstab" not in (etc / f"provision/mkosi-{tier}").read_text()
    desktop_root = (etc / "mkosi.images/desktop/mkosi.repart/50-root.conf").read_text()
    assert "CopyFiles=/:/" in desktop_root
    assert "Subvolumes=" not in desktop_root
    assert "DefaultSubvolume=" not in desktop_root


def test_independent_repart_playbook_installs_importable_slot_library(tmp_path):
    variables = BYPASS | {"OPTS_DIR": str(tmp_path / "opt"), "ETCS_DIR": str(tmp_path / "etc")}
    result = run("ansible-playbook", "-i", "localhost,", "-c", "local", "repart.opt.pb", "-e", json.dumps(variables))
    assert result.returncode == 0, result.stdout + result.stderr
    cli = tmp_path / "opt/repart-main/bin/repart"
    assert "btrfs-install" in run(str(cli), "--help").stdout
    assert (tmp_path / "opt/repart-main/etc/slot-lib/repart-args.ts").is_file()
    fixture = tmp_path / "not-a-mount"
    fixture.mkdir()
    probe = run(str(cli), "btrfs-install", str(fixture), "20261120", "--from", str(fixture))
    assert probe.returncode != 0 and "findmnt --json" in probe.stderr
    assert not list(fixture.iterdir())


def test_rendered_guest_wrappers_dispatch_in_private_namespace(rendered, tmp_path):
    bwrap = shutil.which("bwrap")
    if not bwrap or run(bwrap, "--ro-bind", "/", "/", "--", "/bin/true").returncode:
        pytest.skip("bubblewrap user mount namespace unavailable")
    _, _, etc = rendered
    extra = etc / "mkosi.toolkit/mkosi.extra"
    opt = tmp_path / "opt"
    shutil.copytree(extra / "opt", opt)
    private_node = opt / "compfuzor-toolkit/bin/node"
    private_node.parent.mkdir(parents=True, exist_ok=True)
    node = (os.environ.get("SEEDCTL_GUEST_TEST_NODE") or run("node", "-p", "process.execPath").stdout.strip())
    private_node.symlink_to(Path(node).resolve(strict=True))
    box = (bwrap, "--ro-bind", "/", "/", "--ro-bind", str(opt), "/opt", "--proc", "/proc", "--")
    wrapper = str(extra / "usr/local/bin/seedctl")
    seed = run(*box, wrapper, "slot", "install", "--top", str(tmp_path), "--from", str(tmp_path),
               "--generation", "20260230", "--flavor", "fixture", "--arch", "amd64")
    assert seed.returncode != 0 and "valid YYYYMMDD calendar date" in seed.stderr
    inv = run(*box, wrapper, "discover", "--json")
    assert inv.returncode == 0 and isinstance(json.loads(inv.stdout)["disks"], list), inv.stderr
    repart = run(*box, "/opt/repart-main/bin/repart", "btrfs-install", str(tmp_path), "20261120", "--from", str(tmp_path))
    assert repart.returncode != 0 and "findmnt --json" in repart.stderr


def test_native_mkosi_resolves_shared_extra_tree_and_postinst(rendered):
    _, _, etc = rendered
    # Use the installed mkosi parser directly. Its CLI resource copier trips
    # over this host's root-only resources/__pycache__, unrelated to config.
    script = """
import json, sys
from pathlib import Path
import mkosi
from mkosi.config import parse_config
_, _, images = parse_config(sys.argv[1:], resources=Path(mkosi.__file__).parent / 'resources')
print(json.dumps([dict(Image=c.image, Packages=c.packages,
    PostInstallationScripts=[str(p) for p in c.postinst_scripts],
    ExtraTrees=[str(t.source) for t in c.extra_trees]) for c in images]))
"""
    result = run("python3", "-c", script, "-C", str(etc),
                 "--dependency", "desktop", "--dependency", "desktop-tree", "--dependency", "disk", "summary")
    assert result.returncode == 0, result.stderr
    # mkosi's real parser must discover the include's conventional extra tree
    # and postinst, not merely accept the Include= spelling.
    configs = json.loads(result.stdout)
    for image in ("desktop", "desktop-tree", "disk"):
        config = next(c for c in configs if c["Image"] == image)
        assert str(etc / "mkosi.toolkit/mkosi.postinst") in config["PostInstallationScripts"]
        assert any(str(etc / "mkosi.toolkit/mkosi.extra") in str(tree) for tree in config["ExtraTrees"])
        assert "systemd-repart" in config["Packages"]


@pytest.mark.parametrize("profiles", [
    ["--profile=btrfs"],
    ["--profile=btrfs,extra"],
    ["--profile=btrfs", "--profile=extra"],
])
def test_native_btrfs_profile_and_no_plain_directory_fallback(rendered, tmp_path, profiles):
    _, _, etc = rendered
    extra = etc / "mkosi.profiles/extra/mkosi.conf"
    extra.parent.mkdir(parents=True, exist_ok=True)
    extra.write_text("[Build]\nIncremental=no\n")
    assert (etc / "mkosi.profiles/btrfs/mkosi.conf").read_text().strip() == "[Build]\nUseSubvolumes=yes"
    script = """
import json, sys
from pathlib import Path
import mkosi
from mkosi.config import parse_config
_, _, images = parse_config(sys.argv[1:], resources=Path(mkosi.__file__).parent / 'resources')
print(json.dumps({c.image: c.use_subvolumes.name for c in images}))
"""
    result = run("python3", "-c", script, "-C", str(etc),
                 *profiles, "--dependency", "console",
                 "--dependency", "desktop-tree", "summary")
    assert result.returncode == 0, result.stderr
    configs = json.loads(result.stdout)
    assert configs["console"] == configs["desktop-tree"] == "enabled"

    # Exercise mkosi's own refusal, not a second subvolume implementation.
    # Mock filesystem detection only: never issue a real subvolume ioctl.
    target = tmp_path / "must-not-become-an-ordinary-directory"
    script = """
import sys
from pathlib import Path
import mkosi.tree as tree
from mkosi.config import ConfigFeature
tree.statfs = lambda _: 0
tree.make_tree(Path(sys.argv[1]), use_subvolumes=ConfigFeature.enabled)
"""
    result = run("python3", "-c", script, str(target))
    assert result.returncode != 0
    assert "not located on a btrfs filesystem" in result.stderr
    assert not target.exists()


@pytest.mark.parametrize("variant", ["desktop", "desktop-tree", "disk", "console"])
def test_image_wrapper_preserves_all_opaque_toolkit_tokens(rendered, variant):
    root, deployment, etc = rendered
    cli = root / "repart-main/bin/repart"
    cli.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(ROOT / "files/repart/repart.ts", cli)
    (cli.parent.parent / "package.json").write_text('{"type":"commonjs"}')
    cli.chmod(0o755)
    mockbin = root / "mock-bin"
    capture = root / f"captured-{variant}"
    executable(mockbin / "mkosi", """
case " $* " in
    *' --json summary '*) printf '%s\\n' "$MKOSI_SUMMARY"; exit ;;
esac
printf '%s\\n' "$@" > "$CAPTURE.args"
while [ "$#" -gt 0 ]; do
    if [ "$1" = -C ]; then shift; cp -a "$1" "$CAPTURE"; exit; fi
    shift
done
exit 9
""")
    is_directory = variant in ("console", "desktop-tree")
    graph = {"Images": [{"Format": "directory" if is_directory else "disk",
                          "ForeignUIDRange": False}]}
    env = os.environ | {"PATH": f"{mockbin}:{os.environ['PATH']}",
                        "REPART_DIR": str(cli.parent.parent), "MKOSI_DATE": "20261105",
                        "CAPTURE": str(capture), "MKOSI_SUMMARY": json.dumps(graph)}
    result = run("bash", str(deployment / "bin/image.sh"), variant, env=env)
    if is_directory and os.geteuid() != 0:
        assert result.returncode != 0
        assert "directory images require native root" in result.stderr
        assert not Path(str(capture) + ".args").exists()
        return
    assert result.returncode == 0, result.stdout + result.stderr
    extra = Path("mkosi.toolkit/mkosi.extra")
    for source in (etc / extra).rglob("*"):
        if source.is_file():
            assert (capture / extra / source.relative_to(etc / extra)).read_bytes() == source.read_bytes()
    assert "@DATE@" not in (capture / "mkosi.images/disk/mkosi.repart/50-root.conf").read_text()
    assert "20261105" in (capture / "mkosi.images/disk/mkosi.repart/50-root.conf").read_text()
    assert "--with-network=yes" in Path(str(capture) + ".args").read_text()
    args = Path(str(capture) + ".args").read_text().splitlines()
    assert ("--profile=btrfs" in args) == (variant in ("console", "desktop-tree"))
    assert "--use-subvolumes=yes" not in args


def test_image_wrapper_checks_added_directory_dependency_before_build(rendered, tmp_path):
    _, deployment, _ = rendered
    scratch = tmp_path / "rendered-config"
    scratch.mkdir()
    cli = tmp_path / "repart/bin/repart"
    executable(cli, f"printf '%s\\n' '{scratch}'")
    mockbin = tmp_path / "bin"
    capture = tmp_path / "commands"
    executable(mockbin / "mkosi", """
printf '%s\\n' "$*" >> "$CAPTURE"
case " $* " in
    *' --dependency custom-dir --json summary '*)
        printf '%s\\n' '{"Images":[{"Format":"oci"},{"Format":"directory","ForeignUIDRange":true}]}' ;;
    *) exit 9 ;;
esac
""")
    env = os.environ | {"PATH": f"{mockbin}:{os.environ['PATH']}",
                        "REPART_DIR": str(cli.parent.parent), "CAPTURE": str(capture)}
    result = run("bash", str(deployment / "bin/image.sh"), "oci", "--dependency", "custom-dir", env=env)
    assert result.returncode != 0
    assert ("directory images require native root" if os.geteuid() else "ForeignUIDRange=no") in result.stderr
    assert len(capture.read_text().splitlines()) == 1
    assert not scratch.exists()


def test_image_wrapper_refuses_stale_overlays_without_deleting_them(rendered):
    _, deployment, etc = rendered
    legacy = etc / "mkosi.images/desktop/mkosi.postinst"
    legacy.write_text("legacy installer\n")
    try:
        result = run("bash", str(deployment / "bin/image.sh"), "desktop")
        assert result.returncode != 0
        assert "retire legacy generated" in result.stderr
        assert legacy.read_text() == "legacy installer\n"
    finally:
        legacy.unlink()


@pytest.mark.parametrize("typescript_ok", [True, False])
def test_postinst_installs_private_runtime_and_rejects_missing_typescript(rendered, tmp_path, typescript_ok):
    _, _, etc = rendered
    mockbin = tmp_path / "bin"
    buildroot = tmp_path / "root"
    buildroot.mkdir()
    log = tmp_path / "commands"
    executable(mockbin / "curl", """
case "$*" in *url_effective*) echo https://github.com/jdx/mise/releases/tag/v2026.1.0 ;; esac
""")
    executable(mockbin / "tar", """
while [ "$1" != -C ]; do shift; done
shift
mkdir -p "$1/mise/bin" "$1/mise/man/man1"
printf 'mock mise\\n' > "$1/mise/bin/mise"
printf 'mock manual\\n' > "$1/mise/man/man1/mise.1"
""")
    executable(mockbin / "mkosi-chroot", """
printf '%s\\n' "$*" >> "$TOOLKIT_LOG"
case "$*" in
    *' where node@26') echo /opt/compfuzor-toolkit/mise/installs/node/26.99.0 ;;
    *--input-type=module-typescript*) [ "$TYPESCRIPT_OK" = yes ] ;;
esac
""")
    env = os.environ | {"PATH": f"{mockbin}:{os.environ['PATH']}",
                       "BUILDROOT": str(buildroot), "ARCHITECTURE": "x86-64",
                       "TOOLKIT_LOG": str(log), "TYPESCRIPT_OK": "yes" if typescript_ok else "no"}
    result = run("sh", str(etc / "mkosi.toolkit/mkosi.postinst"), env=env)
    assert (result.returncode == 0) == typescript_ok, result.stderr
    commands = log.read_text()
    assert "MISE_DATA_DIR=/opt/compfuzor-toolkit/mise" in commands
    assert "install node@26" in commands
    assert "--input-type=module-typescript" in commands
    assert os.readlink(buildroot / "opt/compfuzor-toolkit/bin/node") == "/opt/compfuzor-toolkit/mise/installs/node/26.99.0/bin/node"
    assert os.readlink(buildroot / "usr/local/bin/repart") == "/opt/repart-main/bin/repart"
    assert ("/usr/local/bin/mount-options --help" in commands) == typescript_ok


def test_mount_options_payload_edits_explicit_offline_target_without_fleet_policy(rendered, tmp_path):
    _, _, etc = rendered
    payload = etc / "mkosi.toolkit/mkosi.extra/opt/mount-options/bin/mount-options.ts"
    fstab = tmp_path / "fstab"
    fstab.write_text("LABEL=target / btrfs defaults,compress=lzo 0 0\nLABEL=data /data btrfs defaults 0 0\n")
    spec = tmp_path / "policy.json"
    spec.write_text('{"/":{"assert":["compress=zstd:7"]}}')
    edit = run("node", str(payload), "edit", "--fstab", str(fstab), "--spec", str(spec))
    assert edit.returncode == 0, edit.stderr
    assert fstab.read_text() == "LABEL=target / btrfs defaults,compress=zstd:7 0 0\nLABEL=data /data btrfs defaults 0 0\n"
    report = run("node", str(payload), "status", "--fstab", str(fstab), "--spec", str(spec),
                 env=os.environ | {"FSTAB_OPTIONS_JSON": "/builder/policy/must-not-be-read.json"})
    assert report.returncode == 0, report.stderr
    assert report.stdout.strip() == "/\tOK"


def test_mount_options_machine_seed_payload(tmp_path):
    """Use synthetic runtime archives; verify the playbook payload, not the asset supply chain."""
    root = tmp_path / "seed"
    assets = tmp_path / "assets"
    executable(assets / "node-fixture/bin/node", 'exec node "$@"')
    executable(assets / "mise/bin/mise", 'exit 0')
    (assets / "mise/man/man1").mkdir(parents=True)
    (assets / "mise/man/man1/mise.1").touch()
    node_tar, mise_tar = tmp_path / "node.tar.xz", tmp_path / "mise.tar.gz"
    assert run("tar", "-cJf", str(node_tar), "node-fixture", cwd=assets).returncode == 0
    assert run("tar", "-czf", str(mise_tar), "mise", cwd=assets).returncode == 0
    values = {"seed_root": str(root), "seed_revision": "0123456", "seed_arch": "amd64",
              "seed_node": str(node_tar), "seed_mise": str(mise_tar)}
    rendered = run("ansible-playbook", "-i", "localhost,", "-c", "local", "seed-machine.opt.pb", "-e", json.dumps(values))
    assert rendered.returncode == 0, rendered.stdout + rendered.stderr
    assert (root / "opt/mount-options/README.md").read_text() == "Compfuzor revision 0123456\n"
    wrapper = root / "usr/local/bin/mount-options"
    assert os.access(wrapper, os.X_OK)
    expected = 'exec /opt/compfuzor-toolkit/bin/node /opt/mount-options/bin/mount-options.ts "$@"'
    assert expected in wrapper.read_text()
    # Relocate the two absolute paths for a nonprivileged fixture, then use the
    # rendered wrapper and imports to plan against a native unit.
    wrapper.write_text(wrapper.read_text().replace(" /opt/", f" {root}/opt/"))
    unit = tmp_path / "data.mount"
    unit.write_text("[Mount]\nWhat=tmpfs\nWhere=/data\nType=tmpfs\nOptions=nodev,size=64M\n")
    plan = run(str(wrapper), "plan", "--unit", str(unit), "--unit-path", str(tmp_path), "--assert", "size=32M")
    assert plan.returncode == 0, plan.stderr
    assert plan.stdout.strip() == "data.mount\tnodev,size=64M -> nodev,size=32M"
    assert not (tmp_path / "data.mount.d").exists()
