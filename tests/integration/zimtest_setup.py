#!/usr/bin/env python3
"""Operator-side provisioner: fresh user-test account with zim2 + mise2.

Automates the hand sequence recorded in doc/config/zimtest-native-stack.md and
doc/config/zimtest-rehearsal.md: create a user-test band account, stage a
target-owned source subset, render the playbooks as the target in a clean
environment, run the generated installers, disable modules whose tools the
fresh account cannot execute yet, optionally prove mise end-to-end with one
installed tool, and verify with zimtest_account.py.

Run as the operator from the compfuzor checkout (needs passwordless sudo):

  python3 tests/integration/zimtest_setup.py --user zimtest3
  sudo -iu zimtest3   # poke at the result
  # teardown stays manual: user-remove.sh from a rendered user-test deployment

The opencode stack is deliberately not installed by default. Extend with
--playbooks opencode.src.pb,opencode-bus-proxy.src.pb and --extra-vars as
needed (see the native-stack doc for those inputs and install ordering).
"""

from __future__ import annotations

import argparse
from datetime import datetime
from pathlib import Path
import pwd
import re
import shlex
import subprocess
import sys

DEFAULT_PLAYBOOKS = ("zim2.opt.pb", "mise2.opt.pb")
# What previous rehearsals staged for the target to render from.
STAGE_ENTRIES = (
    "ansible.cfg", "examples-private", "files", "library", "roles",
    "runtime", "tasks", "vars",
)
# Fresh accounts cannot execute these tools yet; zimtest/zimtest2 keep the
# matching modules disabled to avoid empty cached completions.
DEFAULT_DISABLED_MODULES = (
    "k", "zim-atuin", "zim-atuin-session", "zim-beads", "zim-helm",
    "zim-jujutsu", "zim-kubectl", "zim-timoni",
)
RENDER_BYPASS_VARS = ("USERMODE=True", "BINS_RUN_BYPASS=True", "SYSTEMD_THUNK_BYPASS=True")
TARGET_PATH = "/usr/local/bin:/usr/bin:/bin"


