#!/usr/bin/env python3
"""Native history policy must not disable Atuin recording or Ctrl-R."""

from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parents[2]
MODULE = ROOT / "files/zim/history.zsh"


def test_native_history_policy() -> None:
    script = r"""
setopt errexit
bindkey -v
_atuin_preexec() { :; }
_atuin_precmd() { :; }
preexec_functions=(_atuin_preexec)
precmd_functions=(_atuin_precmd)
ZSH_AUTOSUGGEST_STRATEGY=(atuin match_prev_cmd)
for keymap in emacs viins vicmd; do
  bindkey -M "$keymap" '^R' atuin-search
  bindkey -M "$keymap" '^[[A' atuin-up-search
  bindkey -M "$keymap" '^[OA' atuin-up-search
done
bindkey -M vicmd k atuin-up-search
bindkey -M vicmd / atuin-search
bindkey -M vicmd '^R' fzf-history-widget
for widget in atuin-search atuin-search-viins atuin-search-vicmd; do
  zle -N "$widget" _atuin_preexec
done

# Exercise initial load, warm-shell reapplication, and caller option isolation.
setopt ksharrays
source "$1"
source "$1"
[[ -o ksharrays ]]
unsetopt ksharrays
for keymap in emacs viins vicmd; do
  for key in '^[[A' '^[OA'; do
    [[ $(bindkey -M "$keymap" "$key") == *' up-line-or-history' ]]
  done
  for key in '^[[B' '^[OB'; do
    [[ $(bindkey -M "$keymap" "$key") == *' down-line-or-history' ]]
  done
done
[[ $(bindkey -M emacs '^R') == *' atuin-search' ]]
[[ $(bindkey -M viins '^R') == *' atuin-search-viins' ]]
[[ $(bindkey -M vicmd '^R') == *' atuin-search-vicmd' ]]
[[ $(bindkey -M vicmd k) == *' up-line-or-history' ]]
[[ $(bindkey -M vicmd j) == *' down-line-or-history' ]]
[[ $(bindkey -M vicmd /) == *' atuin-search' ]]
[[ $ZSH_AUTOSUGGEST_STRATEGY == history ]]
(( ${#ZSH_AUTOSUGGEST_STRATEGY} == 1 ))
[[ $preexec_functions == _atuin_preexec ]]
[[ $precmd_functions == _atuin_precmd ]]
(( $+functions[_atuin_preexec] && $+functions[_atuin_precmd] ))
print -r -- 'native history policy: ok'
"""
    result = subprocess.run(
        ["zsh", "-dfc", script, "history-test", str(MODULE)],
        text=True,
        capture_output=True,
        check=True,
    )
    assert result.stdout == "native history policy: ok\n"


if __name__ == "__main__":
    test_native_history_policy()
    print("shell history tests passed")
