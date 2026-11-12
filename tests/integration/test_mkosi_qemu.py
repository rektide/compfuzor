#!/usr/bin/env python3
"""Black-box tests for the mkosi kit's qemu.sh rehearsal launcher and
status-qemu.sh reporter: state-dir rules, target quiescence refusal, run-dir
receipt/exit-status persistence, timeout recording, live QMP reporting with
pid-reuse guards, probe-verdict states, and one real OVMF/TCG smoke launch
against a tiny empty disk (skipped when qemu/OVMF are unavailable)."""

from __future__ import annotations

import os
from pathlib import Path
import shutil
import signal
import subprocess
import time

import pytest


ROOT = Path(__file__).resolve().parents[2]
LAUNCH = ROOT / "files/mkosi/qemu.sh"
STATUS = ROOT / "files/mkosi/status-qemu.sh"
LIB = ROOT / "files/mkosi/qemu-lib.sh"

OVMF_CODE = Path("/usr/share/OVMF/OVMF_CODE_4M.fd")
OVMF_VARS = Path("/usr/share/OVMF/OVMF_VARS_4M.fd")

# stub "QEMU": serves exactly one QMP conversation on the -qmp unix socket
# (greeting, qmp_capabilities, query-status -> running), appends one line to
# the -serial file: target, then sleeps.
QMP_STUB = r"""#!/bin/bash
set -u
sock=""
serial=""
prev=""
for a in "$@"; do
  [ "$prev" = "-qmp" ] && { sock=${a#unix:}; sock=${sock%%,*}; }
  [ "$prev" = "-serial" ] && serial=${a#file:}
  prev=$a
done
[ -n "$serial" ] && printf 'STUB SERIAL LINE\n' >>"$serial"
python3 - "$sock" <<'PY' &
import json, socket, sys, time
s = socket.socket(socket.AF_UNIX)
s.bind(sys.argv[1]); s.listen(1)
c, _ = s.accept()
f = c.makefile("rw", encoding="utf-8", newline="\n")
def send(o):
    f.write(json.dumps(o) + "\n"); f.flush()
def recv():
    while True:
        line = f.readline()
        if not line:
            return None
        m = json.loads(line)
        if "event" in m:
            continue
        return m
send({"QMP": {"version": {"qemu": {"micro": 1, "minor": 0, "major": 8}}}})
recv()
send({"return": {}})
recv()
send({"return": {"status": "running", "running": True}})
time.sleep(60)
PY
wait $!
"""

SLEEP_STUB = "#!/bin/bash\nexec sleep 60\n"


@pytest.fixture
def kit(tmp_path: Path) -> Path:
    """Scripts run straight from the source checkout (lib is a sibling)."""
    assert LAUNCH.exists() and STATUS.exists() and LIB.exists()
    return tmp_path / "runs"


def write_stub(tmp_path: Path, body: str) -> tuple[Path, dict[str, str]]:
    stub = tmp_path / "stub-qemu"
    stub.write_text(body, encoding="utf-8")
    stub.chmod(0o755)
    env = os.environ.copy()
    env["QEMU_BIN"] = str(stub)
    return stub, env


def run_sh(script: Path, env: dict[str, str], *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["bash", str(script), *args], env=env, text=True, capture_output=True, check=False
    )


def dummy_firmware(tmp_path: Path) -> tuple[Path, Path]:
    code = tmp_path / "fw-code.fd"
    vars_ = tmp_path / "fw-vars.fd"
    code.write_bytes(b"\0" * 4096)
    vars_.write_bytes(b"\0" * 4096)
    return code, vars_


def tiny_image(tmp_path: Path, size: int = 4 << 20) -> Path:
    img = tmp_path / "tiny.raw"
    with img.open("wb") as f:
        f.truncate(size)
    return img


def wait_for(path: Path, timeout: float = 10.0) -> bool:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if path.exists():
            return True
        time.sleep(0.05)
    return False


# --- interface ---------------------------------------------------------------

def test_help_mentions_every_option(kit: Path) -> None:
    for script, needles in (
        (LAUNCH, ["--target", "--state-dir", "--timeout", "--kvm", "snapshot"]),
        (STATUS, ["--check", "--state-dir", "live", "exited"]),
    ):
        out = run_sh(script, os.environ.copy(), "--help")
        assert out.returncode == 0  # -h exits 0, usage printed on stderr
        joined = out.stderr + out.stdout
        for needle in needles:
            assert needle in joined, (script.name, needle)


def test_syntax_clean() -> None:
    for script in (LAUNCH, STATUS, LIB):
        probe = subprocess.run(
            ["bash", "-n", str(script)], capture_output=True, text=True, check=False
        )
        assert probe.returncode == 0, (script, probe.stderr)


