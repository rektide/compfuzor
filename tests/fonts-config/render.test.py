#!/usr/bin/env python3
"""Focused fonts-configuration tests.

Covers the terminal-CONFIG half of the fonts effort (font files are the
separate sidepkg/package lanes):

- catalog resolution through the pure filter logic in
  library/filter_plugins/fonts.py: alias -> arch/deb package lists (deb gaps
  skipped without error), mono-preference family resolution, loud failures
  for unknown aliases and bad distros;
- vars/fonts.yaml is catalog-only: no declaration key (LINKS, BINS,
  ETC_FILES, CONFIG_DEFINITIONS, SYSTEMD_UNITS) may ride it, because it is
  include_defaults-loaded for EVERY playbook and a declaration there would
  freeze framework merges exactly like an extra-var-ridden profile
  (see tests/kanata-deck); exactly the four active aliases load, the rest
  stay commented, and the paid Berkeley Mono entry stays commented too;
- the three rendered playbooks carry the selected family: ghostty's
  CONFIG-assembled etc/ghostty.conf (default iosevka-term Mono family;
  FONT_ALIAS=proggy + GHOSTTY_THEME override), kitty's fonts drop-in
  (font_family + symbol_map onto the symbols catalog family; hook installer
  has no silent-no-op --names spelling), rio's config.toml [fonts] family;
- delivery Pattern A in scratch: ghostty archives a pre-existing live config
  as config.pre-compfuzor before linking; kitty's conf.d glob repairs the old
  hooks, preserves user snippets, loads new snippets in filename order, and is
  idempotent across native/Flatpak installs; flatpak installers skip loudly
  (message + exit 0, no receiver directory) when flatpak is absent.

Renders execute with a stripped environment (scratch HOME/XDG, no user
shims on PATH) and PREFIX_DIR redirected into scratch, so no live material
is touched. A live fence still snapshots the real ~/.config/{kitty,ghostty,
rio} trees and ~/.local/share/compfuzor before/after.
"""

from __future__ import annotations

import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

import yaml


ROOT = Path(__file__).resolve().parents[2]
SCRATCH = ROOT / ".test-agent" / "fonts-config"
CATALOG_FILE = ROOT / "vars" / "fonts.yaml"
FILTERS = ROOT / "library" / "filter_plugins"

ACTIVE_ALIASES = {"iosevka-term", "symbols", "proggy", "hack-mono"}
DECLARATION_KEYS = ("LINKS", "BINS", "ETC_FILES", "CONFIG_DEFINITIONS", "SYSTEMD_UNITS")

LIVE_FENCE_DIRS = (
    str(Path.home() / ".config" / "kitty"),
    str(Path.home() / ".config" / "ghostty"),
    str(Path.home() / ".config" / "rio"),
    str(Path.home() / ".local" / "share" / "compfuzor"),
)

SYMBOL_RANGES_PREFIX = "symbol_map U+e000-U+e00a,"


def run(*command: str, env: dict[str, str], cwd: Path = ROOT, check: bool = True) -> subprocess.CompletedProcess[str]:
    result = subprocess.run(command, cwd=cwd, env=env, capture_output=True, text=True)
    if check and result.returncode:
        raise AssertionError(f"{command} failed ({result.returncode}):\n{result.stdout}\n{result.stderr}")
    return result


def clean_environment(home: Path, xdg: Path) -> dict[str, str]:
    environment = {
        "PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
        "HOME": str(home),
        "XDG_CONFIG_HOME": str(xdg / "config"),
        "XDG_DATA_HOME": str(xdg / "data"),
        "XDG_CACHE_HOME": str(xdg / "cache"),
        "ANSIBLE_CONFIG": str(ROOT / "ansible.cfg"),
    }
    for key in ("USER", "LOGNAME", "LANG"):
        if os.environ.get(key):
            environment[key] = os.environ[key]
    return environment


