#!/usr/bin/env python3
"""Shared image toolkit packaging: isolated renders/mocks, no builds or downloads."""

import json
import os
from pathlib import Path
import shutil
import signal
import stat
import subprocess
import tarfile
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


def ansible_render(root, playbook, variables):
    root.mkdir(parents=True, exist_ok=True)
    env = os.environ | {
        "ANSIBLE_HOME": str(root / "ansible"), "TMPDIR": str(root),
        "ANSIBLE_LOCAL_TEMP": str(root / "ansible/local"), "ANSIBLE_REMOTE_TEMP": str(root / "ansible/remote"),
    }
    return run("ansible-playbook", "-i", "localhost,", "-c", "local", playbook,
               "-e", json.dumps(variables), env=env)


def render_mkosi(root, **overrides):
    # Redirect every hierarchy and disable structural links as well as regular
    # LINKS; neither package actions nor generated bins run in this fixture.
    paths = {f"{family}S_DIR": str(root / family.lower()) for family in
             ("SRC", "ETC", "OPT", "SRV", "VAR", "LOG", "SPOOL", "CACHE", "PID", "SHARE")}
    variables = BYPASS | paths | {
        "DIR_LINK_BYPASS": True, "FS_SRCS_BYPASS": True, "ENV_BYPASS": True,
        "MKOSI_PKGSETS": [], "CONSOLE_PKGSETS": [], "DESKTOP_PKGSETS": [],
        "password": "scratch-only-not-a-deployment",
    } | overrides
    result = ansible_render(root, "mkosi.src.pb", variables)
    assert result.returncode == 0, result.stdout[-16000:] + result.stderr
    return root, root / "src/mkosi-git", root / "etc/mkosi-git"


@pytest.fixture(scope="module")
def rendered():
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=SCRATCH, prefix="render with spaces ") as tmp:
        yield render_mkosi(Path(tmp), SWAP_SIZE="5G")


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


def native_configs(etc, *images):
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
    dependencies = [arg for image in images for arg in ("--dependency", image)]
    result = run("python3", "-c", script, "-C", str(etc), *dependencies, "summary")
    assert result.returncode == 0, result.stderr
    return {config["Image"]: config for config in json.loads(result.stdout)}


def test_native_mkosi_resolves_shared_extra_tree_and_postinst(rendered):
    _, _, etc = rendered
    # mkosi's real parser must discover the include's conventional extra tree
    # and postinst, not merely accept the Include= spelling.
    configs = native_configs(etc, "desktop", "desktop-tree", "disk")
    for image in ("desktop", "desktop-tree", "disk"):
        config = configs[image]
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


@pytest.fixture
def seedbuild_fixture(rendered):
    root, deployment, etc = rendered
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        fixture = Path(tmp)
        # Use the same installed layout and explicit PATH pattern as the clean
        # build. Fake only mkosi execution; summary can use native parsing.
        repart = fixture / "host-repart/bin/repart"
        repart.parent.mkdir(parents=True)
        shutil.copy2(ROOT / "files/repart/repart.ts", repart)
        repart.chmod(0o755)
        (repart.parent.parent / "package.json").write_text('{"type":"commonjs"}')
        host_bin = fixture / "host-node/bin"
        host_bin.mkdir(parents=True)
        node = run("node", "-p", "process.execPath").stdout.strip()
        (host_bin / "node").symlink_to(Path(node).resolve(strict=True))
        mock = host_bin / "mkosi"
        mock.write_text('''#!/usr/bin/python3
import json, os, shutil, signal, sys
from pathlib import Path

args = sys.argv[1:]
with open(os.environ["CAPTURE"] + ".args", "a") as log:
    print(json.dumps(args), file=log)
if args[-2:] == ["--json", "summary"]:
    print("mock summary stderr", file=sys.stderr)
    case = os.environ.get("SUMMARY_CASE")
    if case == "exit":
        sys.exit(23)
    if case == "malformed":
        print("not JSON")
        sys.exit(0)
    import mkosi
    from mkosi.config import dump_json, parse_config
    _, tools, images = parse_config(args, resources=Path(mkosi.__file__).parent / 'resources')
    print(dump_json({"Images": [i.to_dict() for i in images], "Tools": tools.to_dict() if tools else None}))
    sys.exit(0)
if os.environ.get("BUILD_FAIL") == "signal":
    os.kill(os.getpid(), signal.SIGTERM)
if os.environ.get("BUILD_FAIL") == "exit":
    sys.exit(29)
shutil.copytree(args[args.index("-C") + 1], os.environ["CAPTURE"])
print("mock mkosi stdout")
print("mock mkosi stderr", file=sys.stderr)
''')
        mock.chmod(0o755)
        capture = fixture / "captured"
        env = {"PATH": f"{host_bin}:/usr/sbin:/usr/bin:/sbin:/bin", "LC_ALL": "C", "TMPDIR": tmp,
               "REPART_DIR": str(repart.parent.parent), "MKOSI_DATE": "20261105", "CAPTURE": str(capture)}
        yield deployment / "bin/seedbuild.ts", etc, capture, env
        assert not list((repart.parent.parent / "var").glob("seedbuild-*"))


