# kanata deck activation — manual, root-only, idempotent.
#
# Applies the staged deck link plan, provisions the _kanata identity and
# uinput access, re-validates the keymap with the native parser, and
# enables/starts ONLY kanata.service. No pruning, no recursive chmod, no
# other units. Intended run (after the staged render, with sudo available):
#
#   sudo {{DIR}}/bin/activate-deck.sh
#
# Early-boot exposure (open decision, do not treat link as boot-guaranteed):
# with KANATA_DECK_EARLY_STRATEGY=link the unit, sysusers, and udev records
# are symlinks into {{ETC}} on the home partition. Observed boot order on
# this target starts systemd-udevd before home is mounted, so a symlinked
# udev rule (and possibly the unit symlink) can miss the earliest load
# window; this script's explicit `udevadm control --reload-rules` covers
# the current session only, and `daemon-reload` re-reads the unit now.
# If boot-time loading must be guaranteed, rerender with
# KANATA_DECK_EARLY_STRATEGY=copy in vars/kanata-deck.yaml (the framework
# sysusers record currently declares link only; flipping that one needs a
# framework-side strategies addition).
#
# Refuses to run unprivileged; link policy `fail` on the /usr/local/bin
# aliases preserves any conflicting foreign binaries instead of replacing.

if [ "$(id -u)" -ne 0 ]; then
  echo "activate-deck: refusing: run as root (sudo {{DIR}}/bin/activate-deck.sh)" >&2
  exit 1
fi

if [ "${KANATA_DECK_ALLOW_ANY_OS:-}" != "1" ]; then
  _os_id=""
  if [ -r /etc/os-release ]; then
    . /etc/os-release
    _os_id="${ID:-}"
  fi
  if [ "$_os_id" != "steamos" ]; then
    echo "activate-deck: refusing: target is not steamos (ID='${_os_id}'); set KANATA_DECK_ALLOW_ANY_OS=1 to override" >&2
    exit 1
  fi
  unset _os_id
fi

# Direct mise-installed node, never the shim (root/HOME trust).
_node_dir={{ (KANATA_DECK_NODE_BIN | dirname) | quote }}
export PATH="${_node_dir}:${PATH}"
command -v node >/dev/null 2>&1 || {
  echo "activate-deck: node not found via ${_node_dir} (KANATA_DECK_NODE_BIN misrendered?)" >&2
  exit 1
}

DIR_MAIN={{ DIR | quote }}
ETC_MAIN={{ ETC | quote }}
BINS_MAIN={{ BINS_DIR | quote }}
RUNTIME_BIN={{ (KANATA_DECK_RUNTIME_DIR ~ '/kanata') | quote }}
KANATA_BIN_MAIN={{ KANATA_BIN | quote }}
LINKS_CLI="{{ BINS_DIR }}/links.mjs"
CAPS_INSTALL={{ (KANATA_DECK_ETC_OPT ~ '/kanata-caps-main/bin/install-kanata.sh') | quote }}
EARLY_STRATEGY={{ KANATA_DECK_EARLY_STRATEGY | quote }}
CONFIG_DEST=/etc/kanata/config.kbd

# --- staged artifacts must all be present before touching the system -----
for _f in \
  "${DIR_MAIN}/links.json" \
  "${ETC_MAIN}/kanata.service" \
  "${ETC_MAIN}/sysusers.d/kanata-main.conf" \
  "${ETC_MAIN}/50-kanata-uinput.rules" \
  "${ETC_MAIN}/kanata.kbd"
do
  [ -f "$_f" ] || { echo "activate-deck: missing staged artifact: $_f (rerender the deck profile)" >&2; exit 1; }
done
for _x in "$LINKS_CLI" "$RUNTIME_BIN" "$KANATA_BIN_MAIN"; do
  [ -x "$_x" ] || { echo "activate-deck: missing executable: $_x" >&2; exit 1; }
done
unset _f _x

# --- system dirs needed by the link dests (created only when missing) ----
mkdir -p /etc/kanata /etc/sysusers.d /etc/udev/rules.d

# --- apply the staged link plan (root, never via sudo) -------------------
apply_link() {
  "$LINKS_CLI" apply --scope system --sudo never "$@"
}

# Early-boot trio first, under the (open) early-boot strategy decision.
apply_link --id 'system:/etc/systemd/system/kanata.service' --strategy "$EARLY_STRATEGY"
apply_link --id 'system:/etc/sysusers.d/kanata-main.conf' --strategy "$EARLY_STRATEGY"
apply_link --id 'system:/etc/udev/rules.d/50-kanata-uinput.rules' --strategy "$EARLY_STRATEGY"

# Runtime aliases: config via the daemon-readable friendly path; binary and
# node command aliases (policy fail refuses unknown foreign squatters).
apply_link --id 'system:/etc/kanata/config.kbd'
apply_link --id deck-kanata-runtime
apply_link --id deck-kanata-command
apply_link --id deck-node-command

# --- identity and uinput access ------------------------------------------
systemd-sysusers /etc/sysusers.d/kanata-main.conf
modprobe uinput
udevadm control --reload-rules
udevadm trigger --action=change /sys/devices/virtual/misc/uinput
udevadm settle

# --- keymap: re-register Caps (or assemble the registered selection) -----
# Registration reassembles and validates the aggregate with the staged
# kanata binary before anything starts.
if [ -x "$CAPS_INSTALL" ]; then
  "$CAPS_INSTALL" "$DIR_MAIN"
else
  echo "activate-deck: caps donor installer absent at $CAPS_INSTALL; assembling the registered selection" >&2
  "${BINS_MAIN}/config-assemble.sh" --definition kanata --context canonical main
fi
"$KANATA_BIN_MAIN" --check --cfg "$CONFIG_DEST"

# --- the daemon's own view: readable config, rw uinput -------------------
runuser -u _kanata -- test -r "$CONFIG_DEST"
runuser -u _kanata -- test -r /dev/uinput
runuser -u _kanata -- test -w /dev/uinput

# --- enable and (re)start main only ---------------------------------------
systemctl daemon-reload
systemctl enable kanata.service
systemctl restart kanata.service
systemctl is-active --quiet kanata.service

echo "activate-deck: kanata.service active (config: $CONFIG_DEST)."
echo "activate-deck: remaining manual check: physical caps tap/hold feel."
