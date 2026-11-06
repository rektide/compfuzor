# zimrc channel module (phase 90): atuin shell integration, evaluated
# after autosuggestions (85) and syntax highlighting (85) so atuin's
# up-arrow/ctrl-r widgets wrap theirs instead of being wrapped.
# Self-protection: skip only on coherent shell-local evidence that
# `atuin init zsh` ran to completion in THIS shell -- the Zim host's
# zim-atuin (phase 55) does exactly that once atuin is on PATH. Coherent
# means the hook function defined AND its precmd hook registered: in the
# tested atuin 18.24.5 init output the function is defined early and the
# hook is appended near its end, so the pair is a good heuristic for a
# completed init -- not a universal proof against every partial-error
# ordering a different version could produce. A lone function (stub,
# partial init, autoload declaration) does not skip; widgets are not
# used as corroboration because they are registered before the hooks and
# can survive an interrupted init. Env markers never count:
# ATUIN_SESSION is inherited by nested fresh shells (which do need init)
# and other modules set it without initializing. Heuristic is pinned to
# atuin 18.x marker names (_atuin_preexec, _atuin_precmd); a future
# rename or any guard evaluation error fails open to a plain (re-)init,
# which is today's behavior, never a silent skip.
if command -v atuin >/dev/null 2>&1; then
  # The :-0 default keeps the arithmetic legal when precmd_functions is
  # unset (bare shells).
  if (( $+functions[_atuin_preexec] )) && (( ${precmd_functions[(Ie)_atuin_precmd]:-0} )); then
    : # coherent evidence: `atuin init zsh` already ran in THIS shell
  else
    eval "$(atuin init zsh)"
  fi
fi
