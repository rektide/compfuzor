---
type: Guide
title: LAN-only caching CoreDNS
description: Render, activate, verify, and stop the standalone LAN resolver without switching client DNS.
resource: /doc/coredns-lan/README.md
status: active
modified: {by: 'model:openai/gpt-6.2-sol#high', at: 2026-11-24}
sources:
  - resource: 'opencode://ses_df4865193ffeb0LIiWP8E8PMRy'
    title: Configure LAN DNS addresses without claiming the host's LAN subnet route
  - resource: 'opencode://ses_e08121957ffeCSbfV30r9eOVa3'
    title: Supply independently installable LAN resolver and explicit test1 client records
  - resource: 'opencode://ses_e0495c131ffezjN6HrC1pdGN6K'
    title: Implement and verify the independently bound LAN DNS service
  - resource: https://github.com/coredns/coredns/releases/tag/v1.15.0
    title: Pinned CoreDNS release and asset checksums
  - resource: https://coredns.io/plugins/view/
    title: Request-source routing before plugin chains
---

# LAN-only caching CoreDNS

[`coredns-lan.srv.pb`](/coredns-lan.srv.pb) runs a standalone CoreDNS on a
dedicated IPv4 address, on TCP and UDP port 53. It does not change cluster
DNS, systemd-resolved, `/etc/resolv.conf`, firewall rules, DHCP, router DNS,
tailnet DNS, or client configuration.

## Profile and activation