@pytest.mark.parametrize(("variant", "flags"), [
    ([], ["--repart-offline=yes"]),
    (["vps-seed"], ["--dependency", "vps-seed", "--repart-offline=yes"]),
    (["desktop"], ["--dependency", "desktop", "--with-network=yes", "--repart-offline=yes"]),
    (["disk"], ["--dependency", "disk", "--with-network=yes"]),
])
def test_seedbuild_preserves_all_opaque_toolkit_tokens(seedbuild_fixture, rendered, variant, flags):
    cli, etc, capture, env = seedbuild_fixture
    _, deployment, _ = rendered
    assert cli.read_bytes() == (ROOT / "files/mkosi/seedbuild.ts").read_bytes()
    assert stat.S_IMODE(cli.stat().st_mode) == 0o755
    assert not (cli.parent / "image.sh").exists()
    assert not (deployment / "etc").exists()
    config = cli.with_name("mkosi-paths.json")
    assert json.loads(config.read_text()) == {"work": str(deployment), "etc": str(etc), "swap": "5G"}
    assert stat.S_IMODE(config.stat().st_mode) == 0o644
    native = ["--output-directory", str(capture.with_name("other output")), "--profile=extra",
              "--environment=KEY=value with spaces"]
    result = run(str(cli), "build", *variant, "--", *native, env=env)
    assert result.returncode == 0, result.stdout + result.stderr
    assert result.stdout == "mock mkosi stdout\n"
    assert "mock summary stderr" in result.stderr and "mock mkosi stderr" in result.stderr
    summary, build = map(json.loads, Path(f"{capture}.args").read_text().splitlines())
    assert summary == [*build, "--json", "summary"]
    assert build == ["-f", "-C", build[2], *flags, *native]
    assert not Path(build[2]).exists()
    extra = Path("mkosi.toolkit/mkosi.extra")
    for source in (etc / extra).rglob("*"):
        if source.is_file():
            assert (capture / extra / source.relative_to(etc / extra)).read_bytes() == source.read_bytes()
    defs = Path("mkosi.images/disk/mkosi.repart")
    assert "20261105" in (capture / defs / "50-root.conf").read_text()
    assert "@DATE@" in (etc / defs / "50-root.conf").read_text()
    assert "5G" in (capture / defs / "20-swap.conf").read_text()
    assert "@SWAP@" in (etc / defs / "20-swap.conf").read_text()


def test_seedbuild_checks_added_directory_dependency_before_build(seedbuild_fixture):
    cli, etc, capture, env = seedbuild_fixture
    custom = etc / "mkosi.images/custom-dir.conf"
    custom.write_text("[Output]\nFormat=directory\nOutput=custom with spaces\n")
    try:
        # ForeignUIDRange is main-only in current mkosi. When running this
        # fixture as root, make the main image a foreign directory as well.
        native = [] if os.geteuid() else ["--format=directory", "--foreign-uid-range=yes"]
        result = run(str(cli), "build", "oci", "--", *native, "--dependency", "custom-dir", env=env)
        assert result.returncode == 1
        assert "directory images require native root" in result.stderr or "ForeignUIDRange=no" in result.stderr
        summary, = map(json.loads, Path(f"{capture}.args").read_text().splitlines())
        assert summary[-4:] == ["--dependency", "custom-dir", "--json", "summary"]
        assert custom.is_file()
    finally:
        custom.unlink()