def tree_state(path: Path) -> dict[str, str]:
    state: dict[str, str] = {}
    if not path.exists() and not path.is_symlink():
        return state
    for item in sorted(path.rglob("*")):
        if item.is_dir() and not item.is_symlink():
            continue
        state[str(item)] = f"link:{os.readlink(item)}" if item.is_symlink() else hashlib.sha256(item.read_bytes()).hexdigest()
    return state


def assert_unchanged(before: dict[str, dict[str, str]], after: dict[str, dict[str, str]], label: str) -> None:
    for key in before:
        if before[key] != after.get(key):
            raise AssertionError(f"{label}: live state changed: {key}")
    for key in after:
        if key not in before:
            raise AssertionError(f"{label}: live path created: {key}")


def live_fence_snapshot() -> dict[str, dict[str, str]]:
    return {name: tree_state(Path(name)) for name in LIVE_FENCE_DIRS}


def render(env: dict[str, str], tmp: Path, playbook: str, *extra: str) -> Path:
    prefix = tmp / f"prefix-{playbook}"
    run("ansible-playbook", "-i", "localhost,", "-c", "local", playbook,
        "-e", "PKGS_BYPASS=True", "-e", "APT_BYPASS=True",
        "-e", f"PREFIX_DIR={prefix}", *extra, env=env)
    return prefix


def test_catalog_resolution() -> None:
    sys.path.insert(0, str(FILTERS))
    from fonts import resolve_fonts_family, resolve_fonts_pkgs

    catalog = yaml.safe_load(CATALOG_FILE.read_text())["FONTS_CATALOG"]

    assert resolve_fonts_pkgs(catalog, ["iosevka-term"], "arch") == ["ttf-iosevkaterm-nerd"]
    assert resolve_fonts_pkgs(catalog, ["iosevka-term"], "deb") == ["fonts-iosevka-term"]
    assert resolve_fonts_pkgs(catalog, ["iosevka-term", "symbols"], "deb") == ["fonts-iosevka-term", "fonts-nerd-symbols"]
    # deb gap: proggy has no Debian package -- skipped, not an error
    assert resolve_fonts_pkgs(catalog, ["proggy"], "deb") == []
    assert resolve_fonts_pkgs(catalog, ["proggy", "symbols"], "arch") == ["ttf-proggyclean-nerd", "ttf-nerd-fonts-symbols-mono"]
    # dedup while preserving order
    assert resolve_fonts_pkgs(catalog, ["symbols", "iosevka-term", "symbols"], "arch") == [
        "ttf-nerd-fonts-symbols-mono", "ttf-iosevkaterm-nerd"]
    # single alias accepted
    assert resolve_fonts_pkgs(catalog, "symbols", "deb") == ["fonts-nerd-symbols"]

    # mono preference: DEFAULT variant documented in `name`, terminals get Mono
    assert resolve_fonts_family(catalog, "iosevka-term") == "IosevkaTerm Nerd Font Mono"
    # Mono-only entries carry the Mono family as `name` directly
    assert resolve_fonts_family(catalog, "symbols") == "Symbols Nerd Font Mono"
    assert resolve_fonts_family(catalog, "proggy") == "ProggyClean Nerd Font Mono"
    assert resolve_fonts_family(catalog, "hack-mono") == "Hack Nerd Font Mono"

    for bad in (lambda: resolve_fonts_pkgs(catalog, ["nope"], "deb"),
                lambda: resolve_fonts_pkgs(catalog, ["proggy"], "rpm"),
                lambda: resolve_fonts_family(catalog, "nope")):
        try:
            bad()
        except Exception as error:
            assert "fonts" in str(error), f"unexpected error shape: {error}"
        else:
            raise AssertionError("bad input resolved without a loud failure")


