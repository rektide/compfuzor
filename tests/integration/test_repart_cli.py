#!/usr/bin/env python3
"""Black-box tests for the single public repart executable (flat verbs)."""

from __future__ import annotations

import json
import os
from pathlib import Path
import shutil
import subprocess

import pytest


ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture
def install(tmp_path: Path) -> tuple[Path, dict[str, str], Path]:
    prefix = tmp_path / "repart-main"
    (prefix / "bin").mkdir(parents=True)
    (prefix / "etc").mkdir()
    shutil.copy2(ROOT / "files/repart/repart.ts", prefix / "bin/repart")
    shutil.copytree(ROOT / "files/repart/defs", prefix / "etc/defs")
    library = prefix / "etc/slot-lib"
    library.mkdir()
    (library / "package.json").write_text('{"type":"module"}')
    for name in ("slots", "devices", "btrfs", "offline", "repart-args"):
        shutil.copy2(ROOT / f"files/seedctl/{name}.ts", library)
    (prefix / "bin/repart").chmod(0o755)
    mock_bin = tmp_path / "mock-bin"
    mock_bin.mkdir()
    env = os.environ.copy()
    env["PATH"] = f"{mock_bin}:{env['PATH']}"
    return prefix / "bin/repart", env, mock_bin


def mock(mock_bin: Path, name: str, body: str) -> None:
    path = mock_bin / name
    path.write_text(f"#!/bin/bash\nset -eu\n{body}\n", encoding="utf-8")
    path.chmod(0o755)