@pytest.mark.parametrize(("options", "status", "commands"), [
    ({"SUMMARY_CASE": "exit"}, 23, 1),
    ({"SUMMARY_CASE": "malformed"}, 1, 1),
    ({"BUILD_FAIL": "exit"}, 29, 2),
    ({"BUILD_FAIL": "signal"}, -signal.SIGTERM, 2),
])
def test_seedbuild_refuses_failed_native_commands(seedbuild_fixture, options, status, commands):
    cli, etc, capture, env = seedbuild_fixture
    conf = (etc / "mkosi.conf").read_bytes()
    result = run(str(cli), "build", env=env | options)
    assert result.returncode == status, result.stderr
    assert result.stdout == "" and not capture.exists()
    calls = list(map(json.loads, Path(f"{capture}.args").read_text().splitlines()))
    assert len(calls) == commands
    assert not Path(calls[0][2]).exists()
    assert (etc / "mkosi.conf").read_bytes() == conf


def test_seedbuild_refuses_stale_overlays_and_bad_cli(seedbuild_fixture):
    cli, etc, capture, env = seedbuild_fixture
    config = cli.with_name("mkosi-paths.json")
    original = config.read_bytes()
    config.unlink()
    try:
        assert run(str(cli), "build", "--help", env=env).returncode == 0
        assert run(str(cli), "--help", env=env).returncode == 0
        for args in (["build", "--dependency", "oci"], ["build", "oci", "disk"], ["publish"]):
            assert run(str(cli), *args, env=env).returncode == 2
        config.write_text('{"work":"relative","etc":"/scratch","swap":"5G","unexpected":true}')
        result = run(str(cli), "build", env=env)
        assert result.returncode == 1 and "expected absolute" in result.stderr
    finally:
        config.write_bytes(original)
    legacy = etc / "mkosi.images/desktop/mkosi.postinst"
    legacy.write_text("legacy installer\n")
    try:
        result = run(str(cli), "build", "desktop", env=env)
        assert result.returncode == 1 and "retire legacy generated" in result.stderr
        assert legacy.read_text() == "legacy installer\n"
        assert not Path(f"{capture}.args").exists()
    finally:
        legacy.unlink()


@pytest.mark.parametrize("bypass", ["BINS_BYPASS", "ETC_BYPASS", "FS_BYPASS"])
def test_seedbuild_respects_render_bypass(tmp_path, bypass):
    alternate_bins = tmp_path / "custom bins"
    etc = tmp_path / "etc/mkosi-git"
    render_mkosi(tmp_path, ETC=str(etc), BINS_DIR=str(alternate_bins), **{bypass: True})
    assert not (alternate_bins / "mkosi-paths.json").exists()
    assert not (alternate_bins / "image.sh").exists()
    assert (alternate_bins / "seedbuild.ts").exists() == (bypass != "BINS_BYPASS")
    assert (etc / "mkosi.toolkit").exists() == (bypass == "BINS_BYPASS")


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


def machine_seed_args(root):
    """Synthetic runtime archives only: test packaging, not asset acquisition."""
    assets = root / "assets"
    executable(assets / "node-fixture/bin/node", 'exec node "$@"')
    executable(assets / "mise/bin/mise", 'exit 0')
    (assets / "mise/man/man1").mkdir(parents=True)
    (assets / "mise/man/man1/mise.1").touch()
    node_tar, mise_tar = root / "node.tar.xz", root / "mise.tar.gz"
    assert run("tar", "-cJf", str(node_tar), "node-fixture", cwd=assets).returncode == 0
    assert run("tar", "-czf", str(mise_tar), "mise", cwd=assets).returncode == 0
    return {"seed_revision": "0123456", "seed_arch": "amd64",
            "seed_node": str(node_tar), "seed_mise": str(mise_tar)}


@pytest.fixture(scope="module")
def machine_seed():
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=SCRATCH) as tmp:
        tmp = Path(tmp)
        root = tmp / "seed"
        root.mkdir()
        result = ansible_render(tmp, "seed-machine.opt.pb", machine_seed_args(tmp) | {"seed_root": str(root)})
        assert result.returncode == 0, result.stdout + result.stderr
        yield root


