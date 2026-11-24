#!/usr/bin/env python3
"""Check the pinned WLANd fixture and optionally a simulated render.

Run: python3 tests/wland/dnsmasq-check.py [path/to/rendered/dnsmasq.conf]
Exit 77 means dnsmasq is absent from PATH; exit 1 means a check failed.
The optional input must be trusted simulated WLANd output: --test is not a
sandbox and configuration can include other files or scripts. The check starts
no listener or service; dnsmasq diagnostics may be logged.
The fixture is from phase1-valid.json simulated with upstream commit
f43c170ee26ea711f89b816226985210b5c710a4, as pinned by wland.src.pb.
"""

import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("rendered", nargs="?", type=Path, help="optional trusted simulated WLANd render; --test is not a sandbox")
    args = parser.parse_args()
    dnsmasq = shutil.which("dnsmasq")
    if dnsmasq is None:
        print("SKIP: dnsmasq not found on PATH (install separately to run this check)")
        return 77

    fixtures = Path(__file__).resolve().parent
    checks = [(fixtures / "dnsmasq-fixture.conf", True), (fixtures / "dnsmasq-invalid.conf", False)]
    if args.rendered is not None:
        checks.append((args.rendered, True))
    failed = False
    for config, valid in checks:
        result = subprocess.run(
            [dnsmasq, "--test", f"--conf-file={config}"],
            text=True, capture_output=True, env={**os.environ, "LC_ALL": "C"},
        )
        output = (result.stdout + result.stderr).strip()
        # Require a parser rejection, not merely an inaccessible file or crash.
        passed = result.returncode == 0 if valid else (
            result.returncode == 1 and "bad option" in output.lower()
        )
        print(f"{'PASS' if passed else 'FAIL'}: {config} (exit {result.returncode}): {output}")
        failed |= not passed
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
