#!/bin/bash
# Private prepare/build implementation for seedbuild. The run directory is
# made directly under the playbook's mkosi-git/var/builds, on Btrfs; inputs
# and recipe never use /tmp.
set -euo pipefail
umask 077
step=${1:?prepare|build}
w=$(realpath -- "${2:?run directory}")
case "$w" in */mkosi-git/var/builds/run.*) ;; *) exit 2 ;; esac
[[ $w =~ /run\.[[:alnum:]]+$ && $(findmnt -n -o FSTYPE -T "$w") == btrfs ]]
cfg=$w/etc/mkosi-git
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)

case "$step" in
    prepare)
    [[ $EUID != 0 ]]
    clean=$(realpath -- "${3:?tree extracted by git archive from the render commit}")
    profile=${4:?relative private profile, for example private/seed-clean.yml}
    bootstrap_node=${5:?host Node executable from seedbuild}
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
    # Every input is pinned in seed-clean.pins or derived now: a pin that is
    # present is used, one that is absent is derived. The resolver verifies
    # each archive and records every value, with where it came from and its
    # digest, in inputs/resolved.json. Every later step reads that record and
    # not the pins file. A record that exists is the run's: its archives are
    # checked again and nothing is derived a second time, so a later day does
    # not move a run that was prepared already.
    "$bootstrap_node" "$here/seedbuild/resolve-run.ts" "$w" "$here/seed-clean.pins" "$clean/$profile" > "$w/logs/inputs.log" 2>&1
    . "$w/inputs/resolved.txt"
    printf '%s\n' "$render_commit" > "$w/inputs/source-commits"
    # The host-side Node is the toolkit's own archive. A second prepare with
    # the same record finds it extracted; another version replaces it whole,
    # so that no file of one version stays beside another's.
    if [[ $(cat -- "$w/inputs/host-node.version" 2>/dev/null) != "$node" ]]; then
        rm -rf -- "$w/host-node" "$w/host-node.new"
        mkdir -- "$w/host-node.new"
        tar --extract --xz --file "$w/inputs/node-v$node-linux-x64.tar.xz" --strip-components=1 --directory "$w/host-node.new"
        printf '%s\n' "$node" > "$w/inputs/host-node.version"
        mv -- "$w/host-node.new" "$w/host-node"
    fi
    # The resolved Node and the locked root password reach the render as extra
    # variables, so the private profile carries no version.
    (cd -- "$clean"; ANSIBLE_HOME=$w/ansible-home TMPDIR=$w/tmp ansible-playbook -i localhost, -c local mkosi.src.pb \
        -e "@$profile" -e MKOSI_SEED_TREE=True -e password='hashed:!') > "$w/logs/render.log" 2>&1
    test "$(grep '^Release=' "$cfg/mkosi.conf")" = Release=forky
    test "$(grep '^RootPassword=' "$cfg/mkosi.images/desktop-tree/mkosi.conf")" = 'RootPassword=hashed:!'
    # Render package payloads outside the OS tree and supply them as one
    # appraised offline installer input, never as a slot's shadowed files.
    stage=$(mktemp -d "$w/tmp/machine.XXXXXX")
    (umask 022; cd -- "$clean"; ANSIBLE_HOME=$w/ansible-home TMPDIR=$w/tmp ansible-playbook -i localhost, -c local seed-machine.opt.pb \
        -e seed_root="$stage" -e seed_arch=amd64 -e seed_revision="$render_commit" \
        -e seed_node="$w/inputs/node-v$node-linux-x64.tar.xz" -e seed_mise="$w/inputs/mise-v$mise-linux-x64.tar.gz") > "$w/logs/render-machine.log" 2>&1
    tar --numeric-owner --owner=0 --group=0 -cf "$w/inputs/machine-seed.tar.new" -C "$stage" opt usr/local
    mv -T -- "$w/inputs/machine-seed.tar.new" "$w/inputs/machine-seed.tar"
    rm -rf -- "$stage"
    # The render writes a proxy line exactly when the resolver saw one in the
    # profile; the inputs came from the mirror that proxy selects.
    rendered=$(sed -n 's/^ProxyUrl=//p' "$cfg/mkosi.conf")
    [[ $rendered == "$apt_proxy" ]] || {
        echo "seed-clean: the profile's APT_PROXY '$apt_proxy' and the rendered ProxyUrl '$rendered' differ" >&2; exit 2; }
    # The native tree variant makes UKIs by default. Select mkosi's native
    # split boot lane instead, with no host-module based filtering. A second
    # prepare re-renders the file without the block and appends it once more;
    # it appends nothing when the block is already the end of the file.
    conf=$cfg/mkosi.images/desktop-tree/mkosi.conf
    block=$'UnifiedKernelImages=no\nKernelModulesInitrdIncludeHost=no'
    [[ $(tail -n 2 -- "$conf") == "$block" ]] || printf '%s\n' "$block" >> "$conf"
    # The image's package sources are mkosi's to write: Debian's own
    # http://deb.debian.org, whatever mirror, snapshot or proxy the build used.
    # The evidence step refuses a tree whose /etc/apt says otherwise. One file
    # there is the recipe's, through the subimage's mkosi.extra tree: the
    # cacher, switched off.
    cacher=$cfg/mkosi.images/desktop-tree/mkosi.extra/etc/apt/apt.conf.d/20apt-cacher-rs
    mkdir -p -- "${cacher%/*}"
    install -m 0644 -- "$here/seed-clean.apt-cacher-rs" "$cacher"
    # The same seam carries the homed policy: sub-volume homes by default, not
    # the LUKS an unencrypted /home would otherwise select. Inert until the
    # homed package joins the image; see the file's own comment.
    homed=$cfg/mkosi.images/desktop-tree/mkosi.extra/etc/systemd/homed.conf
    mkdir -p -- "${homed%/*}"
    install -m 0644 -- "$here/seed-clean.homed.conf" "$homed"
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
    mode=${3:-clean}
    previous=
    case "$mode" in
        clean) cache_mode=${4:-online}; [[ $# -le 4 ]] ;;
        from-previous) previous=$(realpath -e -- "${4:?previous versioned RO generation required}"); cache_mode=${5:-online}; [[ $# -le 5 ]] ;;
        *) echo 'usage: seed-clean-build.sh build RUN clean [online|locked-cache] | from-previous GENERATION [online|locked-cache]' >&2; exit 2 ;;
    esac
    test ! -f "$w/evidence/senders.json" || { echo 'seed-clean: run already has immutable senders; start a new run' >&2; exit 2; }
    cache=never
    case "$cache_mode" in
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
    . "$w/inputs/resolved.txt"
    export PATH="$w/host-node/bin:/usr/sbin:/usr/bin:/sbin:/bin" TMPDIR="$w/tmp" LC_ALL=C
    export REPART_DIR="$w/host-repart" MKOSI_DATE=$date
    dropin=$cfg/mkosi.images/desktop-tree/mkosi.conf.d/90-seed-base.conf
    parent_uuid=
    if [[ -n $previous ]]; then
        yesterday=$(date -u -d "${date:0:4}-${date:4:2}-${date:6:2} yesterday" +%Y%m%d)
        if [[ $previous != "${w%/*}"/run.*/sender/"$yesterday"*-ro || $previous == "$w/"* || $previous =~ [[:space:]] ]]; then
            echo 'seed-clean: expected a generation from yesterday in a different run of this build store' >&2; exit 2
        fi
        "$w/host-node/bin/node" --input-type=module - "$here/../seedctl" "$previous" <<'JS'
import { basename } from 'node:path'
import { pathToFileURL } from 'node:url'
const [dir, parent] = process.argv.slice(2)
const { sourceSnapshot } = await import(pathToFileURL(`${dir}/btrfs.ts`))
const { inspectGeneration } = await import(pathToFileURL(`${dir}/boot.ts`))
await sourceSnapshot(parent)
await inspectGeneration(parent, basename(parent).slice(0, -3), 'amd64')
JS
        parent_uuid=$(btrfs subvolume show "$previous" | awk '$1=="UUID:"{print $2}')
        [[ $parent_uuid =~ ^[0-9a-f-]{36}$ ]]
        mkdir -p -- "${dropin%/*}"
        printf '[Content]\nBaseTrees=%s\n' "$previous" > "$dropin"
    else
        rm -f -- "$dropin"
    fi
    # A cacher caches only plain-http client URLs, and this host runs one: the
    # mirror follows the proxy, read here from the rendered configuration. The
    # run's inputs were resolved for that same mirror, or they are not this
    # build's. mkosi 27.1 takes a suite and its -updates from the mirror, and
    # always takes -debug and -security from http://deb.debian.org itself.
    expected=https://deb.debian.org
    [[ -z $snapshot ]] || expected=https://snapshot.debian.org
    grep -q '^ProxyUrl=' "$cfg/mkosi.conf" && expected=${expected/https:/http:}
    test "$expected" = "$mirror" || {
        echo "seed-clean: inputs were resolved for $mirror; the rendered configuration builds from $expected" >&2; exit 2; }
    options=(--mirror="$mirror")
    [[ -z $snapshot ]] || options+=(--snapshot="$snapshot")
    printf 'seed-clean: build mode %s%s\n' "$mode" "${previous:+ from $previous ($parent_uuid)}"
    unshare --mount --propagation private "$w/src/mkosi-git/bin/image.sh" desktop-tree \
        "${options[@]}" --workspace-directory="$w/build-workspace" \
        --incremental=no --cache-only="$cache" --manifest-format=json --debug-workspace
    if [[ -n $previous ]]; then
        actual=$(btrfs subvolume show "$w/src/mkosi-git/var/output/mkosi-desktop-tree" | awk '$1=="Parent" && $2=="UUID:" {print $3}')
        if [[ $actual != "$parent_uuid" ]]; then
            echo 'seed-clean: mkosi did not snapshot the previous generation; refusing a tree with copied inode identities' >&2
            exit 1
        fi
    fi
    ;;
*) exit 2 ;;
esac
