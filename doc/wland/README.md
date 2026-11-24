---
type: Operations
title: Build and smoke-test WLANd without activating host networking
description: A user-scoped Compfuzor build of cosbit/wland, and the boundary between testing its CLI and deploying its router backends.
resource: /doc/wland/README.md
status: active
generated: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-24}
updated: {by: 'model:openai/gpt-6.2-sol', at: 2026-11-24}
sources:
  - resource: 'opencode://ses_df43fa544ffehzXC9klK06a73k'
    title: Integrate the serial review and clarify deployment boundaries
  - resource: 'opencode://ses_df43f568cffe6tc6rDBhQ3UxE4'
    title: Verify the build and backend checks and identify upstream ownership of activation gaps
  - resource: 'opencode://ses_df43f7bc6ffel5klhm5MJaioCp'
    title: Build and exercise the pinned WLANd CLI in a disposable localhost deployment
  - resource: https://github.com/cosbit/wland/blob/f43c170ee26ea711f89b816226985210b5c710a4/docs/mvp.md
    title: Upstream operations, backend baselines, and the non-mutating MVP boundary
  - resource: /wland.src.pb
    title: Compfuzor's pinned source build
---

# WLANd source build

[`wland.src.pb`](/wland.src.pb) builds [cosbit/wland](https://github.com/cosbit/wland),
the Rust WLAN controller, not the browser-based Wayland compositor of the same
name. It pins commit `f43c170ee26ea711f89b816226985210b5c710a4` (`wland 0.1.0`)
and keeps the Git checkout in `DIR/upstream`, exposed as `DIR/repo`. Cargo builds
the single `wland` binary with `--locked`. The Rust install script copies a
standalone executable into `GLOBAL_BINS_DIR`.

The Ansible run checks out source and writes Compfuzor scripts; it does not build
the binary, install packages or services, publish a D-Bus policy, or run WLANd.
Even after copying the binary, the pin's
[`RefusingSystemExecutor`](https://github.com/cosbit/wland/blob/f43c170ee26ea711f89b816226985210b5c710a4/backend/wland/apply.rs)
rejects real network-changing actions. A successful simulated transaction does
not demonstrate working hostapd, DHCP, routing, or firewall activation.
Do not feed files from the simulated `active/rendered` tree into live services.
The installed executable is user-writable; do not point a privileged service
at it.

## Disposable localhost render and build

Run as a normal user. From the Compfuzor repository, set `revision` to a
Compfuzor revision containing `wland.src.pb` (and `tests/wland/` for the optional
dnsmasq check), and `toolchain_bin` to the absolute
`bin` directory of an existing `cargo`/`rustc` toolchain (not profile-dependent
shims). A C compiler must also be available. Extract a clean work tree without
private overlays:

```bash
root=$(mktemp -d "$HOME/.cache/opencode/tmp/wland.XXXXXX")
install -d -m 0700 "$root"/{cf,tmp,runtime,cargo} \
  "$root/home"/{.config,.cache,.local/bin,.local/share,.local/state}
git archive "$revision" -- . ':!private' ':!examples-private' ':!.beads' \
  | tar -x -C "$root/cf"
cat > "$root/profile.yml" <<EOF
HOMEDIR: $root/home
PKGS_BYPASS: true
APT_BYPASS: true
MODULES_BYPASS: true
SYSTEMD_THUNK_BYPASS: true
EOF
chmod 0600 "$root/profile.yml"

clean() {
  env -i HOME="$root/home" PATH="$toolchain_bin:/usr/bin:/bin:/usr/sbin:/sbin" LANG=C.UTF-8 \
    TMPDIR="$root/tmp" XDG_RUNTIME_DIR="$root/runtime" \
    XDG_CONFIG_HOME="$root/home/.config" XDG_CACHE_HOME="$root/home/.cache" \
    XDG_DATA_HOME="$root/home/.local/share" XDG_STATE_HOME="$root/home/.local/state" \
    CARGO_HOME="$root/cargo" GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0 "$@"
}

cd "$root/cf"
clean ansible-playbook -i 'localhost,' -c local wland.src.pb -e "@$root/profile.yml"
deploy="$root/home/src/wland-git"
clean git -C "$deploy/repo" rev-parse HEAD
clean "$deploy/bin/build-rust.sh"
clean "$deploy/bin/install-rust.sh"
wland="$root/home/.local/bin/wland"
clean "$wland" --version
cmp "$deploy/repo/target/release/wland" "$wland"
test ! -L "$wland"
```

Use the `build-rust.sh` leaf to avoid the toolchain provisioning step in
`build.sh`. Use `install-rust.sh` to copy the artifact without invoking the
other install lanes. On an ordinary user-mode install, the corresponding
defaults are `~/src/wland-git` and `~/.local/bin/wland`.

## Runtime smoke tests

Use only the pinned upstream fixtures and scratch state. The D-Bus test starts
a private session bus and a foreground controller with fake radio data. The
HTTP tests use a temporary state tree, a loopback listener, and the simulation
executor. No system bus, AP, or host network changes are needed. From the same
shell, with `pytest` and `dbus-daemon` available:

```bash
cd "$deploy/repo"
clean env WLAND_BIN="$wland" PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 PYTHONDONTWRITEBYTECODE=1 \
  python3 -m pytest -q --basetemp "$root/pytest" \
  tests/units/16-dbus-phy.py tests/units/17-plan-render.py \
  tests/units/18-transaction-apply.py tests/units/20-http-api.py

state="$root/state"
install -d -m 0700 "$state/secrets/wifi"
(umask 077; printf '%s\n' 'fixture-only-passphrase' > "$state/secrets/wifi/home")
clean "$wland" validate tests/fixtures/phase1-valid.json \
  --context tests/fixtures/phase1-hardware.json --secrets "$state/secrets" --format json
clean "$wland" plan tests/fixtures/phase1-valid.json --secrets "$state/secrets" --format json
clean "$wland" apply tests/fixtures/phase1-valid.json \
  --simulate --state-dir "$state" --format json
stat -c '%a %n' "$state/active/rendered/"*.conf
```

The rendered `hostapd.conf` contains the resolved passphrase and must be kept
at mode `0600`. Do not print it when using real secrets.

Optionally check the dnsmasq parser against the positive and negative test
fixtures and the fresh simulated candidate:

```bash
clean python3 "$root/cf/tests/wland/dnsmasq-check.py" \
  "$state/active/rendered/dnsmasq.conf"
```

Exit `77` means dnsmasq is missing and the check was skipped, not passed. Use
only trusted simulated WLANd output here; `dnsmasq --test` is not a sandbox
for arbitrary configs. The check starts no listener and does not change
service state; diagnostics may be logged.

## Verification on 2026-11-24

On Debian forky/sid x86-64 with Ansible 2.22.0b2 and Rust/Cargo 1.99.1,
localhost syntax check and render passed. Render produced the pinned checkout
and scripts but no binary. The explicit `cargo build --release --locked --bin
wland` and copy produced a byte-identical `0755` ELF reporting `wland 0.1.0`.
All six selected smoke cases passed: private D-Bus PHY exchange, fixture plan,
simulated commit and failure rollback, and loopback HTTP. The separate fixture
validation passed; simulated apply produced all three files with SHA-256 hashes
matching the plan and modes `0600` for hostapd and `0640` for dnsmasq/nftables.
The test passphrase was present in the hostapd file but not in the persisted
configuration, plan, or transaction record. Dnsmasq 2.91test9 returned
`syntax check OK`. No package or persistent service was installed.

The same nftables artifact failed check mode on nftables 1.1.6 in an empty,
disposable user/network namespace. The check did not load any rules:

```bash
clean unshare --user --map-root-user --net nft --check \
  --file "$state/active/rendered/nftables.conf"
```

Exit 1: both leading `flush table` statements fail because `inet wland` and
`ip wland_nat` do not yet exist. This is an upstream first-apply gap, not a CLI
build failure.

## Dependency and integration boundary

| Layer | Requirements and coverage |
| --- | --- |
| Build | Git, Cargo/Rust, a native C toolchain/linker, and the crates in `Cargo.lock`. The stock Rust lane declares Debian `build-essential` and `pkg-config`; no Nix, Python, or native D-Bus SDK is needed to compile the binary. |
| Smoke and runtime | Linux and its libc; `rtnetlink`/`nl80211` for live link and radio inspection; an existing D-Bus bus for `daemon`/`phy`; Python/pytest and `dbus-daemon` are test-only for the fixture suite. `backend/wland/observe.rs` probes `ip` from `iproute2` and uses read-only `systemctl is-active` checks. |
| Host integration, not installed | `hostapd` 2.10+ with WPA2/SAE, `dnsmasq` 2.89+, `nftables` 1.0+, working Linux AP/bridge/netfilter support, and the upstream system-bus policy and state/secret layout. These are upstream test baselines, not minimum versions enforced by the binary. [`hostapd.srv.pb`](/hostapd.srv.pb) already provides an independent service; it is not a WLANd adapter. Existing networkd and resolver pieces are not substitutes for WLANd's desired-state backends. |

The nftables candidate and transaction semantics belong upstream. Fix and test
first apply, repeat apply, rule ownership, and rollback there rather than
precreating tables in Compfuzor. The renderer emits default-drop base chains,
so a passing syntax check or distinct table names do not prove coexistence.

The dnsmasq check is a parser guardrail, not a service playbook. Use the distro
binary (`dnsmasq-base` on Debian); `--test` says nothing about port conflicts,
binding, leases, or DNS responses. See the [dependency map](ecosystem.md) for
follow-up evidence and remaining activation gates.