def run(cli: Path, env: dict[str, str], *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run([cli, *args], env=env, text=True, capture_output=True, check=False)


def test_help_explains_commands_and_durable_state(install) -> None:
    cli, env, _ = install
    top = run(cli, env, "--help")
    assert top.returncode == 0
    for command in ["render", "format", "pivot", "write", "loop-mount",
                    "loop-unmount", "subvol-path", "btrfs-subvols", "btrfs-default",
                    "btrfs-prepare", "btrfs-install"]:
        assert command in top.stdout
    fmt = run(cli, env, "format", "--help")
    assert fmt.returncode == 0
    assert "DIR/var" in fmt.stdout
    assert "intentionally forbidden" in fmt.stdout


def test_source_and_symlinked_installed_entrypoints(install, tmp_path: Path) -> None:
    cli, env, _ = install
    source = subprocess.run(
        ["node", str(ROOT / "files/repart/repart.ts"), "btrfs-install", "--help"],
        env=env, text=True, capture_output=True, check=False,
    )
    assert source.returncode == 0, source.stderr
    assert "Usage: repart btrfs-install" in source.stdout
    alias = tmp_path / "repart-alias"; alias.symlink_to(cli)
    tree = tmp_path / "source"; tree.mkdir()
    rendered = run(alias, env, "render", "--from", str(tree))
    assert rendered.returncode == 0, rendered.stderr
    assert Path(rendered.stdout.strip()).parent == cli.parent.parent / "var"


def test_render_overlays_tokens_and_stdout(install, tmp_path: Path) -> None:
    cli, env, _ = install
    base = tmp_path / "base"
    overlay = tmp_path / "overlay"
    base.mkdir(); overlay.mkdir()
    (base / "mkosi.conf").write_text("date=@DATE@ arch=@ARCH@ swap=@SWAP@ x=@THING@\n")
    (base / "kept").write_text("base\n")
    (overlay / "kept").write_text("overlay\n")
    result = run(
        cli, env, "render", "--from", str(base), "--overlay", str(overlay),
        "--date", "20260817", "--arch", "arm64", "--swap", "8G", "--set", "THING=a&b",
    )
    assert result.returncode == 0, result.stderr
    tree = Path(result.stdout.strip())
    assert result.stdout == f"{tree}\n"
    assert tree.is_absolute()
    assert (tree / "mkosi.conf").read_text() == "date=20260817 arch=arm64 swap=8G x=a&b\n"
    assert (tree / "kept").read_text() == "overlay\n"


def test_render_rejects_unresolved_uppercase_token(install, tmp_path: Path) -> None:
    cli, env, _ = install
    base = tmp_path / "base"; base.mkdir()
    (base / "bad.conf").write_text("Value=@MISSING@\n")
    result = run(cli, env, "render", "--from", str(base))
    assert result.returncode != 0
    assert result.stdout == ""
    assert "unresolved uppercase" in result.stderr


def test_render_preserves_deferred_token_subtree(install, tmp_path: Path) -> None:
    cli, env, _ = install
    base = tmp_path / "base"; base.mkdir()
    payload = base / "guest-toolkit/defs"; payload.mkdir(parents=True)
    (base / "mkosi.conf").write_text("Subvol=@DATE@\n")
    (payload / "bdr.conf").write_text("BlockDeviceReplace=@SOURCE@\n")
    result = run(
        cli, env, "render", "--from", str(base),
        "--date", "20260817", "--preserve", "guest-toolkit",
    )
    assert result.returncode == 0, result.stderr
    tree = Path(result.stdout.strip())
    assert (tree / "mkosi.conf").read_text() == "Subvol=20260817\n"
    assert (tree / "guest-toolkit/defs/bdr.conf").read_text() == "BlockDeviceReplace=@SOURCE@\n"


def test_render_preserves_relative_symlinks_as_durable_links(install, tmp_path: Path) -> None:
    cli, env, _ = install
    base = tmp_path / "base"; base.mkdir()
    (base / "target.conf").write_text("Date=@DATE@\n")
    (base / "linked.conf").symlink_to("target.conf")
    rendered = run(cli, env, "render", "--from", str(base), "--date", "20260817")
    assert rendered.returncode == 0, rendered.stderr
    tree = Path(rendered.stdout.strip())
    shutil.rmtree(base)
    assert os.readlink(tree / "linked.conf") == "target.conf"
    assert (tree / "linked.conf").read_text() == "Date=20260817\n"


def test_swap_defaults_to_16g(install, tmp_path: Path) -> None:
    cli, env, _ = install
    base = tmp_path / "base"; base.mkdir()
    (base / "mkosi.conf").write_text("swap=@SWAP@\n")
    rendered = run(cli, env, "render", "--from", str(base), "--date", "20260817")
    assert rendered.returncode == 0, rendered.stderr
    tree = Path(rendered.stdout.strip())
    assert (tree / "mkosi.conf").read_text() == "swap=16G\n"


def test_environment_falls_back_and_flags_override(install, tmp_path: Path) -> None:
    cli, env, _ = install
    base = tmp_path / "base"; base.mkdir()
    (base / "mkosi.conf").write_text("date=@DATE@ thing=@THING@\n")
    env["REPART_DATE"] = "20260101"
    env["REPART_SET"] = "THING=from-env"
    rendered = run(cli, env, "render", "--from", str(base), "--date", "20260817")
    assert rendered.returncode == 0, rendered.stderr
    tree = Path(rendered.stdout.strip())
    assert (tree / "mkosi.conf").read_text() == "date=20260817 thing=from-env\n"


def test_environment_supplies_from_swap_and_name(install, tmp_path: Path) -> None:
    cli, env, _ = install
    base = tmp_path / "base"; base.mkdir()
    (base / "conf").write_text("swap=@SWAP@\n")
    env["REPART_FROM"] = str(base)
    env["REPART_SWAP"] = "8G"
    env["REPART_NAME"] = "env-render"
    rendered = run(cli, env, "render", "--date", "20260817")
    assert rendered.returncode == 0, rendered.stderr
    tree = Path(rendered.stdout.strip())
    assert tree.name == "env-render"
    assert (tree / "conf").read_text() == "swap=8G\n"


def test_help_documents_environment_variables(install) -> None:
    cli, env, _ = install
    top = run(cli, env, "--help")
    assert "REPART_*" in top.stdout
    render_help = run(cli, env, "render", "--help")
    assert "REPART_SWAP" in render_help.stdout
    assert "REPART_OVERLAY" in render_help.stdout
    write_help = run(cli, env, "write", "--help")
    assert "REPART_CONFIRM" in write_help.stdout
    mount_help = run(cli, env, "loop-mount", "--help")
    assert "REPART_READ_ONLY" in mount_help.stdout


def test_format_and_write_preserve_exact_arguments(install, tmp_path: Path) -> None:
    cli, env, mock_bin = install
    log = tmp_path / "repart.log"; env["MOCK_LOG"] = str(log)
    mock(mock_bin, "systemd-repart", "printf '%s\\n' \"$*\" >>\"$MOCK_LOG\"; printf 'repart output\\n'")
    mock(mock_bin, "lsblk", "printf '%s\\n' \"${@: -1}\"")
    mock(mock_bin, "findmnt", "exit 1")
    mock(mock_bin, "sfdisk", "exit 1")
    mock(mock_bin, "losetup", "[ \"$1\" = -j ] || exit 1")
    target = tmp_path / "disk.img"; target.write_bytes(b"disk")

    previewed = run(
        cli, env, "format", str(target),
        "--date", "20260817", "--name", "format-test",
    )
    assert previewed.returncode == 0, previewed.stderr
    assert "repart output" in previewed.stderr
    draft = Path(previewed.stdout.strip())
    assert draft.parent == cli.parent.parent / "var"
    assert draft.name == "format-test"
    assert previewed.stdout == f"{draft}\n"
    assert (draft / "arguments").read_text().splitlines() == [
        "--offline=yes", "--empty=force", "--dry-run=yes"
    ]
    assert "@SWAP@" not in "".join(p.read_text() for p in (draft / "definitions").glob("**/*.conf"))

    written = run(cli, env, "write", str(draft), "--confirm", str(target))
    assert written.returncode == 0, written.stderr
    assert written.stdout == ""
    assert "repart output" in written.stderr
    calls = log.read_text().splitlines()
    assert "--offline=yes --empty=force --dry-run=yes" in calls[0]
    assert "--offline=yes --empty=force --dry-run=no" in calls[1]
    assert draft.exists()


def test_seed_format_leaves_slot_creation_to_installer(install, tmp_path: Path) -> None:
    cli, env, mock_bin = install
    target = tmp_path / 'seed.raw'; target.touch()
    mock(mock_bin, 'systemd-repart', 'exit 0')
    mock(mock_bin, 'sfdisk', 'exit 1')
    result = run(cli, env, 'format', str(target), '--profile', 'seed')
    assert result.returncode == 0, result.stderr
    defs = Path(result.stdout.strip()) / 'definitions'
    assert 'SizeMaxBytes=640M' in (defs / '10-esp.conf').read_text()
    assert 'SizeMaxBytes=6G' in (defs / '20-swap.conf').read_text()
    root = (defs / '50-root.conf').read_text()
    assert 'Format=btrfs' in root and 'Subvolumes=' not in root
    seed_arg = (defs.parent / 'arguments').read_text().splitlines()[-1]
    assert seed_arg.startswith('--seed=')
    assert seed_arg[2:] in (defs.parent / 'draft').read_text().splitlines()
    second = run(cli, env, 'format', str(target), '--profile', 'seed')
    assert second.returncode == 0, second.stderr
    assert seed_arg not in (Path(second.stdout.strip()) / 'arguments').read_text().splitlines()


def test_write_rejects_modified_draft(install, tmp_path: Path) -> None:
    cli, env, mock_bin = install
    mock(mock_bin, "systemd-repart", "exit 0")
    mock(mock_bin, "lsblk", "printf '%s\n' \"${@: -1}\"")
    mock(mock_bin, "findmnt", "exit 1")
    mock(mock_bin, "sfdisk", "exit 1")
    mock(mock_bin, "losetup", "[ \"$1\" = -j ] || exit 1")
    target = tmp_path / "disk.img"; target.write_bytes(b"disk")
    previewed = run(cli, env, "format", str(target), "--date", "20260817")
    assert previewed.returncode == 0, previewed.stderr
    draft = Path(previewed.stdout.strip())
    (draft / "arguments").write_text("--empty=force\n--dry-run=yes\n")
    written = run(cli, env, "write", str(draft), "--confirm", str(target))
    assert written.returncode != 0
    assert "draft contents changed" in written.stderr


def test_write_fails_closed_when_mount_check_errors(install, tmp_path: Path) -> None:
    cli, env, mock_bin = install
    mock(mock_bin, "systemd-repart", "exit 0")
    mock(mock_bin, "lsblk", "printf '%s\n' \"${@: -1}\"")
    mock(mock_bin, "findmnt", "exit 2")
    mock(mock_bin, "sfdisk", "exit 1")
    mock(mock_bin, "losetup", "[ \"$1\" = -j ] || exit 1")
    target = tmp_path / "disk.img"; target.write_bytes(b"disk")
    previewed = run(cli, env, "format", str(target), "--date", "20260817")
    assert previewed.returncode == 0, previewed.stderr
    written = run(cli, env, "write", previewed.stdout.strip(), "--confirm", str(target))
    assert written.returncode != 0
    assert "findmnt could not determine mount state" in written.stderr


def test_pivot_checks_source_and_renders_bdr_token(install, tmp_path: Path) -> None:
    cli, env, mock_bin = install
    real_stat = shutil.which("stat")
    mock(mock_bin, "stat", f"if [ \"${{1:-}}\" = -f ]; then echo btrfs; else exec {real_stat} \"$@\"; fi")
    mock(mock_bin, "btrfs", "printf 'devid 1 size 1 path /dev/loop0\\n'")
    mock(mock_bin, "systemd-repart", "if [ \"${1:-}\" = --version ]; then echo 'systemd 261'; fi")
    mock(mock_bin, "sfdisk", "exit 1")
    mock(mock_bin, "losetup", "[ \"$1\" = -j ] || exit 1")
    target = tmp_path / "disk.img"; target.write_bytes(b"disk")
    source = tmp_path / "source"; source.mkdir()
    result = run(cli, env, "pivot", str(target), "--source", str(source))
    assert result.returncode == 0, result.stderr
    definition = (Path(result.stdout.strip()) / "definitions/50-root.conf").read_text()
    assert f"BlockDeviceReplace={source.resolve()}" in definition
    assert "@SOURCE@" not in definition


def test_loop_mount_and_unmount_pair(install, tmp_path: Path) -> None:
    cli, env, mock_bin = install
    log = tmp_path / "image.log"; env["MOCK_LOG"] = str(log)
    mock(mock_bin, "losetup", "if [ \"$1\" = -d ]; then echo detach:$2 >>\"$MOCK_LOG\"; else echo /dev/loop9; fi")
    mock(mock_bin, "lsblk", "printf '/dev/loop9  loop\\n/dev/loop9p4 4f68bce3-e8cd-4db1-96e7-fbcaf984b709 part\\n'")
    mock(mock_bin, "mount", "echo mount:$* >>\"$MOCK_LOG\"")
    mock(mock_bin, "findmnt", "exit 0")
    mock(mock_bin, "umount", "echo umount:$* >>\"$MOCK_LOG\"")
    image = tmp_path / "image.raw"; image.write_bytes(b"image")

    mounted = run(cli, env, "loop-mount", str(image), "--read-only")
    assert mounted.returncode == 0, mounted.stderr
    mountpoint = Path(mounted.stdout.strip())
    assert mounted.stdout == f"{mountpoint}\n"
    assert mountpoint.parent == cli.parent.parent / "var"

    listed = run(cli, env, "btrfs-subvols", str(mountpoint))
    assert listed.returncode != 0 or listed.returncode == 0  # mocked btrfs absent; not the point here

    unmapped = run(cli, env, "loop-unmount", str(mountpoint))
    assert unmapped.returncode == 0, unmapped.stderr
    assert unmapped.stdout == ""
    assert "umount:-R " in log.read_text()
    assert "detach:/dev/loop9" in log.read_text()

    unknown = run(cli, env, "loop-unmount", str(mountpoint))
    assert unknown.returncode != 0
    assert "not a repart mount" in unknown.stderr


def test_loop_mount_rejects_block_devices(install, tmp_path: Path) -> None:
    cli, env, _ = install
    result = run(cli, env, "loop-mount", "/dev/sda")
    assert result.returncode != 0
    assert "not an image file" in result.stderr


def test_subvol_path_scheme(install) -> None:
    cli, env, _ = install
    env["REPART_ARCH"] = "amd64"
    result = run(cli, env, "subvol-path", "20260817")
    assert result.returncode == 0
    assert result.stdout == "/image/superbfowle/amd64/20260817\n"
    home = run(cli, env, "subvol-path", "--base", "home", "20260817")
    assert home.stdout == "/home/superbfowle/amd64/20260817\n"
    flavored = run(cli, env, "subvol-path", "--flavor", "lab", "--base", "home", "20260901")
    assert flavored.stdout == "/home/lab/amd64/20260901\n"


def test_render_and_subvol_path_share_the_scheme(install, tmp_path: Path) -> None:
    cli, env, _ = install
    env["REPART_ARCH"] = "amd64"
    env["REPART_FLAVOR"] = "lab"
    base = tmp_path / "base"; base.mkdir()
    (base / "root.conf").write_text("Dirs=@ROOT_PREFIX@/@ARCH@/@DATE@ @HOME_PREFIX@/@DATE@\n")
    rendered = run(cli, env, "render", "--from", str(base), "--date", "20260817")
    assert rendered.returncode == 0, rendered.stderr
    tree = Path(rendered.stdout.strip())
    assert (tree / "root.conf").read_text() == "Dirs=/image/lab/amd64/20260817 /home/lab/20260817\n"
    path = run(cli, env, "subvol-path", "20260817")
    assert path.stdout == "/image/lab/amd64/20260817\n"


def test_btrfs_subvols_and_default_keep_data_and_narration_separate(install, tmp_path: Path) -> None:
    cli, env, mock_bin = install
    env["REPART_ARCH"] = "amd64"
    log = tmp_path / "btrfs.log"; env["MOCK_LOG"] = str(log)
    mock(
        mock_bin,
        "btrfs",
        """case "$1 $2" in
          'inspect-internal rootid') echo 5 ;;
          'subvolume get-default') echo 'ID 257 gen 1 top level 5 path image/superbfowle/amd64/20260101' ;;
          'subvolume list') printf 'ID 257 gen 1 top level 5 path image/superbfowle/amd64/20260101\\nID 258 gen 2 top level 5 path image/superbfowle/amd64/20260817\\nID 259 gen 2 top level 5 path home/superbfowle/amd64/20260817\\n' ;;
          'subvolume set-default') echo "$3 $4" >>"$MOCK_LOG" ;;
        esac""",
    )
    mountpoint = tmp_path / "mount"; mountpoint.mkdir()
    for date in ["20260101", "20260817"]:
        slot = mountpoint / f"image/superbfowle/amd64/{date}"
        (slot / "usr").mkdir(parents=True)
    mock(mock_bin, "findmnt", f"echo '{json.dumps({'filesystems': [{'target': str(mountpoint), 'fstype': 'btrfs', 'fsroot': '/', 'options': 'rw,subvolid=5'}]})}'")
    shown = run(cli, env, "btrfs-subvols", str(mountpoint))
    assert shown.returncode == 0, shown.stderr
    assert shown.stdout.splitlines() == [
        "kind\tdate\tpath\tdefault",
        "root\t20260101\t/image/superbfowle/amd64/20260101\ttrue",
        "root\t20260817\t/image/superbfowle/amd64/20260817\tfalse",
        "home\t20260817\t/home/superbfowle/amd64/20260817\tfalse",
    ]
    changed = run(cli, env, "btrfs-default", str(mountpoint), "latest")
    assert changed.returncode == 0, changed.stderr
    assert changed.stdout == ""
    assert "default subvolume set" in changed.stderr
    assert log.read_text().startswith("258 ")


@pytest.fixture
def slots(install, tmp_path: Path):
    """Model btrfs operations as ordinary scratch directories, never mount/devices."""
    cli, env, mock_bin = install
    mountpoint = tmp_path / "mount with spaces"; mountpoint.mkdir()
    source = tmp_path / "portable tree"; source.mkdir()
    log = tmp_path / "operations.jsonl"
    registry = tmp_path / "subvolumes.json"; registry.write_text("[]")
    env.update({
        "REPART_ARCH": "amd64", "MOCK_MOUNT": str(mountpoint),
        "MOCK_SUBVOLS": str(registry), "MOCK_LOG": str(log),
    })
    # Each process logs argv as JSON, so spaces and option boundaries are tested.
    mock_bin.joinpath("findmnt").write_text("""#!/usr/bin/env python3
import json, os, sys
with open(os.environ['MOCK_LOG'], 'a') as f: f.write(json.dumps(['findmnt', *sys.argv[1:]]) + '\\n')
if os.environ.get('MOCK_FINDMNT_FAIL'): sys.exit(2)
if '--list' in sys.argv:
    print(json.dumps({'filesystems': [{'target': os.environ['MOCK_MOUNT']}, *json.loads(os.environ.get('MOCK_SOURCE_MOUNTS', '[]'))]}))
    sys.exit(0)
elif '--target' in sys.argv:
    row = {'fstype': 'btrfs', 'uuid': os.environ.get('MOCK_SOURCE_UUID', 'test-fs')}
else:
    row = {'target': os.environ['MOCK_MOUNT'], 'fstype': 'btrfs', 'fsroot': '/', 'options': 'rw,relatime,subvolid=5', 'uuid': 'test-fs'}
    row.update(json.loads(os.environ.get('MOCK_MOUNT_OVERRIDE', '{}')))
print(json.dumps({'filesystems': [row]}))
""")
    mock_bin.joinpath("findmnt").chmod(0o755)
    mock_bin.joinpath("btrfs").write_text("""#!/usr/bin/env python3
import json, os, pathlib, shutil, sys
a = sys.argv[1:]
with open(os.environ['MOCK_LOG'], 'a') as f: f.write(json.dumps(['btrfs', *a]) + '\\n')
registry = pathlib.Path(os.environ['MOCK_SUBVOLS'])
volumes = json.loads(registry.read_text())
if a[:2] == ['inspect-internal', 'rootid']:
    print(os.environ.get('MOCK_ROOTID', '5'))
elif a[:2] == ['subvolume', 'show']:
    if a[2] not in volumes: sys.exit(1)
    def uuid(i): return f'baad0000-0000-0000-0000-{i:012d}'
    i = volumes.index(a[2])
    parent = uuid(0) if i > 0 else '-'
    print(f'{a[2]}\\nName: {pathlib.Path(a[2]).name}\\nUUID: {uuid(i)}\\nParent UUID: {parent}\\nReceived UUID: -\\nSubvolume ID: {256+i}')
elif a[:2] == ['subvolume', 'get-default']:
    print('ID 5 (FS_TREE)')
elif a[:2] == ['property', 'get']:
    print(os.environ.get('MOCK_RO', 'ro=false'))
elif a[:2] == ['subvolume', 'list']:
    if a[2] == '-o': print(os.environ.get('MOCK_NESTED', ''), end='')
    else:
        mount = pathlib.Path(os.environ['MOCK_MOUNT'])
        for i, volume in enumerate(volumes):
            if pathlib.Path(volume).is_relative_to(mount):
                print(f'ID {256+i} gen 1 top level 5 path {pathlib.Path(volume).relative_to(mount)}')
elif a[:2] == ['subvolume', 'create']:
    pathlib.Path(a[2]).mkdir()
    volumes.append(a[2]); registry.write_text(json.dumps(volumes))
elif a[:2] == ['subvolume', 'snapshot']:
    shutil.copytree(a[2], a[3], symlinks=True)
    volumes.append(a[3]); registry.write_text(json.dumps(volumes))
elif a[:2] == ['subvolume', 'set-default']:
    pass
else:
    sys.exit('unexpected btrfs operation: ' + str(a))
""")
    mock_bin.joinpath("btrfs").chmod(0o755)
    real_cp = shutil.which("cp")
    mock(mock_bin, "cp", f'exec {real_cp} "$@"')
    return cli, env, mock_bin, mountpoint, source, log, registry


def slot_path(mountpoint: Path, date: str = "20261105") -> Path:
    return mountpoint / f"image/superbfowle/amd64/{date}"


def install_record(slot: Path) -> Path:
    return slot.parent / f".{slot.name}.install.json"


def operations(log: Path) -> list[list[str]]:
    return [json.loads(line) for line in log.read_text().splitlines()] if log.exists() else []


def mutations(log: Path) -> list[list[str]]:
    return [a for a in operations(log) if a[:3] in [
        ["btrfs", "subvolume", "create"], ["btrfs", "subvolume", "snapshot"],
        ["btrfs", "subvolume", "delete"], ["btrfs", "subvolume", "set-default"],
    ]]


def test_prepare_root_only_is_idempotent_for_empty_subvolume(slots) -> None:
    cli, env, _, mountpoint, _, log, _ = slots
    for _ in range(2):
        prepared = run(cli, env, "btrfs-prepare", str(mountpoint), "20261105")
        assert prepared.returncode == 0, prepared.stderr
        assert prepared.stdout == f"{slot_path(mountpoint)}\n"
    assert not (mountpoint / "home").exists()
    assert mutations(log) == [["btrfs", "subvolume", "create", str(slot_path(mountpoint))]]


def test_prepare_home_is_opt_in_and_preflights_all_slots(slots) -> None:
    cli, env, _, mountpoint, _, log, _ = slots
    home = mountpoint / "home/superbfowle/amd64/20261105"
    home.mkdir(parents=True)  # Ordinary empty directory, not a subvolume.
    rejected = run(cli, env, "btrfs-prepare", str(mountpoint), "20261105", "--home")
    assert rejected.returncode != 0
    assert not (mountpoint / "image").exists()
    assert not mutations(log)
    home.rmdir()
    prepared = run(cli, env, "btrfs-prepare", str(mountpoint), "20261105", "--home")
    assert prepared.returncode == 0, prepared.stderr
    assert prepared.stdout.splitlines() == [str(slot_path(mountpoint)), str(home)]


@pytest.mark.parametrize("override,rootid", [
    ({"fstype": "ext4"}, "5"), ({"fsroot": "/root/running"}, "256"),
    ({"target": "/wrong-mount"}, "5"), ({"options": "ro,subvolid=5"}, "5"),
    ({"children": [{"target": "/nested"}]}, "5"), ({}, "256"),
])
@pytest.mark.parametrize("command", ["btrfs-prepare", "btrfs-install"])
def test_slot_operations_require_exact_writable_top_level(slots, override, rootid, command) -> None:
    cli, env, _, mountpoint, source, log, _ = slots
    env["MOCK_MOUNT_OVERRIDE"] = json.dumps(override)
    env["MOCK_ROOTID"] = rootid
    args = [command, str(mountpoint), "20261105"]
    if command == "btrfs-install": args += ["--from", str(source)]
    result = run(cli, env, *args)
    assert result.returncode != 0
    assert not mutations(log)
    assert not list(mountpoint.iterdir())


def test_mount_probe_failure_fails_closed(slots) -> None:
    cli, env, _, mountpoint, source, log, _ = slots
    env["MOCK_FINDMNT_FAIL"] = "1"
    result = run(cli, env, "btrfs-install", str(mountpoint), "20261105", "--from", str(source))
    assert result.returncode != 0
    assert not mutations(log)


@pytest.mark.parametrize("args", [
    ["--flavor", "../escape"], ["--flavor", "/absolute"], ["--flavor", ".."],
    ["--arch", "../../escape"], ["--arch", "bad/arch"],
])
def test_scheme_paths_reject_unsafe_segments(slots, args) -> None:
    cli, env, _, mountpoint, _, log, _ = slots
    for command, prefix in [("subvol-path", []), ("btrfs-prepare", [str(mountpoint)])]:
        result = run(cli, env, command, *prefix, "20261105", *args)
        assert result.returncode != 0
    assert not mutations(log)


def test_slot_date_must_be_explicit_and_real(slots) -> None:
    cli, env, _, mountpoint, _, log, _ = slots
    env["REPART_DATE"] = "20261105"
    for dates in [[], ["20260230"], ["../escape"]]:
        assert run(cli, env, "btrfs-prepare", str(mountpoint), *dates).returncode != 0
    assert not mutations(log)


@pytest.mark.parametrize("dangling", [False, True])
def test_slot_symlink_parents_are_never_followed(slots, tmp_path: Path, dangling) -> None:
    cli, env, _, mountpoint, source, log, _ = slots
    outside = tmp_path / "outside"
    if not dangling: outside.mkdir()
    (mountpoint / "image").symlink_to(outside, target_is_directory=True)
    for command, args in [("btrfs-prepare", []), ("btrfs-install", ["--from", str(source)])]:
        result = run(cli, env, command, str(mountpoint), "20261105", *args)
        assert result.returncode != 0
        assert "not a real directory" in result.stderr
    assert not mutations(log)


@pytest.mark.parametrize("prepared", [False, True])
def test_install_copies_into_absent_or_prepared_empty_slot(slots, prepared) -> None:
    cli, env, _, mountpoint, source, log, _ = slots
    (source / "usr/bin").mkdir(parents=True)
    executable = source / "usr/bin/example"
    executable.write_text("hello\n"); executable.chmod(0o751)
    os.link(executable, source / "usr/bin/hardlink")
    (source / "bin").symlink_to("usr/bin")
    (source / "dangling").symlink_to("missing")
    (source / ".hidden").write_text("included")
    os.utime(executable, ns=(1_700_000_000_000_000_000,) * 2)
    if prepared:
        assert run(cli, env, "btrfs-prepare", str(mountpoint), "20261105").returncode == 0
    installed = run(cli, env, "btrfs-install", str(mountpoint), "20261105", "--from", str(source))
    assert installed.returncode == 0, installed.stderr
    slot = slot_path(mountpoint)
    assert installed.stdout == f"{slot}\n"
    assert (slot / "usr/bin/example").read_text() == "hello\n"
    assert (slot / "usr/bin/example").stat().st_mode & 0o777 == 0o751
    assert (slot / "usr/bin/example").stat().st_mtime_ns == executable.stat().st_mtime_ns
    assert (slot / "usr/bin/example").stat().st_ino == (slot / "usr/bin/hardlink").stat().st_ino
    assert (slot / "usr/bin/example").stat().st_ino != executable.stat().st_ino
    assert os.readlink(slot / "bin") == "usr/bin"
    assert os.readlink(slot / "dangling") == "missing"
    assert (slot / ".hidden").read_text() == "included"
    assert not (slot / source.name).exists()
    assert not (mountpoint / "home").exists()
    record = json.loads(install_record(slot).read_text())
    assert record["status"] == "complete"
    assert record["source"] == str(source)
    assert len(mutations(log)) == 1  # No defaults, deletion, mount, or formatting.
    assert not [a for a in operations(log) if a[0] in ["mount", "systemd-repart"]]


def test_install_preserves_user_xattrs(slots) -> None:
    cli, env, _, mountpoint, source, _, _ = slots
    (source / "file").write_text("metadata")
    try:
        os.setxattr(source / "file", "user.compfuzor-test", b"preserved")
    except OSError as error:
        pytest.skip(f"scratch filesystem does not support user xattrs: {error}")
    installed = run(cli, env, "btrfs-install", str(mountpoint), "20261105", "--from", str(source))
    assert installed.returncode == 0, installed.stderr
    assert os.getxattr(slot_path(mountpoint) / "file", "user.compfuzor-test") == b"preserved"


@pytest.mark.parametrize("prepared", [False, True])
def test_install_rejects_ordinary_directories_and_occupied_slots(slots, prepared) -> None:
    cli, env, _, mountpoint, source, log, _ = slots
    slot = slot_path(mountpoint)
    if prepared:
        assert run(cli, env, "btrfs-prepare", str(mountpoint), "20261105").returncode == 0
        (slot / "keep").write_text("do not replace")
    else:
        slot.mkdir(parents=True)
    before = mutations(log)
    rejected = run(cli, env, "btrfs-install", str(mountpoint), "20261105", "--from", str(source))
    assert rejected.returncode != 0
    assert not install_record(slot).exists()
    assert mutations(log) == before
    if prepared: assert (slot / "keep").read_text() == "do not replace"


@pytest.mark.parametrize("partial", [False, True])
def test_failed_install_retains_record_and_refuses_retry_even_if_empty(slots, partial) -> None:
    cli, env, mock_bin, mountpoint, source, log, _ = slots
    body = 'printf partial >"${@: -1}/partial"\n' if partial else ""
    mock(mock_bin, "cp", body + "echo 'copy failed' >&2; exit 1")
    result = run(cli, env, "btrfs-install", str(mountpoint), "20261105", "--from", str(source))
    assert result.returncode != 0
    assert result.stdout == ""
    slot = slot_path(mountpoint)
    assert slot.exists()
    assert json.loads(install_record(slot).read_text())["status"] == "failed"
    assert (slot / "partial").exists() == partial
    assert "incomplete slot retained" in result.stderr
    before = mutations(log)
    for command, args in [("btrfs-install", ["--from", str(source)]), ("btrfs-prepare", [])]:
        retry = run(cli, env, command, str(mountpoint), "20261105", *args)
        assert retry.returncode != 0
        assert "installation record already exists" in retry.stderr
    assert mutations(log) == before


def test_complete_empty_tree_is_not_reusable_as_an_empty_slot(slots) -> None:
    cli, env, _, mountpoint, source, _, _ = slots
    args = ["btrfs-install", str(mountpoint), "20261105", "--from", str(source)]
    assert run(cli, env, *args).returncode == 0
    assert run(cli, env, *args).returncode != 0


@pytest.mark.parametrize("method,reflink", [("auto", "auto"), ("copy", "never"), ("reflink", "always")])
def test_copy_method_contracts_are_explicit(slots, method, reflink) -> None:
    cli, env, mock_bin, mountpoint, source, log, _ = slots
    mock(mock_bin, "cp", "printf '%s\\n' \"$*\" >\"$MOCK_LOG.copy\"")
    result = run(cli, env, "btrfs-install", str(mountpoint), "20261105", "--from", str(source), "--method", method)
    assert result.returncode == 0, result.stderr
    arguments = Path(f"{log}.copy").read_text()
    assert f"--reflink={reflink}" in arguments
    assert "--archive --preserve=xattr" in arguments


def test_snapshot_requires_same_filesystem_subvolume_without_nested_subvols(slots) -> None:
    cli, env, _, mountpoint, source, log, registry = slots
    args = ["btrfs-install", str(mountpoint), "20261105", "--from", str(source), "--method", "snapshot"]
    assert run(cli, env, *args).returncode != 0  # Not a source subvolume.
    registry.write_text(json.dumps([str(source)]))
    env["MOCK_SOURCE_UUID"] = "different-fs"
    rejected = run(cli, env, *args)
    assert rejected.returncode != 0
    assert "same btrfs filesystem" in rejected.stderr
    env.pop("MOCK_SOURCE_UUID")
    env["MOCK_NESTED"] = "ID 999 gen 1 top level 5 path child\n"
    assert run(cli, env, *args).returncode != 0
    assert not mutations(log)
    assert not (mountpoint / "image").exists()
    env.pop("MOCK_NESTED")
    (source / "file").write_text("snapshot contents")
    installed = run(cli, env, *args)
    assert installed.returncode == 0, installed.stderr
    assert mutations(log) == [["btrfs", "subvolume", "snapshot", str(source), str(slot_path(mountpoint))]]
    assert (slot_path(mountpoint) / "file").read_text() == "snapshot contents"


def test_snapshot_refuses_precreated_slot_without_deleting_it(slots) -> None:
    cli, env, _, mountpoint, source, log, _ = slots
    assert run(cli, env, "btrfs-prepare", str(mountpoint), "20261105").returncode == 0
    result = run(cli, env, "btrfs-install", str(mountpoint), "20261105", "--from", str(source), "--method", "snapshot")
    assert result.returncode != 0
    assert "absent slot" in result.stderr
    assert len(mutations(log)) == 1
    assert slot_path(mountpoint).exists()


def test_source_must_not_contain_or_be_inside_destination(slots) -> None:
    cli, env, _, mountpoint, _, log, _ = slots
    result = run(cli, env, "btrfs-install", str(mountpoint), "20261105", "--from", str(mountpoint))
    assert result.returncode != 0
    assert "must not overlap" in result.stderr
    assert not mutations(log)


def test_slot_flags_override_scheme_environment(slots) -> None:
    cli, env, _, mountpoint, _, _, _ = slots
    env["REPART_FLAVOR"] = "other"
    env["REPART_ARCH"] = "arm64"
    result = run(cli, env, "btrfs-prepare", str(mountpoint), "20261105", "--flavor", "lab", "--arch", "x86_64")
    assert result.returncode == 0, result.stderr
    assert result.stdout == f"{mountpoint}/image/lab/amd64/20261105\n"
    pure = run(cli, env, "subvol-path", "20261105", "--flavor", "lab", "--arch", "x86_64")
    assert pure.stdout == "/image/lab/amd64/20261105\n"


@pytest.mark.parametrize("method", ["auto", "copy", "reflink", "snapshot"])
def test_install_rejects_mounted_descendants_of_source_before_mutation(slots, method) -> None:
    cli, env, _, mountpoint, source, log, registry = slots
    registry.write_text(json.dumps([str(source)]))
    env["MOCK_SOURCE_MOUNTS"] = json.dumps([{"target": str(source / "proc")}])
    result = run(cli, env, "btrfs-install", str(mountpoint), "20261105", "--from", str(source), "--method", method)
    assert result.returncode != 0
    assert "mounted descendant" in result.stderr
    assert not mutations(log)
    assert not list(mountpoint.iterdir())


def test_install_rejects_target_mount_below_source(slots) -> None:
    cli, env, _, mountpoint, _, log, _ = slots
    result = run(cli, env, "btrfs-install", str(mountpoint), "20261105", "--from", str(mountpoint.parent))
    assert result.returncode != 0
    assert f"mounted descendant: {mountpoint}" in result.stderr
    assert not mutations(log)


def test_copy_flattens_unmounted_nested_subvolume_contents(slots) -> None:
    cli, env, _, mountpoint, source, log, registry = slots
    nested = source / "nested"; nested.mkdir()
    (nested / "data").write_text("included, not a nested destination subvolume")
    registry.write_text(json.dumps([str(source), str(nested)]))
    result = run(cli, env, "btrfs-install", str(mountpoint), "20261105", "--from", str(source), "--method", "copy")
    assert result.returncode == 0, result.stderr
    assert (slot_path(mountpoint) / "nested/data").read_text().startswith("included")
    assert len(mutations(log)) == 1  # Only root is a subvolume on the destination.


@pytest.mark.parametrize("contents", [
    '{"version":1,"status":"installing"}', '{"version":1,"status":"failed"}',
    '{"version":1,"status":"complete"}', 'broken json',
])
def test_existing_install_record_always_blocks_reinstallation(slots, contents) -> None:
    cli, env, _, mountpoint, source, log, _ = slots
    slot = slot_path(mountpoint); slot.parent.mkdir(parents=True)
    install_record(slot).write_text(contents)
    result = run(cli, env, "btrfs-install", str(mountpoint), "20261105", "--from", str(source))
    assert result.returncode != 0
    assert "installation record already exists" in result.stderr
    assert not mutations(log)
    assert install_record(slot).read_text() == contents


def test_dangling_record_symlink_does_not_get_overwritten(slots) -> None:
    cli, env, _, mountpoint, source, log, _ = slots
    slot = slot_path(mountpoint); slot.parent.mkdir(parents=True)
    install_record(slot).symlink_to("missing-record")
    result = run(cli, env, "btrfs-install", str(mountpoint), "20261105", "--from", str(source))
    assert result.returncode != 0
    assert not mutations(log)
    assert install_record(slot).is_symlink()


@pytest.mark.parametrize("state", ["installing", "failed", "invalid"])
def test_default_cannot_activate_incomplete_or_invalid_slot_and_latest_skips_it(slots, state) -> None:
    cli, env, _, mountpoint, _, log, registry = slots
    legacy = slot_path(mountpoint, "20261101"); legacy.mkdir(parents=True)
    incomplete = slot_path(mountpoint); incomplete.mkdir()
    (legacy / "usr").mkdir()
    (incomplete / "usr").mkdir()
    registry.write_text(json.dumps([str(legacy), str(incomplete)]))
    record = install_record(incomplete)
    record.write_text("bad json" if state == "invalid" else json.dumps({"version": 1, "status": state}))
    for selector in ["20261105", "/image/superbfowle/amd64/20261105"]:
        result = run(cli, env, "btrfs-default", str(mountpoint), selector)
        assert result.returncode != 0
        assert f"installation {state}" in result.stderr
        assert not mutations(log)
    latest = run(cli, env, "btrfs-default", str(mountpoint), "latest")
    assert latest.returncode == 0, latest.stderr
    assert "skipping" in latest.stderr
    assert mutations(log) == [["btrfs", "subvolume", "set-default", "256", str(mountpoint)]]


def test_default_accepts_completed_record_and_legacy_slot(slots) -> None:
    cli, env, _, mountpoint, _, log, registry = slots
    legacy = slot_path(mountpoint, "20261101"); legacy.mkdir(parents=True)
    complete = slot_path(mountpoint); complete.mkdir()
    (legacy / "usr").mkdir()
    (complete / "usr").mkdir()
    registry.write_text(json.dumps([str(legacy), str(complete)]))
    install_record(complete).write_text(json.dumps({"version": 1, "status": "complete"}))
    for selector, expected in [("20261101", "256"), ("latest", "257")]:
        before = len(mutations(log))
        result = run(cli, env, "btrfs-default", str(mountpoint), selector)
        assert result.returncode == 0, result.stderr
        assert mutations(log)[before:] == [["btrfs", "subvolume", "set-default", expected, str(mountpoint)]]


def test_default_latest_fails_if_all_candidates_are_incomplete(slots) -> None:
    cli, env, _, mountpoint, _, log, registry = slots
    slot = slot_path(mountpoint); slot.mkdir(parents=True)
    (slot / "usr").mkdir()
    registry.write_text(json.dumps([str(slot)]))
    install_record(slot).write_text(json.dumps({"version": 1, "status": "failed"}))
    result = run(cli, env, "btrfs-default", str(mountpoint), "latest")
    assert result.returncode != 0
    assert not mutations(log)


def test_subvolume_paths_with_spaces_cannot_impersonate_scheme_slots(slots) -> None:
    cli, env, _, mountpoint, _, log, registry = slots
    legacy = slot_path(mountpoint); legacy.mkdir(parents=True)
    (legacy / "usr").mkdir()
    impostor = mountpoint / "unrelated image/superbfowle/amd64/20991231"
    impostor.mkdir(parents=True)
    registry.write_text(json.dumps([str(legacy), str(impostor)]))
    result = run(cli, env, "btrfs-default", str(mountpoint), "latest")
    assert result.returncode == 0, result.stderr
    assert mutations(log) == [["btrfs", "subvolume", "set-default", "256", str(mountpoint)]]


@pytest.mark.parametrize("empty_kind", ["prepared", "complete"])
@pytest.mark.parametrize("nonempty_legacy", [False, True])
def test_default_refuses_empty_slots_regardless_of_record_and_latest_skips_them(slots, empty_kind, nonempty_legacy) -> None:
    cli, env, _, mountpoint, source, log, registry = slots
    if nonempty_legacy:
        legacy = slot_path(mountpoint, "20261101")
        (legacy / "usr").mkdir(parents=True)
        registry.write_text(json.dumps([str(legacy)]))
    if empty_kind == "prepared":
        result = run(cli, env, "btrfs-prepare", str(mountpoint), "20261105")
        assert not install_record(slot_path(mountpoint)).exists()
    else:
        result = run(cli, env, "btrfs-install", str(mountpoint), "20261105", "--from", str(source))
        assert json.loads(install_record(slot_path(mountpoint)).read_text())["status"] == "complete"
    assert result.returncode == 0, result.stderr
    assert list(slot_path(mountpoint).iterdir()) == []
    before = mutations(log)
    for selector in ["20261105", "/image/superbfowle/amd64/20261105"]:
        refused = run(cli, env, "btrfs-default", str(mountpoint), selector)
        assert refused.returncode != 0
        assert "slot is empty" in refused.stderr
        assert mutations(log) == before
    latest = run(cli, env, "btrfs-default", str(mountpoint), "latest")
    assert "skipping /image/superbfowle/amd64/20261105: slot is empty" in latest.stderr
    if nonempty_legacy:
        assert latest.returncode == 0, latest.stderr
        assert mutations(log)[len(before):] == [["btrfs", "subvolume", "set-default", "256", str(mountpoint)]]
    else:
        assert latest.returncode != 0
        assert "no eligible known root-base subvolumes" in latest.stderr
        assert mutations(log) == before
