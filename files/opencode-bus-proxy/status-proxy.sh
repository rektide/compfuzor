#!/usr/bin/env bash
# status-proxy.sh — two-sided status report for the bus-proxy stack: the
# proxy side (unit, health, router gauges/counters, source counters,
# upstream reconnect cadence, discovery contribution) and the origin side
# (unit, identity, eligibility chain, endpoint markup, client topology,
# event-feed overflow). Read-only; never restarts, edits, or prints
# credentials (auth rides a curl config fd, not argv).
#
# Ports/paths can be overridden through OPENCODE_BUS_PROXY_PORT /
# OPENCODE_PRIMARY_PORT for rehearsal against another stack (or a wrong
# port, to exercise the degraded verdict).
#
# Exit codes: 0 healthy; 1 issues found; 2 incomplete inspection
# (same contract as status-usage.sh).
set -uo pipefail

DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROXY_PORT_DEFAULT='{{ OPENCODE_BUS_PROXY_PORT }}'
ORIGIN_PORT_DEFAULT='{{ OPENCODE_PRIMARY_PORT }}'
PROXY_PORT="${OPENCODE_BUS_PROXY_PORT:-$PROXY_PORT_DEFAULT}"
ORIGIN_PORT="${OPENCODE_PRIMARY_PORT:-$ORIGIN_PORT_DEFAULT}"
PROXY_UNIT="{{ busProxyService.SYSTEMD_SERVICE }}"
ORIGIN_UNIT="opencode"
LISTEN='{{ _bus_proxy_listen }}'
PW_FILE="{{ OPENCODE_PRIMARY_PASSWORDS_DIR }}/OPENCODE_PASSWORD"
RECORD="{{ OPENCODE_DISCOVERY_FILE }}"

issues=0
unknowns=0
tag() { # tag <ok|ISSUE|unknown> — append to the previous report line
  case "$1" in
    ok) printf ' [ok]' ;;
    ISSUE) printf ' [ISSUE]'; issues=$((issues + 1)) ;;
    unknown) printf ' [unknown]'; unknowns=$((unknowns + 1)) ;;
  esac
}
authcurl() { curl -fsS -m 6 --config <(printf 'user = "opencode:%s"\n' "$(<"$PW_FILE")") "$@"; }
jqpy() { python3 -c "import json,sys
try:
    d = json.load(sys.stdin)
except Exception:
    sys.exit(1)
print($1)" 2>/dev/null; }
uptime_of() { # uptime_of <unit> -> "active, pid N, up Xh Ym (since ...)"
  local state pid since now span
  state=$(systemctl --user show "$1" -p ActiveState --value)
  pid=$(systemctl --user show "$1" -p MainPID --value)
  since=$(systemctl --user show "$1" -p ActiveEnterTimestamp --value)
  now=$(date +%s)
  span=$(awk -v n="$now" -v s="$(date -d "$since" +%s 2>/dev/null || echo n)" \
    'BEGIN { if (s == "n") { print "?" ; exit } d = n - s;
      printf "%dh %dm", int(d / 3600), int((d % 3600) / 60) }')
  printf '%s, pid %s, up %s (since %s)' "$state" "$pid" "$span" "$since"
}

printf 'opencode-bus-proxy two-sided status — %s\n\n' "$(date -u +%FT%TZ)"

echo "proxy side ($PROXY_UNIT.unit):"
proxy_state=$(systemctl --user show "$PROXY_UNIT" -p ActiveState --value)
printf '  unit            %s' "$(uptime_of "$PROXY_UNIT")"
[ "$proxy_state" = active ] && tag ok || tag ISSUE
echo
if systemctl --user cat "$PROXY_UNIT" 2>/dev/null | grep -q "handover\.conf"; then
  printf '  handover        drop-in present'; tag ok
else
  printf '  handover        drop-in absent (fd handover on restart not configured)'; tag ISSUE
fi
echo

health=$(authcurl "http://127.0.0.1:${PROXY_PORT}/_bus/health" 2>/dev/null || true)
printf '  listener        %s (upstream 127.0.0.1:%s)\n' "$LISTEN" "$ORIGIN_PORT"
printf '  health          %s' "${health:-unreachable}"
case "$health" in *'"ready":true'*) tag ok ;; ''|'{"ready":false}') tag ISSUE ;; *) tag unknown ;; esac
echo