def test_catalog_file_is_catalog_only() -> None:
    text = CATALOG_FILE.read_text()
    profile = yaml.safe_load(text)
    assert set(profile) == {"FONTS_CATALOG"}, (
        f"vars/fonts.yaml grew non-catalog keys {sorted(set(profile) - {'FONTS_CATALOG'})}; "
        "it is include_defaults-loaded for every playbook"
    )
    for key in DECLARATION_KEYS:
        assert key not in profile, f"declaration key {key} rode the font catalog"
    assert set(profile["FONTS_CATALOG"]) == ACTIVE_ALIASES, (
        f"active aliases drifted: {sorted(profile['FONTS_CATALOG'])}"
    )
    for alias, entry in profile["FONTS_CATALOG"].items():
        assert entry.get("alias") == alias, f"entry {alias} disagrees with its own alias field"
        for field in ("name", "arch", "deb", "note"):
            assert field in entry, f"active entry {alias} lost its {field} field"
    # the inventory stays present but dormant: the long tail and the paid
    # Berkeley Mono entry must remain commented
    for marker in ("#berkeley-mono:", "#jetbrains-mono:", "#victor-mono:"):
        assert marker in text, f"commented catalog entry disappeared: {marker}"
    assert "Berkeley Mono" in text and "berkeleymono.com" in text


def test_renders_carry_selected_family(tmp: Path, env: dict[str, str]) -> None:
    # ghostty: default alias
    prefix = render(env, tmp, "ghostty.etc.pb")
    config = (prefix / "ghostty" / "etc" / "ghostty.conf").read_text()
    assert 'font-family = "IosevkaTerm Nerd Font Mono"' in config
    assert "font-size = 20" in config and "window-padding-x = 6" in config
    assert "theme" not in config, "theme must stay unset unless requested"
    for piece in ("config.d/10-fonts.conf", "config.d/20-window.conf"):
        assert (prefix / "ghostty" / piece).is_file(), f"missing assembly piece {piece}"

    # ghostty: deck selection (proggy) + theme knob
    prefix = render(env, tmp, "ghostty.etc.pb", "-e", "FONT_ALIAS=proggy", "-e", "GHOSTTY_THEME=chance-of-storm")
    config = (prefix / "ghostty" / "etc" / "ghostty.conf").read_text()
    assert 'font-family = "ProggyClean Nerd Font Mono"' in config
    assert "theme = chance-of-storm" in config

    # kitty: fonts drop-in (family + symbol_map onto the catalog symbols family)
    prefix = render(env, tmp, "kitty.etc.pb")
    dropin = (prefix / "kitty" / "etc" / "conf.d" / "50-fonts.conf").read_text()
    assert "font_family IosevkaTerm Nerd Font Mono" in dropin
    assert dropin.count("Symbols Nerd Font Mono") == 1
    assert SYMBOL_RANGES_PREFIX in dropin, "symbol_map ranges lost"
    installer = (prefix / "kitty" / "bin" / "install-user.sh").read_text()
    assert "globinclude conf.d/*.conf" in installer
    assert "globinclude *.conf" not in installer
    flatpak_installer = (prefix / "kitty" / "bin" / "install-flatpak.sh").read_text()
    assert "globinclude conf.d/*.conf" in flatpak_installer
    assert "globinclude *.conf" not in flatpak_installer
    assert "block-in-file -n" in installer, "hook lost its block namespace"
    assert "--names" not in installer, "silent-no-op --names spelling survived the conversion"

    # rio: config.toml [fonts] family
    prefix = render(env, tmp, "rio.etc.pb", "-e", "FONT_ALIAS=proggy")
    config_toml = (prefix / "rio" / "etc" / "config.toml").read_text()
    assert "[fonts]" in config_toml
    assert 'family = "ProggyClean Nerd Font Mono"' in config_toml
    assert "size = 20" in config_toml

    return None


def assert_kitty_config(receiver: Path, env: dict[str, str], font_size: int,
                       font_family: str = "IosevkaTerm Nerd Font Mono") -> None:
    if not shutil.which("kitty", path=env["PATH"]):
        print("fonts-config: kitty absent; skipping real-parser check")
        return
    result = run("kitty", "+runpy", (
        "from kitty.config import load_config; bad = []; "
        f"opts = load_config({str(receiver / 'kitty.conf')!r}, accumulate_bad_lines=bad); "
        "assert not bad, bad; "
        f"assert opts.font_size == {font_size}, opts.font_size; "
        f"assert str(opts.font_family) == {font_family!r}, opts.font_family; "
        "assert opts.scrollback_lines == 4321, opts.scrollback_lines"
    ), env=env)
    assert not result.stderr, f"Kitty parser warnings: {result.stderr}"