class Setup:
    def __init__(self, args: argparse.Namespace, source: Path) -> None:
        self.args = args
        self.source = source
        self.user = args.user
        self.home: Path | None = None
        self.stage: Path | None = None
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        self.log_dir = Path(args.log_dir) if args.log_dir else (
            source / ".test-agent/zimtest-integration" / f"setup-{self.user}-{stamp}"
        )

    # ---- plumbing -------------------------------------------------------

    def resolve_home(self) -> None:
        self.home = Path(pwd.getpwnam(self.user).pw_dir)
        self.stage = self.home / self.args.stage_subdir.lstrip("/")

    def banner(self, title: str) -> None:
        print(f"\n=== {title}", flush=True)

    def run(
        self,
        title: str,
        argv: list[str],
        *,
        env: dict[str, str] | None = None,
        cwd: Path | None = None,
    ) -> None:
        """Run a step, logging output to the run directory; print tail on failure."""
        self.log_dir.mkdir(parents=True, exist_ok=True)
        log_path = self.log_dir / (title.lower().replace(" ", "-") + ".log")
        print(f"-- {title}: {' '.join(shlex.quote(str(a)) for a in argv)}", flush=True)
        with log_path.open("wb") as log:
            process = subprocess.Popen(
                argv, stdout=log, stderr=subprocess.STDOUT,
                env=env, cwd=cwd, stdin=subprocess.DEVNULL,
            )
            code = process.wait()
        if code != 0:
            tail = subprocess.run(
                ["tail", "-n", "60", str(log_path)],
                capture_output=True, text=True, check=True,
            ).stdout
            print(f"!! {title} failed (exit {code}); log: {log_path}", file=sys.stderr)
            print(tail, file=sys.stderr)
            sys.exit(1)

    def user_sh(self, script: str, *, env: dict[str, str] | None = None) -> list[str]:
        """argv running `script` as the target in an empty environment.

        The script always starts in the account HOME: inherited operator cwds
        made mise discover the operator's ancestor .tool-versions in earlier
        rehearsals. Command strings still choose their own cd.
        """
        assert self.home is not None
        environment = {
            "HOME": str(self.home), "USER": self.user, "LOGNAME": self.user,
            "PATH": TARGET_PATH, "TERM": "xterm-256color",
        } | (env or {})
        return [
            "sudo", "-n", "-u", self.user, "-H", "env", "-i",
            *(f"{key}={value}" for key, value in environment.items()),
            "/bin/zsh", "-c", "cd $HOME && " + script,
        ]

    def chown(self) -> str:
        group = pwd.getpwuid(pwd.getpwnam(self.user).pw_gid).pw_name
        return f"{self.user}:{group}"

    def q(self, value: str) -> str:
        return shlex.quote(value)

    # ---- steps ----------------------------------------------------------

    def create_user(self) -> None:
        self.banner("create user (user-test factory)")
        self.run(
            "create user",
            ["ansible-playbook", "-i", "localhost,", "-c", "local",
             str(self.source / "user-test.etc.pb"), "-e", f"USER_TEST_USERS={self.user}"],
            cwd=self.source,
        )

    def stage_source(self) -> None:
        assert self.stage is not None
        self.banner(f"stage source subset to {self.stage}")
        entries = [self.source / name for name in STAGE_ENTRIES]
        entries += [self.source / name for name in self.args.playbooks]
        missing = [str(path) for path in entries if not path.exists()]
        if missing:
            sys.exit(f"missing source entries to stage: {' '.join(missing)}")
        # Fresh stage as the target (owns the tree), refill as root with
        # target ownership: the operator's checkout stays untouched and the
        # target never needs to read operator-owned modes.
        self.run(
            "stage clear",
            self.user_sh(f"rm -rf {self.q(str(self.stage))} && mkdir -p {self.q(str(self.stage))}"),
        )
        self.run(
            "stage copy",
            ["sudo", "-n", "rsync", "-a", f"--chown={self.chown()}",
             *(str(path) for path in entries), f"{self.stage}/"],
        )
        self.run(
            "stage verify",
            self.user_sh(
                f"test -r {self.q(str(self.stage / self.args.playbooks[0]))}"
                f" && test -d {self.q(str(self.stage / 'tasks'))}"
            ),
        )

    def render(self) -> None:
        assert self.stage is not None
        for playbook in self.args.playbooks:
            self.banner(f"render {playbook} as {self.user}")
            extra = "".join(f" -e {self.q(item)}" for item in self.args.extra_vars)
            bypasses = "".join(f" -e {self.q(item)}" for item in RENDER_BYPASS_VARS)
            self.run(
                f"render {playbook}",
                self.user_sh(
                    f"cd {self.q(str(self.stage))} && exec ansible-playbook"
                    f" -i 'localhost,' -c local {self.q(playbook)}{bypasses}{extra}"
                ),
            )

    def install(self) -> None:
        self.banner("install zim2 host (canonical registry donor first)")
        self.run(
            "zim canonical assemble",
            self.user_sh("$HOME/.local/opt/zim2-main/bin/config-assemble.sh --context canonical"),
        )
        self.run(
            "zim aggregate install",
            self.user_sh(
                "exec $HOME/.local/opt/zim2-main/bin/install.sh",
                env={"COMPFUZOR_APTLANE_BYPASS": "1", "COMPFUZOR_ARCHLANE_BYPASS": "1"},
            ),
        )
        self.banner("install mise2 user lane (bash blocks + zim contribution)")
        self.run(
            "mise2 user install",
            self.user_sh("$HOME/.local/opt/mise2-main/bin/install-user.sh"),
        )

    def disable_modules(self) -> None:
        if not self.args.disable_modules:
            print("\n-- module disables: skipped (--disable-modules none)")
            return
        self.banner("disable unavailable-tool modules, rebuild Zim")
        for module in self.args.disable_modules:
            self.run(
                f"disable {module}",
                self.user_sh(
                    f"$HOME/.local/opt/zim2-main/bin/config-inputs.sh"
                    f" disable zimrc/zimrc 55-{self.q(module)}.conf"
                ),
            )
        self.run(
            "rebuild zim",
            self.user_sh("$HOME/.local/opt/zim2-main/bin/install-zim.sh"),
        )

    def install_mise_tool(self) -> None:
        if not self.args.mise_tool:
            print("\n-- mise tool proof: skipped (--mise-tool none)")
            return
        self.banner(f"prove mise end-to-end: mise use -g {self.args.mise_tool}")
        self.run(
            "mise tool install",
            self.user_sh(
                "export MISE_CONFIG_DIR=$HOME/.config/mise2/config &&"
                f" exec mise use -g {self.q(self.args.mise_tool)}",
            ),
        )

    def probe(self) -> None:
        assert self.home is not None
        if self.args.skip_probe:
            print("\n-- probe: skipped (--skip-probe)")
            return
        self.banner("verify with zimtest_account.py")
        self.run(
            "stage probe",
            ["sudo", "-n", "rsync", "-a", f"--chown={self.chown()}",
             str(self.source / "tests/integration/zimtest_account.py"),
             f"{self.home}/zimtest-account.py"],
        )
        probe_args = ["--opencode", self.args.opencode]
        if self.args.mise_tool:
            probe_args += ["--mise-tool", self.args.mise_tool]
        probe_args += self.args.probe_args
        self.run(
            "account probe",
            self.user_sh(
                "exec python3 $HOME/zimtest-account.py "
                + " ".join(self.q(item) for item in probe_args)
            ),
        )

    def summary(self) -> None:
        assert self.home is not None
        print(
            f"\n=== {self.user} provisioned; logs: {self.log_dir}\n"
            f"    explore:  sudo -iu {self.user}\n"
            f"    reverify: sudo -u {self.user} -H env -i HOME={self.home}"
            f" USER={self.user} LOGNAME={self.user} PATH={TARGET_PATH}"
            f" python3 {self.home}/zimtest-account.py --opencode {self.args.opencode}"
            + (f" --mise-tool {self.args.mise_tool}" if self.args.mise_tool else "")
            + "\n"
            "    teardown is manual: user-remove.sh from a rendered user-test"
            " deployment (or userdel -r + sudoers cleanup).",
        )


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("--user", required=True, help="user-test band account to provision")
    parser.add_argument("--source", type=Path, default=Path(__file__).resolve().parent.parent.parent,
                        help="operator compfuzor checkout to stage from")
    parser.add_argument("--stage-subdir", default="src/compfuzor", help="target-relative stage path")
    parser.add_argument(
        "--playbooks", default=",".join(DEFAULT_PLAYBOOKS),
        help="comma-separated playbooks to render, in order",
    )
    parser.add_argument(
        "--extra-vars", action="append", default=[], metavar="KEY=VAL",
        help="extra -e vars forwarded to every render (repeatable)",
    )
    parser.add_argument(
        "--disable-modules", default=",".join(DEFAULT_DISABLED_MODULES),
        help="comma-separated unavailable-tool modules to disable after install (none to skip)",
    )
    parser.add_argument(
        "--mise-tool", default="just",
        help="mise tool to install globally as the end-to-end proof (none to skip)",
    )
    parser.add_argument("--opencode", choices=("auto", "on", "off"), default="auto", help="probe OpenCode mode")
    parser.add_argument("--probe-args", nargs="*", default=[], help="extra args for zimtest_account.py")
    parser.add_argument("--skip-probe", action="store_true")
    parser.add_argument("--no-create", action="store_true", help="skip the user-test factory (account exists)")
    parser.add_argument("--no-stage", action="store_true", help="reuse the existing staged source")
    parser.add_argument("--log-dir", type=Path, default=None, help="override the run log directory")
    args = parser.parse_args()

    if not re.fullmatch(r"[a-z_][a-z0-9_-]{0,31}", args.user):
        parser.error("--user must be a safe account name")
    args.playbooks = tuple(item.strip() for item in args.playbooks.split(",") if item.strip())
    args.disable_modules = (
        () if args.disable_modules.strip().lower() == "none" else
        tuple(item.strip() for item in args.disable_modules.split(",") if item.strip())
    )
    args.mise_tool = "" if args.mise_tool.lower() == "none" else args.mise_tool
    source = args.source.resolve()

    subprocess.run(["sudo", "-n", "true"], check=True)
    user_exists = True
    try:
        pwd.getpwnam(args.user)
    except KeyError:
        user_exists = False
        if args.no_create:
            parser.error(f"--no-create given but {args.user} does not exist")

    setup = Setup(args, source)
    if not args.no_create:
        setup.create_user()
    setup.resolve_home()
    if not args.no_stage:
        setup.stage_source()
    setup.render()
    setup.install()
    setup.disable_modules()
    setup.install_mise_tool()
    setup.probe()
    setup.summary()


if __name__ == "__main__":
    main()
