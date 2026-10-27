# USERMODE installs commands here. Keep the account's own binaries ahead of
# shared host commands without accumulating entries on repeated activation.
() {
  local directory="$HOME/.local/bin" entry
  local -a remaining
  for entry in "${path[@]}"; do
    [[ "$entry" == "$directory" ]] || remaining+=("$entry")
  done
  path=("$directory" "${remaining[@]}")
}
