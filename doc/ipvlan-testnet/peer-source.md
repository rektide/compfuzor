---
type: Experiment
title: Observe the default and explicitly bound TCP source from the lab peer
description: Use the same testnet to compare the peer's actual TCP observations for an unbound socket and a socket explicitly bound to a lower-ranked address.
resource: /doc/ipvlan-testnet/peer-source.md
status: tested
generated: { by: 'model:openai/gpt-6.2-astra', at: 2026-11-24 }
sources:
  - resource: 'opencode://ses_df4865193ffeb0LIiWP8E8PMRy'
    title: Verify the default and both explicitly bound IPvlan source addresses at a real TCP peer
  - resource: /examples/ipvlan-testnet/observe-source.ts
    title: Node TypeScript source observer with a bounded listener and client
---

# Observe two TCP sources

Use this **after approval** with a running [IPvlan testnet](README.md). It
checks an application-level consequence of the route ranking: an unbound
connection should come from the lowest-metric address, but a socket bound
to a service alias can still reach the *same* peer using that alias. The
server reports the address from the accepted TCP socket, independently of
what the client thinks its address is. No NFS service is involved.

After the ranked topology has been applied, use two host terminals. In each,
set `LAB` and `SCRATCH` as in the [operator guide](README.md), then from the
checkout set the following. Pass the original host namespace unchanged: the
[fixture](/examples/ipvlan-testnet/observe-source.ts) refuses to open a socket
in that namespace. These values are for the default synthetic inventory.

```sh
outer=$(readlink /proc/self/ns/net)
fixture=$PWD/examples/ipvlan-testnet/observe-source.ts
peer=198.18.1.7 best=198.18.1.8 alias=198.18.1.2
inlab() { "$LAB" exec --run-isolated --name ranked --state-dir "$SCRATCH" "$@"; }
```

In the **peer** role, using its bench address as `peer`:

```sh
inlab peer -- node "$fixture" serve --outer "$outer" --peer "$peer" --count 2
```

When it prints `ready`, use the **client** role for both probes (`best` is
the address on the lowest-metric interface; `alias` is a different assigned
address with a higher metric):

```sh
inlab node -- node "$fixture" probe --outer "$outer" --peer "$peer" --expect "$best"
inlab node -- node "$fixture" probe --outer "$outer" --peer "$peer" --bind "$alias" --expect "$alias"
```

Each probe prints what the peer saw or exits nonzero. The peer exits after
the second connection, or after 30 seconds if you abandon the experiment.
Use Ctrl-C in the peer terminal to end it early. Neither probe reconfigures
any interface. In the approved run on 2026-11-24 the peer reported
`198.18.1.8` by default, `198.18.1.2` for the DNS bind, and `198.18.1.9`
for a third probe bound to the test alias (`--count 3` on the server).