def test_kitty_dropins(tmp: Path, env: dict[str, str], prefix: Path) -> None:
    # Simulate a future managed snippet: installers must deliver all generated
    # drop-ins, not just hard-code 50-fonts.conf. Never replace the shared dir.
    generated = prefix / "kitty" / "etc" / "conf.d"
    (generated / "60-scrollback.conf").write_text("scrollback_lines 4321\n")
    (generated / "ignored.txt").write_text("not_a_kitty_option yes\n")

    # Exercise the Flatpak install path without requiring an installed app.
    fakebin = tmp / "fakebin"
    fakebin.mkdir()
    flatpak = fakebin / "flatpak"
    flatpak.write_text('#!/bin/sh\n[ "$1" = info ]\n')
    flatpak.chmod(0o755)
    flatpak_env = dict(env, PATH=f"{fakebin}:{env['PATH']}", KITTY_FLATPAK_ID="test.kitty")
    for installer, install_env in (
        ("install-user.sh", env),
        ("install-flatpak.sh", flatpak_env),
    ):
        # Fresh config, original wildcard, and the too-narrow first fix.
        for index, old_hook in enumerate((None, "globinclude *.conf", "include 50-fonts.conf")):
            # Separate the native cases with XDG_CONFIG_HOME; Flatpak uses its ID.
            if installer == "install-user.sh":
                receiver = Path(env["XDG_CONFIG_HOME"]) / f"native-{index}" / "kitty"
                case_env = dict(install_env, XDG_CONFIG_HOME=str(receiver.parent))
            else:
                app_id = f"test.kitty{index}"
                receiver = Path(env["HOME"]) / f".var/app/{app_id}/config/kitty"
                case_env = dict(install_env, KITTY_FLATPAK_ID=app_id)
            receiver.mkdir(parents=True)
            user_config = (
                '# BEGIN_KITTY_FONTS\nfont_family family="FantasqueSansM Nerd Font"\n# END_KITTY_FONTS\n'
                'include rc.conf\n'
            )
            (receiver / "rc.conf").write_text("font_size 17\n")
            unrelated = "font_size 91\nnot_a_kitty_option yes\n"
            (receiver / "test-listen.conf").write_text(unrelated)
            config = user_config
            if old_hook is not None:
                config += f"# kitty start\n# source: <STDIN>\n{old_hook}\n# kitty end\n"
                (receiver / "50-fonts.conf").symlink_to(generated / "50-fonts.conf")
            (receiver / "kitty.conf").write_text(config)
            dropins = receiver / "conf.d"
            dropins.mkdir()
            # Creation order differs from filename order. The managed 50-fonts
            # must override 10-early, while 90-local must override rc.conf.
            local = "font_size 23\n"
            (dropins / "90-local.conf").write_text(local)
            (dropins / "10-early.conf").write_text("font_size 13\nfont_family monospace\n")
            (dropins / "ignored.txt").write_text(unrelated)
            script = str(prefix / "kitty" / "bin" / installer)
            for _ in range(2):
                run(script, env=case_env)
            kitty_conf = (receiver / "kitty.conf").read_text()
            assert kitty_conf.count("globinclude conf.d/*.conf") == 1, "hook is not idempotent"
            assert "globinclude *.conf" not in kitty_conf
            assert "include 50-fonts.conf" not in kitty_conf
            assert kitty_conf.startswith(user_config), "existing kitty text was rewritten"
            assert not dropins.is_symlink(), "shared drop-in directory was replaced"
            for name in ("50-fonts.conf", "60-scrollback.conf"):
                assert (dropins / name).is_symlink()
                assert (dropins / name).resolve() == (generated / name).resolve()
            assert (dropins / "90-local.conf").read_text() == local
            assert (receiver / "test-listen.conf").read_text() == unrelated
            assert_kitty_config(receiver, case_env, 23)

            # No reinstall or kitty.conf edit: newly added snippets are live.
            (dropins / "99-override.conf").write_text("font_size 29\nfont_family Hack Nerd Font Mono\n")
            assert_kitty_config(receiver, case_env, 29, "Hack Nerd Font Mono")
            assert (receiver / "kitty.conf").read_text() == kitty_conf

            # Refuse to clobber an unrelated file at a managed snippet name.
            managed = dropins / "50-fonts.conf"
            managed.unlink()
            managed.write_text("font_family My Local Font\n")
            result = run(script, env=case_env, check=False)
            assert result.returncode != 0 and "refusing to replace" in result.stderr
            assert managed.read_text() == "font_family My Local Font\n"

            # A directory symlink would silently redirect writes elsewhere.
            saved_dropins = receiver / "saved-dropins"
            dropins.rename(saved_dropins)
            dropins.symlink_to(saved_dropins, target_is_directory=True)
            before = tree_state(receiver)
            result = run(script, env=case_env, check=False)
            assert result.returncode != 0 and "symlinked drop-in directory" in result.stderr
            assert tree_state(receiver) == before