subs=$(authcurl "http://127.0.0.1:${PROXY_PORT}/_bus/subscriptions" 2>/dev/null || true)
if [ -n "$subs" ]; then
  gauges=$(printf '%s' "$subs" | jqpy "'\t'.join(str(d['gauges'].get(k, 0)) for k in ('subscriptions', 'legacy', 'controlled', 'pending', 'active', 'memberships', 'backlog_frames', 'backlog_bytes'))")
  counters=$(printf '%s' "$subs" | jqpy "'\t'.join(str(d['counters'].get(k, 0)) for k in ('publications', 'admissions', 'queue_overflows', 'subscriptions_created', 'subscriptions_closed', 'epochs_started', 'epochs_ended'))")
  epoch=$(printf '%s' "$subs" | jqpy "d.get('epoch', '')")
  IFS=$(printf '\t') read -r r_subs r_legacy r_ctrl r_pend r_active r_member r_blf r_blb <<<"$gauges"
  IFS=$(printf '\t') read -r c_pub c_adm c_ovf c_screate c_sclose c_estart c_eend <<<"$counters"
  printf '  router          subscriptions %s = legacy %s + controlled %s + pending %s; active %s, memberships %s' \
    "${r_subs:-?}" "${r_legacy:-?}" "${r_ctrl:-?}" "${r_pend:-?}" "${r_active:-?}" "${r_member:-?}"
  [ -n "$r_subs" ] && tag ok || tag unknown
  echo
  printf '  backlog         %s frames / %s bytes; queue_overflows %s\n' "${r_blf:-?}" "${r_blb:-?}" "${c_ovf:-?}"
  printf '  counters        publications %s, admissions %s, subs %s created / %s closed, epochs %s started / %s ended\n' \
    "${c_pub:-?}" "${c_adm:-?}" "${c_screate:-?}" "${c_sclose:-?}" "${c_estart:-?}" "${c_eend:-?}"
  printf '  epoch           %s\n' "${epoch:-?}"
else
  printf '  router          /_bus/subscriptions unreachable'; tag unknown
  echo
fi

metrics=$(authcurl "http://127.0.0.1:${PROXY_PORT}/_bus/metrics" 2>/dev/null || true)
if [ -n "$metrics" ]; then
  src_fail=$(printf '%s' "$metrics" | awk '$1 == "bus_proxy_source_failures_total" {print $2}')
  src_frames=$(printf '%s' "$metrics" | awk '$1 == "bus_proxy_source_frames_total" {print $2}')
  src_bytes=$(printf '%s' "$metrics" | awk '$1 == "bus_proxy_source_bytes_total" {print $2}')
  printf '  source          failures %s, frames %s, bytes %s (/_bus/metrics)\n' \
    "${src_fail:-?}" "${src_frames:-?}" "${src_bytes:-?}"
else
  printf '  source          /_bus/metrics unreachable'; tag unknown
  echo
fi

proxy_since=$(systemctl --user show "$PROXY_UNIT" -p ActiveEnterTimestamp --value)
recon_journal=$(journalctl --user -u "$PROXY_UNIT" --since "-15 min" --no-pager 2>/dev/null || true)
recon_total=$(printf '%s' "$recon_journal" | grep -c "event source disconnected" || true)
recon_eof=$(printf '%s' "$recon_journal" | grep -c 'reason="eof"' || true)
recon_conn=$(printf '%s' "$recon_journal" | grep -c 'reason="connection"' || true)
recon_http=$(printf '%s' "$recon_journal" | grep -c 'reason="http_status"' || true)
printf '  reconnects      %s in last 15m (eof %s, connection %s, http_status %s)' \
  "${recon_total:-0}" "${recon_eof:-0}" "${recon_conn:-0}" "${recon_http:-0}"
if [ "${recon_total:-0}" -gt 5 ]; then
  tag ISSUE
  printf ' — degraded (origin-side condition; threshold 5)'
elif [ -z "$recon_journal" ]; then
  tag unknown
else
  tag ok
fi
echo

