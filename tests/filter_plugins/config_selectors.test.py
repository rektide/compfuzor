#!/usr/bin/env python3

import sys

sys.path.insert(0, "library/filter_plugins")

from ansible.errors import AnsibleFilterError
from config_selectors import compile_path_selector


def test_path_selectors():
    assert compile_path_selector("/scratch/app", "t") == {"path": "/scratch/app"}
    assert compile_path_selector("${XDG_CONFIG_HOME}/zsh/zimfw.conf", "t") == {
        "path": "${XDG_CONFIG_HOME}/zsh/zimfw.conf"
    }
    # env + default + suffix: the composition for variables that select a
    # ROOT rather than the whole path (ZDOTDIR-style dotfile wiring).
    assert compile_path_selector(
        {"env": "ZDOTDIR", "default": "${HOME}", "suffix": ".zshenv"}, "t"
    ) == {"env": "ZDOTDIR", "default": {"path": "${HOME}"}, "suffix": ".zshenv"}
    assert compile_path_selector({"env": "XDG_CONFIG_HOME", "suffix": "zsh/startup"}, "t") == {
        "env": "XDG_CONFIG_HOME",
        "suffix": "zsh/startup",
    }
    # Multi-segment suffixes normalize; ignore keeps composing.
    compiled = compile_path_selector(
        {"env": "APP_ROOT", "ignore": ["/etc/app"], "suffix": "cfg/./settings.toml"}, "t"
    )
    assert compiled == {"env": "APP_ROOT", "ignore": ["/etc/app"], "suffix": "cfg/settings.toml"}


def test_path_selector_validation():
    # A mapping selector always requires env, so a bare suffix cannot compile.
    try:
        compile_path_selector({"suffix": ".zshenv"}, "t")
    except AnsibleFilterError as error:
        assert ".env must name an environment variable" in str(error), error
    else:
        raise AssertionError("suffix without env must fail")
    for bad in ("/abs", "", "../escape", "a/../../escape", "$HOME/x", "~/x"):
        try:
            compile_path_selector({"env": "ZDOTDIR", "suffix": bad}, "t")
        except AnsibleFilterError as error:
            assert "suffix" in str(error), error
        else:
            raise AssertionError("bad suffix must fail: {}".format(bad))
    # Nested defaults carry their own suffixes independently.
    compiled = compile_path_selector(
        {"env": "ZDOTDIR", "default": {"env": "HOME_DIR", "suffix": "home"}, "suffix": ".zshrc"}, "t"
    )
    assert compiled == {
        "env": "ZDOTDIR",
        "default": {"env": "HOME_DIR", "suffix": "home"},
        "suffix": ".zshrc",
    }


if __name__ == "__main__":
    test_path_selectors()
    test_path_selector_validation()
    print("ok: path selectors")
