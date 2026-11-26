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
# baseline: the revision the 2026-11-22 run rendered. render_commit: the
# revision under test; the private render is made from a clean checkout of it.
baseline=fbcbeca07e12ac78f93ae370c2728e23e288c4a8
render_commit=7a7c0de4b5d5b34d1ac003b9d6c5abb2698ebbbc
snapshot=20261126T000000Z
base=https://snapshot.debian.org/archive/debian/$snapshot
node_ver=24.22.3
node_sha=4f2b175a6d53a5c617a80dba2676238a0688cef28c6da4eba35c7d844e66fcfb
mise_ver=2026.11.14
mise_sha=42a3ff51c24b4315d679a07bbc598e299dda12fea0dfc0d6f90a543495834831
k2_deb=linux-image-6.12.117+deb13-amd64_6.12.117-1_amd64.deb
k2_sha=ca712d36790184f6ac125ce2b20ea4e2202ae6bb7817b7de268f1f0115ccda73

inputs() {
    local node=node-v$node_ver-linux-x64.tar.xz mise=mise-v$mise_ver-linux-x64.tar.gz
    cd -- "$w/inputs"
    curl --fail --location --retry 2 --output "$node" "https://nodejs.org/dist/v$node_ver/$node"
    curl --fail --location --retry 2 --output "$mise" "https://github.com/jdx/mise/releases/download/v$mise_ver/$mise"
    curl --fail --location --retry 2 --output "$k2_deb" "$base/pool/main/l/linux-signed-amd64/$k2_deb"
    printf '%s  %s\n' "$node_sha" "$node" "$mise_sha" "$mise" "$k2_sha" "$k2_deb" | sha256sum --check
    for suite in forky trixie; do
        curl --fail --location --retry 2 --output "$suite.InRelease" "$base/dists/$suite/InRelease"
        gpgv --keyring /usr/share/keyrings/debian-archive-keyring.gpg "$suite.InRelease"
    done
    curl --fail --location --retry 2 --output trixie-main-amd64.xz "$base/dists/trixie/main/binary-amd64/Packages.xz"
    local digest
    digest=$(awk '/^SHA256:/{in_hash=1; next} /^[^ ]/{in_hash=0} in_hash&&$3=="main/binary-amd64/Packages.xz" {print $1}' trixie.InRelease)
    printf '%s  trixie-main-amd64.xz\n' "$digest" | sha256sum --check
    # Compare the whole line: a package name carries '+' and '.', which a
    # dynamic regex would read as quantifier and wildcard.
    xzcat trixie-main-amd64.xz | awk -v deb="$k2_deb" -v sha="$k2_sha" '
        $0 == "Filename: pool/main/l/linux-signed-amd64/" deb {wanted=1; next}
        /^SHA256: / && wanted && $2==sha {matchrow=1}
        /^$/ {wanted=0} END {exit !matchrow}'
    tar --extract --xz --file "$node" --strip-components=1 --directory "$w/host-node"
}

case "$step" in
prepare)
    [[ $EUID != 0 ]]
    clean=$(realpath -- "${3:?pinned clean checkout}")
    profile=${4:?relative private profile, for example private/seed-clean.yml}
    test "$(git -C "$clean" rev-parse HEAD)" = "$render_commit"
    test -z "$(git -C "$clean" status --porcelain --untracked-files=normal)"
    [[ $profile =~ ^private/[[:alnum:]_.-]+\.yml$ && -L $clean/$profile ]]
    [[ $(realpath -- "$clean/$profile") == "$HOME"/.ansible/private/*.yml ]]
    test "$(stat -Lc %a -- "$clean/$profile")" = 600
    (( $(df -B1 --output=avail -- "$w" | tail -1) >= 80 * 1024**3 ))
    mkdir -- "$w/inputs" "$w/logs" "$w/tmp" "$w/ansible-home" "$w/host-node" "$w/build-workspace"
    printf '%s\n' "$baseline" "$render_commit" > "$w/inputs/source-commits"
    (inputs) > "$w/logs/inputs.log" 2>&1
    (cd -- "$clean"; ANSIBLE_HOME=$w/ansible-home TMPDIR=$w/tmp ansible-playbook -i localhost, -c local mkosi.src.pb -e "@$profile") \
        > "$w/logs/render.log" 2>&1
    test "$(grep '^Release=' "$cfg/mkosi.conf")" = Release=forky
    test "$(grep '^RootPassword=' "$cfg/mkosi.images/desktop-tree/mkosi.conf")" = 'RootPassword=hashed:!'
    # The native tree variant makes UKIs by default. Select mkosi's native
    # split boot lane instead, with no host-module based filtering.
    cat >> "$cfg/mkosi.images/desktop-tree/mkosi.conf" <<EOF
UnifiedKernelImages=no
KernelModulesInitrdIncludeHost=no
[Build]
Environment=MKOSI_TOOLKIT_MISE_VERSION=$mise_ver
Environment=MKOSI_TOOLKIT_MISE_SHA256=$mise_sha
Environment=MKOSI_TOOLKIT_NODE_SHA256=$node_sha
EOF
    cp -a -- "$cfg/mkosi.toolkit/mkosi.extra/opt/repart-main" "$w/host-repart"
    printf '#!/bin/sh\nexec "%s/host-node/bin/node" "%s/host-repart/bin/repart.ts" "$@"\n' "$w" "$w" > "$w/host-repart/bin/repart"
    grep -E '^(Release|Mirror|Packages|RootPassword)=' "$cfg/mkosi.conf" "$cfg/mkosi.images/desktop-tree/mkosi.conf" > "$w/inputs/g1-declared.txt"
    ;;
build)
    [[ $EUID == 0 ]]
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
    export REPART_DIR="$w/host-repart" MKOSI_DATE=20261126
    exec unshare --mount --propagation private "$w/src/mkosi-git/bin/image.sh" desktop-tree \
        --mirror=https://snapshot.debian.org --snapshot="$snapshot" --workspace-directory="$w/build-workspace" \
        --incremental=no --cache-only="$cache" --manifest-format=json --debug-workspace
    ;;
*) exit 2 ;;
esac
