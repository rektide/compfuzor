#!/usr/bin/env python3
"""Exercise the rendered mise-cache.ts cache inventory/gc/clear bin."""

from __future__ import annotations

import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent" / "mise-cache"
NODE = subprocess.run(["node", "-p", "process.execPath"], check=True, text=True, capture_output=True).stdout.strip()


def run(command: list[str], *, cwd: Path, env: dict[str, str], check: bool = True) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(command, cwd=cwd, env=env, check=False, text=True, capture_output=True)
    if check and result.returncode:
        raise AssertionError(f"command failed ({result.returncode}): {command}\n{result.stdout}\n{result.stderr}")
    return result


def render(playbook: str, payload: Path, type_: str, name: str, extra: dict = {}) -> None:
    payload.mkdir(parents=True, exist_ok=True)
    scenario = payload.parent / f"scenario-{name}.json"
    scenario.write_text(json.dumps({
        "TYPE": type_,
        "NAME": name,
        "INSTANCE": "main",
        "DIR": str(payload),
        "ETC": str(payload / "etc"),
        "BINS_DIR": str(payload / "bin"),
        "GET_URLS": [],
        "PKGS": [],
        "ARCH_PKGS": [],
        "BINS_RUN_BYPASS": True,
        "PKGS_BYPASS": True,
        "APT_BYPASS": True,
        "REPO_BYPASS": True,
        **extra,
    }), encoding="utf-8")
    ansible_env = os.environ.copy()
    ansible_env["ANSIBLE_CONFIG"] = str(ROOT / "ansible.cfg")
    run(
        ["ansible-playbook", "-i", "localhost,", "-c", "local", str(ROOT / playbook), "-e", f"@{scenario}"],
        cwd=ROOT,
        env=ansible_env,
    )


def check_missing_mise_install(payload: Path, temporary: Path) -> None:
    """A missing tool must fail before changing startup files or running children."""
    root = temporary / f"missing-mise-{payload.name}"
    home = root / "home"
    commands = root / "bin"
    home.mkdir(parents=True)
    commands.mkdir()
    for name in ("readlink", "dirname", "mktemp", "cat", "rm", "tr"):
        (commands / name).symlink_to(shutil.which(name))
    startup = home / ".zshenv"
    startup.write_text("# preserved startup\n")
    result = run([str(payload / "bin/install-user.sh")], cwd=temporary, env={
        "HOME": str(home), "PATH": str(commands), "ENV_BYPASS": "1", "V": "0",
    }, check=False)
    assert result.returncode == 1, result.stderr
    assert "mise is missing from PATH" in result.stderr, result.stderr
    assert startup.read_text() == "# preserved startup\n"
    assert not (home / ".config").exists(), "install children ran despite missing mise"


