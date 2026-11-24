#!/usr/bin/env bash
# Disposable regression matrix, not a deployment tool. Input files are the
# pinned and create-only fixture renders from nftables0.gpt62sol.md.
set -euo pipefail
export LC_ALL=C

if [[ $# != 4 || $EUID == 0 ]]; then
    echo 'usage (as non-root): lifecycle.sh ABSOLUTE_NFT BASELINE CREATE_ONLY SCRATCH_DIR' >&2
    exit 2
fi
[[ $1 == /* && -x $1 ]]
nft_bin=$1
baseline=$(realpath -e -- "$2")
candidate=$(realpath -e -- "$3")
out=$(mktemp -d "$(realpath -e -- "$4")/lifecycle.XXXXXX")
user_ns=$(stat -Lc %i /proc/self/ns/user)
net_ns=$(stat -Lc %i /proc/self/ns/net)

for test_case in absent managed foreign-inet foreign-ip foreign-both policy features; do
    printf '\n%s\n' "$test_case"
    unshare --user --map-root-user --net /bin/bash -se -- \
        "$user_ns" "$net_ns" "$nft_bin" "$baseline" "$candidate" "$out" "$test_case" <<'INSIDE'
set -euo pipefail
child_user_ns=$(stat -Lc %i /proc/self/ns/user)
child_net_ns=$(stat -Lc %i /proc/self/ns/net)
[[ $EUID == 0 && $child_user_ns != "$1" && $child_net_ns != "$2" ]] ||
    { echo 'namespace gate failed' >&2; exit 2; }
nft=$3 base=$4 candidate=$5 out=$6 test_case=$7
require_empty() {
    local ruleset
    ruleset=$("$nft" list ruleset) || { echo 'could not read ruleset' >&2; return 1; }
    [[ -z $ruleset ]] || { echo 'ruleset is not empty' >&2; return 1; }
}
require_empty
check() { "$nft" --check --file "$1"; }
load() { "$nft" --file "$1"; }
expect_error() {
    local message=$1
    shift
    if "$@" >"$out/$test_case.err" 2>&1; then
        echo 'unexpected success' >&2
        return 1
    fi
    grep -im1 -- "$message" "$out/$test_case.err"
}
list_managed() {
    "$nft" list table inet wland
    "$nft" list table ip wland_nat
}
unrelated() { "$nft" list table inet unrelated; }

case "$test_case" in
    absent)
        expect_error 'No such file or directory' check "$base"
        grep -F 'flush table inet wland' "$out/$test_case.err"
        grep -F 'flush table ip wland_nat' "$out/$test_case.err"
        require_empty
        check "$candidate"
        require_empty
        load "$candidate"
        list_managed > "$out/first.nft"
        grep -F 'policy drop' "$out/first.nft"
        grep -F 'masquerade' "$out/first.nft"
        ;;
    managed)
        "$nft" 'add table inet unrelated; add chain inet unrelated sentinel; add rule inet unrelated sentinel counter accept'
        unrelated > "$out/unrelated.before"
        load "$candidate"
        "$nft" 'add chain inet wland stale; add rule inet wland stale counter accept'
        list_managed > "$out/managed.before"
        expect_error 'File exists' check "$candidate"
        expect_error 'File exists' load "$candidate"
        list_managed | cmp "$out/managed.before" -

        # Baseline repeat flushes rules but does not remove the stale chain.
        check "$base"
        load "$base"
        stale=$("$nft" list chain inet wland stale)
        grep -F 'chain stale' <<< "$stale"
        if grep -Fq 'counter' <<< "$stale"; then
            echo 'baseline unexpectedly retained the stale rule' >&2
            exit 1
        fi
        unrelated | cmp "$out/unrelated.before" -

        # Replacement/restoration are authorized only by the test's setup:
        # this case created both reserved tables itself. Do not infer ownership.
        deletes() { printf '%s\n' 'delete table inet wland' 'delete table ip wland_nat'; }
        { deletes; cat "$candidate"; } > "$out/replace.nft"
        check "$out/replace.nft"
        load "$out/replace.nft"
        list_managed | cmp "$out/first.nft" -
        unrelated | cmp "$out/unrelated.before" -

        { deletes; cat "$out/managed.before"; } > "$out/restore.nft"
        check "$out/restore.nft"
        load "$out/restore.nft"
        list_managed | cmp "$out/managed.before" -
        unrelated | cmp "$out/unrelated.before" -
        echo 'exact declaration replacement and restoration; unrelated declaration unchanged'
        ;;
    foreign-inet|foreign-ip)
        if [[ $test_case == foreign-inet ]]; then
            family=inet name=wland
        else
            family=ip name=wland_nat
        fi
        "$nft" "add table $family $name; add chain $family $name foreign; add rule $family $name foreign counter accept"
        "$nft" list ruleset > "$out/$test_case.before"
        expect_error 'File exists' check "$candidate"
        expect_error 'File exists' load "$candidate"
        "$nft" list ruleset | cmp "$out/$test_case.before" -
        echo 'foreign table and absent peer unchanged'
        ;;
    foreign-both)
        for table in 'inet wland' 'ip wland_nat'; do
            "$nft" "add table $table; add chain $table foreign; add rule $table foreign counter accept"
        done
        list_managed > "$out/foreign-both.before"
        expect_error 'File exists' check "$candidate"
        expect_error 'File exists' load "$candidate"
        list_managed | cmp "$out/foreign-both.before" -
        check "$base"
        load "$base"
        list_managed > "$out/foreign-both.baseline-after"
        [[ $(grep -c 'counter' "$out/foreign-both.before") == 2 ]]
        if grep -q 'counter' "$out/foreign-both.baseline-after"; then
            echo 'baseline unexpectedly retained a foreign sentinel rule' >&2
            exit 1
        fi
        echo 'create-only refused both names; pinned baseline modified both foreign tables'
        ;;
    policy)
        /usr/sbin/ip link set lo up
        "$nft" 'add table inet unrelated; add chain inet unrelated input { type filter hook input priority 10; policy accept; }; add rule inet unrelated input udp dport 9987 drop'
        unrelated > "$out/policy.before"
        # WLANd's declaration accepts lo traffic at input priority 0. An
        # unrelated later input base chain still decides to drop one datagram.
        load "$candidate"
        python3 - <<'PY'
import socket

for port in (9986, 9987):
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as rx, socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as tx:
        rx.bind(("127.0.0.1", port))
        rx.settimeout(0.5)
        tx.sendto(b"wland namespace smoke", rx.getsockname())
        try:
            received = rx.recv(64)
        except TimeoutError:
            assert port == 9987, port
            print(f"loopback UDP {port}: dropped")
        else:
            assert port == 9986 and received == b"wland namespace smoke", port
            print(f"loopback UDP {port}: received")
PY
        unrelated | cmp "$out/policy.before" -
        ;;
    features)
        printf '%s\n' 'destroy table inet cf_destroy_probe_absent' > "$out/destroy.nft"
        if check "$out/destroy.nft" >"$out/destroy.log" 2>&1; then
            echo 'destroy absent: accepted'
        else
            echo 'destroy absent: rejected'
            sed -n '1,4p' "$out/destroy.log"
        fi
        require_empty
        ;;
esac
INSIDE
done

printf '\nArtifacts: %s\n' "$out"