# --- state-dir rules ---------------------------------------------------------

def test_source_checkout_without_var_requires_state_dir(tmp_path: Path) -> None:
    _, env = write_stub(tmp_path, SLEEP_STUB)
    out = run_sh(LAUNCH, env, "--target", "/nonexistent")
    assert out.returncode != 0
    assert "--state-dir" in out.stderr


def test_installed_kit_defaults_to_var_qemu(tmp_path: Path) -> None:
    kitroot = tmp_path / "kit"
    (kitroot / "bin").mkdir(parents=True)
    (kitroot / "var").mkdir()
    for src in (LAUNCH, LIB):
        shutil.copy2(src, kitroot / "bin" / src.name)
    out = run_sh(kitroot / "bin" / "qemu.sh", os.environ.copy(),
                 "--target", "/nonexistent", "--name", "x")
    assert out.returncode != 0
    # past the state-dir gate; failed on the target itself
    assert "state-dir" not in out.stderr
    assert "target not found" in out.stderr


# --- quiescence refusal ------------------------------------------------------

def test_mounted_root_device_refused(kit: Path, tmp_path: Path) -> None:
    _, env = write_stub(tmp_path, SLEEP_STUB)
    src = subprocess.run(
        ["findmnt", "-nro", "SOURCE", "/"], capture_output=True, text=True, check=True
    ).stdout.strip()
    dev = src.split("[")[0]
    out = run_sh(LAUNCH, env, "--state-dir", str(kit), "--target", dev, "--name", "m")
    assert out.returncode != 0
    assert "is mounted at" in out.stderr


def test_nonempty_run_dir_refused(kit: Path, tmp_path: Path) -> None:
    _, env = write_stub(tmp_path, SLEEP_STUB)
    code, vars_ = dummy_firmware(tmp_path)
    img = tiny_image(tmp_path)
    (kit / "taken").mkdir(parents=True)
    (kit / "taken" / "keepme").write_text("evidence\n")
    out = run_sh(LAUNCH, env, "--state-dir", str(kit), "--target", str(img),
                 "--name", "taken", "--firmware-code", str(code),
                 "--firmware-vars", str(vars_))
    assert out.returncode != 0
    assert "not empty" in out.stderr
    assert (kit / "taken" / "keepme").exists()  # nothing pruned


# --- receipt / lifecycle -----------------------------------------------------

def test_run_receipt_and_exit_status(kit: Path, tmp_path: Path) -> None:
    _, env = write_stub(tmp_path, "#!/bin/bash\nexit 0\n")
    code, vars_ = dummy_firmware(tmp_path)
    img = tiny_image(tmp_path)
    out = run_sh(LAUNCH, env, "--state-dir", str(kit), "--target", str(img),
                 "--name", "ok", "--firmware-code", str(code),
                 "--firmware-vars", str(vars_))
    assert out.returncode == 0, out.stderr
    run = kit / "ok"
    for name in ("run.env", "pid", "exit.status", "ovmf-vars.fd",
                 "serial.log", "qemu.log"):
        assert (run / name).exists(), name
    envfile = (run / "run.env").read_text()
    assert "mode=image" in envfile
    assert "snapshot=on" in envfile  # ephemeral writes invariant
    assert "pid_starttime=" in envfile
    status = (run / "exit.status").read_text()
    assert "code=0" in status
    assert "timed_out" not in status


def test_timeout_is_recorded_as_such(kit: Path, tmp_path: Path) -> None:
    _, env = write_stub(tmp_path, SLEEP_STUB)
    code, vars_ = dummy_firmware(tmp_path)
    img = tiny_image(tmp_path)
    out = run_sh(LAUNCH, env, "--state-dir", str(kit), "--target", str(img),
                 "--name", "slow", "--firmware-code", str(code),
                 "--firmware-vars", str(vars_), "--timeout", "2")
    assert out.returncode == 124
    status = (kit / "slow" / "exit.status").read_text()
    assert "code=124" in status
    assert "timed_out=yes" in status


