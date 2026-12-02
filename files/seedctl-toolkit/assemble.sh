#!/bin/bash
# Playground only: make ordinary files from pinned inputs. No Btrfs or root.
set -euo pipefail
umask 022
here=$(cd -- "$(dirname -- "$0")" && pwd -P)
repo=$(cd -- "$here/../.." && pwd -P)
if [[ $# != 5 || $EUID == 0 ]]; then
    echo 'usage (unprivileged): assemble.sh EMPTY-STAGE VERSION SOURCE-COMMIT NODE-ARCHIVE VERIFIED-SHA256' >&2
    exit 2
fi
stage=$(realpath -e -- "$1")
version=$2
revision=$(git -C "$repo" rev-parse --verify --end-of-options "$3^{commit}")
archive=$(realpath -e -- "$4")
digest=$5
[[ $stage == "$repo/.test-agent/seedctl-toolkit0/"stage.* && $(dirname -- "$stage") == "$repo/.test-agent/seedctl-toolkit0" ]]
[[ -d $stage && -z $(ls -A -- "$stage") ]]
[[ $version =~ ^[0-9]{8}-([01][0-9]|2[0-3])[0-5][0-9]$ && $digest =~ ^[0-9a-f]{64}$ ]]
[[ $(uname -m) == x86_64 && ${archive##*/} =~ ^node-v([0-9]+\.[0-9]+\.[0-9]+)-linux-x64\.tar\.xz$ ]]
node=${BASH_REMATCH[1]}
actual=$(sha256sum < "$archive")
[[ ${actual%% *} == "$digest" ]] || { echo 'Node archive digest mismatch' >&2; exit 1; }

mkdir -p -- "$stage/bin" "$stage/runtime"
# Keep seedctl's existing module and data layout, without the repart CLI or its copies of seedctl.
git -C "$repo" archive "$revision" files/seedctl \
    files/repart/defs/universal.d/{00-grub,20-swap}.conf files/repart/defs/seed.d/{10-esp,50-root}.conf |
    tar -xf - --strip-components=1 --no-same-owner -C "$stage"
printf '{"type":"module"}\n' > "$stage/seedctl/package.json"
# Extract only the executable and license; no npm, headers, tools or shell shims.
prefix=node-v$node-linux-x64
tar -xJf "$archive" --strip-components=1 --no-same-owner -C "$stage/runtime" \
    "$prefix/bin/node" "$prefix/LICENSE"
install -m 0755 -- "$here/seedctl.sh" "$stage/bin/seedctl"
jq -n --arg version "$version" --arg revision "$revision" --arg node "v$node" --arg sha256 "$digest" \
    '{format:1,kind:"toolkit",arch:"amd64",version:$version,sourceRevision:$revision,
      runtime:{name:"node",version:$node,archiveSha256:$sha256}}' > "$stage/seed-release.json"
env -i PATH=/usr/sbin:/usr/bin:/sbin:/bin "$stage/bin/seedctl" firstboot list --json >/dev/null
