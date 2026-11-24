#!/bin/bash
# Smoke the installed launcher with no host session, device or network access.
set -euo pipefail
if [[ $# != 4 ]]; then
  printf 'Usage: bash %s LAUNCHER FIXTURE NODE_BIN_DIR ARTIFACT_PARENT\n' "$0" >&2
  exit 2
fi

launcher=$(realpath -s -- "$1")
wrapper=$(realpath -- "$launcher")
deploy=$(dirname -- "$(dirname -- "$wrapper")")
fixture=$(realpath -- "$2")
node_bin=$(realpath -- "$3")
smoke=$(realpath -- "$(dirname -- "$0")/smoke.ts")
chromium=/usr/lib/chromium/chromium  # Debian; avoid the launcher reading /etc/chromium.d.
for tool in unshare bwrap ip timeout; do
  command -v "$tool" >/dev/null || { echo "SKIP: missing $tool" >&2; exit 77; }
done
[[ -x "$chromium" ]] || { echo "SKIP: missing $chromium" >&2; exit 77; }
[[ -L "$launcher" && -x "$launcher" && -x "$fixture" && -x "$node_bin/node" ]]
uid=$(id -u)
gid=$(id -g)
[[ "$uid" != 0 ]] || { echo 'Run the smoke as a regular user' >&2; exit 2; }
if ! unshare -Urn ip link set lo up; then
  echo 'SKIP: cannot bring up loopback in a fresh user/network namespace' >&2
  exit 77
fi

out=$(mktemp -d "$4/smoke.XXXXXX")
printf 'Artifacts: %s\n' "$out"
install -d -m 0700 "$out"/session/{home,config,cache,data,state,runtime,tmp}
trap 'rm -rf -- "$out/session"' EXIT

# Configure only the new namespace's lo, then drop into another user namespace
# without network administration capability. No /run or host /tmp is mounted.
timeout -k 5s 60s unshare -Urn /bin/bash -euc '
  ip link set lo up
  ip -brief link
  exec bwrap --unshare-user --uid "$1" --gid "$2" --unshare-pid --unshare-ipc \
    --unshare-uts --die-with-parent --new-session --clearenv \
    --ro-bind /usr /usr --symlink usr/lib /lib --symlink usr/lib64 /lib64 \
    --symlink usr/bin /bin --proc /proc --dev /dev \
    --ro-bind-try /etc/fonts /etc/fonts --dir /run --dir /tmp \
    --ro-bind "$4" "$4" --symlink "$4" "$3" --ro-bind "${10}" "${10}" --ro-bind "$5" /fixture \
    --ro-bind "$6" /node-bin --ro-bind "$7" /smoke.ts --bind "$8" /out \
    --setenv PATH /node-bin:/usr/bin:/bin --setenv LANG C.UTF-8 \
    --setenv HOME /out/session/home --setenv TMPDIR /out/session/tmp \
    --setenv XDG_RUNTIME_DIR /out/session/runtime --setenv XDG_CACHE_HOME /out/session/cache \
    --setenv XDG_CONFIG_HOME /out/session/config --setenv XDG_DATA_HOME /out/session/data \
    --setenv XDG_STATE_HOME /out/session/state \
    --setenv DBUS_SESSION_BUS_ADDRESS unix:path=/run/no-session-bus \
    --setenv DBUS_SYSTEM_BUS_ADDRESS unix:path=/run/no-system-bus \
    --chdir /out -- /node-bin/node /smoke.ts "$3" "$9"
' run "$uid" "$gid" "$launcher" "$wrapper" "$fixture" "$node_bin" "$smoke" "$out" "$chromium" "$deploy/install"