def test_mount_options_machine_seed_payload(machine_seed):
    root = machine_seed
    assert (root / "opt/mount-options/README.md").read_text() == "Compfuzor revision 0123456\n"
    wrapper = root / "usr/local/bin/mount-options"
    assert os.access(wrapper, os.X_OK)
    expected = 'exec /opt/compfuzor-toolkit/bin/node /opt/mount-options/bin/mount-options.ts "$@"'
    assert expected in wrapper.read_text()
    # Relocate the two absolute paths for a nonprivileged fixture, then use the
    # rendered wrapper and imports to plan against a native unit.
    with tempfile.TemporaryDirectory(dir=SCRATCH) as tmp:
        tmp = Path(tmp)
        entry = tmp / "mount-options"
        entry.write_text(wrapper.read_text().replace(" /opt/", f" {root}/opt/"))
        entry.chmod(0o755)
        unit = tmp / "data.mount"
        unit.write_text("[Mount]\nWhat=tmpfs\nWhere=/data\nType=tmpfs\nOptions=nodev,size=64M\n")
        plan = run(str(entry), "plan", "--unit", str(unit), "--unit-path", str(tmp), "--assert", "size=32M")
        assert plan.returncode == 0, plan.stderr
        assert plan.stdout.strip() == "data.mount\tnodev,size=64M -> nodev,size=32M"
        assert not (tmp / "data.mount.d").exists()


def test_common_payload_in_both_staging_roots(rendered, machine_seed):
    _, deployment, etc = rendered
    generic = etc / "mkosi.toolkit/mkosi.extra"
    defs = "opt/repart-main/etc/defs"
    generic_defs = {
        "universal.d/00-grub.conf", "universal.d/10-esp.conf", "universal.d/20-swap.conf", "universal.d/50-root.conf",
        "format.d/50-root.conf", "seed.d/10-esp.conf", "seed.d/50-root.conf", "bdr.d/50-root.conf",
    }
    extra_defs = {f"btrfs-{group}.d/{file}" for group in ("bdr", "simple") for file in ("00-grub.conf", "90-swap.conf")}

    def regular(path, mode):
        perms = path.lstat().st_mode
        assert stat.S_ISREG(perms), path
        assert stat.S_IMODE(perms) == mode, path
        return path.read_bytes()

    for root, seed in ((generic, False), (machine_seed, True)):
        file_mode = 0o644 if seed else 0o660
        sources = ROOT / "files"
        seedctl = root / "opt/compfuzor-toolkit/seedctl"
        for source in (sources / "seedctl").rglob("*"):
            if source.is_file():
                mode = 0o755 if not seed and source.stat().st_mode & 0o111 else 0o644
                assert regular(seedctl / source.relative_to(sources / "seedctl"), mode) == source.read_bytes()
        assert stat.S_IMODE(seedctl.stat().st_mode) == (0o755 if seed else 0o770)
        repart = root / "opt/repart-main"
        assert regular(repart / "bin/repart.ts", 0o644 if seed else 0o755) == (sources / "repart/repart.ts").read_bytes()
        for name in ("slots", "btrfs", "devices", "offline", "repart-args"):
            assert regular(repart / f"etc/slot-lib/{name}.ts", file_mode) == (sources / f"seedctl/{name}.ts").read_bytes()
        for name in ("mount-options", "main", "options"):
            assert regular(root / f"opt/mount-options/bin/{name}.ts", file_mode) == (sources / f"mount-options/{name}.ts").read_bytes()
        for path, scope in ((repart, "commonjs"), (repart / "etc/slot-lib", "module")):
            assert regular(path / "package.json", file_mode) == f'{{"type":"{scope}"}}'.encode()

        definition_set = {str(p.relative_to(root / defs)) for p in (root / defs).rglob("*") if p.is_file()}
        assert definition_set == (generic_defs | extra_defs if seed else generic_defs)
        for name in definition_set:
            assert regular(root / defs / name, file_mode) == (sources / "repart/defs" / name).read_bytes()

        wrappers = {
            "usr/local/bin/seedctl": "compfuzor-toolkit/seedctl/cli.ts",
            "usr/local/bin/mount-options": "mount-options/bin/mount-options.ts",
            "opt/repart-main/bin/repart": "repart-main/bin/repart.ts",
        }
        if seed:
            wrappers["usr/local/bin/repart"] = "repart-main/bin/repart.ts"
        for name, script in wrappers.items():
            assert regular(root / name, 0o755) == f'#!/bin/sh\nexec /opt/compfuzor-toolkit/bin/node /opt/{script} "$@"\n'.encode()

    public_repart = generic / "usr/local/bin/repart"
    assert not public_repart.exists() and not public_repart.is_symlink()
    assert (machine_seed / "opt/compfuzor-toolkit/bin/node").readlink() == Path("../runtime/bin/node")
    assert not (generic / "opt/compfuzor-toolkit/bin/node").exists()
    assert {p.name for p in (machine_seed / "usr/local/bin").iterdir()} == {"seedctl", "repart", "mount-options", "mise"}
    assert (generic / "usr/local/bin/identity.sh").is_file()
    assert len(list((generic / "usr/local/bin").glob("bdr-*"))) == 4
    readme = (deployment / "README.md").read_text()
    assert "seed-machine.opt.pb" in readme and "mkosi.toolkit/" in readme

    # Check the same tar roots that prepare packs and the installer selects.
    archive = machine_seed.parent / "machine-seed.tar"
    result = run("tar", "--numeric-owner", "--owner=0", "--group=0", "-cf", str(archive),
                 "-C", str(machine_seed), "opt", "usr/local")
    assert result.returncode == 0, result.stderr
    with tarfile.open(archive) as tar:
        packages = {"compfuzor-toolkit", "repart-main", "mount-options"}
        assert {p.name.split("/")[1] for p in tar if p.name.startswith("opt/")} == packages
        for package in packages:
            assert tar.extractfile(f"opt/{package}/README.md").read() == b"Compfuzor revision 0123456\n"
        assert tar.getmember("opt/compfuzor-toolkit/bin/node").linkname == "../runtime/bin/node"
        assert tar.getmember("usr/local/share/man/man1/mise.1").isfile()
        assert all(tar.getmember(f"usr/local/bin/{name}").isfile() for name in ("seedctl", "repart", "mount-options", "mise"))


