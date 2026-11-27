#!/bin/bash
# Run-local recipe for a Debian amd64 desktop-tree seed. The run directory is
# made directly under the playbook's mkosi-git/var/builds, on Btrfs; inputs
# and recipe never use /tmp.
set -euo pipefail
umask 077
step=${1:?prepare|build}
w=$(realpath -- "${2:?run directory}")
case "$w" in */mkosi-git/var/builds/run.*) ;; *) exit 2 ;; esac
[[ $w =~ /run\.[[:alnum:]]+$ && $(findmnt -n -o FSTYPE -T "$w") == btrfs ]]
cfg=$w/etc/mkosi-git
. "$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)/seed-clean.pins"

# The Debian mirror the build fetches from: the snapshot archive while a
# snapshot is pinned, else the rolling mirror. A cacher caches only plain-http
# client URLs, and this host runs one, so the mirror follows the proxy; without
# a proxy it stays https. apt cannot cache through CONNECT tunnels. $1 is the
# proxy, empty for none. mkosi joins /debian onto the mirror for a suite.
mirror_of() {
    local scheme=https
    [[ -z $1 ]] || scheme=http
    [[ -n $snapshot ]] && echo "$scheme://snapshot.debian.org" || echo "$scheme://deb.debian.org"
}
archive_of() { echo "${1}${snapshot:+/archive/debian/$snapshot}/debian"; }

