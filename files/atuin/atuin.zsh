# zimrc channel module (phase 90): atuin shell integration, evaluated
# after autosuggestions (85) and syntax highlighting (85) so atuin's
# up-arrow/ctrl-r widgets wrap theirs instead of being wrapped. Guarded:
# shells work before the tool is pinned or under bare zsh.
if command -v atuin >/dev/null 2>&1; then
  eval "$(atuin init zsh)"
fi
