---
type: Diagnostic
title: WLANd nftables first apply and rollback gates
description: Namespace evidence for the create-only renderer candidate and mock regressions blocking a native firewall adapter.
resource: /design/wland/nftables0.gpt62sol.md
status: draft
generated: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-24}
updated: {by: 'model:openai/gpt-6.2-sol', at: 2026-11-24}
sources:
  - resource: 'opencode://ses_df43fa544ffehzXC9klK06a73k'
    title: Harden the lifecycle probe and replay the namespace matrix after review
  - resource: 'opencode://ses_df43f568cffe6tc6rDBhQ3UxE4'
    title: Review the namespace and transaction evidence and identify a fail-open emptiness probe
  - resource: 'opencode://ses_df43f7bc6ffel5klhm5MJaioCp'
    title: Run the nftables lifecycle matrix and WLANd transaction mock in separate disposable state
  - resource: https://github.com/cosbit/wland/blob/f43c170ee26ea711f89b816226985210b5c710a4/backend/firewall/nftables.rs
    title: Pinned renderer and candidate checker
  - resource: https://github.com/cosbit/wland/blob/f43c170ee26ea711f89b816226985210b5c710a4/backend/wland/apply.rs
    title: Pinned transaction engine and refusing executor
  - resource: https://deb.debian.org/debian/dists/bookworm/InRelease
    title: Signed package index for the separate nftables 1.0.6 executable and library
---

# WLANd nftables first apply and rollback gates

**Keep host activation off.** The pinned upstream renderer cannot start with
empty nftables state; it also overwrites rules in foreign tables when both
names already exist. Replacing the leading `flush table` statements with
exclusive `create table` solves first apply safely, but deliberately refuses
repeat apply. Actual replacement needs ownership and rollback semantics that
the renderer cannot infer. The transaction mock shows three upstream engine
failures that must be addressed before adding an executor. No Compfuzor wrapper,
pin change, live adapter, system service, or host firewall changes are proposed
by these artifacts. See the [Compfuzor build boundary](/doc/wland/README.md).

## Namespace results

Ran as UID 1000 on Linux `7.1.0-debplus.1` (Debian forky/sid x86-64). Each case
entered a fresh user and network namespace, checked that both namespace IDs
differed from the caller's, and asserted the ruleset was empty before any
write. UID 0 was mapped only inside the child namespace. The runner refuses
host root and has no fallback when `unshare` fails. A fresh fixture was built
from `f43c170ee26ea711f89b816226985210b5c710a4`; no earlier checkout or state was
used.

| Case | Pinned renderer | Create-only candidate and test-owned replacement |
| --- | --- | --- |
| Both tables absent | `nft --check --file` fails with `No such file or directory` on **both** flushes. | Check passes and leaves the ruleset empty. Loading the batch creates `inet wland` and `ip wland_nat`. |
| Both tables present and test-owned | Repeat check and load pass; a stale chain remains, with its rules flushed. | Create-only check **and** load fail `File exists`, changing neither table. A single authorized delete-then-create batch removes the stale chain; another delete-then-restore batch reproduces the saved declarations. The unrelated sentinel table is unchanged throughout. |
| One foreign table at either reserved name | Not required for this branch of the matrix. | Check and load fail `File exists`; the foreign declaration is unchanged and the absent peer is not created, including when the conflict is the second operation (`ip wland_nat`). |
| Both names occupied by foreign tables | Check and load pass; the sentinel rule in each table is flushed. The pinned batch checks name existence, not ownership. | Exclusive create rejects the batch, leaving both foreign declarations unchanged. |
| Unrelated table with a later input chain | Not used. | WLANd accepts loopback in its priority-0 input chain. The unrelated priority-10 chain still drops localhost UDP on port 9987 (timeout); control port 9986 receives the datagram. Its declaration is byte-identical before and after. |

All lifecycle cases passed with Debian nftables `1.1.6-1` and the separately
extracted `1.0.6-2+deb12u2` executable and matching `libnftables.so.1` (both on
the same kernel, with host transitive libraries). `destroy table inet
cf_destroy_probe_absent` in check mode succeeded on 1.1.6 and was a parser error
on 1.0.6 (`unexpected table, expecting string`). Do not substitute `destroy`
for a baseline-compatible batch, or equate support for a deletion primitive
with permission to use it. There is no claim here about every 1.0.x release or
other kernels.