def test_mise_cache_bin() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="mise cache-", dir=SCRATCH) as tmp:
        temporary = Path(tmp)
        payload = temporary / "deploy"
        render("mise.opt.pb", payload, "mise", "mise-main")
        check_missing_mise_install(payload, temporary)

        bin_dir = payload / "bin"
        cache_bin = bin_dir / "mise-cache.ts"
        assert cache_bin.is_file()
        assert not (bin_dir / "mise-cache.sh").exists()  # bash precursor retired
        rendered = cache_bin.read_text(encoding="utf-8")
        assert rendered.startswith("#!/usr/bin/env node")
        # canonical render bakes the ordinary config default
        assert 'MISE_CONFIG_DEFAULT = "${XDG_CONFIG_HOME:-$HOME/.config}/mise"' in rendered
        assert "MISE2" not in rendered
        assert "MISE_CONFIG_DEFAULT" in (bin_dir / "config-mise-cache.ts").read_text(encoding="utf-8")
        # aggregate status.sh bakes the reporter with its fixed --fast arg
        assert "mise-cache.ts" in (bin_dir / "status.sh").read_text(encoding="utf-8")
        # the appended fresh-shell reporter rides the aggregate after the cache
        assert "status-mise-zsh.sh" in (bin_dir / "status.sh").read_text(encoding="utf-8")

        home = temporary / "home"
        xdg_cache = temporary / "xdg" / "cache"
        data = temporary / "data" / "mise"
        for area in (
            home / ".npm",
            home / ".gradle" / "caches",
            xdg_cache / "pip",
            xdg_cache / "pnpm",
            data / "downloads",
            data / "installs" / "node",
            data / "installs" / "rust",
        ):
            area.mkdir(parents=True)
            (area / "payload").write_bytes(os.urandom(4096))
        # Executable failing stubs shadow the real tools: command -v reports
        # them, every catalog query returns empty (so the fallback applies),
        # and no real tool runs -- npm would otherwise create ~/.npm and
        # ~/.config as a side effect of being queried.
        shims = temporary / "shims"
        shims.mkdir()
        for tool in ("mise", "npm", "pnpm", "go", "deno", "bun", "uv", "pip", "dotnet", "yarn"):
            stub = shims / tool
            stub.write_text("#!/bin/sh\nexit 1\n", encoding="utf-8")
            stub.chmod(0o755)
        # mise becomes a dispatcher: a fixed installed-tool map for `ls`
        # (detection input) and an XDG-relative answer for `cache path`.
        (shims / "mise").write_text(
            "#!/bin/sh\n"
            'printf "mise %s\\n" "$*" >> "$TOOL_LOG"\n'
            '[ "$DISCOVERY_FAIL" = 1 ] && exit 1\n'
            '[ "$DISCOVERY_FAIL" = malformed ] && { printf "not-json\\n"; exit 0; }\n'
            'case "$1" in\n'
            '  ls) if [ "$2" = "--prunable" ]; then printf \'{"rust":[{"version":"1.80.0"}]}\\n\'; else printf \'{"bun":[{"version":"1.0.0"}],"go":[{"version":"1.26.0"}]}\\n\'; fi ;;\n'
            '  cache) [ "$2" = "path" ] && printf \'%s/mise\\n\' "$XDG_CACHE_HOME" ;;\n'
            "esac\n",
            encoding="utf-8",
        )
        env = {
            "HOME": str(home),
            "XDG_CACHE_HOME": str(xdg_cache),
            "MISE_DATA_DIR": str(data),
            # node for the bin itself; the stubs shadow the catalog tools
            "PATH": f"{shims}:{Path(NODE).parent}:/usr/bin:/bin",
            "RUSTUP_HOME": "",
            "CARGO_HOME": "",
            "TOOL_LOG": str(temporary / "tool.log"),
        }

        listed = run([str(cache_bin), "list"], cwd=temporary, env=env)
        for name in ("npm", "gradle", "pip", "pnpm", "mise-downloads", "mise-installs"):
            assert f"{name:<14} present" in listed.stdout, listed.stdout
        assert "visibility only" in listed.stdout

        fast = run([str(cache_bin), "status", "--fast"], cwd=temporary, env=env)
        assert "cache areas: 7 present" in fast.stdout, fast.stdout
        assert str(home / ".gradle" / "caches") in fast.stdout
        assert "TOTAL" not in fast.stdout  # --fast skips du

        full = run([str(cache_bin), "status"], cwd=temporary, env=env)
        assert "TOTAL" in full.stdout, full.stdout
        assert "rust@1.80.0" in full.stdout, full.stdout
        # expand areas break installs down per tool
        assert "node" in full.stdout and "rust" in full.stdout

        # aggregate status runs the reporter with its fixed args
        aggregate = run([str(bin_dir / "status.sh"), "--fast"], cwd=temporary, env=env, check=False)
        assert "=== mise-cache.ts ===" in aggregate.stdout, aggregate.stdout

        gc = run([str(cache_bin), "gc", "--all", "--dry-run"], cwd=temporary, env=env)
        assert "mise prune --tools" not in gc.stdout, gc.stdout
        assert "[dry-run] pnpm store prune" in gc.stdout, gc.stdout

        dry = run([str(cache_bin), "clear", "gradle", "pnpm", "--dry-run"], cwd=temporary, env=env)
        assert f"[dry-run] rm -rf {home / '.gradle' / 'caches'}" in dry.stdout, dry.stdout
        assert f"[dry-run] rm -rf {xdg_cache / 'pnpm'}" in dry.stdout, dry.stdout
        assert (home / ".gradle" / "caches").exists()

        visibility = run([str(cache_bin), "clear", "mise-installs"], cwd=temporary, env=env)
        assert "no clear action" in visibility.stdout, visibility.stdout
        assert (data / "installs").exists()

        unknown = run([str(cache_bin), "clear", "bogus"], cwd=temporary, env=env, check=False)
        assert unknown.returncode == 2 and "unknown area: bogus" in unknown.stderr

        cleared = run([str(cache_bin), "clear", "gradle"], cwd=temporary, env=env)
        assert f"rm -rf {home / '.gradle' / 'caches'}" in cleared.stdout, cleared.stdout
        assert not (home / ".gradle" / "caches").exists()
        # unselected areas untouched
        assert (home / ".npm").exists()

        # Native clear availability must not execute bare tools, including
        # during dry-run. Query calls remain allowed and get logged explicitly.
        (shims / "npm").write_text(
            '#!/bin/sh\nprintf "npm %s\\n" "$*" >> "$TOOL_LOG"\nexit 1\n',
            encoding="utf-8",
        )
        tool_log = Path(env["TOOL_LOG"])
        tool_log.write_text("")
        native_dry = run([str(cache_bin), "clear", "npm", "--dry-run"], cwd=temporary, env=env)
        assert "[dry-run] npm cache clean --force" in native_dry.stdout
        assert sorted(tool_log.read_text().splitlines()) == ["mise cache path", "npm config get cache"], tool_log.read_text()
        assert (home / ".npm").exists()

        # Deterministic allocation stub: Rust's two toolchain leaves share
        # one physical root via a symlink and must contribute only once.
        rust_root = data / "installs" / "rust"
        rustup = home / ".rustup"
        rustup.mkdir()
        (rustup / "toolchains").symlink_to(rust_root, target_is_directory=True)
        for path in (home / ".cargo" / "registry", home / ".cargo" / "git", rustup / "downloads"):
            path.mkdir(parents=True)
        du_stub = shims / "du"
        du_stub.write_text(
            '#!/bin/sh\n[ "$DU_FAIL" = 1 ] && exit 1\nshift 2\n'
            'for path do\ncase "${path##*/}" in registry) kb=12;; git) kb=8;; rust) kb=20;; *) kb=4;; esac\n'
            'printf "%s\\t%s\\n" "$kb" "$path"\ndone\n', encoding="utf-8",
        )
        du_stub.chmod(0o755)
        grouped = run([str(cache_bin), "status"], cwd=temporary, env=env)
        assert f'{"Rust":<14} {"44.0K":>9}  topic total' in grouped.stdout, grouped.stdout
        assert f'{"  toolchains":<14} {"20.0K":>9}  Rust subtotal' in grouped.stdout, grouped.stdout
        assert f'{"  libraries":<14} {"20.0K":>9}  Rust subtotal' in grouped.stdout, grouped.stdout
        assert f'{"  ancillary":<14} {"4.0K":>9}  Rust subtotal' in grouped.stdout, grouped.stdout
        assert "registry" in grouped.stdout and "git" in grouped.stdout
        assert "Node" in grouped.stdout
        assert f'{"Node":<14} {"8.0K":>9}  topic total' in grouped.stdout, grouped.stdout
        assert f'{"TOTAL":<14} {"44.0K":>9}' in grouped.stdout, grouped.stdout
        (home / "go" / "pkg" / "mod").mkdir(parents=True)
        (xdg_cache / "go-build").mkdir()
        go_grouped = run([str(cache_bin), "status"], cwd=temporary, env=env)
        assert f'{"Go":<14} {"8.0K":>9}  topic total' in go_grouped.stdout, go_grouped.stdout
        failed_du = run([str(cache_bin), "status"], cwd=temporary, env={**env, "DU_FAIL": "1"})
        assert f'{"Rust":<14} {"unknown":>9}  topic total' in failed_du.stdout, failed_du.stdout
        failed_prunable = run([str(cache_bin), "status", "--fast"], cwd=temporary, env={**env, "DISCOVERY_FAIL": "1"})
        assert "unavailable:" in failed_prunable.stdout and "  none" not in failed_prunable.stdout
        du_stub.unlink()

        # Exact overrides: an explicit state root must not acquire /mise;
        # installs override outranks data, and XDG data is the default parent.
        state = temporary / "state-override"
        installs = temporary / "installs-override"
        state.mkdir()
        installs.mkdir()
        override_env = {**env, "MISE_STATE_DIR": str(state), "MISE_INSTALLS_DIR": str(installs)}
        override = run([str(cache_bin), "list"], cwd=temporary, env=override_env)
        assert f'{"mise-state":<14} present' in override.stdout, override.stdout
        assert f'{"mise-installs":<14} present' in override.stdout, override.stdout
        override_status = run([str(cache_bin), "status", "--fast"], cwd=temporary, env=override_env)
        assert str(state) in override_status.stdout and str(state / "mise") not in override_status.stdout
        assert str(installs) in override_status.stdout
        xdg_data = temporary / "xdg-data"
        (xdg_data / "mise" / "installs").mkdir(parents=True)
        xdg_env = {**env, "MISE_DATA_DIR": "", "XDG_DATA_HOME": str(xdg_data)}
        xdg_status = run([str(cache_bin), "status", "--fast"], cwd=temporary, env=xdg_env)
        assert str(xdg_data / "mise" / "installs") in xdg_status.stdout

        # config lane: config-mise-cache.ts composes into config.sh and
        # stages the detected catalog (base + areas mapped from the fake
        # mise tool list: bun, go)
        config_bin = bin_dir / "config-mise-cache.ts"
        assert config_bin.is_file()
        assert "config-mise-cache.ts" in (bin_dir / "config.sh").read_text(encoding="utf-8")
        staged = run([str(config_bin)], cwd=temporary, env=env)
        assert "staged" in staged.stdout and "2 mise tools" in staged.stdout, staged.stdout
        assert (payload / "etc" / "mise-cache.areas.json").is_file()
        catalog_path = payload / "etc" / "mise-cache.areas.json"
        saved = catalog_path.read_bytes()
        for failure in ("1", "malformed"):
            failed = run([str(config_bin)], cwd=temporary, env={**env, "DISCOVERY_FAIL": failure}, check=False)
            assert failed.returncode == 1 and "catalog unchanged" in failed.stderr, failed.stderr
            assert catalog_path.read_bytes() == saved

        detected = run([str(cache_bin), "list"], cwd=temporary, env=env)
        assert "catalog: computed" in detected.stdout, detected.stdout
        for name in ("bun", "go-mod", "go-build"):  # mapped from fake mise ls
            assert f"{name:<14} present" in detected.stdout or f"{name:<14} absent" in detected.stdout
        assert "npm" not in detected.stdout  # node not in the fake tool list
        assert "pnpm" not in detected.stdout
        # detection gates gc selection too: pnpm has no gc offer anymore
        detected_gc = run([str(cache_bin), "gc", "--all", "--dry-run"], cwd=temporary, env=env, check=False)
        assert detected_gc.returncode == 2
        assert "mise prune --tools" not in detected_gc.stdout, detected_gc.stdout
        assert "pnpm store prune" not in detected_gc.stdout

        # staged catalog removed -> rendered fallback returns
        (payload / "etc" / "mise-cache.areas.json").unlink()
        fallback = run([str(cache_bin), "list"], cwd=temporary, env=env)
        assert "rendered fallback" in fallback.stdout and "npm" in fallback.stdout

        empty = temporary / "empty-home"
        empty.mkdir()
        env["HOME"] = str(empty)
        env.pop("XDG_CACHE_HOME")
        env.pop("MISE_DATA_DIR")
        bare = run([str(cache_bin), "status", "--fast"], cwd=temporary, env=env, check=False)
        assert bare.returncode == 2 and "no cache areas present" in bare.stdout

        # Custom-root render of the ordinary playbook: the deployment's
        # chosen root is the only knob. With the canonical default equal to
        # mise's native default, a custom root is what makes the fresh-shell
        # import check discriminating, so it carries that verification here.
        payload2 = temporary / "deploy2"
        custom_root = "$HOME/.config/mise custom/config"
        render("mise.opt.pb", payload2, "mise", "mise-custom", extra={
            "mise_config_dir": custom_root,
            "NAME": "mise-custom",
        })
        check_missing_mise_install(payload2, temporary)
        text = (payload2 / "bin" / "mise-cache.ts").read_text(encoding="utf-8")
        assert 'MISE_CONFIG_DEFAULT = "$HOME/.config/mise custom/config"' in text
        assert "MISE2" not in text
        config_text = (payload2 / "bin" / "config-mise-cache.ts").read_text(encoding="utf-8")
        assert 'MISE_CONFIG_DEFAULT = "$HOME/.config/mise custom/config"' in config_text
        # Shells must select the same config BEFORE zim-mise activates, not
        # merely the maintenance bins. Exercise rendered nested Jinja + shell
        # expansion, including spaces and explicit caller overrides.
        module = payload2 / "etc" / "zim-modules" / "mise-config" / "init.zsh"
        fragment = payload2 / "etc" / "zim" / "zimenv" / "active" / "10-mise-config.conf"
        assert str(module.parent) in fragment.read_text()
        assert "{{" not in module.read_text()
        shell_env = {"HOME": str(temporary / "shell home"), "PATH": "/usr/bin:/bin"}
        probe = 'source "$1"; print -r -- "$MISE_CONFIG_DIR"'
        selected = run(["zsh", "-dfc", probe, "probe", str(module)], cwd=temporary, env=shell_env)
        assert selected.stdout.strip() == f"{shell_env['HOME']}/.config/mise custom/config"
        # Explicit MISE_CONFIG_DIR (native meaning) wins over the rendered root.
        selected = run(
            ["zsh", "-dfc", probe, "probe", str(module)],
            cwd=temporary, env=shell_env | {"MISE_CONFIG_DIR": "/explicit mise"},
        )
        assert selected.stdout.strip() == "/explicit mise"
        # The maintenance bins honor the same precedence: a caller's explicit
        # MISE_CONFIG_DIR routes mise through it instead of forcing the
        # rendered root (the old mise2 behavior clobbered the caller).
        (shims / "mise").write_text(
            "#!/bin/sh\n"
            'printf "mise %s\\n" "$*" >> "$TOOL_LOG"\n'
            'printf "config=%s\\n" "$MISE_CONFIG_DIR" >> "$TOOL_LOG"\n'
            'case "$1" in ls) printf \'{"just":["x"]}\\n\' ;; esac\n',
            encoding="utf-8",
        )
        tool_log = Path(env["TOOL_LOG"])
        tool_log.write_text("")
        routed = run(
            [str(payload2 / "bin" / "config-mise-cache.ts"), "--stdout"],
            cwd=temporary, env=env | {"MISE_CONFIG_DIR": "/explicit mise"}, check=False,
        )
        assert routed.returncode == 0 and "config=/explicit mise" in tool_log.read_text(), routed.stderr
        tool_log.write_text("")
        default_rooted = run(
            [str(payload2 / "bin" / "config-mise-cache.ts"), "--stdout"],
            cwd=temporary, env=env, check=False,
        )
        assert default_rooted.returncode == 0, default_rooted.stderr
        assert f"config={env['HOME']}/.config/mise custom/config" in tool_log.read_text(), tool_log.read_text()
        # A caller's matching environment must not conceal a missing import.
        # Then exercise the actual startup module, not just its advertised file.
        shell_home = Path(shell_env["HOME"])
        shell_home.mkdir()
        status_commands = temporary / "shell-commands"
        status_commands.mkdir()
        (status_commands / "mise").write_text('#!/bin/sh\nprintf "%s\\n" "${TEST_MANAGER:-pnpm}"\n')
        (status_commands / "mise").chmod(0o755)
        status_env = shell_env | {
            "PATH": f"{status_commands}:/usr/bin:/bin",
            "ENV_BYPASS": "1",
            "MISE_CONFIG_DIR": f"{shell_home}/.config/mise custom/config",
            "STATUS_MODULE": str(module),
        }
        reporter = str(payload2 / "bin/status-mise-zsh.sh")
        missing = run([reporter], cwd=temporary, env=status_env, check=False)
        assert missing.returncode == 1 and "config mismatch" in missing.stderr, missing.stderr
        (shell_home / ".zshenv").write_text('source "$STATUS_MODULE"\n')
        healthy = run([reporter], cwd=temporary, env=status_env)
        assert "mise zsh: ok:" in healthy.stdout, healthy.stdout
        wrong_setting = run([reporter], cwd=temporary, env=status_env | {"TEST_MANAGER": "npm"}, check=False)
        assert wrong_setting.returncode == 1 and "expected pnpm" in wrong_setting.stderr
        # One canonical variable: an inherited MISE_CONFIG_DIR cannot redirect
        # the expected root past what the fresh shell actually selects (the
        # probe strips it), so a caller-supplied different root fails loudly
        # instead of masking a missing selection.
        masked = run(
            [reporter],
            cwd=temporary, env=status_env | {"MISE_CONFIG_DIR": str(temporary / "custom config")}, check=False,
        )
        assert masked.returncode == 1 and "config mismatch" in masked.stderr, masked.stderr
        # Leave rendered files only when requested, for a separate tsgo pass.
        if os.environ.get("MISE_CACHE_RENDER_DIR"):
            destination = Path(os.environ["MISE_CACHE_RENDER_DIR"])
            for name, source in (("mise", payload), ("mise-custom", payload2)):
                (destination / name).mkdir(parents=True, exist_ok=True)
                for filename in ("mise-cache.ts", "config-mise-cache.ts"):
                    shutil.copyfile(source / "bin" / filename, destination / name / filename)


if __name__ == "__main__":
    test_mise_cache_bin()
    print("ok: mise cache bin")
