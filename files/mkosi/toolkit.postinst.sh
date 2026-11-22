#!/bin/sh
# Host-side mkosi postinst for the shared toolkit include. All runtime
# installation and checks run in the image, never against the builder's Node.
set -eu

case "${ARCHITECTURE:?}" in
    x86-64) mise_arch=x64 ;;
    arm64) mise_arch=arm64 ;;
    *) echo "toolkit: unsupported mise architecture: $ARCHITECTURE" >&2; exit 1 ;;
esac

# Same mise release installation as the console tier. Keep mise public for
# subsequent desktop provisioning; Node and its mise state are toolkit-private.
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
ver=${MKOSI_TOOLKIT_MISE_VERSION:-}
node_version="COMPFUZOR_TOOLKIT_NODE_VERSION"
node_dir=
if [ -n "${MKOSI_TOOLKIT_MISE_VERSION:-}${MKOSI_TOOLKIT_MISE_SHA256:-}${MKOSI_TOOLKIT_NODE_SHA256:-}" ]; then
    # A pinned build must never silently fall back to `latest` or a major.
    : "${MKOSI_TOOLKIT_MISE_VERSION:?}" "${MKOSI_TOOLKIT_MISE_SHA256:?}" "${MKOSI_TOOLKIT_NODE_SHA256:?}"
    for version in "$ver" "$node_version"; do
        printf '%s\n' "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$'
    done
    curl -fsSL --noproxy '*' -o "$tmp/mise.tar.gz" \
        "https://github.com/jdx/mise/releases/download/v${ver}/mise-v${ver}-linux-${mise_arch}.tar.gz"
    printf '%s  %s\n' "$MKOSI_TOOLKIT_MISE_SHA256" "$tmp/mise.tar.gz" | sha256sum -c -
    tar -xzf "$tmp/mise.tar.gz" -C "$tmp"
    curl -fsSL --noproxy '*' -o "$tmp/node.tar.xz" \
        "https://nodejs.org/dist/v${node_version}/node-v${node_version}-linux-${mise_arch}.tar.xz"
    printf '%s  %s\n' "$MKOSI_TOOLKIT_NODE_SHA256" "$tmp/node.tar.xz" | sha256sum -c -
    node_dir="/opt/compfuzor-toolkit/mise/installs/node/$node_version"
    install -d "$BUILDROOT$node_dir"
    tar -xJf "$tmp/node.tar.xz" --no-same-owner --strip-components=1 -C "$BUILDROOT$node_dir"
else
    url="$(curl -fsSL --noproxy '*' -o /dev/null -w '%{url_effective}' https://github.com/jdx/mise/releases/latest)"
    ver="${url##*/tag/}"; ver="${ver#v}"
    curl -fsSL --noproxy '*' "https://github.com/jdx/mise/releases/download/v${ver}/mise-v${ver}-linux-${mise_arch}.tar.gz" \
        | tar -xz -C "$tmp"
fi
install -D -m 0755 "$tmp/mise/bin/mise" "${BUILDROOT:?}/usr/local/bin/mise"
install -D -m 0644 "$tmp/mise/man/man1/mise.1" "$BUILDROOT/usr/local/share/man/man1/mise.1"

# Do not consult the builder's/user's configuration, shims, or tool versions.
# apt's ProxyUrl is not a general download proxy: bypass it for mise/Node.
toolkit_mise() {
    mkosi-chroot env \
        NO_PROXY='*' no_proxy='*' \
        MISE_CONFIG_DIR=/opt/compfuzor-toolkit/config \
        MISE_DATA_DIR=/opt/compfuzor-toolkit/mise \
        MISE_INSTALLS_DIR=/opt/compfuzor-toolkit/mise/installs \
        MISE_CACHE_DIR=/opt/compfuzor-toolkit/cache \
        MISE_STATE_DIR=/opt/compfuzor-toolkit/state \
        /usr/local/bin/mise --no-config --no-env --no-hooks --yes \
        --cd /opt/compfuzor-toolkit "$@"
}
if [ -z "$node_dir" ]; then
    toolkit_mise install "node@$node_version"
    node_dir="$(toolkit_mise where "node@$node_version")"
fi
case "$node_dir" in
    /opt/compfuzor-toolkit/mise/installs/node/*) ;;
    *) echo "toolkit: unexpected Node install path: $node_dir" >&2; exit 1 ;;
esac
install -d "$BUILDROOT/opt/compfuzor-toolkit/bin" "$BUILDROOT/usr/local/bin"
ln -sfn "$node_dir/bin/node" "$BUILDROOT/opt/compfuzor-toolkit/bin/node"
ln -sfn /opt/repart-main/bin/repart "$BUILDROOT/usr/local/bin/repart"

# Version strings are insufficient: Debian can ship Node 24 without TS.
# Probe type stripping, then execute the actual payloads through their wrappers.
mkosi-chroot /opt/compfuzor-toolkit/bin/node --input-type=module-typescript \
    -e 'const value: number = 1; if (value !== 1) process.exit(1)'
mkosi-chroot /usr/local/bin/repart --help
mkosi-chroot /usr/local/bin/seedctl --help
mkosi-chroot sh -ec 'out=$(/usr/local/bin/seedctl layout show not-an-id 2>&1) && exit 1; printf "%s\n" "$out" | grep -F "invalid plan ID"'
mkosi-chroot bootctl --version
mkosi-chroot /usr/local/bin/fstab-options --help
mkosi-chroot /usr/local/bin/status-fstab-options --help
mkosi-chroot sh -ec 'for tool in btrfs systemd-repart lsblk blkid sfdisk wipefs findmnt mount umount losetup unshare flock udevadm cp; do command -v "$tool"; done'