“Unrelated table preserved” describes declarations, not effective policy. An
accept in one base chain does not override a later drop in another chain. The
candidate itself introduces default-drop input and forward hooks, so other
managers' accepted traffic may also be blocked by WLANd. Restoring text in a
quiescent fixture proves neither preservation of active connections, counters,
timeouts and handles, nor compatibility with an existing host's firewall.

## Transaction regressions

The [test-only patch](nftables/rollback-regression.patch) uses a string-valued
firewall and in-memory mock executor. It never calls nftables or a host adapter.
With `cargo test --locked --lib nft_diagnostic_ -- --test-threads=1`: **one
passed, three failed** (exit 101) against the pinned engine.

| Mock case | Observed at the pin |
| --- | --- |
| Firewall `execute` succeeds; that action's `verify` fails | No firewall restoration is attempted; `completed_actions` omits the firewall and the candidate remains installed in the mock. The journal nevertheless says `RolledBack`. |
| Firewall action succeeds and verifies; final `verify` fails | The control passes: restoration is called exactly once with the captured firewall state and the mock returns to the original. |
| Final verification fails, and firewall restoration returns an error | `rollback_failures` records the error, but `fail_and_rollback` still writes `RolledBack`, not `Failed`. |
| Explicit rollback fails to restore firewall with two seeded revisions | `rollback_active` passes `{}` to the executor and returns `Failed`, but still swaps active/previous. The recorded active revision is now `ecad2ae522a04d93`, not the still-installed candidate revision `f3e84b7cbd647f5d`. |

The first failure follows from `execute().and_then(verify)` preceding the
completion journal update. Moving the update alone is not a crash-safe
contract: a process can still die after the side effect and before recording
the outcome. The last failure is independent of nft syntax: publication of
the prior revision must wait for successful, verified restoration.

## Reproduce in a disposable prefix

From the Compfuzor root in Bash, as a non-root user. Use a preinstalled toolchain
and point `toolchain` at its `bin` directory. Nix was unavailable on the harness;
this used Rust/Cargo 1.99.1 and the pinned lockfile directly in scratch.

```bash
set -euo pipefail
test "$(id -u)" -ne 0
unshare --user --map-root-user --net true  # stop if unavailable; never fall back
artifacts="$PWD/design/wland/nftables"
root=$(mktemp -d "$HOME/.cache/opencode/tmp/wland-nft.XXXXXX")
toolchain="$HOME/.rustup/toolchains/1.99.1-x86_64-unknown-linux-gnu/bin"
install -d -m 0700 "$root"/{base,prototype,home,tmp,cargo,deb,old,logs}
clean() {
  env -i HOME="$root/home" PATH="$toolchain:/usr/bin:/bin:/usr/sbin:/sbin" \
    LANG=C.UTF-8 TMPDIR="$root/tmp" CARGO_HOME="$root/cargo" \
    CARGO_TARGET_DIR="$root/target" GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0 "$@"
}
pin=f43c170ee26ea711f89b816226985210b5c710a4
clean git clone -q --no-checkout https://github.com/cosbit/wland "$root/source"
for variant in base prototype; do
  clean git -C "$root/source" archive "$pin" | tar -x -C "$root/$variant"
done
clean git -C "$root/prototype" apply "$artifacts/create-only.patch"
for variant in base prototype; do
  (
    cd "$root/$variant"
    clean cargo build --locked --bin wland
    cp "$root/target/debug/wland" "$root/$variant-wland"
    state="$root/$variant-state"
    install -d -m 0700 "$state/secrets/wifi"
    (umask 077; printf '%s\n' fixture-only-passphrase > "$state/secrets/wifi/home")
    clean "$root/$variant-wland" apply tests/fixtures/phase1-valid.json \
      --simulate --state-dir "$state" --format json > "$root/logs/$variant-apply.json"
  )
done
baseline="$root/base-state/active/rendered/nftables.conf"
candidate="$root/prototype-state/active/rendered/nftables.conf"
sha256sum "$baseline" "$candidate"
clean "$artifacts/lifecycle.sh" /usr/sbin/nft "$baseline" "$candidate" "$root"
```

