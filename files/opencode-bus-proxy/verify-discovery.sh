#!/usr/bin/env bash
# verify-discovery.sh — post-cutover verification for native discovery
# routing through the bus proxy. Checks source health, the registration's
# contact and retained origin identity, forwarded /api/info build parity,
# the controlled event feed, the proxy journal (contribution published, no
# reconnect storm), and the client usage ratio. Read-only.
#
# Exit codes: 0 all checks pass; 1 at least one FAIL; 2 incomplete
# inspection (same contract as status-usage.sh).
set -uo pipefail

DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROXY_PORT_DEFAULT='{{ OPENCODE_BUS_PROXY_PORT }}'
ORIGIN_PORT_DEFAULT='{{ OPENCODE_PRIMARY_PORT }}'
PROXY_PORT="${OPENCODE_BUS_PROXY_PORT:-$PROXY_PORT_DEFAULT}"
ORIGIN_PORT="${OPENCODE_PRIMARY_PORT:-$ORIGIN_PORT_DEFAULT}"
UNIT="{{ busProxyService.SYSTEMD_SERVICE }}"
PROXY="http://127.0.0.1:${PROXY_PORT}"
ORIGIN="http://127.0.0.1:${ORIGIN_PORT}"
PW_FILE="{{ OPENCODE_PRIMARY_PASSWORDS_DIR }}/OPENCODE_PASSWORD"
RECORD="{{ OPENCODE_DISCOVERY_FILE }}"

fails=0
warns=0
check() { # check <PASS|FAIL|WARN|INFO> <label> [detail]
  printf '%-4s %s' "$1" "$2"
  [ $# -gt 2 ] && printf ' — %s' "$3"
  printf '\n'
  case "$1" in FAIL) fails=$((fails + 1)) ;; WARN) warns=$((warns + 1)) ;; esac
}

authcurl() { curl -fsS -m 6 --config <(printf 'user = "opencode:%s"\n' "$(<"$PW_FILE")") "$@"; }
jqpy() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)" 2>/dev/null; }

# 1. source health
if authcurl "$PROXY/_bus/health" 2>/dev/null | grep -q '"ready": *true'; then
  check PASS "proxy /_bus/health ready"
else
  check FAIL "proxy /_bus/health" "not ready or unreachable at $PROXY"
fi

origin_info=$(authcurl "$ORIGIN/api/info" 2>/dev/null || true)
if [ -n "$origin_info" ]; then
  check PASS "origin /api/info reachable"
else
  check FAIL "origin /api/info" "unreachable at $ORIGIN"
fi
origin_pid=$(printf '%s' "$origin_info" | jqpy "d.get('pid')")
origin_version=$(printf '%s' "$origin_info" | jqpy "d.get('version')")

# 2. the registration's contact
if [ -r "$RECORD" ]; then
  rec_url=$(jqpy "d.get('url')" <"$RECORD")
  rec_pid=$(jqpy "d.get('pid')" <"$RECORD")
  rec_version=$(jqpy "d.get('version')" <"$RECORD")
  rec_proxy_url=$(jqpy "d.get('discovery',{}).get('endpoints',{}).get('proxy',{}).get('url','')" <"$RECORD")
  [ "$rec_url" = "$PROXY" ] && check PASS "record url is the proxy contact" \
    || check FAIL "record url" "expected $PROXY, got ${rec_url:-none} (cooperate wiring or republish missing?)"
  [ -n "$rec_proxy_url" ] && check PASS "record carries proxy endpoint markup" \
    || check WARN "record proxy endpoint markup" "no endpoints.proxy contribution"
  [ "$rec_pid" = "$origin_pid" ] && [ -n "$origin_pid" ] && check PASS "record pid retained by origin" \
    || check FAIL "record pid" "record $rec_pid vs origin ${origin_pid:-unknown}"
  [ "$rec_version" = "$origin_version" ] && [ -n "$origin_version" ] && check PASS "record version retained by origin" \
    || check FAIL "record version" "record ${rec_version:-none} vs origin ${origin_version:-unknown}"
else
  check FAIL "discovery record" "unreadable at $RECORD"
fi

