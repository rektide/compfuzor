---
type: Runbook
title: Workhorse baseline for reviewing the isolated IPvlan testnet
description: Record the physical LAN configuration before reviewing the lab and distinguish lab teardown from restoring host networkd files.
resource: /doc/ipvlan-testnet/host-preflight.md
status: proposed
generated: { by: 'model:openai/gpt-6.2-astra', at: 2026-11-24 }
sources:
  - resource: 'opencode://ses_df4865193ffeb0LIiWP8E8PMRy'
    title: Operator requested output review, recovery instructions and explicit approval before a testnet run
  - resource: /doc/k3s-drift-recovery.md
    title: Workhorse physical interface, k3s pin and competing LAN address profiles
---

# Review the IPvlan testnet from workhorse

This is a **lab-only** rehearsal. The first approval covers starting an
isolated lab, testing it and shutting it down. Migrating `eno1`, CoreDNS or
Cilium to a different interface is a separate proposed change. The earlier
`systemd-iface-extra-addr` production `apply.sh` scripts do not participate.

## Capture the host before the run

The following only reads the live host and writes a private directory in
Compfuzor scratch. First confirm the governing file with `networkctl status
eno1`: these paths apply to workhorse. Run from the checkout:

```sh
(
  set -eu
  umask 077
  before=".test-agent/ipvlan-host-review/$(date +%Y%m%dT%H%M%S%z)"
  mkdir -p "$before/config/en.network.d"
  cp -L /etc/systemd/network/en.network "$before/config/"
  cp -L /etc/systemd/network/en.network.d/*.conf "$before/config/en.network.d/"
  sha256sum /etc/systemd/network/en.network /etc/systemd/network/en.network.d/*.conf > "$before/eno1-config.sha256"
  find /etc/systemd/network -mindepth 1 -print | LC_ALL=C sort > "$before/network-file-list.txt"
  ip -4 route show dev eno1 > "$before/routes.txt"
  ip -4 route get 192.168.1.7 > "$before/nas-route.txt"
  ip -o -4 addr show dev eno1 > "$before/addresses.txt"
  printf '%s\n' "$before"
)
```

The 2026-11-24 preflight showed the existing LAN route sourced from `.2`,
the DHCP default via `192.168.1.1`, and `.2`, `.8`, `.9` still `/22` on
`eno1`. This establishes the starting point, not a working NFS fix: a
lab-only test must not silently change the host to `src .8`.

## Check and recover

1. Use the [lab's teardown](README.md) for the named instance. Host networkd
   should need no recovery. Leave the saved files where they are.
2. From the host, set `before` to the directory printed above and run:

   ```sh
   sha256sum -c "$before/eno1-config.sha256"
   find /etc/systemd/network -mindepth 1 -print | LC_ALL=C sort | diff -u "$before/network-file-list.txt" -
   ip -4 route show dev eno1 | diff -u "$before/routes.txt" -
   ip -brief -4 address show dev eno1
   ip -4 route get 192.168.1.7
   ```

   The file list checks for additions the hash manifest alone wouldn't catch.
   Check the address prefixes against `addresses.txt`, ignoring lease lifetimes.
   DHCP renewals can change route or address information independently; inspect
   discrepancies rather than replaying a saved routing table.
3. If an operator *separately* copied a reviewed lab artifact into the
   host network directory or changed a physical-link file, work from a
   **local console**. Quarantine only the identified addition or restore the
   individual changed file from `"$before/config/"` to its original path;
   compare the file list and hashes again. Only if host files actually needed
   restoring, have networkd reread them with `sudo networkctl reload` and
   `sudo networkctl reconfigure eno1`, then check addresses, routes and LAN
   reachability. Do not do this for an ordinary lab failure.