The [create-only patch](nftables/create-only.patch) changes only the renderer;
the [lifecycle runner](nftables/lifecycle.sh) executes the matrix and preserves
the dumps and diagnostics in scratch. Fixture artifact SHA-256 values:

- Pinned: `ae8faa1d1676f02dbb1ddc127b7fa313655f8e004d1bee01f59681b869bdd19d`.
- Create-only: `0cb9d88cf02c167691c12cc8c6e5d9335752ee5dddbfe449d8ed8fd7a1442155`.

To repeat against Bookworm userspace without installing any package, verify the
signed index and extract the exact versions. Run from the same shell:

```bash
(
  cd "$root/deb"
  mirror=https://deb.debian.org/debian
  pkgindex=main/binary-amd64/Packages.xz
  clean curl -qfSsLO "$mirror/dists/bookworm/InRelease"
  clean gpgv --keyring /usr/share/keyrings/debian-archive-keyring.gpg \
    --output Release InRelease
  clean curl -qfSsL "$mirror/dists/bookworm/$pkgindex" -o Packages.xz
  awk -v want="$pkgindex" '$0=="SHA256:" {sha=1; next} /^[A-Za-z]/{sha=0} sha && $3==want {print $1 "  Packages.xz"}' Release | sha256sum -c -
  xzcat Packages.xz | awk 'BEGIN {RS=""; FS="\n"} /^Package: (nftables|libnftables1)\n/ {for(i=1;i<=NF;i++) if ($i ~ /^(Filename|SHA256):/) print $i}' > package-paths
  awk '/^Filename:/ {name=$2} /^SHA256:/ {print name, $2}' package-paths | while read -r pkg digest; do
    [[ $pkg == *_1.0.6-2+deb12u2_amd64.deb ]]
    clean curl -qfSsLO "$mirror/$pkg"
    printf '%s  %s\n' "$digest" "${pkg##*/}" | sha256sum -c -
    dpkg-deb -x "${pkg##*/}" "$root/old"
  done
)
clean env LD_LIBRARY_PATH="$root/old/usr/lib/x86_64-linux-gnu" \
  "$artifacts/lifecycle.sh" "$root/old/usr/sbin/nft" "$baseline" "$candidate" "$root"

clean git -C "$root/prototype" apply "$artifacts/rollback-regression.patch"
(cd "$root/prototype"; clean cargo test --locked --lib nft_diagnostic_ -- --test-threads=1)
```

The test harness retained logs in `~/.cache/opencode/tmp/wland-nft.Og8fHf/logs`.
After serial review, the runner was hardened to require successful namespace-ID
reads and a successful `list ruleset`, not merely empty stdout. Both seven-case
matrices passed again with the exact archived inputs and new scratch state.
Substituting `/usr/bin/false` for the nft executable in the first matrix command
exited `1` on `could not read ruleset`, before any load. Replay logs are under
`~/.cache/opencode/tmp/wland-nft-replay.246mwi`.

## Narrow next slice

First fix the upstream transaction contract **with mocks only**: journal the
boundary between an action taking effect and verification; compensate a
successful action even if its own verification fails; report failed restoration
as failure; and leave `active`/`previous` untouched until explicit restoration
is verified. Define what recovery does with a crash at that boundary; false
success must not become an acceptable outcome. Keep `RefusingSystemExecutor`
until these tests go green; the prototype is intentionally not an executor.

Then evaluate the create-only path plus a separate ownership contract in a
namespace: absent pair may be created; verified managed pair may be updated in
one atomic batch; foreign, partially present, changed, or ambiguous ownership
fails closed. A table name, a comment, or an earlier successful `--check` is
not proof of current ownership. Authorization must bind the pre-state and
handle races with other writers; if that cannot be guaranteed, do not replace.
Before any real adapter, make the policy choice explicit: dedicated-router
hook ownership or integration under a separately owned firewall, tested with
traffic. No package rebuild or Compfuzor wrapper closes those gaps.