Use a Linux systemd host (x86-64 or arm64), a preassigned LAN address outside
the DHCP pool or reserved to this host, and a trusted DNS-over-TLS upstream
reachable over TCP/853 with the host's system CA roots. For a networkd host,
[`systemd-iface-extra-addr.etc.pb`](/systemd-iface-extra-addr.etc.pb) can manage
the secondary address independently. Set `ADDRESS_ONLY: true` in the **address
profile** to keep this listener IP from owning the host's connected subnet
route. This does not change `LAN_DNS_CIDR`, the separate client allowlist.
See the [node IP runbook](/doc/k3s-drift-recovery.md#service-aliases-must-not-own-the-lan-prefix)
for the interaction with other addresses on the interface.

Keep deploy values in `~/.ansible/private/<profile>.yml` (`0600`) and symlink
that file under the checkout's ignored `private/` directory. Example values
(replace before activation; DNS names are lowercase without trailing dots):

```yaml
LAN_DNS_HOST: dns-host.example.net   # Optional exact `hostname` guard
LAN_DNS_IFACE: eth0
LAN_DNS_BIND: 192.168.50.2
LAN_DNS_CIDR: 192.168.50.0/24
LAN_DNS_ZONE: dev.example.test
LAN_DNS_TARGET: 192.168.50.9
LAN_DNS_NS: dns-host.example.net     # SOA/NS name, independently resolvable
LAN_DNS_UPSTREAMS: ['9.9.9.9', '149.112.112.112']
LAN_DNS_TLS_NAME: dns.quad9.net      # Certificate name shared by all upstreams
```

Render first, substituting your profile filename:

```sh
ln -s "$HOME/.ansible/private/<profile>.yml" private/<profile>.yml
ansible-playbook -i 'localhost,' -c local coredns-lan.srv.pb \
  -e '@private/<profile>.yml'
```

The default instance stages files in `/etc/opt/coredns-lan-main` and
`/srv/coredns-lan-main`; rendering alone does not install or start the unit.
Before activation, confirm the interface address and DHCP reservation or
exclusion. Check for another LAN owner (e.g. `sudo arping -D -I "$iface" -c 3
-w 4 "$dns"`). ARP does not rule out a silent device or future DHCP collision.

```sh
ansible-playbook -i 'localhost,' -c local coredns-lan.srv.pb \
  -e '@private/<profile>.yml' -e LAN_DNS_ACTIVATE=true
```

Activation refuses an unassigned address or overlapping port-53 listener. It
installs a checksum-pinned upstream binary under versioned `/opt`, copies live
configuration into `/etc/coredns-lan-main`, and enables the sandboxed
`coredns-lan-main.service`. At each start the unit checks the actual address
and retries failures every five seconds, even if network-online was reached
before the address appeared. Reapplying unchanged live inputs does not restart
the service.

## Policy and limits

- The source IPv4 address is checked before serving authoritative or cached
  data. Sources outside the allowed CIDR receive `REFUSED`, including loopback
  and out-of-subnet overlay clients. Do not forward this listener from the
  internet or hide untrusted clients behind a LAN source NAT.
- For the private zone, a single valid hostname label gets a synthesized A
  record (60-second TTL). Other types at that owner return NODATA; deeper
  names and underscore service names return authoritative NXDOMAIN. The apex
  provides SOA/NS, not an application address. An ordinary DNS wildcard can
  match deeper names that a one-label TLS wildcard cannot. No requests under
  the private zone are forwarded. No `_atproto.<handle>` TXT records are
  generated; handle verification would need `/.well-known/atproto-did` over
  valid HTTPS or explicit TXT records. DNS routing alone does not verify identity.
- Other lookups forward to fixed public DoT addresses, never the host stub,
  router forwarder, or cluster DNS. The bounded in-memory cache caps positive
  TTLs at one hour, negative TTLs at five minutes, and does not cache SERVFAIL.
  Cache misses require a reachable upstream. This is a single resolver, not HA,
  and it does not serve unrelated internal DNS zones.

## Optional Linux client drop-ins

Use [`resolved-clients.etc.pb`](/resolved-clients.etc.pb) with one private vars file per instance. Store each YAML under `~/.ansible/private/` and symlink it into `private/`. Set `INSTANCE`, `RESOLVED_CLIENT_MODE`, and `RESOLVED_CLIENT_ADDRESS`. `upstream` renders a global DNS server and catch-all `~.` route; `records` (systemd 261+) also takes `RESOLVED_CLIENT_ZONE` and `RESOLVED_CLIENT_HOSTS` and renders one exact A record per hostname. More-specific VPN routes still win over `~.`; static records take precedence over upstream answers.

```sh
ansible-playbook -i 'localhost,' -c local resolved-clients.etc.pb -e @private/<profile>.yml
```

The default run stages the drop-in under `/etc/opt/resolved-clients-<instance>/`. Add `-e RESOLVED_CLIENT_ACTIVATE=true` to install it under `/etc/systemd/` and reload resolved when changed. To revert, remove the selected drop-in and reload resolved. The existing [`resolved-mdns.etc.pb`](/resolved-mdns.etc.pb) manages Zeroconf separately.

## Verify and stop

From a permitted LAN source, set `dns` and `zone` to the profile values:

```sh
systemctl is-enabled coredns-lan-main.service
systemctl is-active coredns-lan-main.service
sudo ss -lntup 'sport = :53'
dig @"$dns" "host.$zone" A +notcp +norecurse
dig @"$dns" "host.$zone" A +tcp +norecurse
dig @"$dns" "host.$zone" AAAA +norecurse
dig @"$dns" "deep.host.$zone" A +norecurse
dig @"$dns" "_atproto.host.$zone" TXT +norecurse
dig @"$dns" "$zone" SOA +norecurse
dig @"$dns" example.net A +noall +answer
sleep 3
dig @"$dns" example.net A +tcp +noall +answer
```

Expect the private A to be authoritative and equal the configured target,
private negative replies to carry the zone SOA, and the second public TTL to
count down if the first answer hasn't expired. Requery both the warmed public
name and the private name from a routed source outside the CIDR (on the server
itself, `dig -b 127.0.0.1 @"$dns" ...`); both must be refused over both transports.
The CoreDNS PID should own only the dedicated UDP and TCP endpoints on port 53.

To stop the dedicated resolver without touching the address or other services,
run `sudo systemctl disable --now coredns-lan-main.service`. Troubleshoot with
`journalctl -u coredns-lan-main.service -b`.