# Discovery contribution state comes from the unit's rendered env, not the
# playbook defaults, so a stomp/poll override or a discovery-off render is
# reported as actually deployed.
envfile=$(systemctl --user show "$PROXY_UNIT" -p EnvironmentFiles --value)
envfile=${envfile%%(*}; envfile=${envfile%% }
svc_file=$(sed -n 's/^BUS_PROXY_SERVICE_FILE="\(.*\)"$/\1/p' "$envfile" 2>/dev/null)
svc_mode=$(sed -n 's/^BUS_PROXY_SERVICE_MODE="\(.*\)"$/\1/p' "$envfile" 2>/dev/null)
svc_watch=$(sed -n 's/^BUS_PROXY_SERVICE_WATCH="\(.*\)"$/\1/p' "$envfile" 2>/dev/null)
proxy_pid=$(systemctl --user show "$PROXY_UNIT" -p MainPID --value)
watch_journal=$(journalctl --user -u "$PROXY_UNIT" --since "$(date -d "$proxy_since" '+%F %T' 2>/dev/null || echo '-15 min')" --no-pager 2>/dev/null || true)
if [ -n "$svc_file" ]; then
  printf '  discovery       on: mode %s, file %s\n' "${svc_mode:-?}" "$svc_file"
  record_json=$(cat "$RECORD" 2>/dev/null || true)
  if [ -n "$record_json" ]; then
    rec_proxy_pid=$(printf '%s' "$record_json" | jqpy "d.get('_busProxy', {}).get('pid', '')")
    printf '    ownership     record _busProxy.pid %s vs running pid %s' "${rec_proxy_pid:-absent}" "$proxy_pid"
    [ "$rec_proxy_pid" = "$proxy_pid" ] && [ -n "$proxy_pid" ] && tag ok || tag ISSUE
    echo
    if [ "$svc_watch" = poll ]; then
      printf '    watcher       polling (configured BUS_PROXY_SERVICE_WATCH=poll)'
    elif printf '%s' "$watch_journal" | grep -q "polling once per second"; then
      printf '    watcher       polling fallback active (see journal warnings)'
    elif printf '%s' "$watch_journal" | grep -q "native discovery watcher ready"; then
      blips=$(printf '%s' "$watch_journal" | grep -c "native discovery watcher unavailable" || true)
      printf '    watcher       native inotify ready; %s unavailable blip(s) since unit start' "${blips:-0}"
    else
      printf '    watcher       no watcher line since unit start'
    fi
    echo
  else
    printf '    ownership     discovery record unreadable at %s' "$RECORD"; tag ISSUE
    echo
  fi
else
  printf '  discovery       off (no service file)'
  [ -r "$RECORD" ] && printf ' — record exists at %s without proxy ownership' "$RECORD"
  printf '\n'
fi
printf '\n'

echo "origin side ($ORIGIN_UNIT.unit):"
origin_state=$(systemctl --user show "$ORIGIN_UNIT" -p ActiveState --value)
printf '  unit            %s' "$(uptime_of "$ORIGIN_UNIT")"
[ "$origin_state" = active ] && tag ok || tag ISSUE
echo
origin_pid=$(systemctl --user show "$ORIGIN_UNIT" -p MainPID --value)

record_json=${record_json-$(cat "$RECORD" 2>/dev/null || true)}
rec_url=$(printf '%s' "$record_json" | jqpy "d.get('url', '')")
rec_pid=$(printf '%s' "$record_json" | jqpy "d.get('pid', '')")
rec_version=$(printf '%s' "$record_json" | jqpy "d.get('version', '')")
origin_info=$(authcurl "http://127.0.0.1:${ORIGIN_PORT}/api/info" 2>/dev/null || true)
origin_version=$(printf '%s' "$origin_info" | jqpy "d.get('version', '')")
printf '  identity        version %s (record) vs %s (/api/info)' "${rec_version:-absent}" "${origin_version:-unreachable}"
[ -n "$rec_version" ] && [ "$rec_version" = "$origin_version" ] && tag ok || tag ISSUE
echo

fwd_info=$(authcurl "http://127.0.0.1:${PROXY_PORT}/api/info" 2>/dev/null || true)
fwd_pid=$(printf '%s' "$fwd_info" | jqpy "d.get('pid', '')")
fwd_version=$(printf '%s' "$fwd_info" | jqpy "d.get('version', '')")
printf '  eligibility     record url %s' "${rec_url:-absent}"
[ "$rec_url" = "http://127.0.0.1:${PROXY_PORT}" ] && tag ok || tag ISSUE
printf '\n                 forwarded /api/info pid %s + version %s == record' "${fwd_pid:-?}" "${fwd_version:-?}"
[ "$fwd_pid" = "$rec_pid" ] && [ "$fwd_version" = "$rec_version" ] && [ -n "$rec_pid" ] && tag ok || tag ISSUE
printf ' (what build-stamped clients verify)\n'

endpoints=$(printf '%s' "$record_json" | jqpy "'present' if d.get('discovery', {}).get('endpoints') else 'absent'")
ep_proxy=$(printf '%s' "$record_json" | jqpy "d.get('discovery', {}).get('endpoints', {}).get('proxy', {}).get('url', '')")
ep_service=$(printf '%s' "$record_json" | jqpy "d.get('discovery', {}).get('endpoints', {}).get('service', {}).get('url', '')")
printf '  endpoints       %s: proxy %s, service %s' "$endpoints" "${ep_proxy:-?}" "${ep_service:-?}"
[ "$endpoints" = present ] && [ "$ep_proxy" = "http://127.0.0.1:${PROXY_PORT}" ] && tag ok || tag ISSUE
echo

if [ -x "$DEPLOY_DIR/bin/status-usage.sh" ]; then
  usage_out=$("$DEPLOY_DIR/bin/status-usage.sh" 2>&1)
  usage_rc=$?
  ratio=$(printf '%s' "$usage_out" | grep 'usage/total' || true)
  stragglers=$(printf '%s' "$usage_out" | awk -v p="$ORIGIN_PORT" -F'\t' '$1 == p {print $2}')
  printf '  clients         %s' "${ratio:-inspection unavailable}"
  if [ "$usage_rc" -eq 2 ]; then
    tag unknown
  elif [ "${stragglers:-0}" -gt 0 ]; then
    tag ISSUE
  else
    tag ok
  fi
  printf '\n                 direct stragglers on :%s: %s\n' "$ORIGIN_PORT" "${stragglers:-0}"
else
  printf '  clients         status-usage.sh not found next to this script'; tag unknown
  echo
fi
ctrl_now=${r_ctrl:-}
if [ -n "$ctrl_now" ] && [ "$ctrl_now" -gt 0 ]; then
  printf '  controlled      %s controlled subscription(s) — session_streaming clients present\n' "$ctrl_now"
else
  printf '  controlled      %s controlled subscriptions — session_streaming off (routed-but-broadcast)\n' "${ctrl_now:-0}"
fi

# The origin journals every spawned subprocess command line, so exclude its
# spawn-log echo of inspection commands before counting (the args are
# JSON-escaped inside the log line, so match the spawn marker and any args
# field, not a literal "args=[").
origin_since=$(systemctl --user show "$ORIGIN_UNIT" -p ActiveEnterTimestamp --value)
origin_since_fmt=$(date -d "$origin_since" '+%F %T' 2>/dev/null || echo '-15 min')
overflow_total=$(journalctl --user -u "$ORIGIN_UNIT" --since "$origin_since_fmt" --no-pager 2>/dev/null \
  | grep -Ei "event feed subscriber overflow|EventFeed\.SubscriberOverflow" | grep -Ecv 'spawning process|args=' || true)
overflow_recent=$(journalctl --user -u "$ORIGIN_UNIT" --since "-15 min" --no-pager 2>/dev/null \
  | grep -Ei "event feed subscriber overflow|EventFeed\.SubscriberOverflow" | grep -Ecv 'spawning process|args=' || true)
printf '  event feed      %s subscriber overflow since unit start; %s in last 15m' "${overflow_total:-0}" "${overflow_recent:-0}"
if [ "${overflow_recent:-0}" -gt 0 ]; then
  tag ISSUE
  printf ' — climbing (origin-side kill-loop early warning)'
else
  tag ok
fi
printf '\n\n'

echo "verdict:"
if [ "$issues" -gt 0 ]; then
  printf '  issues found (%d) — see [ISSUE] lines above\n' "$issues"
  exit 1
fi
if [ "$unknowns" -gt 0 ]; then
  printf '  incomplete inspection (%d unknown) — see [unknown] lines above\n' "$unknowns"
  exit 2
fi
printf '  healthy — both units active, record owned and elected, pid/version\n  match, no direct stragglers, feed quiet, reconnects within threshold\n'
exit 0