def test_delivery_pattern_a(tmp: Path, env: dict[str, str]) -> None:
    # ghostty: archive pre-existing live config, then link
    prefix = render(env, tmp, "ghostty.etc.pb")
    receiver = Path(env["XDG_CONFIG_HOME"]) / "ghostty"
    receiver.mkdir(parents=True)
    (receiver / "config").write_text("font-family = \"Old Font\"\n")
    run(str(prefix / "ghostty" / "bin" / "install-user.sh"), env=env)
    archived = (receiver / "config.pre-compfuzor").read_text()
    assert 'font-family = "Old Font"' in archived, "pre-existing live config was not preserved"
    config = receiver / "config"
    assert config.is_symlink() and os.readlink(config).endswith("ghostty/etc/ghostty.conf")

    render(env, tmp, "kitty.etc.pb")

    # flatpak installers skip loudly when flatpak is absent (workhorse)
    for playbook, app_dir in (("ghostty", "ghostty"), ("kitty", "kitty"), ("rio", "rio")):
        prefix = tmp / f"prefix-{playbook}.etc.pb"
        result = run(str(prefix / playbook / "bin" / "install-flatpak.sh"), env=env, check=False)
        assert result.returncode == 0, f"{playbook} flatpak skip must exit 0"
        assert "skipping" in result.stderr, f"{playbook} flatpak skip was not loud"
        assert not (Path(env["HOME"]) / ".var" / "app").exists(), (
            f"{playbook} flatpak skip created a receiver directory"
        )

    test_kitty_dropins(tmp, env, prefix=tmp / "prefix-kitty.etc.pb")


def main() -> None:
    SCRATCH.mkdir(parents=True, exist_ok=True)
    readme = SCRATCH / "README.md"
    if not readme.exists():
        readme.write_text(
            "# fonts-config test scratch\n\nIsolated renders and installer runs for\n"
            "tests/fonts-config/render.test.py. Safe to delete.\n"
        )
    fence_before = live_fence_snapshot()

    test_catalog_resolution()
    test_catalog_file_is_catalog_only()
    with tempfile.TemporaryDirectory(dir=SCRATCH, prefix="fonts-") as directory:
        tmp = Path(directory)
        home = tmp / "home"
        xdg = tmp / "xdg"
        home.mkdir()
        xdg.mkdir()
        env = clean_environment(home, xdg)
        test_renders_carry_selected_family(tmp, env)
        test_delivery_pattern_a(tmp, env)

    assert_unchanged(fence_before, live_fence_snapshot(), "live fence")
    print("fonts-config: all checks passed")


if __name__ == "__main__":
    main()