# 3. forwarded /api/info build parity (what build-stamped clients verify)
proxy_info=$(authcurl "$PROXY/api/info" 2>/dev/null || true)
if [ -n "$proxy_info" ]; then
  proxy_pid=$(printf '%s' "$proxy_info" | jqpy "d.get('pid')")
  proxy_version=$(printf '%s' "$proxy_info" | jqpy "d.get('version')")
  [ "$proxy_pid" = "$origin_pid" ] && [ "$proxy_version" = "$origin_version" ] && [ -n "$origin_pid" ] \
    && check PASS "forwarded /api/info matches origin (pid+version)" \
    || check FAIL "forwarded /api/info parity" "proxy ($proxy_pid $proxy_version) vs origin (${origin_pid:-?} ${origin_version:-?})"
else
  check FAIL "forwarded /api/info" "unreachable through $PROXY"
fi

# 4. controlled event feed answers through the proxy
feed=$(timeout 6 curl -fsS -N -m 4 --config <(printf 'user = "opencode:%s"\n' "$(<"$PW_FILE")") \
  "$PROXY/api/experimental/event" 2>/dev/null | head -c 2000 || true)
case "$feed" in
  *event-feed.ready*) check PASS "controlled event feed ready through proxy" ;;
  *) check FAIL "controlled event feed" "no event-feed.ready through proxy (origin predates the controlled surface?)" ;;
esac
case "$feed" in
  *session-streaming*) check PASS "feed advertises session-streaming profile" ;;
  *) check WARN "feed profiles" "session-streaming profile not seen in first frame" ;;
esac

# 5. journal: contribution published, no reconnect storm
journal=$(journalctl --user -u "$UNIT" --since "10 minutes ago" --no-pager 2>/dev/null || true)
case "$journal" in
  *"native discovery contribution published"*) check PASS "proxy published its discovery contribution" ;;
  *) check WARN "journal contribution" "no contribution line in the last 10 minutes (recent restart?)" ;;
esac
case "$journal" in
  *"mode=Cooperate"*) check PASS "cooperate mode contribution" ;;
  *"mode=Stomp"*) check INFO "stomp mode contribution" ;;
  *) : ;;
esac
drops=$(printf '%s' "$journal" | grep -c "event source disconnected" || true)
if [ "${drops:-0}" -ge 10 ]; then
  check FAIL "origin reconnect rate" "$drops disconnects in 10 minutes — storm signature (see the origin, not the proxy)"
else
  check PASS "origin reconnect rate" "$drops disconnects in 10 minutes"
fi

# 6. client usage ratio
if [ -x "$DEPLOY_DIR/bin/status-usage.sh" ]; then
  usage_out=$("$DEPLOY_DIR/bin/status-usage.sh" 2>&1)
  usage_rc=$?
  case $usage_rc in
    0) ratio=$(printf '%s' "$usage_out" | grep 'usage/total' || true)
       check PASS "client proxy usage" "${ratio:-all clients proxied}" ;;
    1) check FAIL "client proxy usage" "$(printf '%s' "$usage_out" | tail -3)" ;;
    *) check WARN "client proxy usage" "incomplete inspection (exit $usage_rc)" ;;
  esac
else
  check WARN "client proxy usage" "status-usage.sh not found next to this script"
fi

# 7. advisory: selective delivery client switch
cli_json="${XDG_CONFIG_HOME:-$HOME/.config}/opencode/cli.json"
if [ -r "$cli_json" ]; then
  ss_flag=$(jqpy "d.get('experimental',{}).get('session_streaming','unset')" <"$cli_json")
  case "$ss_flag" in
    true) check INFO "session_streaming" "selective delivery ON (clients declare interests)" ;;
    false|unset) check INFO "session_streaming" "$ss_flag — routed-but-broadcast; no selective delivery" ;;
  esac
fi

printf '\n'
[ "$fails" -gt 0 ] && { printf '%d fail(s), %d warn(s)\n' "$fails" "$warns"; exit 1; }
[ "$warns" -gt 0 ] && { printf 'all checks pass with %d warn(s)\n' "$warns"; exit 0; }
printf 'all checks pass\n'
exit 0
