---
type: Runbook
title: Ranked LAN addresses on a DHCP parent
description: Reproduce the workhorse IPvlan setup from ordinary Compfuzor host profiles and migrate existing extra-address declarations with rollback.
resource: /doc/networkd/ipvlan.md
status: draft
updated: {by: 'model:openai/gpt-6.2-astra', at: 2026-11-24}
sources:
  - resource: 'opencode://ses_df4865193ffeb0LIiWP8E8PMRy'
    title: Verify why NFS needs the node source and review the workhorse migration
  - resource: 'opencode://ses_df2ee90f2ffecHBxC0sSoMrkCV'
    title: Native production IPvlan networkd renderer and verifier
  - resource: /systemd-iface-ipvlan.etc.pb
    title: Owning production playbook
---

# Ranked LAN addresses on a DHCP parent

On workhorse, NFS trusts `192.168.1.8`. Three addresses on one `eno1` had
only one kernel-connected `/22` route, sourced from `.2`. The fix gives
each static address its own L2 IPvlan: `.8` metric 100, `.9` metric 500,
`.2` metric 600. DHCP stays on `eno1`. See the [live NFS diagnosis](../nfs/nanomachine.md#diagnosing-a-mounted-share-that-returns-permission-denied).

## Review on workhorse

The [network playbook](/systemd-iface-ipvlan.etc.pb) uses the existing
private-profile convention. Run from Compfuzor:

```sh
ansible-playbook -i 'localhost,' -c local systemd-iface-ipvlan.etc.pb \
  -e @private/workhorse-eno1-ipvlan.yml
D=/etc/opt/systemd-iface-ipvlan-eno1
"$D/bin/migrate.sh" plan
```

The generated child `.netdev` and `.network` files, parent attachment
drop-in and `links.json` are in the deployment. On a new install where
the parent already has an exact `[Match] Name=` and the child addresses
are free, use `bin/apply.sh` directly. Workhorse instead declares a
one-time `IPVLAN_HANDOFF`: the current wildcard `en.network` is copied
under an earlier filename with an exact parent match. Its DHCP settings
and the declared mDNS drop-in are retained. Only the three old, listed
extra-address `.conf` files are retired. The old base file remains in place
for other interfaces. Do not redeploy the old extra-address owners on top.

Workhorse also renders its existing [CoreDNS playbook](/coredns-lan.srv.pb)
with `LAN_DNS_IFACE: iv-dns` in its existing DNS profile. For a clean build,
render it **before** `migrate.sh plan`:

```sh
ansible-playbook -i 'localhost,' -c local coredns-lan.srv.pb \
  -e @private/coredns-lan-workhorse.yml -e LAN_DNS_ACTIVATE=false
```

The handoff accepts the rendered unit only if it differs from the live
one solely by the interface substitution. The IP and DNS configuration stay
the same. No Kubernetes inventory, cluster configuration or testnet is an input.

## Switch, check, confirm

From a local console, `sudo "$D/bin/migrate.sh" switch` starts the host
change and a six-minute rollback timer. It reloads networkd and the service
unit definitions. Let it roll back if a required check fails.

- `"$D/bin/status-ipvlan.sh"` must pass; `ip -4 route get 192.168.1.7`
  must show `dev iv-node src 192.168.1.8`. The default must still be DHCP.
- On nanomachine, verify NFS connections from `.8` (`ss -Htn 'sport = :2049'`).
  On workhorse, read fresh metadata via the **existing** `/mnt/bitblaster`
  mount as its regular user; verify new lease errors stop.
- From nanomachine, check `dig @192.168.1.2 probe.test1.voodoowarez.com A`
  and `curl --max-time 3 http://192.168.1.8:30123/ping`. Workhorse's Cilium
  agent auto-selects eligible devices: compare its `db/show node-addresses`
  before and after. A broadened or missing NodePort is grounds to roll back.

After verifying, `sudo "$D/bin/migrate.sh" confirm` rechecks routing and
cancels the timer. For immediate rollback, use `sudo "$D/bin/migrate.sh"
rollback` after the switch command returns, or the independent root copy:

```sh
sudo /usr/bin/python3 -I /var/lib/compfuzor/ipvlan-handoff-eno1/handoff.py --rollback
```

The saved snapshot is retained. Old and new network definitions must not
have been independently edited before rollback. On permanent reversion,
also restore the DNS profile's `LAN_DNS_IFACE: eno1` before rerendering DNS.