def test_seed_tree_does_not_include_generic_payload(tmp_path):
    _, deployment, etc = render_mkosi(tmp_path, MKOSI_SEED_TREE=True, ETC_PROP={"mode": "0700"})
    assert not (deployment / "etc").exists()
    tree = etc / "mkosi.images/desktop-tree"
    assert "mkosi.toolkit" not in (tree / "mkosi.conf").read_text()
    assert "Include=../../mkosi.toolkit" in (etc / "mkosi.images/desktop/mkosi.conf").read_text()
    assert not (tree / "mkosi.extra").exists()
    assert not (tree / "mkosi.postinst").exists()
    configs = native_configs(etc, "desktop", "desktop-tree")
    assert {"systemd-boot-efi", "systemd-repart", "btrfs-progs", "util-linux"} <= set(configs["desktop-tree"]["Packages"])
    assert not any("mkosi.toolkit" in item for key in ("PostInstallationScripts", "ExtraTrees") for item in configs["desktop-tree"][key])
    assert any("mkosi.toolkit" in item for item in configs["desktop"]["ExtraTrees"])
    # Seed prepare still copies a host repart from the separate ETC render.
    repart = etc / "mkosi.toolkit/mkosi.extra/opt/repart-main"
    assert (repart / "bin/repart.ts").is_file()
    assert stat.S_IMODE((repart / "etc/slot-lib/slots.ts").stat().st_mode) == 0o700
    assert stat.S_IMODE((repart / "etc/slot-lib").stat().st_mode) == 0o700


@pytest.mark.parametrize("overrides", [
    {"ETC_BYPASS": True}, {"FS_BYPASS": True}, {"DIR_BYPASS": True},
    {"DIRSET": ["opt", "srv", "var", "log", "spool", "cache", "src", "pid", "share"]},
])
def test_static_toolkit_respects_etc_bypass(tmp_path, overrides):
    # Skipping the ETC hierarchy also skips computing the ETC fact. The
    # framework eagerly evaluates unrelated bins even with BINS_BYPASS, so
    # declare the scratch path without enabling the ETC file writer.
    _, _, etc = render_mkosi(tmp_path, ETC=str(tmp_path / "etc/mkosi-git"), BINS_BYPASS=True, **overrides)
    assert not (etc / "mkosi.toolkit").exists()


@pytest.mark.parametrize("case", ["missing", "empty", "root", "absent", "file", "symlink"])
def test_machine_seed_rejects_invalid_staging_root(tmp_path, case):
    target = tmp_path / "target"
    target.mkdir()
    link = tmp_path / "link"
    link.symlink_to(target, target_is_directory=True)
    file = tmp_path / "file"
    file.touch()
    candidates = {"empty": "", "root": "/", "absent": str(tmp_path / "absent"),
                  "file": str(file), "symlink": str(link) + "/"}
    variables = {"seed_revision": "0123456", "seed_arch": "amd64"}
    if case in candidates:
        variables["seed_root"] = candidates[case]
    result = ansible_render(tmp_path, "seed-machine.opt.pb", variables)
    assert result.returncode != 0, result.stdout
    assert "toolkit_root" in result.stdout + result.stderr
    assert not list(target.iterdir()) and not (tmp_path / "absent").exists()
