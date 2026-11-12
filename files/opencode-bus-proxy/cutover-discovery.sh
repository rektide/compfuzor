#!/usr/bin/env bash
# cutover-discovery.sh — one-command activation of native discovery routing.
# Runs the full README sequence: record clients -> clients down -> origin
# restart (republishes with the proxy contact) -> proxy restart -> clients
# back -> verify. Re-execs itself under `systemd-run --user --scope` when it
# detects it runs inside opencode.service: the origin restart kills that
# unit's whole cgroup, and setsid does NOT escape a cgroup kill — a scoped
# rerun survives (2026-11-11 incident evidence: the detached runner died at
# the restart step; the units' own restart logic finished the job).
#
# Client record/relaunch is owned here (tmux pane enumeration + cotail
# find-id), not delegated to restart-clients.sh: this build of that script
# treats argv[0] as a directory positional, so plain `opencode` TUIs are
# never recorded (killed but not relaunched) while the proxy binary itself
# gets misrecorded as a client and TERM'd.
#
# Read-mostly: touches only client processes, the two user units, and tmux
# panes already hosting opencode clients. --dry-run prints the plan only.
set -uo pipefail

DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROXY_PORT_DEFAULT='{{ OPENCODE_BUS_PROXY_PORT }}'
ORIGIN_PORT_DEFAULT='{{ OPENCODE_PRIMARY_PORT }}'
PROXY_PORT="${OPENCODE_BUS_PROXY_PORT:-$PROXY_PORT_DEFAULT}"
ORIGIN_PORT="${OPENCODE_PRIMARY_PORT:-$ORIGIN_PORT_DEFAULT}"
UNIT="{{ busProxyService.SYSTEMD_SERVICE }}"
PROXY="http://127.0.0.1:${PROXY_PORT}"
ORIGIN="http://127.0.0.1:${ORIGIN_PORT}"
ORIGIN_DEPLOY="${OPENCODE_ORIGIN_DEPLOY_DIR:-/usr/local/src/opencode-git}"
ORIGIN_UNIT="${OPENCODE_ORIGIN_UNIT:-opencode}"
PW_FILE="{{ OPENCODE_PRIMARY_PASSWORDS_DIR }}/OPENCODE_PASSWORD"
STATE_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/opencode"
LOG="$STATE_DIR/cutover-discovery.log"
REGISTRY="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/opencode/cutover-clients.tsv"

dry_run=0
force_port_kill=0
for arg in "$@"; do
  case "$arg" in
    --dry-run|-n) dry_run=1 ;;
    --force-port-kill) force_port_kill=1 ;;
    *) echo "usage: $0 [--dry-run] [--force-port-kill]" >&2; exit 64 ;;
  esac
done

mkdir -p "$STATE_DIR" "$(dirname "$REGISTRY")"
exec >>"$LOG" 2>&1
log() { printf '\n===== %s %s =====\n' "$(date '+%F %T')" "$*" >&2; }
say() { printf '%s\n' "$*" >&2; }

# --- escape the opencode.service cgroup before restarting the origin ------
if [ -z "${CUTOVER_ESCAPED:-}" ] && grep -q "/${ORIGIN_UNIT}.service" /proc/self/cgroup 2>/dev/null \
   && command -v systemd-run >/dev/null 2>&1; then
  say "inside opencode.service cgroup; re-exec under systemd-run --user --scope"
  exec systemd-run --user --scope --quiet --pipe --same-dir --collect \
    --setenv=CUTOVER_ESCAPED=1 bash "$0" "$@"
fi

authcurl() { curl -fsS -m 4 --config <(printf 'user = "opencode:%s"\n' "$(<"$PW_FILE")") "$@"; }

# --- record: pane fg opencode -> client pid -> session id -----------------
# fields: pane_id|client_pid|sid|location|pane_path. Linked windows make
# list-panes print the same pane once per linking session; dedupe by pane.
record_clients() {
  : >"$REGISTRY.tmp"
  tmux list-panes -a -F '#{pane_id}|#{pane_pid}|#{pane_current_command}|#{session_name}:#{window_index}.#{pane_index}|#{pane_current_path}' 2>/dev/null \
  | while IFS='|' read -r pane shellpid fg loc path; do
      [ "$fg" = opencode ] || continue
      cut -f1 "$REGISTRY.tmp" 2>/dev/null | grep -qx "$pane" && continue
      client=""
      # exec'd client: the pane process IS the TUI
      if [ "$(cat "/proc/$shellpid/comm" 2>/dev/null)" = opencode ]; then
        client=$shellpid
      else
        # direct child, then grandchild, under the pane shell
        cands=$(ps -o pid= --ppid "$shellpid" 2>/dev/null)
        for child in $cands; do cands="$cands $(ps -o pid= --ppid "$child" 2>/dev/null | tr '\n' ' ')"; done
        for pid in $cands; do
          [ "$(cat "/proc/$pid/comm" 2>/dev/null)" = opencode ] || continue
          case " $(tr '\0' ' ' <"/proc/$pid/cmdline" 2>/dev/null) " in
            *" serve "*) continue ;;
          esac
          client=$pid; break
        done
      fi
      [ -n "$client" ] || { say "WARN pane $pane ($loc): opencode foreground but no client pid found"; continue; }
      sid="$(cotail find-id "$client" --id-only 2>/dev/null || true)"
      case "$sid" in ses_*) ;; *) sid="" ;; esac
      printf '%s\t%s\t%s\t%s\t%s\n' "$pane" "$client" "${sid:--}" "$loc" "$path" >>"$REGISTRY.tmp"
      say "recorded pane $pane ($loc) pid $client sid ${sid:--}"
    done
  mv -f "$REGISTRY.tmp" "$REGISTRY"
}