def test_status_live_then_exited_via_signal(kit: Path, tmp_path: Path) -> None:
    _, env = write_stub(tmp_path, QMP_STUB)
    code, vars_ = dummy_firmware(tmp_path)
    img = tiny_image(tmp_path)
    proc = subprocess.Popen(
        ["bash", str(LAUNCH), "--state-dir", str(kit), "--target", str(img),
         "--name", "live", "--firmware-code", str(code),
         "--firmware-vars", str(vars_)],
        env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    try:
        assert wait_for(kit / "live" / "pid"), "stub never launched"
        time.sleep(1.0)  # QMP server bind + first conversation ready
        out = run_sh(STATUS, env, "--state-dir", str(kit), "--name", "live", "--check")
        assert out.returncode == 0, out.stderr
        assert "state: live" in out.stdout
        assert "vm status: running" in out.stdout
        assert "STUB SERIAL LINE" in out.stdout  # live serial tail
    finally:
        proc.send_signal(signal.SIGTERM)
        assert proc.wait(timeout=20) != 0  # 143: forwarded, recorded
    out = run_sh(STATUS, env, "--state-dir", str(kit), "--name", "live", "--check")
    assert out.returncode == 4
    assert "state: exited" in out.stdout


def test_status_pid_reuse_is_stale(kit: Path) -> None:
    run = kit / "ghost"
    run.mkdir(parents=True)
    (run / "run.env").write_text(
        f"name=ghost\npid_starttime=1\ntarget=/dev/null\nstarted=then\n")
    (run / "pid").write_text(f"{os.getpid()}\n")  # live pid, wrong starttime
    out = run_sh(STATUS, os.environ.copy(),
                 "--state-dir", str(kit), "--name", "ghost", "--check")
    assert out.returncode == 5
    assert "state: stale" in out.stdout
    assert "reused" in out.stdout


def test_status_no_run(kit: Path) -> None:
    out = run_sh(STATUS, os.environ.copy(),
                 "--state-dir", str(kit), "--name", "absent", "--check")
    assert out.returncode == 3
    assert "state: no-run" in out.stdout


# --- probe verdict states ----------------------------------------------------

def _exited_run(kit: Path, name: str, serial: str) -> Path:
    run = kit / name
    run.mkdir(parents=True, exist_ok=True)
    (run / "run.env").write_text(f"name={name}\ntarget=/dev/null\nstarted=t\n")
    (run / "exit.status").write_text("code=0\nended=t\n")
    (run / "serial.log").write_text(serial)
    return run


@pytest.mark.parametrize("serial,expected", [
    ("USB_BOOT_PROBE_BEGIN\nUSB_BOOT_CHECK_FAILURES=0\nUSB_BOOT_PROBE_END\n",
     "PASSED"),
    ("USB_BOOT_PROBE_END\n", "VERDICT UNKNOWN"),  # end marker alone is NOT pass
    ("USB_BOOT_PROBE_BEGIN\nUSB_BOOT_CHECK_FAILURES=2\nUSB_BOOT_PROBE_END\n",
     "FAILED (failures=2)"),  # real-world: greeter reached, probe failed
    ("USB_BOOT_PROBE_BEGIN\n", "started, no end marker"),
    ("plain console noise\n", "no markers"),
])
def test_probe_verdict_states(kit: Path, serial: str, expected: str) -> None:
    _exited_run(kit, "probe", serial)
    out = run_sh(STATUS, os.environ.copy(),
                 "--state-dir", str(kit), "--name", "probe")
    assert "guest boot probe:" in out.stdout
    assert expected in out.stdout


@pytest.mark.skipif(os.geteuid() == 0, reason="root reads bypass mode bits")
def test_unreadable_serial_log_is_said_not_inferred(kit: Path) -> None:
    run = _exited_run(kit, "locked", "USB_BOOT_PROBE_BEGIN\n")
    (run / "serial.log").chmod(0o000)
    out = run_sh(STATUS, os.environ.copy(),
                 "--state-dir", str(kit), "--name", "locked")
    assert "NOT READABLE" in out.stdout
    assert "no markers" not in out.stdout


# --- real OVMF smoke (no USB; tiny empty disk; TCG acceptable) --------------

@pytest.mark.skipif(
    shutil.which("qemu-system-x86_64") is None or not (OVMF_CODE.exists() and OVMF_VARS.exists()),
    reason="qemu-system-x86_64 or OVMF 4M pair unavailable",
)
def test_real_ovmf_tcg_smoke(kit: Path, tmp_path: Path) -> None:
    env = os.environ.copy()
    env.pop("QEMU_BIN", None)  # real qemu
    img = tiny_image(tmp_path, 32 << 20)
    out = run_sh(LAUNCH, env, "--state-dir", str(kit), "--target", str(img),
                 "--name", "smoke", "--memory", "512M", "--smp", "1",
                 "--no-network", "--timeout", "12")
    assert out.returncode in (0, 124, 143), out.stderr
    run = kit / "smoke"
    assert (run / "exit.status").exists()
    assert (run / "ovmf-vars.fd").stat().st_size > 0  # private copy, used
    status = run_sh(STATUS, env, "--state-dir", str(kit), "--name", "smoke", "--check")
    assert status.returncode == 4
    assert "state: exited" in status.stdout