# The second kernel is chosen by package name. Its version, path and digest
# come from the signed Trixie index and are kept in inputs/g2.txt for the
# install and evidence steps.
second_kernel() {
    local version path digest
    read -r version path digest < <(xzcat -- trixie-main-amd64.xz | awk -v pkg="$k2" '
        $0 == "Package: " pkg {wanted=1}
        wanted && /^Version: / {version=$2} wanted && /^Filename: / {path=$2} wanted && /^SHA256: / {sha=$2}
        /^$/ { if (wanted && version && path && sha) {print version, path, sha; exit} wanted=0; version=path=sha="" }') || true
    [[ $version && $path == pool/*/*.deb && $digest =~ ^[0-9a-f]{64}$ ]]
    curl --fail --location --retry 2 --output "${path##*/}" "$base/$path"
    printf '%s  %s\n' "$digest" "${path##*/}" | sha256sum --check
    printf '%s\n' "$k2 $version $path $digest" > g2.txt
}

inputs() {
    local node_archive=node-v$node-linux-x64.tar.xz mise_archive=mise-v$mise-linux-x64.tar.gz digest
    local base
    base=$(archive_of "$(mirror_of "$proxy")")
    cd -- "$w/inputs"
    curl --fail --location --retry 2 --output "$node_archive" "https://nodejs.org/dist/v$node/$node_archive"
    curl --fail --location --retry 2 --output "$mise_archive" "https://github.com/jdx/mise/releases/download/v$mise/$mise_archive"
    printf '%s  %s\n' "$node_sha256" "$node_archive" "$mise_sha256" "$mise_archive" | sha256sum --check
    for suite in forky trixie; do
        curl --fail --location --retry 2 --output "$suite.InRelease" "$base/dists/$suite/InRelease"
        gpgv --keyring /usr/share/keyrings/debian-archive-keyring.gpg "$suite.InRelease"
    done
    curl --fail --location --retry 2 --output trixie-main-amd64.xz "$base/dists/trixie/main/binary-amd64/Packages.xz"
    digest=$(awk '/^SHA256:/{in_hash=1; next} /^[^ ]/{in_hash=0} in_hash&&$3=="main/binary-amd64/Packages.xz" {print $1}' trixie.InRelease)
    printf '%s  trixie-main-amd64.xz\n' "$digest" | sha256sum --check
    second_kernel
    tar --extract --xz --file "$node_archive" --strip-components=1 --directory "$w/host-node"
}

case "$step" in
    prepare)
    [[ $EUID != 0 ]]
    clean=$(realpath -- "${3:?tree extracted by git archive from the render commit}")
    profile=${4:?relative private profile, for example private/seed-clean.yml}
    # The clean tree is an extracted git archive: the exact tree of the render
    # commit, which can be neither dirty nor another revision, so there is
    # nothing to check with git. A checkout can be either, and is refused.
    [[ ! -e "$clean/.git" ]]
    test -f "$clean/mkosi.src.pb"
    [[ $profile =~ ^private/[[:alnum:]_.-]+\.yml$ && -L $clean/$profile ]]
    [[ $(realpath -- "$clean/$profile") == "$HOME"/.ansible/private/*.yml ]]
    test "$(stat -Lc %a -- "$clean/$profile")" = 600
    (( $(df -B1 --output=avail -- "$w" | tail -1) >= 80 * 1024**3 ))
    # prepare may run again in one run directory: a failed first run is
    # resumed by running it again, and nothing below may exist only once.
    mkdir -p -- "$w/inputs" "$w/logs" "$w/tmp" "$w/ansible-home" "$w/host-node" "$w/build-workspace"
    printf '%s\n' "$render_commit" > "$w/inputs/source-commits"
    # The profile's APT_PROXY, as the playbook's `{% if APT_PROXY %}` sees it:
    # the inputs come from the mirror the build will fetch from.
    proxy=$(sed -nE "s/^APT_PROXY:[[:space:]]*['\"]?([^'\"[:space:]#]*)['\"]?([[:space:]]*(#.*)?)?$/\1/p" "$clean/$profile")
    (inputs) > "$w/logs/inputs.log" 2>&1
    # The Node pin and the locked root password reach the render as extra
    # variables, so the private profile carries no version.
    (cd -- "$clean"; ANSIBLE_HOME=$w/ansible-home TMPDIR=$w/tmp ansible-playbook -i localhost, -c local mkosi.src.pb \
        -e "@$profile" -e MKOSI_TOOLKIT_NODE="$node" -e password='hashed:!') > "$w/logs/render.log" 2>&1
    test "$(grep '^Release=' "$cfg/mkosi.conf")" = Release=forky
    test "$(grep '^RootPassword=' "$cfg/mkosi.images/desktop-tree/mkosi.conf")" = 'RootPassword=hashed:!'
    grep -qF -- "node_version=\"$node\"" "$cfg/mkosi.toolkit/mkosi.postinst"
    # The native tree variant makes UKIs by default. Select mkosi's native
    # split boot lane instead, with no host-module based filtering. A second
    # prepare re-renders the file without the block and appends it once more;
    # it appends nothing when the block is already the end of the file.
    conf=$cfg/mkosi.images/desktop-tree/mkosi.conf
    block=$(printf 'UnifiedKernelImages=no\nKernelModulesInitrdIncludeHost=no\n[Build]\nEnvironment=MKOSI_TOOLKIT_MISE_VERSION=%s\nEnvironment=MKOSI_TOOLKIT_MISE_SHA256=%s\nEnvironment=MKOSI_TOOLKIT_NODE_SHA256=%s' \
        "$mise" "$mise_sha256" "$node_sha256")
    [[ $(tail -n 7 -- "$conf") == "$block" ]] || printf '%s\n' "$block" >> "$conf"
    # apt's default is three retries; one archive reset four times inside
    # seven seconds and cost a whole transaction. mkosi's sandbox reads only
    # the apt.conf it writes plus an empty apt.conf.d, so the setting rides a
    # sandbox tree and never reaches the image.
    mkdir -p -- "$w/apt-conf/etc/apt/apt.conf.d"
    printf '%s\n' 'Acquire::Retries "10";' > "$w/apt-conf/etc/apt/apt.conf.d/80seed-clean-retries"
    [[ $(tail -n 1 -- "$cfg/mkosi.conf") == "SandboxTrees=$w/apt-conf" ]] || \
        printf '[Build]\nSandboxTrees=%s\n' "$w/apt-conf" >> "$cfg/mkosi.conf"
    # Copy the contents: copying the directory itself would nest a second
    # repart-main inside the first on every further prepare.
    cp -a -- "$cfg/mkosi.toolkit/mkosi.extra/opt/repart-main/." "$w/host-repart"
    printf '#!/bin/sh\nexec "%s/host-node/bin/node" "%s/host-repart/bin/repart.ts" "$@"\n' "$w" "$w" > "$w/host-repart/bin/repart"
    grep -E '^(Release|Mirror|Packages|RootPassword)=' "$cfg/mkosi.conf" "$cfg/mkosi.images/desktop-tree/mkosi.conf" > "$w/inputs/g1-declared.txt"
    ;;
    build)
    [[ $EUID == 0 ]]
    # The image inherits this umask: everything a package's scripts generate
    # inside the sandbox is created with it. The recipe's 077 made
    # /usr/lib/os-release and the module indexes root-only on 2026-11-22.
    umask 022
    mode=${3:-online}
    cache=never
    case "$mode" in
        online) ;;
        locked-cache)
            archives=$w/src/mkosi-git/var/package-cache/cache/apt/archives
            test -s "$w/inputs/g1-prefetch.tsv"
            test -d "$archives"
            (cd -- "$w/prefetched"; awk -F '\t' '{print $2 "  " $1}' "$w/inputs/g1-prefetch.tsv" | sha256sum --check --status)
            cp --reflink=auto --no-clobber -- "$w/prefetched/"*.deb "$archives/"
            cache=always
            ;;
        *) exit 2 ;;
    esac
    export PATH="$w/host-node/bin:/usr/sbin:/usr/bin:/sbin:/bin" TMPDIR="$w/tmp" LC_ALL=C
    export REPART_DIR="$w/host-repart" MKOSI_DATE=$date
    # A cacher caches only plain-http client URLs, and this host runs one: the
    # mirror follows the proxy, read here from the rendered configuration.
    # mkosi 27.1 takes a suite and its -updates from the mirror, and always
    # takes -debug and -security from http://deb.debian.org itself.
    options=(--mirror="$(mirror_of "$(sed -n 's/^ProxyUrl=//p' "$cfg/mkosi.conf")")")
    [[ -z $snapshot ]] || options+=(--snapshot="$snapshot")
    exec unshare --mount --propagation private "$w/src/mkosi-git/bin/image.sh" desktop-tree \
        "${options[@]}" --workspace-directory="$w/build-workspace" \
        --incremental=no --cache-only="$cache" --manifest-format=json --debug-workspace
    ;;
*) exit 2 ;;
esac