wait_pane_shell() {
  # true when the pane foreground is a shell again; never type a relaunch
  # command into a live program. Empty means the pane is gone (also safe).
  local pane=$1 i cur
  for i in $(seq 1 20); do
    cur=$(tmux display-message -p -t "$pane" '#{pane_current_command}' 2>/dev/null || true)
    case "$cur" in zsh|bash|fish|sh|dash|ksh|"") return 0 ;; esac
    sleep 0.25
  done
  say "WARN pane $pane foreground stayed '$cur'; not typing into it"
  return 1
}

say "bus-proxy discovery cutover starting (dry-run=$dry_run)"
record_clients

# --- clients down first: discovery is build-stamped -----------------------
pids=$(cut -f2 "$REGISTRY" | grep -v '^-$' || true)
if [ -n "$pids" ]; then
  log "killing clients: $(echo "$pids" | tr '\n' ' ')"
  if [ "$dry_run" = 1 ]; then
    say "dry-run: would kill $(echo "$pids" | tr '\n' ' ')"
  else
    for p in $pids; do kill -TERM "$p" 2>/dev/null || true; done
    for i in $(seq 1 40); do
      alive=0; for p in $pids; do kill -0 "$p" 2>/dev/null && alive=1; done
      [ "$alive" = 0 ] && break; sleep 0.5
    done
    for p in $pids; do kill -KILL "$p" 2>/dev/null || true; done
  fi
fi
if [ "$dry_run" = 0 ]; then
  while IFS=$'\t' read -r pane _pid _sid _loc _path; do
    [ -n "$pane" ] && wait_pane_shell "$pane"
  done <"$REGISTRY"
fi

# --- origin restart --------------------------------------------------------
log "origin restart via $ORIGIN_DEPLOY/bin/restart.sh"
if [ "$dry_run" = 0 ]; then
  "$ORIGIN_DEPLOY/bin/restart.sh" || say "WARN restart.sh nonzero; continuing to health wait"
  for i in $(seq 1 45); do
    authcurl "$ORIGIN/api/info" >/dev/null 2>&1 && { log "origin healthy"; break; }
    sleep 2
  done
fi

# --- proxy port occupancy, then restart ------------------------------------
holder=$(ss -ltnp 2>/dev/null | grep ":${PROXY_PORT} " | sed -n 's/.*pid=\([0-9]*\).*/\1/p' | head -1)
mainpid=$(systemctl --user show "$UNIT" -p MainPID --value 2>/dev/null)
if [ -n "$holder" ] && [ "$holder" != "$mainpid" ] && [ "$holder" != 0 ]; then
  holderargs=$(tr '\0' ' ' <"/proc/$holder/cmdline" 2>/dev/null)
  if [ "$force_port_kill" = 1 ]; then
    log "killing port $PROXY_PORT holder $holder ($holderargs) per --force-port-kill"
    [ "$dry_run" = 1 ] || kill "$holder"
    sleep 1
  else
    say "ABORT: pid $holder ($holderargs) holds port $PROXY_PORT and is not $UNIT (MainPID=$mainpid)."
    say "Free the port or rerun with --force-port-kill."
    exit 3
  fi
fi
log "proxy restart: systemctl --user restart $UNIT"
[ "$dry_run" = 1 ] || {
  systemctl --user restart "$UNIT"
  for i in $(seq 1 30); do
    authcurl "$PROXY/_bus/health" >/dev/null 2>&1 && { log "proxy healthy"; break; }
    sleep 2
  done
  since=$(date '+%F %T')
  for i in $(seq 1 15); do
    journalctl --user -u "$UNIT" --since "$since" --no-pager 2>/dev/null | grep -q "native discovery contribution published" \
      && { log "discovery contribution published"; break; }
    sleep 2
  done
}

# --- clients back: discovery now routes through the proxy ------------------
log "relaunching clients into panes"
while IFS=$'\t' read -r pane pid sid loc _path; do
  [ -n "$pane" ] || continue
  if [ "$dry_run" = 1 ]; then say "would relaunch pane $pane ($loc) sid $sid"; continue; fi
  wait_pane_shell "$pane" || continue
  if [ "$sid" = "-" ]; then
    tmux send-keys -t "$pane" "opencode" Enter 2>/dev/null || say "WARN relaunch failed: pane $pane gone"
  else
    tmux send-keys -t "$pane" "opencode --session $sid" Enter 2>/dev/null || say "WARN relaunch failed: pane $pane gone"
  fi
  sleep 1
done <"$REGISTRY"

# --- verify -----------------------------------------------------------------
if [ "$dry_run" = 1 ]; then
  say "dry-run complete; no changes made"
  exit 0
fi
sleep 5
exec "$DEPLOY_DIR/bin/verify-discovery.sh"
