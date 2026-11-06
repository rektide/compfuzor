# Keep ordinary history navigation and typing independent of Atuin's database.
# Load after Atuin (including the phase-90 contributor) and autosuggestions.
# Atuin still records commands and owns Ctrl-R; only navigation/suggestions
# use Zsh's in-memory history. Both terminal cursor-key encodings matter.
() {
  emulate -L zsh
  local keymap
  for keymap in emacs viins vicmd; do
    bindkey -M "$keymap" '^[[A' up-line-or-history
    bindkey -M "$keymap" '^[OA' up-line-or-history
    bindkey -M "$keymap" '^[[B' down-line-or-history
    bindkey -M "$keymap" '^[OB' down-line-or-history
  done
  bindkey -M vicmd k up-line-or-history
  bindkey -M vicmd j down-line-or-history
  # fzf initializes before Atuin and also claims Ctrl-R in vi command mode;
  # Atuin's init only replaces it in emacs/vi insert mode. Make it consistent.
  if (( ${+widgets[atuin-search]} )); then
    bindkey -M emacs '^R' atuin-search
    bindkey -M viins '^R' atuin-search-viins
    bindkey -M vicmd '^R' atuin-search-vicmd
  fi
  typeset -ga ZSH_AUTOSUGGEST_STRATEGY=(history)
}
